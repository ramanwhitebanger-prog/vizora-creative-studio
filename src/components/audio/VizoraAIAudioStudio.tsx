import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import {
  generateRequestId,
  getAdminAuthToken,
  getRequestAuthHeaders,
  useVizoraStore,
} from '../../lib/store';
import { getSupabaseClient } from '../../lib/supabaseClient';

export type StudioLanguage = 'Hindi' | 'English' | 'Hinglish';
export type AdStyle = 'AIDA' | 'PAS' | 'BAB' | 'Storytelling';
export type AdDuration = '15s' | '30s' | '45s' | '60s';

interface VoiceOption {
  voiceId: string;
  name: string;
  gender: 'female' | 'male';
  accent: string;
  languages: StudioLanguage[];
  category: string;
  description: string;
}

interface ModelSpec {
  id: string;
  name: string;
  description: string;
  supportsSpeed: boolean;
  supportsStability: boolean;
  supportsSimilarityBoost: boolean;
  supportsStyle: boolean;
  supportsSpeakerBoost: boolean;
}

interface AudioHistoryEntry {
  id: string;
  originalText: string;
  voiceId: string;
  voiceName: string;
  voiceGender: 'female' | 'male' | 'neutral';
  language: StudioLanguage;
  modelId: string;
  audioUrl: string;
  storagePath?: string | null;
  bucketName?: string;
  createdAt: string;
  source: 'supabase' | 'session';
}

interface VizoraAIAudioStudioProps {
  onNavigate?: (tab: string) => void;
}

const FALLBACK_MODELS: ModelSpec[] = [
  {
    id: 'eleven_multilingual_v2',
    name: 'Eleven Multilingual v2',
    description: 'Best expressive quality for Hindi, Hinglish & English voiceovers',
    supportsSpeed: true,
    supportsStability: true,
    supportsSimilarityBoost: true,
    supportsStyle: true,
    supportsSpeakerBoost: true,
  },
  {
    id: 'eleven_flash_v2_5',
    name: 'Eleven Flash v2.5',
    description: 'Ultra-low latency multilingual speech generation',
    supportsSpeed: true,
    supportsStability: true,
    supportsSimilarityBoost: true,
    supportsStyle: false,
    supportsSpeakerBoost: false,
  },
  {
    id: 'eleven_turbo_v2_5',
    name: 'Eleven Turbo v2.5',
    description: 'Balanced latency & studio crispness for commercial spots',
    supportsSpeed: true,
    supportsStability: true,
    supportsSimilarityBoost: true,
    supportsStyle: false,
    supportsSpeakerBoost: true,
  },
];

const FALLBACK_VOICES: VoiceOption[] = [
  {
    voiceId: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Sarah',
    gender: 'female',
    accent: 'Warm Studio Neutral',
    languages: ['Hindi', 'Hinglish', 'English'],
    category: 'Narration & Commercial',
    description: 'Confident female presenter ideal for brand ads & explainers',
  },
  {
    voiceId: '21m00Tcm4TlvDq8ikWAM',
    name: 'Rachel',
    gender: 'female',
    accent: 'Crisp Editorial',
    languages: ['English', 'Hinglish', 'Hindi'],
    category: 'Storytelling & Tutorials',
    description: 'Calm, articulate female voice for walkthroughs & narration',
  },
  {
    voiceId: 'pNInz6obpgDQGcFmaJgB',
    name: 'Adam',
    gender: 'male',
    accent: 'Deep Broadcast',
    languages: ['Hindi', 'Hinglish', 'English'],
    category: 'Commercial & Trailers',
    description: 'Authoritative deep male voice for bold launches & promos',
  },
  {
    voiceId: 'TX3LPaxmHKxFdv7VOQHJ',
    name: 'Liam',
    gender: 'male',
    accent: 'Modern Conversational',
    languages: ['Hinglish', 'English', 'Hindi'],
    category: 'Tech & SaaS Ads',
    description: 'Approachable, crisp young male voice for SaaS & D2C ads',
  },
];

