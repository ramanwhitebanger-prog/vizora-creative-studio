import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  CheckCircle2,
  Copy,
  Download,
  Film,
  History,
  Languages,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useVizoraStore } from '../../lib/store';
import { VOICE_LIBRARY_CATEGORIES } from '../../lib/constants';
import { ElevenLabsVoice } from '../../types';

interface VoiceStudioProps {
  onNavigate?: (tab: string) => void;
}

type VoiceTab =
  | 'tts'
  | 'library'
  | 'clone'
  | 'design'
  | 'sts'
  | 'sfx'
  | 'music'
  | 'stt'
  | 'dubbing'
  | 'dialogue'
  | 'history';

const GEMINI_VOICES = [
  { id: 'Kore', label: 'Kore — Studio Female (Clear & Warm)' },
  { id: 'Aoede', label: 'Aoede — Narrative Female (Expressive)' },
  { id: 'Charon', label: 'Charon — Deep Male (Documentary)' },
  { id: 'Fenrir', label: 'Fenrir — Energetic Male (Commercial)' },
  { id: 'Puck', label: 'Puck — Youthful & Upbeat (Reels)' },
];

const SFX_PRESETS = [
  { label: 'Cinematic Explosion', prompt: 'Deep cinematic trailer bass boom and fiery explosion impact', duration: 4 },
  { label: 'Fast Whoosh Transition', prompt: 'Crisp high-speed film transition swoosh whoosh', duration: 2 },
  { label: 'Thunder & Rain', prompt: 'Heavy monsoon rain with distant rolling thunder ambience', duration: 8 },
  { label: 'Crowd Applause', prompt: 'Enthusiastic live auditorium crowd applause and cheering', duration: 5 },
  { label: 'Magic Sparkle Chime', prompt: 'Shimmering bright magic fairy dust sparkle chime', duration: 3 },
  { label: 'Product Reveal Pop', prompt: 'Clean modern tech UI pop and futuristic reveal shimmer', duration: 2 },
  { label: 'Cafe Ambience', prompt: 'Cozy artisan coffee shop background chatter and espresso steam', duration: 10 },
];

const MUSIC_MOODS = ['Cinematic', 'Upbeat Commercial', 'Lo-Fi', 'Festive Indian', 'Corporate Tech'];

