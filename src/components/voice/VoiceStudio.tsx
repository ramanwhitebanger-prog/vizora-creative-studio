import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  CheckCircle2,
  Copy,
  Download,
  Film,
  History,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
} from 'lucide-react';
import {
  generateRequestId,
  getAdminAuthToken,
  getRequestAuthHeaders,
  useVizoraStore,
} from '../../lib/store';

interface VoiceStudioProps {
  onNavigate?: (tab: string) => void;
}

type VoiceTab = 'tts' | 'dialogue' | 'music' | 'stt' | 'history';

const GEMINI_VOICES = [
  { id: 'Kore', label: 'Kore — Studio Female (Clear & Warm)' },
  { id: 'Aoede', label: 'Aoede — Narrative Female (Expressive)' },
  { id: 'Charon', label: 'Charon — Deep Male (Documentary)' },
  { id: 'Fenrir', label: 'Fenrir — Energetic Male (Commercial)' },
  { id: 'Puck', label: 'Puck — Youthful & Upbeat (Reels)' },
];

const MUSIC_MOODS = ['Cinematic', 'Upbeat Commercial', 'Lo-Fi', 'Festive Indian', 'Corporate Tech'];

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
  const isAdminSession = Boolean(getAdminAuthToken()) || user.role === 'admin';
  const [activeTab, setActiveTab] = useState<VoiceTab>('tts');

  const [previewPlayingUrl, setPreviewPlayingUrl] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // 1. Single Voiceover (Gemini TTS)
  const [ttsLanguage, setTtsLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('English');
  const [ttsText, setTtsText] = useState(
    'Welcome to Vizora Creative Studio! Transform your ideas into studio-grade videos, voiceovers, and posters in minutes.'
  );
  const [geminiVoice, setGeminiVoice] = useState('Kore');
  const [geminiStyle, setGeminiStyle] = useState('Confident, studio-grade narrator');
  const [pronunciationHints, setPronunciationHints] = useState<Array<{ word: string; alias: string }>>([
    { word: 'Vizora', alias: 'Vih-zora' },
  ]);
  const [ttsAudioUrl, setTtsAudioUrl] = useState('');

  // 2. Multi-Speaker Dialogue (Gemini Multi-Speaker TTS)
  const [dialogueLanguage, setDialogueLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('English');
  const [dialogueTurns, setDialogueTurns] = useState<Array<{ speaker: string; voice: string; text: string }>>([
    { speaker: 'Host', voice: 'Kore', text: 'Welcome back! Today we are exploring the new Vizora Creative Studio.' },
    { speaker: 'Guest', voice: 'Fenrir', text: 'Every AI voiceover and soundtrack drops straight onto the video timeline!' },
  ]);
  const [dialogueCombinedUrl, setDialogueCombinedUrl] = useState('');

  // 3. AI Music & BGM (Lyria)
  const [musicPrompt, setMusicPrompt] = useState(
    'Modern upbeat commercial synth groove with warm bass and crisp claps for a product showcase reel'
  );
  const [musicMood, setMusicMood] = useState('Upbeat Commercial');
  const [musicResultUrl, setMusicResultUrl] = useState('');
  const [musicLyrics, setMusicLyrics] = useState('');

  // 4. Speech-to-Text (Gemini ASR)
  const [sttAudioBase64, setSttAudioBase64] = useState('');
  const [sttMimeType, setSttMimeType] = useState('audio/mp3');
  const [sttFileName, setSttFileName] = useState('');
  const [sttLang, setSttLang] = useState<'English' | 'Hindi' | 'Hinglish'>('Hinglish');
  const [sttTranscript, setSttTranscript] = useState('');
  const [sttSrt, setSttSrt] = useState('');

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

  const sendAudioToVideoStudio = (title: string, url: string, kind: 'voiceover' | 'music' = 'voiceover') => {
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

  const saveAudioAsset = (title: string, audioUrl: string, format = 'wav', tags: string[] = ['voice']) => {
    store.addMediaItem({
      title,
      mediaType: 'audio',
      sourceStudio: 'voice',
      fileFormat: format,
      url: audioUrl,
      sizeMB: 0.8,
      tags,
    });
  };

  const syncCreditsAndHistory = (data: any, fallbackToolName: string) => {
    if (typeof data.creditsBalance === 'number') {
      store.syncCreditsFromServer(
        data.creditsBalance,
        data.refunded ? 'refund' : 'deduction',
        fallbackToolName,
        data.refunded ? 0 : -(data.creditsUsed || 0),
        data.refunded ? data.error : `Completed ${fallbackToolName}`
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
      const headers = await getRequestAuthHeaders(true);
      const resp = await fetch('/api/ai/tts', {
        method: 'POST',
        headers,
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
          requestId: generateRequestId(),
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'AI Text-to-Speech');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Gemini TTS failed.');
      }
      setTtsAudioUrl(data.audioDataUrl);
      saveAudioAsset(`Voiceover (${geminiVoice})`, data.audioDataUrl, 'wav', ['gemini-tts', ttsLanguage.toLowerCase()]);
      setStatusNotice('Studio voiceover generated via Gemini Speech and saved to Shared Media Library.');
    } catch (err: any) {
      setStatusError(err?.message || 'Speech generation error.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateDialogue = async () => {
    setStatusError('');
    setStatusNotice('');
    const validTurns = dialogueTurns.filter((t) => t.speaker.trim() && t.text.trim());
    if (validTurns.length === 0) {
      setStatusError('Add at least one speaker line with text.');
      return;
    }

    setBusy(true);
    try {
      const headers = await getRequestAuthHeaders(true);
      const resp = await fetch('/api/ai/dialogue', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          turns: validTurns,
          language: dialogueLanguage,
          toolId: 'ai_dialogue_gen',
          toolName: 'AI Multi-Speaker Dialogue (Gemini)',
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          requestId: generateRequestId(),
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'Multi-Speaker Dialogue');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Dialogue generation failed.');
      }
      setDialogueCombinedUrl(data.audioDataUrl || '');
      if (data.audioDataUrl) {
        saveAudioAsset(`Dialogue (${validTurns.length} lines)`, data.audioDataUrl, 'wav', ['dialogue', 'gemini']);
      }
      setStatusNotice('Multi-speaker dialogue audio synthesized cleanly!');
    } catch (err: any) {
      setStatusError(err?.message || 'Dialogue generation failed.');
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
      const headers = await getRequestAuthHeaders(true);
      const resp = await fetch('/api/ai/music', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          mood: musicMood,
          toolId: 'ai_music_gen',
          toolName: 'AI Music & BGM Generator (Lyria)',
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          requestId: generateRequestId(),
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'AI Music (Lyria)');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'AI music generation failed.');
      }
      setMusicResultUrl(data.audioDataUrl);
      setMusicLyrics(data.lyrics || '');
      saveAudioAsset(`Music: ${musicMood}`, data.audioDataUrl, 'mp3', ['music', 'lyria']);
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
      const headers = await getRequestAuthHeaders(true);
      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioBase64: sttAudioBase64,
          mimeType: sttMimeType,
          language: sttLang,
          toolId: 'ai_transcribe',
          toolName: 'Speech-to-Text Transcription',
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          requestId: generateRequestId(),
        }),
      });
      const data = await resp.json();
      syncCreditsAndHistory(data, 'Gemini Speech-to-Text');
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Transcription failed.');
      }
      setSttTranscript(data.transcript || '');
      setSttSrt(data.srt || '');
      setStatusNotice('Transcript & SRT captions extracted cleanly via Gemini Speech Recognition.');
    } catch (err: any) {
      setStatusError(err?.message || 'Speech-to-text failed.');
    } finally {
      setBusy(false);
    }
  };

  const TABS: Array<{ id: VoiceTab; label: string; icon: React.ReactNode }> = [
    { id: 'tts', label: 'Single Voiceover', icon: <Volume2 className="w-4 h-4" /> },
    { id: 'dialogue', label: 'Multi-Speaker Dialogue', icon: <Users className="w-4 h-4" /> },
    { id: 'music', label: 'AI Music (Lyria)', icon: <Music className="w-4 h-4" /> },
    { id: 'stt', label: 'Speech-to-Text & SRT', icon: <Copy className="w-4 h-4" /> },
    { id: 'history', label: 'Audio Library', icon: <History className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
              <AudioWaveform className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-extrabold text-slate-900">AI Voice & Music Studio</h1>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700">
                  Gemini Speech + Lyria Music
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Single & multi-speaker Hindi/English/Hinglish voiceovers, Lyria BGM, and Speech-to-Text — synced with Video Studio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-blue-700">
              {isAdminSession ? 'Admin Unlimited Credits' : `${user.aiCreditsBalance} AI Credits`}
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTab(t.id);
                setStatusError('');
                setStatusNotice('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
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

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        {statusError && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{statusError}</span>
            </div>
            {user.aiCreditsBalance === 0 && !isAdminSession && (
              <button
                onClick={() => onNavigate?.('pricing')}
                className="px-3 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold shrink-0"
              >
                Upgrade Plan
              </button>
            )}
          </div>
        )}

        {statusNotice && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* TAB 1: SINGLE VOICEOVER */}
        {activeTab === 'tts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Gemini Studio Text-to-Speech</h2>
                <p className="text-xs text-slate-500">
                  Produce broadcast-quality Hindi, English & Hinglish narration
                </p>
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
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Voice Persona</label>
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
                  <span className="text-xs font-bold text-slate-700">Pronunciation Hints</span>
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

              <button
                onClick={() => void handleGenerateTTS()}
                disabled={busy}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold shadow-lg shadow-blue-500/20 hover:opacity-95 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Generate Voiceover ({isAdminSession ? 'Admin Free' : `${getCost('ai_voice_gen', 2)} Credits`})
              </button>

              {ttsAudioUrl && (
                <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-4 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-extrabold text-blue-900">Synthesized Voiceover Ready</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => downloadDataUrl(ttsAudioUrl, `vizora-${geminiVoice.toLowerCase()}.wav`)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download WAV
                      </button>
                      <button
                        onClick={() => sendAudioToVideoStudio(`Voiceover (${geminiVoice})`, ttsAudioUrl, 'voiceover')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                      >
                        <Film className="w-3.5 h-3.5" /> Send to Video Timeline
                      </button>
                    </div>
                  </div>
                  <audio controls src={ttsAudioUrl} className="w-full" />
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4 h-fit">
              <h3 className="text-sm font-extrabold text-slate-900">Delivery Style & Emotion</h3>
              <label className="block text-xs font-bold text-slate-700">Voice Tone Instruction</label>
              <input
                value={geminiStyle}
                onChange={(e) => setGeminiStyle(e.target.value)}
                placeholder="e.g. Energetic YouTube hook narrator"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  'Confident, studio-grade narrator',
                  'High-energy promotional ad voice',
                  'Calm warm storytelling tone',
                  'Crisp tech product explainer',
                ].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => setGeminiStyle(preset)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-[11px] font-semibold text-slate-700"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-800">24kHz PCM WAV Synthesis</p>
                <p>Every generated voiceover is automatically stored in your Generation History and Shared Media Library.</p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MULTI-SPEAKER DIALOGUE */}
        {activeTab === 'dialogue' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Multi-Speaker AI Dialogue Studio</h2>
                <p className="text-xs text-slate-500">
                  Create two-host podcast intros or ad dialogues synthesized in a single coherent Gemini Speech pass
                </p>
              </div>
              <select
                value={dialogueLanguage}
                onChange={(e) => setDialogueLanguage(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
                <option value="Hinglish">Hinglish</option>
              </select>
            </div>

            <div className="space-y-3">
              {dialogueTurns.map((turn, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Speaker</label>
                    <input
                      value={turn.speaker}
                      onChange={(e) =>
                        setDialogueTurns((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, speaker: e.target.value } : row))
                        )
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Voice Persona</label>
                    <select
                      value={turn.voice}
                      onChange={(e) =>
                        setDialogueTurns((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, voice: e.target.value } : row))
                        )
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    >
                      {GEMINI_VOICES.map((gv) => (
                        <option key={gv.id} value={gv.id}>
                          {gv.id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-6">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Dialogue Line</label>
                    <input
                      value={turn.text}
                      onChange={(e) =>
                        setDialogueTurns((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, text: e.target.value } : row))
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <div className="md:col-span-1 flex items-end justify-end">
                    <button
                      onClick={() => setDialogueTurns((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={dialogueTurns.length <= 1}
                      className="p-2 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() =>
                  setDialogueTurns((prev) => [
                    ...prev,
                    { speaker: prev.length % 2 === 0 ? 'Host' : 'Guest', voice: prev.length % 2 === 0 ? 'Kore' : 'Fenrir', text: '' },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-4 h-4" /> Add Dialogue Line
              </button>

              <button
                onClick={() => void handleGenerateDialogue()}
                disabled={busy}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold shadow-md disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Synthesize Conversation ({isAdminSession ? 'Admin Free' : `${getCost('ai_dialogue_gen', 3)} Credits`})
              </button>
            </div>

            {dialogueCombinedUrl && (
              <div className="rounded-2xl bg-purple-50 border border-purple-200 p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-extrabold text-purple-900">Dialogue Audio Ready</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => downloadDataUrl(dialogueCombinedUrl, 'vizora-dialogue.wav')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold"
                    >
                      <Download className="w-3.5 h-3.5" /> Download WAV
                    </button>
                    <button
                      onClick={() => sendAudioToVideoStudio('Multi-Speaker Dialogue', dialogueCombinedUrl, 'voiceover')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold"
                    >
                      <Film className="w-3.5 h-3.5" /> Send to Video Timeline
                    </button>
                  </div>
                </div>
                <audio controls src={dialogueCombinedUrl} className="w-full" />
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AI MUSIC (LYRIA) */}
        {activeTab === 'music' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">AI Music & BGM Generator (Lyria)</h2>
              <p className="text-xs text-slate-500">
                Compose royalty-free 30-second commercial soundtracks for YouTube, Reels, and brand promos
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {MUSIC_MOODS.map((mood) => (
                <button
                  key={mood}
                  onClick={() => setMusicMood(mood)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                    musicMood === mood
                      ? 'bg-purple-600 border-purple-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {mood}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder="Describe instruments, tempo, and mood..."
              className="w-full rounded-2xl border border-slate-200 p-3.5 text-sm"
            />

            <button
              onClick={() => void handleGenerateMusic()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold shadow-lg disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
              Generate AI Music Track ({isAdminSession ? 'Admin Free' : `${getCost('ai_music_gen', 4)} Credits`})
            </button>

            {musicResultUrl && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-extrabold text-emerald-900">Generated Soundtrack Ready</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => downloadDataUrl(musicResultUrl, `vizora-${musicMood.toLowerCase().replace(/\s+/g, '-')}.mp3`)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs font-bold"
                    >
                      <Download className="w-3.5 h-3.5" /> Download MP3
                    </button>
                    <button
                      onClick={() => sendAudioToVideoStudio(`Music: ${musicMood}`, musicResultUrl, 'music')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      <Film className="w-3.5 h-3.5" /> Send as Video BGM
                    </button>
                  </div>
                </div>
                <audio controls src={musicResultUrl} className="w-full" />
                {musicLyrics && (
                  <pre className="text-xs text-slate-700 bg-white/80 p-3 rounded-xl whitespace-pre-wrap">{musicLyrics}</pre>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: SPEECH TO TEXT (GEMINI ASR) */}
        {activeTab === 'stt' && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Speech-to-Text Transcription & SRT Export</h2>
                <p className="text-xs text-slate-500">
                  Transcribe English, Hindi & Hinglish audio files into clean text and timestamped SRT subtitles
                </p>
              </div>
              <select
                value={sttLang}
                onChange={(e) => setSttLang(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white"
              >
                <option value="Hinglish">Hinglish</option>
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
            </div>

            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-6 cursor-pointer hover:border-blue-400 bg-slate-50">
              <Upload className="w-6 h-6 text-blue-600 mb-2" />
              <span className="text-xs font-bold text-slate-700">
                {sttFileName || 'Click to upload MP3, WAV, OGG or M4A audio file'}
              </span>
              <input
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setSttFileName(file.name);
                  setSttMimeType(file.type || 'audio/mp3');
                  const dataUrl = await fileToDataUrl(file);
                  setSttAudioBase64(dataUrl);
                }}
              />
            </label>

            <button
              onClick={() => void handleSpeechToText()}
              disabled={busy || !sttAudioBase64}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-slate-900 text-white text-sm font-bold hover:bg-blue-600 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              Transcribe Audio ({isAdminSession ? 'Admin Free' : `${getCost('ai_transcribe', 2)} Credits`})
            </button>

            {sttTranscript && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <span className="text-xs font-extrabold text-slate-800 block">Full Transcript</span>
                  <pre className="text-xs text-slate-700 whitespace-pre-wrap max-h-60 overflow-y-auto">{sttTranscript}</pre>
                </div>
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-800">SRT Subtitles</span>
                    {sttSrt && (
                      <button
                        onClick={() =>
                          downloadDataUrl(
                            `data:text/plain;charset=utf-8,${encodeURIComponent(sttSrt)}`,
                            `${sttFileName || 'subtitles'}.srt`
                          )
                        }
                        className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Download .SRT
                      </button>
                    )}
                  </div>
                  <pre className="text-xs text-slate-700 font-mono whitespace-pre-wrap max-h-60 overflow-y-auto">{sttSrt}</pre>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: AUDIO LIBRARY & HISTORY */}
        {activeTab === 'history' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900">Saved Voiceovers & Music ({audioLibraryItems.length})</h3>
              {audioLibraryItems.length === 0 ? (
                <p className="text-xs text-slate-500">No audio assets saved yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {audioLibraryItems.map((item) => (
                    <div key={item.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                        <p className="text-[11px] text-slate-400">{new Date(item.createdAt).toLocaleString()}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => togglePreviewAudio(item.url)}
                          className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100"
                        >
                          {previewPlayingUrl === item.url ? (
                            <Pause className="w-3.5 h-3.5 text-blue-600" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-slate-700" />
                          )}
                        </button>
                        <button
                          onClick={() => sendAudioToVideoStudio(item.title, item.url, item.tags?.includes('music') ? 'music' : 'voiceover')}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold"
                        >
                          To Video
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900">Audio Generation History ({audioHistory.length})</h3>
              {audioHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No audio generation history yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {audioHistory.map((h) => (
                    <div key={h.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">{h.toolName}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                          {h.usedCredits} cr
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{h.prompt}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