const SAMPLE_PROMPTS: Record<StudioLanguage, string> = {
  Hindi:
    'नमस्ते! विज़ोरा क्रिएटिव स्टूडियो के साथ अपने ब्रांड के लिए शानदार हिंदी वॉयसओवर और विज्ञापन कुछ ही सेकंड में तैयार करें।',
  Hinglish:
    'Hello Creators! Ab aap apne business reels, YouTube shorts aur brand ads ke liye natural Hinglish AI voiceovers bina studio mic ke bana sakte hain.',
  English:
    'Welcome to Vizora Creative Studio. Turn your advertisement scripts into lifelike, broadcast-ready voiceovers in seconds.',
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [header, b64] = dataUrl.split(',');
    if (!header || !b64) return null;
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'audio/mpeg';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

async function triggerMp3Download(url: string, filename: string) {
  const safeName = filename.endsWith('.mp3') ? filename : `${filename}.mp3`;
  if (url.startsWith('data:')) {
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  try {
    const resp = await fetch(url);
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
  } catch {
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

export const VizoraAIAudioStudio: React.FC<VizoraAIAudioStudioProps> = () => {
  const { user, store } = useVizoraStore();
  const isAdminSession = Boolean(getAdminAuthToken()) || user.role === 'admin';

  // Workspace mode tabs
  const [studioView, setStudioView] = useState<'studio' | 'history'>('studio');

  // Server capability & catalog state
  const [voices, setVoices] = useState<VoiceOption[]>(FALLBACK_VOICES);
  const [models, setModels] = useState<ModelSpec[]>(FALLBACK_MODELS);
  const [elevenLabsConfigured, setElevenLabsConfigured] = useState<boolean | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);

  // TTS Editor & Controls
  const [ttsText, setTtsText] = useState<string>(SAMPLE_PROMPTS.Hinglish);
  const [language, setLanguage] = useState<StudioLanguage>('Hinglish');
  const [genderFilter, setGenderFilter] = useState<'all' | 'female' | 'male'>('all');
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(FALLBACK_VOICES[0].voiceId);
  const [selectedModelId, setSelectedModelId] = useState<string>('eleven_multilingual_v2');

  // Conditional Voice Settings
  const [speed, setSpeed] = useState<number>(1.0);
  const [stability, setStability] = useState<number>(0.5);
  const [similarityBoost, setSimilarityBoost] = useState<number>(0.75);
  const [styleExaggeration, setStyleExaggeration] = useState<number>(0.2);
  const [speakerBoost, setSpeakerBoost] = useState<boolean>(true);

  // Synthesis state
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [synthesisStage, setSynthesisStage] = useState('');
  const [ttsError, setTtsError] = useState('');
  const [ttsNotice, setTtsNotice] = useState('');

  // Active Track & Player state
  const [activeAudioUrl, setActiveAudioUrl] = useState('');
  const [activeTrackLabel, setActiveTrackLabel] = useState('');
  const [activeTrackMeta, setActiveTrackMeta] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);

  // AI Ad Script Generator state
  const [businessName, setBusinessName] = useState('');
  const [productOrService, setProductOrService] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [scriptLanguage, setScriptLanguage] = useState<StudioLanguage>('Hinglish');
  const [scriptDuration, setScriptDuration] = useState<AdDuration>('30s');
  const [adStyle, setAdStyle] = useState<AdStyle>('AIDA');
  const [generatedScript, setGeneratedScript] = useState('');
  const [generatedHook, setGeneratedHook] = useState('');
  const [generatedCta, setGeneratedCta] = useState('');
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);

  // Audio History state
  const [audioHistory, setAudioHistory] = useState<AudioHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFilterLang, setHistoryFilterLang] = useState<'all' | StudioLanguage>('all');
  const [deletingHistoryId, setDeletingHistoryId] = useState<string | null>(null);

  const ttsTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const sessionHistoryStorageKey = `vizora_ai_audio_history_${user.id || 'guest'}`;

  // Load voices & server configuration on mount
  useEffect(() => {
    let active = true;
    fetch('/api/ai-audio-studio/voices')
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data?.success) return;
        if (Array.isArray(data.voices) && data.voices.length > 0) setVoices(data.voices);
        if (Array.isArray(data.models) && data.models.length > 0) setModels(data.models);
        setElevenLabsConfigured(Boolean(data.elevenLabsConfigured));
        setSupabaseConfigured(Boolean(data.supabaseConfigured));
      })
      .catch(() => {
        if (active) setElevenLabsConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) || models[0] || FALLBACK_MODELS[0],
    [models, selectedModelId]
  );

  const filteredVoices = useMemo(() => {
    return voices.filter((v) => genderFilter === 'all' || v.gender === genderFilter);
  }, [voices, genderFilter]);

  useEffect(() => {
    if (filteredVoices.length > 0 && !filteredVoices.some((v) => v.voiceId === selectedVoiceId)) {
      setSelectedVoiceId(filteredVoices[0].voiceId);
    }
  }, [filteredVoices, selectedVoiceId]);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.voiceId === selectedVoiceId) || voices[0] || FALLBACK_VOICES[0],
    [voices, selectedVoiceId]
  );

  // Load Audio History (Supabase RLS when authenticated, local fallback otherwise)
  const loadAudioHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data: sessionData } = await client.auth.getSession();
        if (sessionData.session?.user?.id) {
          const { data: rows, error } = await client
            .from('ai_audio_history')
            .select('*')
            .eq('user_id', sessionData.session.user.id)
            .order('created_at', { ascending: false })
            .limit(50);
          if (!error && Array.isArray(rows)) {
            setAudioHistory(
              rows.map((r: any) => ({
                id: String(r.id),
                originalText: String(r.original_text || ''),
                voiceId: String(r.voice_id || ''),
                voiceName: String(r.voice_name || 'Voice'),
                voiceGender: (r.voice_gender as 'female' | 'male' | 'neutral') || 'female',
                language: (r.language as StudioLanguage) || 'English',
                modelId: String(r.model_id || 'eleven_multilingual_v2'),
                audioUrl: String(r.audio_url || ''),
                storagePath: r.storage_path || null,
                bucketName: String(r.bucket_name || 'vizora-audio'),
                createdAt: String(r.created_at || new Date().toISOString()),
                source: 'supabase',
              }))
            );
            setHistoryLoading(false);
            return;
          }
        }
      }
      const raw = localStorage.getItem(sessionHistoryStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setAudioHistory(parsed);
      } else {
        setAudioHistory([]);
      }
    } catch {
      // keep existing state cleanly
    } finally {
      setHistoryLoading(false);
    }
  }, [sessionHistoryStorageKey]);

  useEffect(() => {
    loadAudioHistory();
  }, [loadAudioHistory]);

  const persistSessionHistory = useCallback(
    (entries: AudioHistoryEntry[]) => {
      try {
        // Keep last 15 session entries within localStorage quota
        localStorage.setItem(sessionHistoryStorageKey, JSON.stringify(entries.slice(0, 15)));
      } catch {
        // Ignore quota overflow silently
      }
    },
    [sessionHistoryStorageKey]
  );

  // Waveform Canvas Drawing Loop (Web Audio AnalyserNode + clean idle visualization)
  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const barCount = Math.max(28, Math.min(64, Math.floor(width / 10)));
    const gap = 4;
    const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);

    let freqData: Uint8Array<ArrayBuffer> | null = null;
    if (isPlaying && analyserRef.current) {
      freqData = new Uint8Array(new ArrayBuffer(analyserRef.current.frequencyBinCount));
      analyserRef.current.getByteFrequencyData(freqData);
    }

    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, '#3B82F6');
    grad.addColorStop(0.5, '#8B5CF6');
    grad.addColorStop(1, '#EC4899');
    ctx.fillStyle = grad;

    const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const nowSec = performance.now() / 1000;

    for (let i = 0; i < barCount; i++) {
      let amplitude = 0.14 + 0.08 * Math.sin(i * 0.45);
      if (isPlaying) {
        if (freqData && freqData.length > 0) {
          const bin = Math.min(freqData.length - 1, Math.floor((i / barCount) * (freqData.length * 0.7)));
          const val = freqData[bin] / 255;
          amplitude = Math.max(0.12, val);
        } else {
          amplitude = 0.25 + 0.55 * Math.abs(Math.sin(nowSec * 5.2 + i * 0.42));
        }
      }
      const barH = Math.max(4, amplitude * (height - 10));
      const x = i * (barWidth + gap);
      const y = (height - barH) / 2;

      const barProgress = i / barCount;
      ctx.globalAlpha = activeAudioUrl ? (barProgress <= progressRatio || isPlaying ? 0.95 : 0.35) : 0.2;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
      ctx.fill();
    }
    ctx.restore();

    if (isPlaying) {
      rafRef.current = requestAnimationFrame(drawWaveform);
    }
  }, [activeAudioUrl, currentTime, duration, isPlaying]);

  useEffect(() => {
    drawWaveform();
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [drawWaveform]);

  // Connect Audio element & Web Audio Analyser cleanly
  const ensureAudioAnalyser = useCallback(() => {
    const el = audioElRef.current;
    if (!el || sourceNodeRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      const src = ctx.createMediaElementSource(el);
      src.connect(analyser);
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;
      sourceNodeRef.current = src;
    } catch {
      // Fallback cleanly to time-synced canvas bars if CORS prevents MediaElementSource
    }
  }, []);

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const loadTrackIntoPlayer = useCallback(
    (url: string, label: string, meta: string, autoPlay = true) => {
      setActiveAudioUrl(url);
      setActiveTrackLabel(label);
      setActiveTrackMeta(meta);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);

      if (!autoPlay) return;
      setTimeout(async () => {
        const el = audioElRef.current;
        if (!el) return;
        try {
          el.load();
          ensureAudioAnalyser();
          if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            await audioCtxRef.current.resume();
          }
          await el.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }, 60);
    },
    [ensureAudioAnalyser]
  );

  const togglePlayPause = async () => {
    const el = audioElRef.current;
    if (!el || !activeAudioUrl) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        ensureAudioAnalyser();
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          await audioCtxRef.current.resume();
        }
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    if (audioElRef.current && Number.isFinite(nextTime)) {
      audioElRef.current.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  // Generate Speech via ElevenLabs Backend / Edge Function
  const handleGenerateSpeech = async () => {
    if (isGeneratingAudio) return;
    setTtsError('');
    setTtsNotice('');

    const cleanText = ttsText.trim();
    if (!cleanText) {
      setTtsError('Please enter or paste text before generating audio.');
      return;
    }
    if (cleanText.length > 5000) {
      setTtsError(`Your text is ${cleanText.length.toLocaleString()} characters. Maximum allowed is 5,000 characters.`);
      return;
    }

    setIsGeneratingAudio(true);
    setSynthesisStage('Connecting to ElevenLabs voice engine...');
    const reqId = `audio_tts_${generateRequestId()}`;

    try {
      const headers = await getRequestAuthHeaders(true);
      setSynthesisStage(`Synthesizing ${language} audio with ${selectedVoice.name}...`);

      const resp = await fetch('/api/ai-audio-studio/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: cleanText,
          voiceId: selectedVoice.voiceId,
          voiceName: selectedVoice.name,
          voiceGender: selectedVoice.gender,
          language,
          modelId: currentModel.id,
          voiceSettings: {
            speed: currentModel.supportsSpeed ? speed : undefined,
            stability: currentModel.supportsStability ? stability : undefined,
            similarityBoost: currentModel.supportsSimilarityBoost ? similarityBoost : undefined,
            style: currentModel.supportsStyle ? styleExaggeration : undefined,
            useSpeakerBoost: currentModel.supportsSpeakerBoost ? speakerBoost : undefined,
          },
          requestId: reqId,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
        }),
      });

      const data = await resp.json().catch(() => ({}));

      if (typeof data.creditsBalance === 'number') {
        store.syncCreditsFromServer(
          data.creditsBalance,
          data.refunded ? 'refund' : 'deduction',
          'Vizora AI Audio Studio (TTS)',
          data.refunded ? 0 : -(data.creditsUsed || 0),
          data.refunded ? data.error : `Generated ${language} voiceover (${selectedVoice.name})`
        );
      }
      if (data.historyItem) {
        store.addGenerationHistory(data.historyItem);
      }

      if (!resp.ok || !data.success) {
        setTtsError(data.error || `Audio generation failed (HTTP ${resp.status}).`);
        return;
      }

      const playableUrl: string = data.audioDataUrl || data.storageUrl || '';
      if (!playableUrl) {
        setTtsError('ElevenLabs returned an empty audio response.');
        return;
      }

      setSynthesisStage('Saving to Audio History...');
      let finalUrl = data.storageUrl || playableUrl;
      let finalStoragePath: string | null = data.storagePath || null;
      let savedInSupabase = Boolean(data.historyRecord?.id);

      // If client has an active Supabase Auth session and server lacked service role key, upload via client RLS
      if (!savedInSupabase) {
        const client = getSupabaseClient();
        if (client) {
          const { data: sessionData } = await client.auth.getSession();
          const supaUserId = sessionData.session?.user?.id;
          if (supaUserId) {
            const mp3Blob = playableUrl.startsWith('data:') ? dataUrlToBlob(playableUrl) : null;
            if (mp3Blob && !finalStoragePath) {
              const clientPath = `${supaUserId}/${Date.now()}_${selectedVoice.voiceId}.mp3`;
              const { error: upErr } = await client.storage.from('vizora-audio').upload(clientPath, mp3Blob, {
                contentType: 'audio/mpeg',
                upsert: true,
              });
              if (!upErr) {
                finalStoragePath = clientPath;
                const { data: pub } = client.storage.from('vizora-audio').getPublicUrl(clientPath);
                if (pub?.publicUrl) finalUrl = pub.publicUrl;
              }
            }
            const { data: inserted } = await client
              .from('ai_audio_history')
              .insert({
                user_id: supaUserId,
                original_text: cleanText,
                voice_id: selectedVoice.voiceId,
                voice_name: selectedVoice.name,
                voice_gender: selectedVoice.gender,
                language,
                model_id: currentModel.id,
                voice_settings: data.voiceSettings || {},
                audio_url: finalUrl,
                storage_path: finalStoragePath,
                bucket_name: 'vizora-audio',
                credits_used: data.creditsUsed || 0,
              })
              .select('*')
              .maybeSingle();
            if (inserted) {
              savedInSupabase = true;
              const newEntry: AudioHistoryEntry = {
                id: String(inserted.id),
                originalText: cleanText,
                voiceId: selectedVoice.voiceId,
                voiceName: selectedVoice.name,
                voiceGender: selectedVoice.gender,
                language,
                modelId: currentModel.id,
                audioUrl: finalUrl,
                storagePath: finalStoragePath,
                bucketName: 'vizora-audio',
                createdAt: String(inserted.created_at || new Date().toISOString()),
                source: 'supabase',
              };
              setAudioHistory((prev) => [newEntry, ...prev]);
            }
          }
        }
      } else if (data.historyRecord) {
        const r = data.historyRecord;
        const newEntry: AudioHistoryEntry = {
          id: String(r.id),
          originalText: String(r.original_text || cleanText),
          voiceId: String(r.voice_id || selectedVoice.voiceId),
          voiceName: String(r.voice_name || selectedVoice.name),
          voiceGender: r.voice_gender || selectedVoice.gender,
          language: r.language || language,
          modelId: r.model_id || currentModel.id,
          audioUrl: String(r.audio_url || finalUrl),
          storagePath: r.storage_path || null,
          bucketName: 'vizora-audio',
          createdAt: String(r.created_at || new Date().toISOString()),
          source: 'supabase',
        };
        setAudioHistory((prev) => [newEntry, ...prev]);
      }

      if (!savedInSupabase) {
        const localEntry: AudioHistoryEntry = {
          id: `aud_${Date.now()}`,
          originalText: cleanText,
          voiceId: selectedVoice.voiceId,
          voiceName: selectedVoice.name,
          voiceGender: selectedVoice.gender,
          language,
          modelId: currentModel.id,
          audioUrl: finalUrl,
          storagePath: finalStoragePath,
          createdAt: new Date().toISOString(),
          source: 'session',
        };
        setAudioHistory((prev) => {
          const next = [localEntry, ...prev];
          persistSessionHistory(next);
          return next;
        });
      }

      loadTrackIntoPlayer(
        playableUrl,
        cleanText.length > 52 ? `${cleanText.slice(0, 52)}...` : cleanText,
        `${selectedVoice.name} · ${language} · ${currentModel.name}`,
        true
      );
      setTtsNotice(`Audio generated with ${selectedVoice.name} (${language}). Ready to play or download MP3.`);
    } catch (err: any) {
      setTtsError(err?.message || 'Network error while synthesizing audio.');
    } finally {
      setIsGeneratingAudio(false);
      setSynthesisStage('');
    }
  };

  // Generate Advertisement Script
  const handleGenerateAdScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGeneratingScript) return;
    setScriptError('');

    if (!businessName.trim() || !productOrService.trim() || !targetAudience.trim()) {
      setScriptError('Please fill in Business Name, Product or Service, and Target Audience.');
      return;
    }

    setIsGeneratingScript(true);
    const reqId = `ad_script_${generateRequestId()}`;
    try {
      const headers = await getRequestAuthHeaders(true);
      const resp = await fetch('/api/ai-audio-studio/script', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          businessName: businessName.trim(),
          productOrService: productOrService.trim(),
          targetAudience: targetAudience.trim(),
          language: scriptLanguage,
          duration: scriptDuration,
          adStyle,
          requestId: reqId,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      const data = await resp.json().catch(() => ({}));

      if (typeof data.creditsBalance === 'number') {
        store.syncCreditsFromServer(
          data.creditsBalance,
          data.refunded ? 'refund' : 'deduction',
          'AI Ad Script Writer',
          data.refunded ? 0 : -(data.creditsUsed || 0),
          data.refunded ? data.error : `Generated ${scriptLanguage} ${adStyle} ad script`
        );
      }
      if (data.historyItem) {
        store.addGenerationHistory(data.historyItem);
      }

      if (!resp.ok || !data.success) {
        setScriptError(data.error || `Failed to generate ad script (HTTP ${resp.status}).`);
        return;
      }

      setGeneratedScript(data.script || '');
      setGeneratedHook(data.hookLine || '');
      setGeneratedCta(data.ctaLine || '');
    } catch (err: any) {
      setScriptError(err?.message || 'Network error while generating ad script.');
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const handleConvertScriptToVoice = () => {
    if (!generatedScript.trim()) return;
    setTtsText(generatedScript.trim());
    setLanguage(scriptLanguage);
    setStudioView('studio');
    setTtsError('');
    setTtsNotice('Advertisement script loaded into Voice Generator. Adjust voice settings and click Generate Voice.');
    setTimeout(() => {
      ttsTextareaRef.current?.focus();
      ttsTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleCopyScript = async () => {
    if (!generatedScript) return;
    try {
      await navigator.clipboard.writeText(generatedScript);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const handleDeleteHistoryItem = async (entry: AudioHistoryEntry) => {
    if (deletingHistoryId) return;
    setDeletingHistoryId(entry.id);
    try {
      if (entry.source === 'supabase') {
        const client = getSupabaseClient();
        if (client) {
          if (entry.storagePath) {
            await client.storage.from(entry.bucketName || 'vizora-audio').remove([entry.storagePath]);
          }
          await client.from('ai_audio_history').delete().eq('id', entry.id);
        }
      }
      setAudioHistory((prev) => {
        const next = prev.filter((item) => item.id !== entry.id);
        persistSessionHistory(next.filter((i) => i.source === 'session'));
        return next;
      });
    } finally {
      setDeletingHistoryId(null);
    }
  };

  const filteredHistory = useMemo(() => {
    return audioHistory.filter((item) => historyFilterLang === 'all' || item.language === historyFilterLang);
  }, [audioHistory, historyFilterLang]);

  return (
    <section className="relative rounded-2xl bg-[#070B18] text-slate-100 border border-purple-500/25 overflow-hidden shadow-2xl">
      {/* Subtle Futuristic Ambient Radial Glows (Blue / Purple / Neon Pink) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -left-20 w-80 h-80 rounded-full bg-blue-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 right-0 w-80 h-80 rounded-full bg-purple-600/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-pink-600/15 blur-3xl"
      />

      <div className="relative p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Studio Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-purple-300">
              <span>Vizora AI Audio Studio</span>
              <span aria-hidden="true">·</span>
              <span>ElevenLabs Multilingual Engine</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {isAdminSession ? 'Admin Unlimited' : `${user.aiCreditsBalance} Credits`}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white font-['Plus_Jakarta_Sans','Space_Grotesk',sans-serif]">
              AI Text-to-Speech &amp; Ad Script Studio
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              Generate natural Hindi, English, and Hinglish voiceovers in MP3, visualize audio waveforms live, and write conversion-focused ad scripts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
              <button
                type="button"
                onClick={() => setStudioView('studio')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  studioView === 'studio'
                    ? 'bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white shadow-lg shadow-purple-500/25'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                Voice &amp; Script Studio
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudioView('history');
                  loadAudioHistory();
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  studioView === 'history'
                    ? 'bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white shadow-lg shadow-purple-500/25'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Audio History
                <span className="tabular-nums text-[11px] opacity-80">({audioHistory.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* ElevenLabs Configuration Notice (only shown when server reports missing key) */}
        {elevenLabsConfigured === false && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 backdrop-blur-md p-3.5 flex items-start gap-3 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-100">ElevenLabs API Key Required for Live Speech Synthesis</p>
              <p className="text-amber-200/85">
                Add <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono text-[11px]">ELEVENLABS_API_KEY</code> in Settings &gt; Secrets (or Supabase Edge Function Secrets for <code className="font-mono text-[11px]">vizora-ai-audio</code>) to enable real MP3 generation. The AI Ad Script Generator is active and ready.
              </p>
            </div>
          </div>
        )}

        {studioView === 'studio' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT & CENTER COLUMN: TTS Generator + Custom Audio Player */}
            <div className="xl:col-span-7 space-y-6">
              {/* TTS Editor Panel */}
              <div className="rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/10 p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-semibold text-white">Text-to-Speech Generator</h2>
                    <p className="text-xs text-slate-400">Select language, voice persona, and synthesis controls</p>
                  </div>

                  {/* Language Selector */}
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                    {(['Hindi', 'English', 'Hinglish'] as StudioLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setLanguage(lang)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          language === lang
                            ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Sample Scripts */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-400">Load sample:</span>
                  {(['Hindi', 'Hinglish', 'English'] as StudioLanguage[]).map((sampleLang) => (
                    <button
                      key={sampleLang}
                      type="button"
                      onClick={() => {
                        setLanguage(sampleLang);
                        setTtsText(SAMPLE_PROMPTS[sampleLang]);
                        setTtsError('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 transition-colors whitespace-nowrap shrink-0"
                    >
                      {sampleLang} Sample
                    </button>
                  ))}
                </div>

                {/* Script Textarea */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="vizora-tts-input" className="font-medium text-slate-300">
                      Voiceover Script ({language})
                    </label>
                    <span
                      className={`tabular-nums font-mono text-xs ${
                        ttsText.length > 5000 ? 'text-rose-400 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {ttsText.length.toLocaleString()} / 5,000 chars
                    </span>
                  </div>
                  <textarea
                    id="vizora-tts-input"
                    ref={ttsTextareaRef}
                    rows={5}
                    value={ttsText}
                    onChange={(e) => {
                      setTtsText(e.target.value);
                      if (ttsError) setTtsError('');
                    }}
                    placeholder="Enter or paste your Hindi, English, or Hinglish text here..."
                    className="w-full rounded-xl bg-slate-900/90 border border-white/15 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30 px-4 py-3 text-sm text-white placeholder:text-slate-500 leading-relaxed resize-y"
                  />
                </div>

                {/* Voice Gender + Persona + Model Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-300">Voice Persona</span>
                      <div className="flex items-center gap-1">
                        {(['all', 'female', 'male'] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setGenderFilter(g)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize transition-colors ${
                              genderFilter === g
                                ? 'bg-pink-500/25 text-pink-200 border border-pink-400/40'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                    <select
                      aria-label="Select AI Voice"
                      value={selectedVoiceId}
                      onChange={(e) => setSelectedVoiceId(e.target.value)}
                      className="w-full rounded-xl bg-slate-900/95 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-purple-400 focus:outline-none"
                    >
                      {filteredVoices.map((v) => (
                        <option key={v.voiceId} value={v.voiceId} className="bg-slate-900 text-white">
                          {v.name} ({v.gender === 'female' ? 'Female' : 'Male'} · {v.accent})
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-400 leading-snug">{selectedVoice.description}</p>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="vizora-tts-model" className="block text-xs font-medium text-slate-300">
                      Synthesis Engine Model
                    </label>
                    <select
                      id="vizora-tts-model"
                      value={selectedModelId}
                      onChange={(e) => setSelectedModelId(e.target.value)}
                      className="w-full rounded-xl bg-slate-900/95 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-purple-400 focus:outline-none"
                    >
                      {models.map((m) => (
                        <option key={m.id} value={m.id} className="bg-slate-900 text-white">
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-400 leading-snug">{currentModel.description}</p>
                  </div>
                </div>

                {/* Conditional Voice Controls (only shown when supported by selected model) */}
                <div className="pt-4 border-t border-white/10 space-y-4">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-medium">Voice Controls</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSpeed(1.0);
                        setStability(0.5);
                        setSimilarityBoost(0.75);
                        setStyleExaggeration(0.2);
                        setSpeakerBoost(true);
                      }}
                      className="text-slate-400 hover:text-white underline underline-offset-2"
                    >
                      Reset Defaults
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {currentModel.supportsSpeed && (
                      <label className="space-y-1.5 block">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Speaking Speed</span>
                          <span className="font-mono tabular-nums text-blue-300">{speed.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min={0.7}
                          max={1.2}
                          step={0.05}
                          value={speed}
                          onChange={(e) => setSpeed(Number(e.target.value))}
                          className="w-full accent-blue-500 cursor-pointer"
                        />
                      </label>
                    )}

                    {currentModel.supportsStability && (
                      <label className="space-y-1.5 block">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Stability</span>
                          <span className="font-mono tabular-nums text-purple-300">
                            {Math.round(stability * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={stability}
                          onChange={(e) => setStability(Number(e.target.value))}
                          className="w-full accent-purple-500 cursor-pointer"
                        />
                      </label>
                    )}

                    {currentModel.supportsSimilarityBoost && (
                      <label className="space-y-1.5 block">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Similarity</span>
                          <span className="font-mono tabular-nums text-pink-300">
                            {Math.round(similarityBoost * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={similarityBoost}
                          onChange={(e) => setSimilarityBoost(Number(e.target.value))}
                          className="w-full accent-pink-500 cursor-pointer"
                        />
                      </label>
                    )}

                    {currentModel.supportsStyle && (
                      <label className="space-y-1.5 block">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Style Expressiveness</span>
                          <span className="font-mono tabular-nums text-purple-300">
                            {Math.round(styleExaggeration * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={styleExaggeration}
                          onChange={(e) => setStyleExaggeration(Number(e.target.value))}
                          className="w-full accent-purple-500 cursor-pointer"
                        />
                      </label>
                    )}
                  </div>

                  {currentModel.supportsSpeakerBoost && (
                    <label className="inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={speakerBoost}
                        onChange={(e) => setSpeakerBoost(e.target.checked)}
                        className="w-4 h-4 rounded accent-purple-500"
                      />
                      <span>Enable Speaker Boost (sharper vocal clarity &amp; presence)</span>
                    </label>
                  )}
                </div>

                {/* Feedback Messages */}
                {ttsError && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{ttsError}</span>
                  </div>
                )}

                {ttsNotice && !ttsError && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{ttsNotice}</span>
                  </div>
                )}

                {/* Generate CTA */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="text-xs text-slate-400">
                    <span>Output format: MP3 (44.1 kHz)</span>
                    <span aria-hidden="true"> · </span>
                    <span>{isAdminSession ? 'Admin Bypass' : '1 AI Credit'}</span>
                  </div>
                  <button
                    type="button"
                    disabled={isGeneratingAudio}
                    onClick={handleGenerateSpeech}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 hover:from-blue-500 hover:via-purple-500 hover:to-pink-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-lg shadow-purple-500/25 transition-all flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    {isGeneratingAudio ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {synthesisStage || 'Generating Audio...'}
                      </>
                    ) : (
                      <>
                        <Waves className="w-4 h-4" />
                        Generate AI Voice (MP3)
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Custom Futuristic Audio Player & Live Waveform Visualizer */}
              <div className="rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/10 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">
                      {activeTrackLabel || 'Studio Audio Player & Live Waveform'}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      {activeTrackMeta || 'Generate a voiceover or click Play from your Audio History'}
                    </p>
                  </div>

                  {activeAudioUrl && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isGeneratingAudio}
                        onClick={handleGenerateSpeech}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Regenerate Audio
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerMp3Download(
                            activeAudioUrl,
                            `vizora_${selectedVoice.name.toLowerCase()}_${language.toLowerCase()}.mp3`
                          )
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download MP3
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Canvas Waveform */}
                <div className="relative h-24 w-full rounded-xl bg-slate-950/90 border border-white/10 overflow-hidden px-3 py-2">
                  <canvas ref={canvasRef} className="w-full h-full block" />
                </div>

                {/* Playback Transport */}
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <button
                    type="button"
                    disabled={!activeAudioUrl}
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                    className="w-11 h-11 rounded-full bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 disabled:opacity-35 text-white flex items-center justify-center shrink-0 shadow-md shadow-purple-500/25 transition-transform active:scale-95"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>

                  <div className="flex-1 min-w-[160px] space-y-1">
                    <input
                      type="range"
                      aria-label="Audio playback progress"
                      min={0}
                      max={duration || 100}
                      step={0.1}
                      disabled={!activeAudioUrl}
                      value={Math.min(currentTime, duration || 100)}
                      onChange={handleSeek}
                      className="w-full accent-pink-500 cursor-pointer disabled:opacity-40"
                    />
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? 'Unmute volume' : 'Mute volume'}
                      className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-rose-400" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      aria-label="Volume"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        setIsMuted(false);
                        setVolume(Number(e.target.value));
                      }}
                      className="w-20 accent-blue-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Hidden HTMLAudioElement driving playback & analyser */}
                <audio
                  ref={audioElRef}
                  src={activeAudioUrl || undefined}
                  crossOrigin={activeAudioUrl.startsWith('http') ? 'anonymous' : undefined}
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
                  onEnded={() => {
                    setIsPlaying(false);
                    setCurrentTime(0);
                  }}
                  onPause={() => setIsPlaying(false)}
                  onPlay={() => setIsPlaying(true)}
                  className="hidden"
                />
              </div>
            </div>

            {/* RIGHT COLUMN: AI Script Writer (Advertisement Script Generator) */}
            <div className="xl:col-span-5 rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/10 p-5 sm:p-6 space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs text-pink-300 font-medium mb-1">
                  <FileText className="w-3.5 h-3.5" />
                  <span>AI Script Writer · Ad Copy Engine</span>
                </div>
                <h2 className="text-base sm:text-lg font-semibold text-white">Advertisement Script Generator</h2>
                <p className="text-xs text-slate-400">
                  Craft high-converting ad scripts and send them straight to the voice generator.
                </p>
              </div>

              <form onSubmit={handleGenerateAdScript} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="ad-business-name" className="block text-xs font-medium text-slate-300">
                    Business Name
                  </label>
                  <input
                    id="ad-business-name"
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Aura Organics India"
                    className="w-full rounded-xl bg-slate-900/90 border border-white/15 focus:border-purple-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ad-product-service" className="block text-xs font-medium text-slate-300">
                    Product or Service
                  </label>
                  <input
                    id="ad-product-service"
                    type="text"
                    value={productOrService}
                    onChange={(e) => setProductOrService(e.target.value)}
                    placeholder="e.g. Vitamin C Glow Serum with Saffron"
                    className="w-full rounded-xl bg-slate-900/90 border border-white/15 focus:border-purple-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ad-target-audience" className="block text-xs font-medium text-slate-300">
                    Target Audience
                  </label>
                  <input
                    id="ad-target-audience"
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    placeholder="e.g. Young professionals aged 22-35 on Instagram Reels"
                    className="w-full rounded-xl bg-slate-900/90 border border-white/15 focus:border-purple-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="ad-language" className="block text-xs font-medium text-slate-300">
                      Language
                    </label>
                    <select
                      id="ad-language"
                      value={scriptLanguage}
                      onChange={(e) => setScriptLanguage(e.target.value as StudioLanguage)}
                      className="w-full rounded-xl bg-slate-900/95 border border-white/15 px-3 py-2 text-xs text-white focus:border-purple-400 focus:outline-none"
                    >
                      <option value="Hinglish">Hinglish</option>
                      <option value="Hindi">Hindi</option>
                      <option value="English">English</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="ad-duration" className="block text-xs font-medium text-slate-300">
                      Video Duration
                    </label>
                    <select
                      id="ad-duration"
                      value={scriptDuration}
                      onChange={(e) => setScriptDuration(e.target.value as AdDuration)}
                      className="w-full rounded-xl bg-slate-900/95 border border-white/15 px-3 py-2 text-xs text-white focus:border-purple-400 focus:outline-none"
                    >
                      <option value="15s">15 Seconds</option>
                      <option value="30s">30 Seconds</option>
                      <option value="45s">45 Seconds</option>
                      <option value="60s">60 Seconds</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="ad-style" className="block text-xs font-medium text-slate-300">
                      Ad Style
                    </label>
                    <select
                      id="ad-style"
                      value={adStyle}
                      onChange={(e) => setAdStyle(e.target.value as AdStyle)}
                      className="w-full rounded-xl bg-slate-900/95 border border-white/15 px-3 py-2 text-xs text-white focus:border-purple-400 focus:outline-none"
                    >
                      <option value="AIDA">AIDA</option>
                      <option value="PAS">PAS</option>
                      <option value="BAB">BAB</option>
                      <option value="Storytelling">Storytelling</option>
                    </select>
                  </div>
                </div>

                {scriptError && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{scriptError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isGeneratingScript}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-pink-500/20 transition-all flex items-center justify-center gap-2"
                >
                  {isGeneratingScript ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Writing {scriptLanguage} {adStyle} Script...
                    </>
                  ) : (
                    <>Generate Advertisement Script</>
                  )}
                </button>
              </form>

              {/* Generated Script Output */}
              {generatedScript && (
                <div className="pt-4 border-t border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">
                      Ready-to-Voice Script ({scriptLanguage} · {scriptDuration} · {adStyle})
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyScript}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200 flex items-center gap-1"
                    >
                      {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedScript ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-900/95 border border-white/10 p-3.5 text-sm text-slate-100 leading-relaxed whitespace-pre-wrap">
                    {generatedScript}
                  </div>

                  {(generatedHook || generatedCta) && (
                    <div className="text-xs text-slate-400 space-y-1">
                      {generatedHook && (
                        <p>
                          <span className="text-slate-300 font-medium">Hook:</span> {generatedHook}
                        </p>
                      )}
                      {generatedCta && (
                        <p>
                          <span className="text-slate-300 font-medium">CTA:</span> {generatedCta}
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleConvertScriptToVoice}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 hover:from-blue-500 hover:via-purple-500 hover:to-pink-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all"
                  >
                    <span>Convert Script to Voice</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* AUDIO HISTORY PANEL (Supabase RLS + Storage) */
          <div className="rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/10 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-white">Generated Audio History</h2>
                <p className="text-xs text-slate-400">
                  {supabaseConfigured
                    ? 'Private user tracks stored in Supabase Storage with Row-Level Security'
                    : 'Session tracks ready for playback and MP3 export'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                  {(['all', 'Hindi', 'English', 'Hinglish'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setHistoryFilterLang(lang)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                        historyFilterLang === lang
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={loadAudioHistory}
                  className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300"
                  title="Refresh history"
                >
                  <RefreshCw className={`w-4 h-4 ${historyLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {historyLoading ? (
              <div className="py-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading your audio tracks...</span>
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-slate-300 font-medium">No generated voiceovers saved yet</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Switch to the Voice &amp; Script Studio to synthesize your first Hindi, English, or Hinglish MP3 voiceover.
                </p>
                <button
                  type="button"
                  onClick={() => setStudioView('studio')}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-xs font-semibold text-white"
                >
                  Create First Voiceover
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-medium text-white line-clamp-2">{item.originalText}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="text-purple-300 font-medium">{item.voiceName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{item.voiceGender}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.language}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(item.createdAt).toLocaleString([], {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setStudioView('studio');
                          loadTrackIntoPlayer(
                            item.audioUrl,
                            item.originalText.length > 52
                              ? `${item.originalText.slice(0, 52)}...`
                              : item.originalText,
                            `${item.voiceName} · ${item.language}`,
                            true
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Play
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerMp3Download(
                            item.audioUrl,
                            `vizora_${item.voiceName.toLowerCase()}_${item.language.toLowerCase()}.mp3`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-400/30 text-xs font-medium text-blue-200 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        MP3
                      </button>

                      <button
                        type="button"
                        disabled={deletingHistoryId === item.id}
                        onClick={() => handleDeleteHistoryItem(item)}
                        aria-label="Delete audio history entry"
                        className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 disabled:opacity-50"
                      >
                        {deletingHistoryId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