const DUBBING_LANGS = [
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ar', label: 'Arabic' },
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const VoiceStudio: React.FC<VoiceStudioProps> = ({ onNavigate }) => {
  const { user, store, aiTools } = useVizoraStore();
  const [activeTab, setActiveTab] = useState<VoiceTab>('tts');

  // ElevenLabs provider status & voices
  const [elConfigured, setElConfigured] = useState<boolean>(false);
  const [elConnected, setElConnected] = useState<boolean>(false);
  const [elSubscription, setElSubscription] = useState<any>(null);
  const [elVoices, setElVoices] = useState<ElevenLabsVoice[]>([]);
  const [elLoading, setElLoading] = useState<boolean>(true);
  const [elStatusError, setElStatusError] = useState<string>('');

  // Shared preview audio player
  const [previewPlayingUrl, setPreviewPlayingUrl] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Global feedback
  const [busy, setBusy] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string>('');
  const [statusNotice, setStatusNotice] = useState<string>('');

  // 1. TTS State
  const [ttsEngine, setTtsEngine] = useState<'elevenlabs' | 'gemini'>('elevenlabs');
  const [ttsLanguage, setTtsLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('English');
  const [ttsText, setTtsText] = useState(
    'Welcome to Vizora Creative Studio! Transform your ideas into studio-grade videos, voiceovers, and posters in minutes.'
  );
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const [geminiVoice, setGeminiVoice] = useState<string>('Kore');
  const [geminiStyle, setGeminiStyle] = useState<string>('Confident, studio-grade narrator');
  const [stability, setStability] = useState<number>(0.5);
  const [similarityBoost, setSimilarityBoost] = useState<number>(0.75);
  const [voiceStyle, setVoiceStyle] = useState<number>(0.25);
  const [speakerBoost, setSpeakerBoost] = useState<boolean>(true);
  const [pronunciationHints, setPronunciationHints] = useState<Array<{ word: string; alias: string }>>([
    { word: 'Vizora', alias: 'Vih-zora' },
  ]);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string>('');

  // 2. Voice Library filter
  const [libCategory, setLibCategory] = useState<string>('All Voices');
  const [libSearch, setLibSearch] = useState<string>('');

  // 3. Voice Cloning
  const [cloneName, setCloneName] = useState('');
  const [cloneLanguage, setCloneLanguage] = useState('English');
  const [cloneDescription, setCloneDescription] = useState('');
  const [cloneAudioBase64, setCloneAudioBase64] = useState('');
  const [cloneFileName, setCloneFileName] = useState('');
  const [cloneConsentChecked, setCloneConsentChecked] = useState(false);
  const [cloneConsentStatement, setCloneConsentStatement] = useState(
    'I confirm I am the voice owner or hold explicit written permission to clone this voice for Vizora Studio production.'
  );

  // 4. Voice Design
  const [designDesc, setDesignDesc] = useState(
    'Warm, trustworthy Indian commercial narrator in their early 30s with crisp studio articulation'
  );
  const [designSampleText, setDesignSampleText] = useState(
    'Introducing our festive heritage collection. Handcrafted elegance designed to shine on every special occasion.'
  );
  const [designPreviews, setDesignPreviews] = useState<
    Array<{ generatedVoiceId: string; audioDataUrl: string; durationSecs: number }>
  >([]);

  // 5. Voice Changer (STS)
  const [stsTargetVoiceId, setStsTargetVoiceId] = useState('');
  const [stsSourceBase64, setStsSourceBase64] = useState('');
  const [stsSourceName, setStsSourceName] = useState('');
  const [stsResultUrl, setStsResultUrl] = useState('');

  // 6. Sound Effects (SFX)
  const [sfxPrompt, setSfxPrompt] = useState('Clean modern tech UI pop and futuristic reveal shimmer');
  const [sfxDuration, setSfxDuration] = useState(3);
  const [sfxResultUrl, setSfxResultUrl] = useState('');

  // 7. AI Music (Lyria)
  const [musicPrompt, setMusicPrompt] = useState(
    'Modern upbeat commercial synth groove with warm bass and crisp claps for a product showcase reel'
  );
  const [musicMood, setMusicMood] = useState('Upbeat Commercial');
  const [musicResultUrl, setMusicResultUrl] = useState('');
  const [musicLyrics, setMusicLyrics] = useState('');

  // 8. Speech-to-Text (Scribe)
  const [sttAudioBase64, setSttAudioBase64] = useState('');
  const [sttFileName, setSttFileName] = useState('');
  const [sttTranscript, setSttTranscript] = useState('');
  const [sttLangCode, setSttLangCode] = useState('');

  // 9. Dubbing
  const [dubMediaBase64, setDubMediaBase64] = useState('');
  const [dubFileName, setDubFileName] = useState('');
  const [dubSourceLang, setDubSourceLang] = useState('auto');
  const [dubTargetLang, setDubTargetLang] = useState('hi');
  const [dubbingJobId, setDubbingJobId] = useState('');
  const [dubbingJobStatus, setDubbingJobStatus] = useState('');
  const [dubbingAudioUrl, setDubbingAudioUrl] = useState('');

  // 10. Multi-Speaker Dialogue
  const [dialogueTurns, setDialogueTurns] = useState<Array<{ speaker: string; voiceId: string; text: string }>>([
    { speaker: 'Host', voiceId: '', text: 'Welcome back! Today we are testing Vizora Creative Studio.' },
    { speaker: 'Guest', voiceId: '', text: 'And the audio quality right out of the browser is unreal!' },
  ]);
  const [dialogueCombinedUrl, setDialogueCombinedUrl] = useState('');
  const [dialogueSegments, setDialogueSegments] = useState<
    Array<{ speaker: string; voiceId: string; text: string; audioDataUrl: string }>
  >([]);

  const userClones = store.getVoiceClones();
  const audioHistory = useMemo(
    () => store.getGenerationHistory().filter((h) => h.projectType === 'audio' || h.toolId === 'ai_transcribe'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user.id, store]
  );
  const audioLibraryItems = useMemo(
    () => store.getMediaLibrary('audio'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user.id, store]
  );

  const getCost = (toolId: string, fallback = 2) =>
    aiTools.find((t) => t.toolId === toolId)?.creditCost ?? fallback;

  const loadElevenLabs = async () => {
    setElLoading(true);
    setElStatusError('');
    try {
      const [statusRes, voicesRes] = await Promise.all([
        fetch('/api/elevenlabs/status'),
        fetch('/api/elevenlabs/voices'),
      ]);
      const statusData = await statusRes.json();
      const voicesData = await voicesRes.json();

      setElConfigured(Boolean(statusData.configured));
      setElConnected(Boolean(statusData.connected));
      setElSubscription(statusData.subscription || voicesData.subscription || null);

      if (statusData.error) {
        setElStatusError(statusData.error);
      } else if (!statusData.configured) {
        setTtsEngine('gemini');
      }

      const fetchedVoices: ElevenLabsVoice[] = Array.isArray(voicesData.voices) ? voicesData.voices : [];
      setElVoices(fetchedVoices);
      if (fetchedVoices.length > 0) {
        if (!selectedVoiceId) setSelectedVoiceId(fetchedVoices[0].voice_id);
        if (!stsTargetVoiceId) setStsTargetVoiceId(fetchedVoices[0].voice_id);
        setDialogueTurns((prev) =>
          prev.map((turn, idx) => ({
            ...turn,
            voiceId: turn.voiceId || fetchedVoices[idx % fetchedVoices.length].voice_id,
          }))
        );
      }
    } catch (err: any) {
      setElStatusError(err?.message || 'Unable to query ElevenLabs status.');
    } finally {
      setElLoading(false);
    }
  };

  useEffect(() => {
    void loadElevenLabs();
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePreviewAudio = (url?: string) => {
    if (!url) return;
    if (previewPlayingUrl === url && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlayingUrl(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    audio.onended = () => setPreviewPlayingUrl(null);
    audio.play().catch(() => setPreviewPlayingUrl(null));
    setPreviewPlayingUrl(url);
  };

  const sendAudioToVideoStudio = (title: string, url: string, kind: 'voiceover' | 'music' | 'sfx' = 'voiceover') => {
    if (!url) return;
    store.setStudioHandoff({
      targetStudio: 'video',
      kind: 'audio',
      title,
      url,
      meta: { trackKind: kind },
    });
    setStatusNotice(`"${title}" queued for Video Studio timeline.`);
    onNavigate?.('video-editor');
  };

  const saveAudioAsset = (
    title: string,
    audioUrl: string,
    sourceStudio: 'voice' | 'ai',
    format = 'mp3',
    tags: string[] = ['voice']
  ) => {
    store.addMediaItem({
      title,
      mediaType: 'audio',
      sourceStudio,
      fileFormat: format,
      url: audioUrl,
      sizeMB: 0.8,
      tags,
    });
  };

  const syncCreditsAndHistory = (data: any, fallbackToolName?: string) => {
    if (typeof data.creditsBalance === 'number') {
      store.syncCreditsFromServer(
        data.creditsBalance,
        data.refunded ? 'refund' : 'deduction',
        fallbackToolName || 'AI Voice Studio',
        data.refunded ? 0 : -(data.creditsUsed || 0),
        data.refunded ? data.error : `Completed ${fallbackToolName || 'voice task'}`
      );
    }
    if (data.historyItem) {
      store.addGenerationHistory(data.historyItem);
    }
  };

  const applyPronunciations = (raw: string) => {
    let processed = raw;
    pronunciationHints.forEach(({ word, alias }) => {
      if (word.trim() && alias.trim()) {
        const safe = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        processed = processed.replace(new RegExp(`\\b${safe}\\b`, 'gi'), alias.trim());
      }
    });
    return processed;
  };

  const handleGenerateTTS = async () => {
    setStatusError('');
    setStatusNotice('');
    const finalScript = applyPronunciations(ttsText.trim());
    if (!finalScript) {
      setStatusError('Please enter text script to synthesize.');
      return;
    }

    setBusy(true);
    try {
      if (ttsEngine === 'elevenlabs') {
        const chosen = elVoices.find((v) => v.voice_id === selectedVoiceId);
        const resp = await fetch('/api/elevenlabs/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: finalScript,
            voiceId: selectedVoiceId,
            voiceName: chosen?.name || 'ElevenLabs Voice',
            modelId: 'eleven_multilingual_v2',
            stability,
            similarityBoost,
            style: voiceStyle,
            useSpeakerBoost: speakerBoost,
            userId: user.id,
            userEmail: user.email,
            userName: user.name,
            clientBalance: user.aiCreditsBalance,
          }),
        });
        const data = await resp.json();
        syncCreditsAndHistory(data, 'ElevenLabs Ultra-Realistic TTS');
        if (!resp.ok || !data.success) {
          throw new Error(data.error || 'ElevenLabs synthesis failed.');
        }
        setTtsAudioUrl(data.audioDataUrl);
        saveAudioAsset(`ElevenLabs: ${chosen?.name || 'Voiceover'}`, data.audioDataUrl, 'voice', 'mp3', [
          'elevenlabs',
          'tts',
          ttsLanguage.toLowerCase(),
        ]);
        setStatusNotice('ElevenLabs voiceover synthesized and saved to Shared Media Library.');
      } else {
        const resp = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: finalScript,
            voice: geminiVoice,
            style: geminiStyle,
            language: ttsLanguage,
            toolId: 'ai_voice_gen',
            toolName: 'AI Voice Generator (TTS)',
            userId: user.id,
            userEmail: user.email,
            userName: user.name,
            clientBalance: user.aiCreditsBalance,
          }),
        });
        const data = await resp.json();
        syncCreditsAndHistory(data, 'AI Text-to-Speech');
        if (!resp.ok || !data.success) {
          throw new Error(data.error || 'Gemini TTS failed.');
        }
        setTtsAudioUrl(data.audioDataUrl);
        saveAudioAsset(`Gemini TTS: ${geminiVoice}`, data.audioDataUrl, 'voice', 'wav', ['gemini-tts', ttsLanguage]);
        setStatusNotice('Gemini studio voiceover generated and saved to Shared Media Library.');
      }
    } catch (err: any) {
      setStatusError(err?.message || 'Speech generation error.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloneVoice = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!cloneConsentChecked || cloneConsentStatement.trim().length < 8) {
      setStatusError('You must confirm voice-owner permission and provide a consent statement.');
      return;
    }
    if (!cloneName.trim() || !cloneAudioBase64) {
      setStatusError('Voice name and a clean voice audio sample are required.');
      return;
    }

    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/voice-clone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cloneName.trim(),
          description: cloneDescription.trim(),
          language: cloneLanguage,
          audioBase64: cloneAudioBase64,
          consentConfirmed: cloneConsentChecked,
          consentStatement: cloneConsentStatement.trim(),
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'ElevenLabs Instant Voice Cloning');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Voice cloning failed.');
      }
      if (data.record) {
        store.addVoiceClone(data.record);
      }
      setCloneName('');
      setCloneDescription('');
      setCloneAudioBase64('');
      setCloneFileName('');
      setStatusNotice(`Voice "${data.record?.name || cloneName}" cloned cleanly and added to your Voice Library!`);
      await loadElevenLabs();
    } catch (err: any) {
      setStatusError(err?.message || 'Voice clone failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClone = async (voiceId: string) => {
    setStatusError('');
    setBusy(true);
    try {
      const resp = await fetch(`/api/elevenlabs/voices/${encodeURIComponent(voiceId)}?userId=${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete cloned voice.');
      }
      store.deleteVoiceClone(voiceId);
      setStatusNotice('Cloned voice removed from your account and ElevenLabs.');
      await loadElevenLabs();
    } catch (err: any) {
      setStatusError(err?.message || 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVoiceDesign = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!designDesc.trim()) {
      setStatusError('Please describe the voice characteristics you want to design.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/voice-design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceDescription: designDesc.trim(),
          sampleText: designSampleText.trim(),
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'ElevenLabs AI Voice Design');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Voice design failed.');
      }
      setDesignPreviews(data.previews || []);
      setStatusNotice(`Generated ${data.previews?.length || 0} custom voice auditions.`);
    } catch (err: any) {
      setStatusError(err?.message || 'Voice design failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVoiceChangerSTS = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!stsTargetVoiceId || !stsSourceBase64) {
      setStatusError('Upload source audio and select a target voice.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/speech-to-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceId: stsTargetVoiceId,
          audioBase64: stsSourceBase64,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'ElevenLabs Speech-to-Speech');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Voice changer failed.');
      }
      setStsResultUrl(data.audioDataUrl);
      saveAudioAsset(`Voice Changer: ${stsSourceName || 'Converted Voice'}`, data.audioDataUrl, 'voice', 'mp3', [
        'sts',
        'voice-changer',
      ]);
      setStatusNotice('Speech-to-speech voice conversion complete.');
    } catch (err: any) {
      setStatusError(err?.message || 'Speech-to-speech failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSFX = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!sfxPrompt.trim()) {
      setStatusError('Enter a sound effect description.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: sfxPrompt.trim(),
          durationSeconds: sfxDuration,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'ElevenLabs Sound Effects');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'SFX generation failed.');
      }
      setSfxResultUrl(data.audioDataUrl);
      saveAudioAsset(`SFX: ${sfxPrompt.slice(0, 28)}`, data.audioDataUrl, 'voice', 'mp3', ['sfx']);
      setStatusNotice('Sound effect generated and saved to Shared Media Library.');
    } catch (err: any) {
      setStatusError(err?.message || 'SFX generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateMusic = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!musicPrompt.trim()) {
      setStatusError('Enter a music prompt.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/ai/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          mood: musicMood,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'AI Music (Lyria)');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'AI music generation failed.');
      }
      setMusicResultUrl(data.audioDataUrl);
      setMusicLyrics(data.lyrics || '');
      saveAudioAsset(`Music: ${musicMood}`, data.audioDataUrl, 'ai', 'mp3', ['music', 'lyria']);
      setStatusNotice('Custom AI music track generated via Lyria!');
    } catch (err: any) {
      setStatusError(err?.message || 'AI music generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSpeechToText = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!sttAudioBase64) {
      setStatusError('Please upload an audio or video file first.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/speech-to-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: sttAudioBase64,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'ElevenLabs Scribe STT');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Transcription failed.');
      }
      setSttTranscript(data.text || '');
      setSttLangCode(data.languageCode || '');
      setStatusNotice('Transcript extracted cleanly via ElevenLabs Scribe.');
    } catch (err: any) {
      setStatusError(err?.message || 'Speech-to-text failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartDubbing = async () => {
    setStatusError('');
    setStatusNotice('');
    if (!dubMediaBase64) {
      setStatusError('Please upload an audio or video file to dub.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/dubbing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaBase64: dubMediaBase64,
          sourceLang: dubSourceLang,
          targetLang: dubTargetLang,
          name: `Vizora Dub (${dubTargetLang.toUpperCase()})`,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'ElevenLabs AI Dubbing');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Dubbing job submission failed.');
      }
      setDubbingJobId(data.dubbingId || '');
      setDubbingJobStatus('dubbing');
      setDubbingAudioUrl('');
      setStatusNotice(`Dubbing job started (ID: ${data.dubbingId}). Click "Poll Dubbing Status" in a few seconds.`);
    } catch (err: any) {
      setStatusError(err?.message || 'AI Dubbing failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePollDubbing = async () => {
    if (!dubbingJobId) return;
    setBusy(true);
    setStatusError('');
    try {
      const resp = await fetch(
        `/api/elevenlabs/dubbing/${encodeURIComponent(dubbingJobId)}?targetLang=${encodeURIComponent(dubTargetLang)}`
      );
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Failed to poll dubbing job.');
      }
      setDubbingJobStatus(data.status || 'unknown');
      if (data.audioDataUrl) {
        setDubbingAudioUrl(data.audioDataUrl);
        saveAudioAsset(`Dubbed (${dubTargetLang.toUpperCase()}): ${dubFileName || 'Track'}`, data.audioDataUrl, 'voice', 'mp3', [
          'dubbing',
          dubTargetLang,
        ]);
        setStatusNotice('Dubbed audio is ready!');
      } else {
        setStatusNotice(`Current dubbing status: ${data.status}. Poll again in a moment.`);
      }
    } catch (err: any) {
      setStatusError(err?.message || 'Status check failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateDialogue = async () => {
    setStatusError('');
    setStatusNotice('');
    const validTurns = dialogueTurns.filter((t) => t.voiceId && t.text.trim());
    if (validTurns.length === 0) {
      setStatusError('Select an ElevenLabs voice and enter text for at least one speaker line.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/elevenlabs/dialogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          turns: validTurns,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          clientBalance: user.aiCreditsBalance,
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'Multi-Speaker Dialogue');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Dialogue generation failed.');
      }
      setDialogueCombinedUrl(data.combinedAudioDataUrl || '');
      setDialogueSegments(data.segments || []);
      if (data.combinedAudioDataUrl) {
        saveAudioAsset(`Multi-Speaker Dialogue (${validTurns.length} lines)`, data.combinedAudioDataUrl, 'voice', 'mp3', [
          'dialogue',
        ]);
      }
      setStatusNotice('Multi-speaker dialogue audio synthesized!');
    } catch (err: any) {
      setStatusError(err?.message || 'Dialogue generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const filteredLibraryVoices = useMemo(() => {
    return elVoices.filter((v) => {
      const q = libSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        JSON.stringify(v.labels || {}).toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (libCategory === 'All Voices') return true;
      if (libCategory === 'Cloned Voices') return v.category === 'cloned';
      const labelStr = `${v.name} ${v.description || ''} ${JSON.stringify(v.labels || {})}`.toLowerCase();
      if (libCategory === 'Hindi Narrative') return labelStr.includes('hindi') || labelStr.includes('indian') || labelStr.includes('narration');
      if (libCategory === 'English Studio') return labelStr.includes('english') || labelStr.includes('american') || labelStr.includes('british');
      if (libCategory === 'Commercial & Ad') return labelStr.includes('commercial') || labelStr.includes('promo') || labelStr.includes('energetic');
      if (libCategory === 'Podcast & Documentary') return labelStr.includes('documentary') || labelStr.includes('conversational') || labelStr.includes('calm');
      if (libCategory === 'Reels & Youth') return labelStr.includes('young') || labelStr.includes('upbeat') || labelStr.includes('social');
      return true;
    });
  }, [elVoices, libCategory, libSearch]);

  const charCount = elSubscription?.character_count ?? 0;
  const charLimit = elSubscription?.character_limit ?? 0;
  const pvcAllowed = Boolean(
    elSubscription?.can_use_professional_voice_cloning ||
      String(elSubscription?.tier || '').toLowerCase().includes('creator') ||
      String(elSubscription?.tier || '').toLowerCase().includes('pro') ||
      String(elSubscription?.tier || '').toLowerCase().includes('scale')
  );

  const TABS: Array<{ id: VoiceTab; label: string; icon: React.ReactNode }> = [
    { id: 'tts', label: 'Text-to-Speech', icon: <Volume2 className="w-4 h-4" /> },
    { id: 'library', label: 'Voice Library', icon: <Users className="w-4 h-4" /> },
    { id: 'clone', label: 'Voice Cloning', icon: <Mic className="w-4 h-4" /> },
    { id: 'design', label: 'Voice Design', icon: <Wand2 className="w-4 h-4" /> },
    { id: 'sts', label: 'Voice Changer', icon: <AudioWaveform className="w-4 h-4" /> },
    { id: 'sfx', label: 'Sound Effects', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'music', label: 'AI Music (Lyria)', icon: <Music className="w-4 h-4" /> },
    { id: 'stt', label: 'Speech-to-Text', icon: <Copy className="w-4 h-4" /> },
    { id: 'dubbing', label: 'AI Dubbing', icon: <Languages className="w-4 h-4" /> },
    { id: 'dialogue', label: 'Dialogue', icon: <Users className="w-4 h-4" /> },
    { id: 'history', label: 'History', icon: <History className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      {/* Studio Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
              <AudioWaveform className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-extrabold text-slate-900">AI Voice & Audio Studio</h1>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700">
                  ElevenLabs + Lyria Engine
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Ultra-realistic TTS, Voice Cloning, Voice Changer, SFX, Music & Dubbing — synced with Video Studio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {elLoading ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking ElevenLabs...
              </span>
            ) : elConnected ? (
              <div className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  ElevenLabs Connected ({elSubscription?.tier || 'Active'}) •{' '}
                  {charCount.toLocaleString()}/{charLimit.toLocaleString()} chars
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                <AlertCircle className="w-4 h-4" />
                <span>
                  {elConfigured ? 'ElevenLabs API Error' : 'ELEVENLABS_API_KEY not set — Gemini TTS available'}
                </span>
              </div>
            )}

            <button
              onClick={() => void loadElevenLabs()}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
              title="Refresh ElevenLabs status and voice library"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <div className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-blue-700">
              {user.aiCreditsBalance} AI Credits
            </div>
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="max-w-7xl mx-auto mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTab(t.id);
                setStatusError('');
                setStatusNotice('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                activeTab === t.id
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        {!elLoading && !elConnected && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <p className="font-bold">
                  {elConfigured
                    ? 'ElevenLabs API returned an error'
                    : 'ELEVENLABS_API_KEY is not configured in server Secrets'}
                </p>
                <p className="mt-0.5 text-amber-800">
                  {elStatusError ||
                    'Add ELEVENLABS_API_KEY in AI Studio Secrets to unlock ElevenLabs Multilingual v2, Voice Cloning, Voice Changer, SFX, Scribe STT, and AI Dubbing. You can still generate voices using Gemini Flash Lite TTS or music using Lyria if GEMINI_API_KEY is configured.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {statusError && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{statusError}</span>
          </div>
        )}

        {statusNotice && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* TAB 1: TEXT-TO-SPEECH */}
        {activeTab === 'tts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">Neural Text-to-Speech Studio</h2>
                  <p className="text-xs text-slate-500">
                    Produce broadcast-quality Hindi, English & Hinglish narration
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    onClick={() => setTtsEngine('elevenlabs')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      ttsEngine === 'elevenlabs' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    ElevenLabs Multilingual v2 ({getCost('elevenlabs_tts', 3)} cr)
                  </button>
                  <button
                    onClick={() => setTtsEngine('gemini')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      ttsEngine === 'gemini' ? 'bg-white text-purple-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Gemini Studio TTS ({getCost('ai_voice_gen', 2)} cr)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Language Mode</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['English', 'Hindi', 'Hinglish'] as const).map((lang) => (
                      <button
                        key={lang}
                        onClick={() => setTtsLanguage(lang)}
                        className={`py-2 rounded-xl text-xs font-bold border ${
                          ttsLanguage === lang
                            ? 'bg-blue-50 border-blue-500 text-blue-700'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {ttsEngine === 'elevenlabs' ? 'ElevenLabs Voice' : 'Gemini Studio Voice'}
                  </label>
                  {ttsEngine === 'elevenlabs' ? (
                    <div className="flex gap-2">
                      <select
                        value={selectedVoiceId}
                        onChange={(e) => setSelectedVoiceId(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                      >
                        {elVoices.length === 0 ? (
                          <option value="">No ElevenLabs voices loaded</option>
                        ) : (
                          elVoices.map((v) => (
                            <option key={v.voice_id} value={v.voice_id}>
                              {v.name} ({v.category})
                            </option>
                          ))
                        )}
                      </select>
                      {elVoices.find((v) => v.voice_id === selectedVoiceId)?.preview_url && (
                        <button
                          onClick={() =>
                            togglePreviewAudio(elVoices.find((v) => v.voice_id === selectedVoiceId)?.preview_url)
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold"
                          title="Audition selected voice"
                        >
                          {previewPlayingUrl ===
                          elVoices.find((v) => v.voice_id === selectedVoiceId)?.preview_url ? (
                            <Pause className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Play className="w-4 h-4 text-slate-700" />
                          )}
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      value={geminiVoice}
                      onChange={(e) => setGeminiVoice(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                    >
                      {GEMINI_VOICES.map((gv) => (
                        <option key={gv.id} value={gv.id}>
                          {gv.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">Voiceover Script</label>
                  <span className="text-[11px] text-slate-400">{ttsText.length} characters</span>
                </div>
                <textarea
                  rows={5}
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  placeholder="Write your ad script, reel narration, or Hindi/English voiceover..."
                  className="w-full rounded-2xl border border-slate-200 p-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Pronunciation Hints */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Pronunciation Dictionary Hints</span>
                  <button
                    onClick={() => setPronunciationHints((p) => [...p, { word: '', alias: '' }])}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Word
                  </button>
                </div>
                <div className="space-y-2">
                  {pronunciationHints.map((hint, i) => (
                    <div key={i} className="grid grid-cols-11 gap-2 items-center">
                      <input
                        value={hint.word}
                        onChange={(e) =>
                          setPronunciationHints((prev) =>
                            prev.map((row, idx) => (idx === i ? { ...row, word: e.target.value } : row))
                          )
                        }
                        placeholder="Word (e.g. Vizora)"
                        className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <span className="col-span-1 text-center text-xs text-slate-400">→</span>
                      <input
                        value={hint.alias}
                        onChange={(e) =>
                          setPronunciationHints((prev) =>
                            prev.map((row, idx) => (idx === i ? { ...row, alias: e.target.value } : row))
                          )
                        }
                        placeholder="Phonetic (e.g. Vih-zora)"
                        className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <button
                        onClick={() => setPronunciationHints((prev) => prev.filter((_, idx) => idx !== i))}
                        className="col-span-1 text-slate-400 hover:text-red-500 flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={() => void handleGenerateTTS()}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold shadow-lg shadow-blue-500/20 hover:opacity-95 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Generate Voiceover ({ttsEngine === 'elevenlabs' ? getCost('elevenlabs_tts', 3) : getCost('ai_voice_gen', 2)} Credits)
                </button>
              </div>

              {ttsAudioUrl && (
                <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-blue-900">Synthesized Voiceover Ready</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          downloadDataUrl(
                            ttsAudioUrl,
                            `vizora-voiceover.${ttsEngine === 'elevenlabs' ? 'mp3' : 'wav'}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </button>
                      <button
                        onClick={() => sendAudioToVideoStudio('AI Voiceover Track', ttsAudioUrl, 'voiceover')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                      >
                        <Film className="w-3.5 h-3.5" /> Send Audio → Video Studio
                      </button>
                    </div>
                  </div>
                  <audio controls src={ttsAudioUrl} className="w-full" />
                </div>
              )}
            </div>

            {/* Right Controls Column */}
            <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 h-fit">
              <h3 className="text-sm font-extrabold text-slate-900">Voice Delivery Controls</h3>

              {ttsEngine === 'elevenlabs' ? (
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Stability</span>
                      <span className="text-blue-600">{Math.round(stability * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={stability}
                      onChange={(e) => setStability(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Lower = more expressive emotion; Higher = consistent pacing
                    </p>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Similarity Boost</span>
                      <span className="text-blue-600">{Math.round(similarityBoost * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={similarityBoost}
                      onChange={(e) => setSimilarityBoost(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Style Exaggeration</span>
                      <span className="text-purple-600">{Math.round(voiceStyle * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={voiceStyle}
                      onChange={(e) => setVoiceStyle(Number(e.target.value))}
                      className="w-full accent-purple-600"
                    />
                  </div>

                  <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <span className="text-xs font-bold text-slate-700">Speaker Clarity Boost</span>
                    <input
                      type="checkbox"
                      checked={speakerBoost}
                      onChange={(e) => setSpeakerBoost(e.target.checked)}
                      className="w-4 h-4 accent-blue-600"
                    />
                  </label>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Delivery Style / Emotion Cue
                  </label>
                  <input
                    value={geminiStyle}
                    onChange={(e) => setGeminiStyle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    placeholder="e.g. Energetic promo announcer"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
                <p className="font-bold text-slate-700">Workflow Tip</p>
                <p>
                  Every generated voiceover is automatically stored in your Shared Media Library so you can drop it
                  straight onto the Video Studio Voiceover track.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: VOICE LIBRARY */}
        {activeTab === 'library' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">ElevenLabs Curated Voice Library</h2>
                <p className="text-xs text-slate-500">
                  Preview and load voices from your ElevenLabs account ({elVoices.length} available)
                </p>
              </div>
              <input
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder="Search voice name, accent, gender..."
                className="w-full md:w-72 px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {VOICE_LIBRARY_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setLibCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    libCategory === cat
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {filteredLibraryVoices.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                {elVoices.length === 0
                  ? 'No ElevenLabs voices loaded. Configure ELEVENLABS_API_KEY in Secrets to browse live voices.'
                  : 'No voices matched your filter criteria.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredLibraryVoices.map((voice) => (
                  <div
                    key={voice.voice_id}
                    className="rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-blue-300 transition"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900">{voice.name}</h3>
                          <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 mt-1">
                            {voice.category}
                          </span>
                        </div>
                        {voice.preview_url && (
                          <button
                            onClick={() => togglePreviewAudio(voice.preview_url)}
                            className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center hover:bg-blue-100"
                          >
                            {previewPlayingUrl === voice.preview_url ? (
                              <Pause className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </div>
                      {voice.description && (
                        <p className="text-xs text-slate-500 mt-2 line-clamp-2">{voice.description}</p>
                      )}
                      {voice.labels && Object.keys(voice.labels).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {Object.entries(voice.labels)
                            .slice(0, 4)
                            .map(([k, val]) => (
                              <span key={k} className="text-[10px] px-2 py-0.5 rounded-md bg-purple-50 text-purple-700">
                                {k}: {val}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => {
                        setSelectedVoiceId(voice.voice_id);
                        setTtsEngine('elevenlabs');
                        setActiveTab('tts');
                      }}
                      className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-blue-600 transition"
                    >
                      Use in TTS Studio
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: VOICE CLONING */}
        {activeTab === 'clone' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Instant Voice Cloning (IVC)</h2>
                <p className="text-xs text-slate-500">
                  Upload 30s–2min of clean single-speaker audio with explicit consent ({getCost('elevenlabs_clone', 5)} Credits)
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    ElevenLabs Account Tier: {elSubscription?.tier || 'Not Connected'} •{' '}
                    {pvcAllowed ? 'Professional Voice Cloning Eligible' : 'Instant Voice Cloning Mode (PVC requires Creator+ plan)'}
                  </p>
                  <p className="text-blue-700 mt-0.5">
                    Voice ownership and written consent declarations are logged per account. You can permanently delete any
                    cloned voice you created at any time.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cloned Voice Name</label>
                  <input
                    value={cloneName}
                    onChange={(e) => setCloneName(e.target.value)}
                    placeholder="e.g. Raman Brand Narrator"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Primary Language</label>
                  <input
                    value={cloneLanguage}
                    onChange={(e) => setCloneLanguage(e.target.value)}
                    placeholder="English / Hindi"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Voice Description (Optional)</label>
                <input
                  value={cloneDescription}
                  onChange={(e) => setCloneDescription(e.target.value)}
                  placeholder="Tone, pacing, and ideal campaign usage"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Clean Voice Recording (.mp3 / .wav / .m4a)
                </label>
                <label className="flex items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-blue-50/40 cursor-pointer text-xs font-bold text-slate-600">
                  <Upload className="w-4 h-4 text-blue-600" />
                  <span>{cloneFileName || 'Click to upload voice sample audio'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setCloneFileName(f.name);
                      setCloneAudioBase64(await fileToDataUrl(f));
                    }}
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cloneConsentChecked}
                    onChange={(e) => setCloneConsentChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-blue-600"
                  />
                  <span className="text-xs font-bold text-slate-800">
                    I solemnly confirm I own this voice or have explicit documented permission from the speaker to clone it.
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={cloneConsentStatement}
                  onChange={(e) => setCloneConsentStatement(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
                  placeholder="Consent declaration statement..."
                />
              </div>

              <button
                onClick={() => void handleCloneVoice()}
                disabled={busy}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
                Clone Voice ({getCost('elevenlabs_clone', 5)} Credits)
              </button>
            </div>

            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4 h-fit">
              <h3 className="text-sm font-extrabold text-slate-900">Your Cloned Voices ({userClones.length})</h3>
              {userClones.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No custom voices cloned under this account yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {userClones.map((vc) => (
                    <div key={vc.voiceId} className="p-3.5 rounded-2xl border border-slate-200 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{vc.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {vc.language} • ID: {vc.voiceId.slice(0, 10)}...
                          </p>
                        </div>
                        <button
                          onClick={() => void handleDeleteClone(vc.voiceId)}
                          disabled={busy}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                          title="Delete cloned voice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedVoiceId(vc.voiceId);
                          setTtsEngine('elevenlabs');
                          setActiveTab('tts');
                        }}
                        className="w-full py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100"
                      >
                        Speak with This Voice
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: VOICE DESIGN */}
        {activeTab === 'design' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">AI Voice Design (Text-to-Voice Auditions)</h2>
              <p className="text-xs text-slate-500">
                Invent brand-new synthetic voices from a natural description ({getCost('elevenlabs_tts', 3)} Credits)
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Voice Persona Description</label>
                <textarea
                  rows={4}
                  value={designDesc}
                  onChange={(e) => setDesignDesc(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 p-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Audition Sample Script</label>
                <textarea
                  rows={4}
                  value={designSampleText}
                  onChange={(e) => setDesignSampleText(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 p-3 text-xs"
                />
              </div>
            </div>

            <button
              onClick={() => void handleVoiceDesign()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              Generate Voice Previews ({getCost('elevenlabs_tts', 3)} Credits)
            </button>

            {designPreviews.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                {designPreviews.map((pv, i) => (
                  <div key={pv.generatedVoiceId} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-900">Audition #{i + 1}</span>
                      <span className="text-[11px] text-slate-400">{pv.durationSecs.toFixed(1)}s</span>
                    </div>
                    <audio controls src={pv.audioDataUrl} className="w-full" />
                    <div className="flex gap-2">
                      <button
                        onClick={() => downloadDataUrl(pv.audioDataUrl, `designed-voice-${i + 1}.mp3`)}
                        className="flex-1 py-1.5 rounded-xl border border-slate-200 text-xs font-bold hover:bg-slate-50"
                      >
                        Download
                      </button>
                      <button
                        onClick={() => sendAudioToVideoStudio(`Designed Voice #${i + 1}`, pv.audioDataUrl, 'voiceover')}
                        className="flex-1 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                      >
                        Send to Video
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: VOICE CHANGER (STS) */}
        {activeTab === 'sts' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 max-w-4xl">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Voice Changer (Speech-to-Speech)</h2>
              <p className="text-xs text-slate-500">
                Preserve your emotion, timing, and delivery while transforming into another ElevenLabs voice ({getCost('elevenlabs_tts', 3)} Credits)
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">1. Source Speech Audio</label>
                <label className="flex items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 cursor-pointer text-xs font-bold text-slate-600">
                  <Upload className="w-4 h-4 text-blue-600" />
                  <span>{stsSourceName || 'Upload source speech audio'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setStsSourceName(f.name);
                      setStsSourceBase64(await fileToDataUrl(f));
                    }}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">2. Target Voice Identity</label>
                <select
                  value={stsTargetVoiceId}
                  onChange={(e) => setStsTargetVoiceId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {elVoices.length === 0 ? (
                    <option value="">No ElevenLabs voices loaded</option>
                  ) : (
                    elVoices.map((v) => (
                      <option key={v.voice_id} value={v.voice_id}>
                        {v.name} ({v.category})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <button
              onClick={() => void handleVoiceChangerSTS()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <AudioWaveform className="w-4 h-4" />}
              Transform Voice ({getCost('elevenlabs_tts', 3)} Credits)
            </button>

            {stsResultUrl && (
              <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-blue-900">Transformed Speech Ready</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => downloadDataUrl(stsResultUrl, 'vizora-voice-changer.mp3')}
                      className="px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-xs font-bold"
                    >
                      Download MP3
                    </button>
                    <button
                      onClick={() => sendAudioToVideoStudio('Transformed Speech Track', stsResultUrl, 'voiceover')}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                    >
                      Send Audio → Video Studio
                    </button>
                  </div>
                </div>
                <audio controls src={stsResultUrl} className="w-full" />
              </div>
            )}
          </div>
        )}

        {/* TAB 6: SOUND EFFECTS (SFX) */}
        {activeTab === 'sfx' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 max-w-4xl">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">AI Sound Effects Studio (ElevenLabs SFX)</h2>
              <p className="text-xs text-slate-500">
                Generate custom foley, whooshes, risers, impacts, and room ambience ({getCost('elevenlabs_sfx', 2)} Credits)
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {SFX_PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => {
                    setSfxPrompt(p.prompt);
                    setSfxDuration(p.duration);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-xs font-bold text-slate-700 transition"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Sound Effect Prompt</label>
                <input
                  value={sfxPrompt}
                  onChange={(e) => setSfxPrompt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                  placeholder="Describe the sound effect in detail..."
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Duration ({sfxDuration}s)</label>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={sfxDuration}
                  onChange={(e) => setSfxDuration(Number(e.target.value))}
                  className="w-full mt-2 accent-blue-600"
                />
              </div>
            </div>

            <button
              onClick={() => void handleGenerateSFX()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Generate Sound Effect ({getCost('elevenlabs_sfx', 2)} Credits)
            </button>

            {sfxResultUrl && (
              <div className="rounded-2xl bg-purple-50 border border-purple-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-purple-900">SFX Ready</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => downloadDataUrl(sfxResultUrl, 'vizora-sfx.mp3')}
                      className="px-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold"
                    >
                      Download MP3
                    </button>
                    <button
                      onClick={() => sendAudioToVideoStudio(`SFX: ${sfxPrompt.slice(0, 24)}`, sfxResultUrl, 'sfx')}
                      className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold"
                    >
                      Send SFX → Video Studio
                    </button>
                  </div>
                </div>
                <audio controls src={sfxResultUrl} className="w-full" />
              </div>
            )}
          </div>
        )}

        {/* TAB 7: AI MUSIC (LYRIA) */}
        {activeTab === 'music' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 max-w-4xl">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">AI Music & BGM Generator (Lyria)</h2>
              <p className="text-xs text-slate-500">
                Compose original 30-second commercial soundtracks for Reels, Ads & YouTube ({getCost('ai_music_gen', 4)} Credits)
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {MUSIC_MOODS.map((m) => (
                <button
                  key={m}
                  onClick={() => setMusicMood(m)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    musicMood === m ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Musical Style & Instruments</label>
              <textarea
                rows={3}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 p-3.5 text-sm"
              />
            </div>

            <button
              onClick={() => void handleGenerateMusic()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
              Compose Music Track ({getCost('ai_music_gen', 4)} Credits)
            </button>

            {musicResultUrl && (
              <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-blue-900">AI Music Track Ready</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => downloadDataUrl(musicResultUrl, 'vizora-bgm-track.mp3')}
                      className="px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-xs font-bold"
                    >
                      Download
                    </button>
                    <button
                      onClick={() => sendAudioToVideoStudio(`BGM: ${musicMood}`, musicResultUrl, 'music')}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                    >
                      Send BGM → Video Studio
                    </button>
                  </div>
                </div>
                <audio controls src={musicResultUrl} className="w-full" />
                {musicLyrics && (
                  <pre className="text-xs bg-white p-3 rounded-xl border border-blue-100 whitespace-pre-wrap text-slate-600">
                    {musicLyrics}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 8: SPEECH-TO-TEXT (SCRIBE) */}
        {activeTab === 'stt' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 max-w-4xl">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Speech-to-Text Transcription (ElevenLabs Scribe)</h2>
              <p className="text-xs text-slate-500">
                High-accuracy multilingual speech transcription ({getCost('ai_transcribe', 2)} Credits)
              </p>
            </div>

            <label className="flex items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 cursor-pointer text-xs font-bold text-slate-600">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>{sttFileName || 'Upload audio or speech recording to transcribe'}</span>
              <input
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setSttFileName(f.name);
                  setSttAudioBase64(await fileToDataUrl(f));
                }}
              />
            </label>

            <button
              onClick={() => void handleSpeechToText()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              Transcribe Audio ({getCost('ai_transcribe', 2)} Credits)
            </button>

            {sttTranscript && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Transcript {sttLangCode ? `(${sttLangCode.toUpperCase()})` : ''}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(sttTranscript);
                        setStatusNotice('Transcript copied to clipboard.');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold hover:bg-slate-50"
                    >
                      Copy Text
                    </button>
                    <button
                      onClick={() => {
                        const blob = new Blob([sttTranscript], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        downloadDataUrl(url, 'vizora-transcript.txt');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                    >
                      Download .TXT
                    </button>
                  </div>
                </div>
                <textarea
                  rows={7}
                  value={sttTranscript}
                  onChange={(e) => setSttTranscript(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 p-3.5 text-sm bg-slate-50"
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 9: AI VIDEO DUBBING */}
        {activeTab === 'dubbing' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 max-w-4xl">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">AI Video & Audio Dubbing</h2>
              <p className="text-xs text-slate-500">
                Translate and re-voice your video/audio into Hindi, English, Spanish, Tamil, or more while keeping tone ({getCost('elevenlabs_dubbing', 6)} Credits)
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Source Language</label>
                <select
                  value={dubSourceLang}
                  onChange={(e) => setDubSourceLang(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="auto">Auto Detect</option>
                  {DUBBING_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Target Dub Language</label>
                <select
                  value={dubTargetLang}
                  onChange={(e) => setDubTargetLang(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {DUBBING_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 cursor-pointer text-xs font-bold text-slate-600">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>{dubFileName || 'Upload audio or MP4 video to dub'}</span>
              <input
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setDubFileName(f.name);
                  setDubMediaBase64(await fileToDataUrl(f));
                }}
              />
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => void handleStartDubbing()}
                disabled={busy}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
                Start AI Dubbing ({getCost('elevenlabs_dubbing', 6)} Credits)
              </button>

              {dubbingJobId && (
                <button
                  onClick={() => void handlePollDubbing()}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-900 text-white text-sm font-bold disabled:opacity-50"
                >
                  <RefreshCw className="w-4 h-4" /> Poll Dubbing Status ({dubbingJobStatus})
                </button>
              )}
            </div>

            {dubbingAudioUrl && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-emerald-900">
                    Dubbed Track Ready ({dubTargetLang.toUpperCase()})
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => downloadDataUrl(dubbingAudioUrl, `vizora-dub-${dubTargetLang}.mp3`)}
                      className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs font-bold"
                    >
                      Download MP3
                    </button>
                    <button
                      onClick={() =>
                        sendAudioToVideoStudio(`Dubbed (${dubTargetLang.toUpperCase()})`, dubbingAudioUrl, 'voiceover')
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      Send Audio → Video Studio
                    </button>
                  </div>
                </div>
                <audio controls src={dubbingAudioUrl} className="w-full" />
              </div>
            )}
          </div>
        )}

        {/* TAB 10: MULTI-SPEAKER DIALOGUE */}
        {activeTab === 'dialogue' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5 max-w-4xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Multi-Speaker Podcast & Ad Dialogue</h2>
                <p className="text-xs text-slate-500">
                  Assign different ElevenLabs voices to each character line and render a combined MP3 ({getCost('elevenlabs_tts', 3)} Credits)
                </p>
              </div>
              <button
                onClick={() =>
                  setDialogueTurns((prev) => [
                    ...prev,
                    { speaker: `Speaker ${prev.length + 1}`, voiceId: elVoices[0]?.voice_id || '', text: '' },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Add Line
              </button>
            </div>

            <div className="space-y-3">
              {dialogueTurns.map((turn, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <input
                      value={turn.speaker}
                      onChange={(e) =>
                        setDialogueTurns((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, speaker: e.target.value } : row))
                        )
                      }
                      placeholder="Speaker name"
                      className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                    />
                    <select
                      value={turn.voiceId}
                      onChange={(e) =>
                        setDialogueTurns((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, voiceId: e.target.value } : row))
                        )
                      }
                      className="sm:col-span-7 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                    >
                      {elVoices.length === 0 ? (
                        <option value="">No ElevenLabs voices loaded</option>
                      ) : (
                        elVoices.map((v) => (
                          <option key={v.voice_id} value={v.voice_id}>
                            {v.name}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      onClick={() => setDialogueTurns((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 flex justify-center text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={turn.text}
                    onChange={(e) =>
                      setDialogueTurns((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, text: e.target.value } : row))
                      )
                    }
                    placeholder="Enter dialogue line..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
                  />
                </div>
              ))}
            </div>

            <button
              onClick={() => void handleGenerateDialogue()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
              Synthesize Full Conversation ({getCost('elevenlabs_tts', 3)} Credits)
            </button>

            {dialogueCombinedUrl && (
              <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-blue-900">Combined Dialogue Master Track</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => downloadDataUrl(dialogueCombinedUrl, 'vizora-dialogue-master.mp3')}
                      className="px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-xs font-bold"
                    >
                      Download Master MP3
                    </button>
                    <button
                      onClick={() => sendAudioToVideoStudio('Multi-Speaker Dialogue', dialogueCombinedUrl, 'voiceover')}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                    >
                      Send Audio → Video Studio
                    </button>
                  </div>
                </div>
                <audio controls src={dialogueCombinedUrl} className="w-full" />

                {dialogueSegments.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                    {dialogueSegments.map((seg, i) => (
                      <div key={i} className="bg-white rounded-xl p-2.5 border border-blue-100 space-y-1">
                        <p className="text-[11px] font-bold text-slate-800">
                          {seg.speaker}: <span className="font-normal text-slate-500">{seg.text}</span>
                        </p>
                        <audio controls src={seg.audioDataUrl} className="w-full h-8" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 11: AUDIO HISTORY */}
        {activeTab === 'history' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-6">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Generated Voice, SFX & Music History</h2>
              <p className="text-xs text-slate-500">
                Replay, download, or route any previous audio asset directly into your Video Studio timeline
              </p>
            </div>

            {audioLibraryItems.length === 0 && audioHistory.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-10">
                No audio generations yet. Create your first voiceover, SFX, or Lyria track above!
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {audioLibraryItems.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-slate-900">{item.title}</p>
                        <p className="text-[11px] text-slate-400">
                          {item.sourceStudio.toUpperCase()} • {item.fileFormat.toUpperCase()} •{' '}
                          {new Date(item.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        onClick={() => store.deleteMediaItem(item.id)}
                        className="text-slate-400 hover:text-red-500"
                        title="Remove from Shared Media Library"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <audio controls src={item.url} className="w-full" />
                    <div className="flex gap-2">
                      <button
                        onClick={() => downloadDataUrl(item.url, `${item.title.replace(/\s+/g, '-')}.${item.fileFormat || 'mp3'}`)}
                        className="flex-1 py-1.5 rounded-xl border border-slate-200 text-xs font-bold hover:bg-slate-50"
                      >
                        Download
                      </button>
                      <button
                        onClick={() => sendAudioToVideoStudio(item.title, item.url, 'voiceover')}
                        className="flex-1 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                      >
                        Send to Video Studio
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
