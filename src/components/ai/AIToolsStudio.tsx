import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Wand2,
  Sparkles,
  Image as ImageIcon,
  Video,
  Mic,
  FileText,
  Check,
  Copy,
  Download,
  AlertCircle,
  Coins,
  RefreshCw,
  Volume2,
  Languages,
  Upload,
  Star,
  ExternalLink,
  ShieldAlert,
  Film,
  Music,
  Play,
  Pause,
  Square,
  SlidersHorizontal,
} from 'lucide-react';
import { AIProject, AspectRatio, ProjectType } from '../../types';
import {
  generateRequestId,
  getAdminAuthToken,
  getRequestAuthHeaders,
  useVizoraStore,
} from '../../lib/store';
import { safeFetchJson } from '../../lib/http';
import {
  AudioOutputFormat,
  LYRIA_MODELS,
  MUSIC_PRESETS,
  VIZORA_20_VOICE_ACTORS,
  VOICE_DELIVERY_STYLES,
  VoiceActorProfile,
} from '../../lib/voiceCatalog';

interface AIToolsStudioProps {
  initialCategory?: 'image' | 'video' | 'audio' | 'content';
  initialToolId?: string;
  initialPrompt?: string;
  compactHeader?: boolean;
  onOpenInEditor?: (type: ProjectType, payload?: any) => void;
  onNavigate?: (tab: string) => void;
}

export const AIToolsStudio: React.FC<AIToolsStudioProps> = ({
  initialCategory,
  initialToolId,
  initialPrompt,
  compactHeader = false,
  onOpenInEditor,
  onNavigate,
}) => {
  const { user, aiTools, store } = useVizoraStore();

  const [activeCategory, setActiveCategory] = useState<'image' | 'video' | 'audio' | 'content'>(
    initialCategory || 'image'
  );
  const [selectedTool, setSelectedTool] = useState<string>(initialToolId || 'ai_image_gen');
  const [prompt, setPrompt] = useState<string>(initialPrompt || '');
  const [language, setLanguage] = useState<string>('English');
  const [context, setContext] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');

  // Upgraded 20-Voice TTS Actor State (10 Male + 10 Female)
  const [voiceActors, setVoiceActors] = useState<VoiceActorProfile[]>(VIZORA_20_VOICE_ACTORS);
  const [voicesMeta, setVoicesMeta] = useState<{
    source: string;
    apiAvailableCount: number;
    warning?: string;
  }>({ source: 'catalog_loading', apiAvailableCount: 0 });
  const [selectedVoiceProfileId, setSelectedVoiceProfileId] = useState<string>(
    VIZORA_20_VOICE_ACTORS[0].id
  );
  const [voiceStyleId, setVoiceStyleId] = useState<string>(VOICE_DELIVERY_STYLES[0].id);
  const [speechSpeed, setSpeechSpeed] = useState<number>(1.0);
  const [pitchSemitones, setPitchSemitones] = useState<number>(0);
  const [speechVolume, setSpeechVolume] = useState<number>(1.0);
  const [audioOutputFormat, setAudioOutputFormat] = useState<AudioOutputFormat>('mp3');
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewEngineLabel, setPreviewEngineLabel] = useState<string | null>(null);
  const [voiceDropdownOpen, setVoiceDropdownOpen] = useState<boolean>(false);

  // Circuit breaker & Tier 2 / Tier 3 Fallback status
  const [geminiCircuit, setGeminiCircuit] = useState<{
    open: boolean;
    openUntil: string | null;
    remainingSeconds: number;
    category: string | null;
    reason: string | null;
  } | null>(null);
  const [alternativeProviders, setAlternativeProviders] = useState<string[]>([]);
  const [browserFallbackRecommended, setBrowserFallbackRecommended] = useState<boolean>(false);

  // Tier 3 Browser Speech Synthesis state (free, zero credits, never claimed as Studio AI)
  const [browserSupported, setBrowserSupported] = useState<boolean>(false);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [browserSpeakingId, setBrowserSpeakingId] = useState<string | null>(null);
  const [browserPaused, setBrowserPaused] = useState<boolean>(false);
  const [browserVoiceLabel, setBrowserVoiceLabel] = useState<string | null>(null);

  // Generated audio player controls
  const generatedAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isGeneratedPlaying, setIsGeneratedPlaying] = useState<boolean>(false);

  // Upgraded Lyria Music State
  const [musicPresetId, setMusicPresetId] = useState<string>(MUSIC_PRESETS[0].id);
  const [lyriaModelId, setLyriaModelId] = useState<string>(LYRIA_MODELS[0].id);

  // Uploaded media for Image-to-Image / BG removal / Audio transcription
  const [uploadedImageBase64, setUploadedImageBase64] = useState<string | null>(null);
  const [uploadedImageMime, setUploadedImageMime] = useState<string>('image/png');
  const [uploadedAudioBase64, setUploadedAudioBase64] = useState<string | null>(null);
  const [uploadedAudioMime, setUploadedAudioMime] = useState<string>('audio/mp3');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const [outputResult, setOutputResult] = useState<string | null>(null);
  const [outputSrt, setOutputSrt] = useState<string | null>(null);
  const [outputAudioUrl, setOutputAudioUrl] = useState<string | null>(null);
  const [outputAudioDownloadUrl, setOutputAudioDownloadUrl] = useState<string | null>(null);
  const [outputAudioMeta, setOutputAudioMeta] = useState<{
    actorName?: string;
    styleLabel?: string;
    model?: string;
    engineUsed?: string;
    engineLabel?: string;
    format?: AudioOutputFormat;
    durationSec?: number | null;
    language?: string;
    presetLabel?: string;
    creditStatus?: string;
    fallbackUsed?: boolean;
  } | null>(null);
  const [outputImageUrl, setOutputImageUrl] = useState<string | null>(null);
  const [outputVideoUrl, setOutputVideoUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [errorDiagnostic, setErrorDiagnostic] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const selectedVoiceActor = useMemo(
    () =>
      voiceActors.find((v) => v.id === selectedVoiceProfileId) ||
      VIZORA_20_VOICE_ACTORS[0],
    [voiceActors, selectedVoiceProfileId]
  );

  const maleVoiceActors = useMemo(
    () => voiceActors.filter((v) => v.gender === 'male'),
    [voiceActors]
  );
  const femaleVoiceActors = useMemo(
    () => voiceActors.filter((v) => v.gender === 'female'),
    [voiceActors]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { ok, data } = await safeFetchJson('/api/audio/voices');
      if (!cancelled && ok && data?.success && Array.isArray(data.voices)) {
        setVoiceActors(data.voices);
        setVoicesMeta({
          source: data.source || 'google_v1beta_voices',
          apiAvailableCount: Number(data.apiAvailableCount || 0),
          warning: data.warning,
        });
        if (data.geminiCircuit) setGeminiCircuit(data.geminiCircuit);
        if (Array.isArray(data.alternativeProviders)) {
          setAlternativeProviders(data.alternativeProviders);
        }
      }
    })();

    // Initialize Tier 3 Browser Speech Synthesis voices (works on desktop & Android mobile)
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (synth) {
      setBrowserSupported(true);
      const loadVoices = () => {
        try {
          setBrowserVoices(synth.getVoices());
        } catch {
          setBrowserVoices([]);
        }
      };
      loadVoices();
      synth.addEventListener?.('voiceschanged', loadVoices);
      return () => {
        cancelled = true;
        synth.removeEventListener?.('voiceschanged', loadVoices);
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        if (previewAudioRef.current) {
          previewAudioRef.current.pause();
          previewAudioRef.current = null;
        }
      };
    }

    return () => {
      cancelled = true;
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    };
  }, []);

  // Keep generated HTMLAudioElement volume synced with the volume slider
  useEffect(() => {
    if (generatedAudioRef.current) {
      generatedAudioRef.current.volume = Math.min(1, Math.max(0, speechVolume));
    }
  }, [speechVolume, outputAudioUrl]);

  const stopBrowserSpeech = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setBrowserSpeakingId(null);
    setBrowserPaused(false);
  };

  const togglePauseBrowserSpeech = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const synth = window.speechSynthesis;
    if (browserPaused) {
      synth.resume();
      setBrowserPaused(false);
    } else {
      synth.pause();
      setBrowserPaused(true);
    }
  };

  const pickBrowserVoice = (gender: 'male' | 'female', lang: string): SpeechSynthesisVoice | undefined => {
    const list =
      browserVoices.length > 0
        ? browserVoices
        : typeof window !== 'undefined' && window.speechSynthesis
        ? window.speechSynthesis.getVoices()
        : [];
    if (list.length === 0) return undefined;

    const lowerLang = lang.toLowerCase();
    const targetPrefixes =
      lowerLang.includes('hindi') || lowerLang.includes('hinglish')
        ? ['hi-in', 'hi', 'en-in', 'en-']
        : ['en-in', 'en-us', 'en-gb', 'en'];

    const femaleHints = ['female', 'woman', 'samantha', 'victoria', 'zira', 'hazel', 'heera', 'swara', 'neerja', 'kalpana', 'aditi', 'raveena', 'veena', 'google हिन्दी'];
    const maleHints = ['male', 'man', 'david', 'mark', 'daniel', 'rishi', 'prabhat', 'hemant', 'madhur', 'george', 'alex', 'fred'];
    const hints = gender === 'female' ? femaleHints : maleHints;

    for (const prefix of targetPrefixes) {
      const langMatches = list.filter((v) => v.lang.toLowerCase().startsWith(prefix));
      if (langMatches.length === 0) continue;
      const genderMatch = langMatches.find((v) =>
        hints.some((h) => v.name.toLowerCase().includes(h))
      );
      if (genderMatch) return genderMatch;
      return langMatches[0];
    }
    return list.find((v) => hints.some((h) => v.name.toLowerCase().includes(h))) || list[0];
  };

  const speakWithBrowserVoice = (
    textToSpeak: string,
    actor: VoiceActorProfile,
    speakingKey: string,
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      setPreviewError('Browser Speech Synthesis is not supported on this device.');
      return;
    }
    if (browserSpeakingId === speakingKey) {
      stopBrowserSpeech();
      return;
    }
    stopPreviewAudio();
    stopBrowserSpeech();
    if (generatedAudioRef.current) {
      generatedAudioRef.current.pause();
    }

    const clean = textToSpeak.trim() || actor.sampleText;
    const utterance = new SpeechSynthesisUtterance(clean);
    const chosen = pickBrowserVoice(actor.gender, language);
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang;
      setBrowserVoiceLabel(`${chosen.name} (${chosen.lang})`);
    } else {
      utterance.lang =
        language === 'Hindi' || language === 'Hinglish' ? 'hi-IN' : 'en-IN';
      setBrowserVoiceLabel(`Device Default (${utterance.lang})`);
    }
    // Map rate (0.5–1.75), pitch (-6..+6 semitones → 0.65..1.45), and volume (0..1)
    utterance.rate = Math.min(2, Math.max(0.5, speechSpeed));
    utterance.pitch = Math.min(1.5, Math.max(0.5, 1 + pitchSemitones * 0.065));
    utterance.volume = Math.min(1, Math.max(0.1, speechVolume));

    utterance.onend = () => {
      setBrowserSpeakingId(null);
      setBrowserPaused(false);
    };
    utterance.onerror = () => {
      setBrowserSpeakingId(null);
      setBrowserPaused(false);
      setPreviewError('Device speech playback could not start.');
    };

    setPreviewError(null);
    setBrowserSpeakingId(speakingKey);
    setBrowserPaused(false);
    window.speechSynthesis.speak(utterance);
  };

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      previewAudioRef.current = null;
    }
    setPreviewPlayingId(null);
  };

  const handleToggleGeneratedPlayback = async () => {
    const el = generatedAudioRef.current;
    if (!el) return;
    if (el.paused) {
      stopBrowserSpeech();
      stopPreviewAudio();
      el.volume = Math.min(1, Math.max(0, speechVolume));
      try {
        await el.play();
      } catch {
        setErrorMsg('Audio playback was blocked by the browser. Tap the player controls directly.');
      }
    } else {
      el.pause();
    }
  };

  const handlePreviewVoice = async (actor: VoiceActorProfile, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (previewPlayingId === actor.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    stopBrowserSpeech();
    setPreviewError(null);
    setPreviewEngineLabel(null);
    setPreviewLoadingId(actor.id);
    try {
      const { ok, data, error } = await safeFetchJson('/api/ai/tts/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceProfileId: actor.id,
          voice: actor.providerVoiceId,
          language,
          style: voiceStyleId,
        }),
      });
      if (data?.circuit) setGeminiCircuit(data.circuit);
      if (!ok || !data?.success || !data?.audioDataUrl) {
        if (data?.fallbackRecommended === 'browser_speech_synthesis') {
          setBrowserFallbackRecommended(true);
        }
        setPreviewError(data?.error || error || `Could not preview ${actor.displayName} via AI API.`);
        return;
      }
      setPreviewEngineLabel(data.engineLabel || 'Gemini AI TTS');
      const audio = new Audio(data.audioDataUrl);
      audio.volume = Math.min(1, Math.max(0, speechVolume));
      previewAudioRef.current = audio;
      setPreviewPlayingId(actor.id);
      audio.onended = () => setPreviewPlayingId(null);
      audio.onerror = () => {
        setPreviewPlayingId(null);
        setPreviewError(`Browser could not play preview audio for ${actor.displayName}.`);
      };
      await audio.play();
    } catch (err: any) {
      setPreviewError(err?.message || 'Voice preview failed.');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  useEffect(() => {
    if (initialCategory) setActiveCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (initialToolId) setSelectedTool(initialToolId);
  }, [initialToolId]);

  useEffect(() => {
    if (initialPrompt !== undefined && initialPrompt !== '') setPrompt(initialPrompt);
  }, [initialPrompt]);

  const toolCategories = [
    { id: 'image', label: 'AI Image Tools', icon: ImageIcon },
    { id: 'video', label: 'AI Video Tools', icon: Video },
    { id: 'audio', label: 'AI Audio Tools', icon: Mic },
    { id: 'content', label: 'AI Content Tools', icon: FileText },
  ] as const;

  const categoryTools = aiTools.filter((t) => t.category === activeCategory);
  const currentToolObj =
    aiTools.find((t) => t.toolId === selectedTool) || categoryTools[0] || aiTools[0];
  const isAdminSession = Boolean(getAdminAuthToken()) || user.role === 'admin';
  const requiredCredits = currentToolObj ? currentToolObj.creditCost : 1;
  const isFavourite = (user.favouriteTools || []).includes(currentToolObj.toolId);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, acceptType: 'image' | 'audio') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (acceptType === 'image') {
        setUploadedImageBase64(dataUrl);
        setUploadedImageMime(file.type || 'image/png');
      } else {
        setUploadedAudioBase64(dataUrl);
        setUploadedAudioMime(file.type || 'audio/mp3');
      }
    };
    reader.readAsDataURL(file);
  };

  // Client-side Canvas Chroma Background Cutout for fast local background removal
  const runClientBackgroundCutout = (dataUrl: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 800;
        canvas.height = img.naturalHeight || 800;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        const r0 = d[0], g0 = d[1], b0 = d[2];
        const tol = 48;
        for (let i = 0; i < d.length; i += 4) {
          const dist = Math.hypot(d[i] - r0, d[i + 1] - g0, d[i + 2] - b0);
          if (dist < tol) d[i + 3] = 0;
          else if (dist < tol + 18) d[i + 3] = Math.round(((dist - tol) / 18) * 255);
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode uploaded image.'));
      img.src = dataUrl;
    });
  };

  const handleExecuteAI = async () => {
    if (!currentToolObj.enabled) {
      setErrorMsg(`${currentToolObj.toolName} is currently disabled by administrator.`);
      return;
    }

    if (!prompt.trim() && !uploadedAudioBase64 && !uploadedImageBase64) {
      setErrorMsg('Please enter a prompt or upload media to process.');
      return;
    }

    if (!isAdminSession && user.aiCreditsBalance < requiredCredits) {
      setErrorStatus('insufficient_credits');
      setErrorMsg(
        user.aiCreditsBalance === 0
          ? `Your 20 free credits have been used. Please upgrade your subscription or top up credits to use ${currentToolObj.toolName}.`
          : `Insufficient AI Credits. Balance: ${user.aiCreditsBalance}, required: ${requiredCredits}. Please top up your Credit Wallet.`
      );
      return;
    }

    if (inFlightRef.current || isProcessing) return;
    inFlightRef.current = true;
    setIsProcessing(true);
    setErrorMsg(null);
    setErrorStatus(null);
    setErrorDiagnostic(null);
    setBrowserFallbackRecommended(false);
    setPreviewError(null);
    setIsGeneratedPlaying(false);
    setOutputResult(null);
    setOutputSrt(null);
    setOutputAudioUrl(null);
    setOutputAudioDownloadUrl(null);
    setOutputAudioMeta(null);
    setOutputImageUrl(null);
    setOutputVideoUrl(null);

    try {
      const toolId = currentToolObj.toolId;
      const authHeaders = await getRequestAuthHeaders(true);
      const baseAuthPayload = {
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        requestId: generateRequestId(),
        toolId,
        toolName: currentToolObj.toolName,
      };

      // 1. Client-side interactive Background Remover if image uploaded without requiring paid image model
      if (toolId === 'ai_bg_remover' && uploadedImageBase64) {
        const cutoutUrl = await runClientBackgroundCutout(uploadedImageBase64);
        const charged = isAdminSession ? 0 : requiredCredits;
        if (!isAdminSession && charged > 0) {
          store.deductCredits(charged, currentToolObj.toolName, `Background removal: ${uploadedFileName}`);
        }
        setOutputImageUrl(cutoutUrl);
        setOutputResult('Transparent PNG cutout created cleanly. Ready for download or Photo Editor.');
        const proj: AIProject = {
          id: `proj_ai_${Date.now()}`,
          userId: user.id,
          title: `BG Removed: ${uploadedFileName || 'Image'}`,
          type: 'ai',
          thumbnailUrl: cutoutUrl,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          sizeMB: 1.4,
          isDraft: false,
          data: {
            tool: currentToolObj.toolName,
            toolId,
            category: 'image',
            prompt: prompt || uploadedFileName || 'Background Removal',
            outputResult: 'Transparent PNG cutout',
            outputImageUrl: cutoutUrl,
            creditsUsed: charged,
          },
        };
        store.saveProject(proj);
        store.addMediaItem({
          title: proj.title,
          mediaType: 'image',
          sourceStudio: 'ai',
          fileFormat: 'png',
          url: cutoutUrl,
          thumbnailUrl: cutoutUrl,
          sizeMB: 1.4,
          tags: ['cutout', 'transparent'],
        });
        store.addGenerationHistory({
          id: `gen_${Date.now()}`,
          userId: user.id,
          projectId: proj.id,
          projectName: proj.title,
          projectType: 'image',
          toolId,
          toolName: currentToolObj.toolName,
          prompt: prompt || uploadedFileName || 'Background Removal',
          previewUrl: cutoutUrl,
          outputText: 'Transparent PNG generated',
          status: 'completed',
          usedCredits: charged,
          createdAt: new Date().toISOString(),
        });
        setNotification(
          isAdminSession
            ? 'Completed cleanly (Admin Unlimited Credits).'
            : `Completed! ${charged} Credits deducted.`
        );
        setIsProcessing(false);
        return;
      }

      // 1b. AI Text-to-Video (Async Job Polling supported for Vercel & Local Server)
      if (toolId === 'ai_video_gen') {
        const { ok, data, error } = await safeFetchJson('/api/ai/video', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            prompt,
            aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
            duration: '5s',
            resolution: '720p',
            imageBase64: uploadedImageBase64,
            imageMimeType: uploadedImageMime,
          }),
        });
        if (!ok || !data?.success) {
          if (typeof data?.creditsBalance === 'number') {
            store.syncCreditsFromServer(
              data.creditsBalance,
              data.refunded ? 'refund' : undefined,
              currentToolObj.toolName,
              data.refunded ? 0 : undefined,
              data.error
            );
          }
          if (data?.historyItem) store.addGenerationHistory(data.historyItem);
          setErrorStatus(data?.status || 'api_error');
          setErrorMsg(data?.error || error || 'AI Video generation failed.');
          setIsProcessing(false);
          return;
        }

        let resolvedVideoUrl = data.videoUrl as string | undefined;
        let resolvedBalance = data.creditsBalance as number | undefined;
        let resolvedUsed = (data.creditsUsed as number | undefined) ?? requiredCredits;
        let resolvedHistory = data.historyItem;

        if (!resolvedVideoUrl && data.status === 'processing' && data.jobId) {
          setNotification('AI Video job queued — rendering frames...');
          const pollHeaders = await getRequestAuthHeaders(false);
          for (let attempt = 0; attempt < 28; attempt++) {
            await new Promise((r) => setTimeout(r, 2500));
            const pollRes = await safeFetchJson(`/api/ai/jobs/${data.jobId}`, {
              headers: pollHeaders,
            });
            if (!pollRes.ok) continue;
            const job = pollRes.data;
            if (typeof job?.creditsBalance === 'number') resolvedBalance = job.creditsBalance;
            if (job?.status === 'completed' && job?.videoUrl) {
              resolvedVideoUrl = job.videoUrl;
              resolvedUsed = job.creditsUsed ?? resolvedUsed;
              resolvedHistory = job.historyItem || resolvedHistory;
              break;
            }
            if (job?.status === 'failed') {
              if (typeof job?.creditsBalance === 'number') {
                store.syncCreditsFromServer(job.creditsBalance);
              }
              if (job?.historyItem) store.addGenerationHistory(job.historyItem);
              setErrorStatus('api_error');
              setErrorMsg(job?.error || 'AI Video rendering failed; any deducted credits were refunded.');
              setIsProcessing(false);
              return;
            }
          }
        }

        if (!resolvedVideoUrl) {
          setErrorStatus('api_error');
          setErrorMsg('AI Video job is still processing. Check Generation History shortly or try again.');
          setIsProcessing(false);
          return;
        }

        if (typeof resolvedBalance === 'number') {
          store.syncCreditsFromServer(
            resolvedBalance,
            resolvedUsed > 0 ? 'deduction' : undefined,
            currentToolObj.toolName,
            resolvedUsed > 0 ? -resolvedUsed : undefined,
            `AI Video: ${prompt.slice(0, 32)}`
          );
        }
        setOutputVideoUrl(resolvedVideoUrl);
        setOutputResult(`Generated AI video clip (${aspectRatio}). Ready to import into Video Studio.`);
        store.addMediaItem({
          title: `AI Video: ${prompt.slice(0, 26)}`,
          mediaType: 'video',
          sourceStudio: 'ai',
          fileFormat: 'mp4',
          url: resolvedVideoUrl,
          sizeMB: 6.5,
          tags: ['ai-video', 'omni'],
        });
        if (resolvedHistory) store.addGenerationHistory(resolvedHistory);
        setNotification(
          isAdminSession || resolvedUsed === 0
            ? 'AI Video ready (Admin Unlimited Credits).'
            : `AI Video ready! ${resolvedUsed} Credits deducted.`
        );
        setIsProcessing(false);
        return;
      }

      // 1c. AI Music (Lyria 4 / 3 Clip / 3 Pro / 3.5 via v1beta Interactions)
      if (toolId === 'ai_music_gen') {
        const selectedPreset = MUSIC_PRESETS.find((p) => p.id === musicPresetId);
        const { ok, data, error } = await safeFetchJson('/api/ai/music', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            prompt,
            mood: selectedPreset?.label || context || 'commercial',
            presetId: musicPresetId,
            model: lyriaModelId,
            outputFormat: audioOutputFormat,
          }),
        });
        if (!ok || !data?.success) {
          if (typeof data?.creditsBalance === 'number') {
            store.syncCreditsFromServer(
              data.creditsBalance,
              data.refunded ? 'refund' : undefined,
              currentToolObj.toolName,
              data.refunded ? 0 : undefined,
              data.error
            );
          }
          if (data?.historyItem) store.addGenerationHistory(data.historyItem);
          setErrorStatus(data?.status || 'api_error');
          setErrorDiagnostic(data?.adminDiagnostic || null);
          setErrorMsg(data?.error || error || 'AI Music generation failed.');
          setIsProcessing(false);
          inFlightRef.current = false;
          return;
        }
        store.syncCreditsFromServer(
          data.creditsBalance,
          'deduction',
          currentToolObj.toolName,
          -data.creditsUsed,
          `AI Music (${data.model}): ${prompt.slice(0, 28)}`
        );
        setOutputAudioUrl(data.audioDataUrl);
        setOutputAudioDownloadUrl(data.downloadUrl || data.audioDataUrl);
        setOutputAudioMeta({
          model: data.model,
          format: data.format || audioOutputFormat,
          durationSec: data.durationSec ?? null,
          presetLabel: data.presetLabel || selectedPreset?.label,
          creditStatus: data.bypassedCredits ? 'Admin Unlimited' : `${data.creditsUsed} credits deducted`,
        });
        setOutputResult(
          data.lyrics ||
            `Generated ${data.presetLabel || 'custom'} music track via ${data.model} (${(data.format || audioOutputFormat).toUpperCase()}).`
        );
        store.addMediaItem({
          title: `AI Music (${data.presetLabel || 'BGM'}): ${prompt.slice(0, 22)}`,
          mediaType: 'audio',
          sourceStudio: 'ai',
          fileFormat: data.format || audioOutputFormat,
          url: data.audioDataUrl,
          sizeMB: 1.8,
          tags: ['music', 'lyria', musicPresetId],
        });
        if (data.historyItem) store.addGenerationHistory(data.historyItem);
        setNotification(
          isAdminSession || data.creditsUsed === 0
            ? 'Music track generated (Admin Unlimited Credits).'
            : `Music track generated! ${data.creditsUsed} Credits deducted.`
        );
        setIsProcessing(false);
        inFlightRef.current = false;
        return;
      }

      // 2. TTS Voiceover & Multi-Speaker Dialogue Route (20 Verified Actors)
      if (toolId === 'ai_voice_gen' || toolId === 'ai_dialogue_gen') {
        const ttsMode = toolId === 'ai_dialogue_gen' ? 'dialogue' : 'single';
        const selectedStyleObj = VOICE_DELIVERY_STYLES.find((s) => s.id === voiceStyleId);
        const { ok, data, error } = await safeFetchJson('/api/ai/tts', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            text: prompt,
            voice: selectedVoiceActor.providerVoiceId,
            voiceProfileId: selectedVoiceActor.id,
            style: voiceStyleId,
            language,
            speed: speechSpeed,
            pitchSemitones,
            volume: speechVolume,
            outputFormat: audioOutputFormat,
            mode: ttsMode,
          }),
        });
        if (data?.circuit) setGeminiCircuit(data.circuit);
        if (Array.isArray(data?.configuredAlternatives)) {
          setAlternativeProviders(data.configuredAlternatives);
        }
        if (!ok || !data?.success) {
          if (typeof data?.creditsBalance === 'number') {
            store.syncCreditsFromServer(
              data.creditsBalance,
              data.refunded ? 'refund' : undefined,
              currentToolObj.toolName,
              data.refunded ? 0 : undefined,
              data.error
            );
          }
          if (data?.fallbackRecommended === 'browser_speech_synthesis') {
            setBrowserFallbackRecommended(true);
          }
          if (data?.historyItem) store.addGenerationHistory(data.historyItem);
          setErrorStatus(data?.status || 'api_error');
          setErrorDiagnostic(data?.adminDiagnostic || null);
          setErrorMsg(data?.error || error || 'Voice generation failed.');
          setIsProcessing(false);
          inFlightRef.current = false;
          return;
        }

        store.syncCreditsFromServer(
          data.creditsBalance,
          'deduction',
          currentToolObj.toolName,
          -data.creditsUsed,
          ttsMode === 'dialogue'
            ? `Dialogue (${selectedVoiceActor.styleLabel} • ${language})`
            : `TTS (${selectedVoiceActor.styleLabel} • ${language})`
        );
        setOutputAudioUrl(data.audioDataUrl);
        setOutputAudioDownloadUrl(data.audioDataUrl);
        setOutputAudioMeta({
          actorName: `${data.voiceStyleLabel || selectedVoiceActor.styleLabel} (${data.voiceActorName || selectedVoiceActor.displayName})`,
          styleLabel: selectedStyleObj?.label || voiceStyleId,
          model: data.model,
          engineUsed: data.engineUsed,
          engineLabel: data.engineLabel || (data.engineUsed === 'gemini-tts' ? 'Gemini AI TTS (Studio Neural)' : data.engineUsed),
          format: data.format || audioOutputFormat,
          durationSec: data.durationSec ?? null,
          language,
          fallbackUsed: Boolean(data.fallbackUsed),
          creditStatus: data.bypassedCredits ? 'Admin Unlimited' : `${data.creditsUsed} credits deducted`,
        });
        setOutputResult(
          ttsMode === 'dialogue'
            ? `${(data.format || audioOutputFormat).toUpperCase()} multi-speaker dialogue generated via ${data.engineLabel || data.model} with ${selectedVoiceActor.styleLabel} (${selectedVoiceActor.displayName}, ${language}).`
            : `${(data.format || audioOutputFormat).toUpperCase()} voiceover generated via ${data.engineLabel || data.model} with ${selectedVoiceActor.styleLabel} (${selectedVoiceActor.displayName}, ${language}, ${selectedStyleObj?.label || voiceStyleId}, ${speechSpeed.toFixed(2)}x, pitch ${pitchSemitones >= 0 ? '+' : ''}${pitchSemitones}st, volume ${Math.round(speechVolume * 100)}%).`
        );
        const aiProj: AIProject = {
          id: `proj_ai_${Date.now()}`,
          userId: user.id,
          title:
            ttsMode === 'dialogue'
              ? `Dialogue (${selectedVoiceActor.displayName}): ${prompt.slice(0, 22)}`
              : `Voiceover (${selectedVoiceActor.displayName}): ${prompt.slice(0, 22)}`,
          type: 'ai',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          sizeMB: 1.2,
          isDraft: false,
          data: {
            tool: currentToolObj.toolName,
            toolId,
            category: 'audio',
            prompt,
            language,
            outputResult:
              ttsMode === 'dialogue'
                ? `Multi-Speaker Dialogue (${selectedVoiceActor.displayName} • ${language})`
                : `Voiceover (${selectedVoiceActor.displayName} — ${selectedVoiceActor.styleLabel})`,
            outputAudioUrl: data.audioDataUrl,
            creditsUsed: data.creditsUsed,
          },
        };
        store.saveProject(aiProj);
        store.addMediaItem({
          title: aiProj.title,
          mediaType: 'audio',
          sourceStudio: 'ai',
          fileFormat: data.format || audioOutputFormat,
          url: data.audioDataUrl,
          sizeMB: 1.2,
          tags: ['tts', ttsMode, language.toLowerCase(), selectedVoiceActor.displayName.toLowerCase()],
        });
        if (data.historyItem) store.addGenerationHistory({ ...data.historyItem, projectId: aiProj.id });
        setNotification(
          isAdminSession || data.creditsUsed === 0
            ? 'Voice audio ready (Admin Unlimited Credits).'
            : `Voice audio ready! ${data.creditsUsed} Credits deducted.`
        );
        setIsProcessing(false);
        inFlightRef.current = false;
        return;
      }

      // 3. ASR Transcription & Auto Captions Route
      if (toolId === 'ai_auto_captions' || toolId === 'ai_transcribe') {
        const { ok, data, error } = await safeFetchJson('/api/ai/transcribe', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            audioBase64: uploadedAudioBase64,
            mimeType: uploadedAudioMime,
            dialogueText: prompt,
            language,
          }),
        });
        if (!ok || !data?.success) {
          if (typeof data?.creditsBalance === 'number') {
            store.syncCreditsFromServer(
              data.creditsBalance,
              data.refunded ? 'refund' : undefined,
              currentToolObj.toolName,
              data.refunded ? 0 : undefined,
              data.error
            );
          }
          if (data?.historyItem) store.addGenerationHistory(data.historyItem);
          setErrorStatus(data?.status || 'api_error');
          setErrorMsg(data?.error || error || 'Transcription API error.');
          setIsProcessing(false);
          return;
        }

        store.syncCreditsFromServer(
          data.creditsBalance,
          'deduction',
          currentToolObj.toolName,
          -data.creditsUsed,
          `ASR Subtitles (${language})`
        );
        setOutputResult(data.text || data.srt || 'Transcription complete.');
        if (data.srt) setOutputSrt(data.srt);
        const aiProj: AIProject = {
          id: `proj_ai_${Date.now()}`,
          userId: user.id,
          title: `Subtitles (${language})`,
          type: 'ai',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          sizeMB: 0.2,
          isDraft: false,
          data: {
            tool: currentToolObj.toolName,
            toolId,
            category: activeCategory,
            prompt: prompt || uploadedFileName,
            language,
            outputResult: data.srt || data.text,
            creditsUsed: data.creditsUsed,
          },
        };
        store.saveProject(aiProj);
        if (data.historyItem) store.addGenerationHistory({ ...data.historyItem, projectId: aiProj.id });
        setNotification(`Subtitles generated! ${data.creditsUsed} Credits deducted.`);
        setIsProcessing(false);
        return;
      }

      // 4. AI Image Generation / Editing Route
      if (activeCategory === 'image') {
        const operationMap: Record<string, string> = {
          ai_image_gen: 'text_to_image',
          ai_img2img: 'image_to_image',
          ai_bg_generator: 'bg_replace',
          ai_photo_enhancer: 'photo_enhancer',
          ai_upscaler: 'upscaler',
          ai_object_removal: 'object_removal',
          ai_social_post: 'social_post',
          ai_thumbnail_gen: 'thumbnail_gen',
          ai_bg_remover: 'bg_replace',
        };
        const { ok, data, error } = await safeFetchJson('/api/ai/image', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            prompt,
            aspectRatio,
            style: context || 'photorealistic studio lighting',
            operation: operationMap[toolId] || 'text_to_image',
            imageBase64: uploadedImageBase64,
            imageMimeType: uploadedImageMime,
          }),
        });
        if (!ok || !data?.success) {
          if (typeof data?.creditsBalance === 'number') {
            store.syncCreditsFromServer(
              data.creditsBalance,
              data.refunded ? 'refund' : undefined,
              currentToolObj.toolName,
              data.refunded ? 0 : undefined,
              data.error
            );
          }
          if (data?.historyItem) store.addGenerationHistory(data.historyItem);
          setErrorStatus(data?.status || 'api_error');
          setErrorMsg(data?.error || error || 'Image generation failed.');
          setIsProcessing(false);
          return;
        }

        store.syncCreditsFromServer(
          data.creditsBalance,
          'deduction',
          currentToolObj.toolName,
          -data.creditsUsed,
          `Image Studio: ${prompt.slice(0, 32)}`
        );
        setOutputImageUrl(data.imageUrl);
        setOutputResult(`Generated high-resolution ${aspectRatio} asset.`);
        const aiProj: AIProject = {
          id: `proj_ai_${Date.now()}`,
          userId: user.id,
          title: `${currentToolObj.toolName}: ${prompt.slice(0, 24)}`,
          type: 'ai',
          thumbnailUrl: data.imageUrl,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          sizeMB: 2.1,
          isDraft: false,
          data: {
            tool: currentToolObj.toolName,
            toolId,
            category: 'image',
            prompt,
            outputResult: `Generated ${aspectRatio} image`,
            outputImageUrl: data.imageUrl,
            creditsUsed: data.creditsUsed,
          },
        };
        store.saveProject(aiProj);
        store.addMediaItem({
          title: aiProj.title,
          mediaType: 'image',
          sourceStudio: 'ai',
          fileFormat: 'png',
          url: data.imageUrl,
          thumbnailUrl: data.imageUrl,
          sizeMB: 2.1,
          tags: ['ai-image', aspectRatio],
        });
        if (data.historyItem) store.addGenerationHistory({ ...data.historyItem, projectId: aiProj.id });
        setNotification(`Image generated! ${data.creditsUsed} Credits deducted.`);
        setIsProcessing(false);
        return;
      }

      // 5. AI Content / Video Script / Ad Copy / Product Description Route
      const contentToolMap: Record<string, string> = {
        ai_insta_caption: 'instagram_caption',
        ai_yt_titles: 'youtube_title',
        ai_script_writer: 'video_script',
        ai_ad_copy: 'ad_copy',
        ai_product_desc: 'product_description',
        ai_social_ideas: 'social_ideas',
        ai_thumbnail_ideas: 'thumbnail_ideas',
        ai_video_summary: 'video_summary',
        ai_silence_removal: 'silence_removal_plan',
        ai_reels_creator: 'video_script',
        ai_audio_cleanup: 'audio_cleanup',
      };

      const { ok, data, error } = await safeFetchJson('/api/ai/content', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          ...baseAuthPayload,
          tool: contentToolMap[toolId] || 'instagram_caption',
          prompt,
          language,
          context,
        }),
      });

      if (!ok || !data?.success) {
        if (typeof data?.creditsBalance === 'number') {
          store.syncCreditsFromServer(
            data.creditsBalance,
            data.refunded ? 'refund' : undefined,
            currentToolObj.toolName,
            data.refunded ? 0 : undefined,
            data.error
          );
        }
        if (data?.historyItem) store.addGenerationHistory(data.historyItem);
        setErrorStatus(data?.status || 'api_error');
        setErrorMsg(data?.error || error || 'AI Content generation failed.');
        setIsProcessing(false);
        return;
      }

      store.syncCreditsFromServer(
        data.creditsBalance,
        'deduction',
        currentToolObj.toolName,
        -data.creditsUsed,
        `Generated ${currentToolObj.toolName}`
      );
      setOutputResult(data.result);

      const aiProj: AIProject = {
        id: `proj_ai_${Date.now()}`,
        userId: user.id,
        title: `${currentToolObj.toolName}: ${prompt.slice(0, 24)}`,
        type: 'content',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        sizeMB: 0.2,
        isDraft: false,
        data: {
          tool: currentToolObj.toolName,
          toolId,
          category: activeCategory,
          prompt,
          language,
          outputResult: data.result,
          creditsUsed: data.creditsUsed,
        },
      };
      store.saveProject(aiProj);
      if (data.historyItem) store.addGenerationHistory({ ...data.historyItem, projectId: aiProj.id });
      setNotification(`Generated & saved to History! ${data.creditsUsed} Credits deducted.`);
    } catch (err: any) {
      console.error(err);
      setErrorStatus('api_error');
      setErrorMsg(err?.message || 'Unable to reach AI processing server.');
    } finally {
      setIsProcessing(false);
      inFlightRef.current = false;
    }
  };

  const copyToClipboard = () => {
    const text = outputSrt || outputResult;
    if (text) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const downloadSrt = () => {
    if (!outputSrt) return;
    const blob = new Blob([outputSrt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vizora_subtitles_${Date.now()}.srt`;
    a.click();
  };

  return (
    <div className={compactHeader ? 'space-y-6' : 'bg-slate-50 min-h-screen py-8 px-4 sm:px-6 lg:px-8'}>
      {notification && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      {!compactHeader && (
        <div className="max-w-7xl mx-auto mb-8 bg-gradient-to-r from-blue-700 via-indigo-700 to-purple-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
          <div className="relative z-10 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white/15 text-white text-xs font-bold uppercase tracking-wider mb-3">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Server-Verified Generative AI Suite
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight font-['Space_Grotesk']">
              AI Image, Video, Audio & Content Studio
            </h2>
            <p className="text-xs sm:text-sm text-blue-100 mt-2 leading-relaxed">
              Every generation is automatically recorded in your Customer Projects & Generation
              History. Failed or unconfigured API calls automatically refund your credits.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-semibold">
              <span className="flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-xl tabular-nums">
                <Coins className="w-4 h-4 text-amber-400" />
                {isAdminSession ? (
                  <span className="text-emerald-300 font-bold">Admin Unlimited Credits</span>
                ) : (
                  <>
                    Available Balance:{' '}
                    <span className="text-amber-300 font-bold">{user.aiCreditsBalance} Credits</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className={`${compactHeader ? '' : 'max-w-7xl mx-auto'} grid grid-cols-1 lg:grid-cols-12 gap-6`}>
        {/* Left Sidebar: Tool Selector */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl p-2 shadow-xs border border-slate-200 grid grid-cols-2 gap-1">
            {toolCategories.map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    const firstTool = aiTools.find((t) => t.category === cat.id);
                    if (firstTool) setSelectedTool(firstTool.toolId);
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    activeCategory === cat.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {cat.label.replace('AI ', '')}
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl p-3 shadow-xs border border-slate-200 space-y-1.5 max-h-[540px] overflow-y-auto">
            {categoryTools.map((tool) => {
              const isSelected = currentToolObj.toolId === tool.toolId;
              return (
                <button
                  key={tool.toolId}
                  onClick={() => {
                    setSelectedTool(tool.toolId);
                    setOutputResult(null);
                    setOutputSrt(null);
                    setOutputAudioUrl(null);
                    setOutputImageUrl(null);
                    setOutputVideoUrl(null);
                    setErrorMsg(null);
                    setErrorStatus(null);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all ${
                    !tool.enabled
                      ? 'opacity-50 border-slate-100 bg-slate-50'
                      : isSelected
                      ? 'border-purple-600 bg-purple-50/70 ring-2 ring-purple-500/20'
                      : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-800">{tool.toolName}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 shrink-0 tabular-nums">
                      <Coins className="w-2.5 h-2.5" />
                      {tool.enabled ? `${tool.creditCost} cr` : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug line-clamp-2">
                    {tool.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Studio Canvas */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl p-6 shadow-xs border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 font-['Space_Grotesk']">
                  {currentToolObj.toolName}
                </h3>
                <p className="text-xs text-slate-500">{currentToolObj.description}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => store.toggleFavouriteTool(currentToolObj.toolId)}
                  className={`p-2 rounded-lg border text-xs flex items-center gap-1 ${
                    isFavourite
                      ? 'border-amber-300 bg-amber-50 text-amber-700'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                  }`}
                  title="Favourite this tool"
                >
                  <Star className={`w-3.5 h-3.5 ${isFavourite ? 'fill-amber-400 text-amber-500' : ''}`} />
                </button>
                <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-lg tabular-nums">
                  {isAdminSession ? (
                    <strong className="text-emerald-700">Admin Unlimited</strong>
                  ) : (
                    <>
                      Cost: <strong className="text-purple-700">{requiredCredits} Credits</strong>
                    </>
                  )}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {errorStatus === 'configuration_required' || errorStatus === 'billing_required' ? (
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    )}
                    <div className="space-y-0.5">
                      <p className="font-bold uppercase text-[10px] tracking-wider">
                        {errorStatus === 'configuration_required'
                          ? 'Configuration Required'
                          : errorStatus === 'billing_required'
                          ? 'Quota / Billing Required • Credits Refunded'
                          : errorStatus === 'quota_cooldown'
                          ? 'AI TTS Cooldown Active • Credits Protected'
                          : errorStatus === 'insufficient_credits'
                          ? 'Subscription or Credits Required'
                          : 'API Error • Credits Protected'}
                      </p>
                      <p>{errorMsg}</p>
                    </div>
                  </div>
                  {!isAdminSession && user.aiCreditsBalance <= 0 && onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('pricing')}
                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shrink-0"
                    >
                      Upgrade Plan / Buy Credits
                    </button>
                  )}
                </div>
                {(browserFallbackRecommended ||
                  currentToolObj.toolId === 'ai_voice_gen' ||
                  currentToolObj.toolId === 'ai_dialogue_gen') &&
                  browserSupported && (
                    <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-950 text-[11px] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          Free Instant Option: Browser Speech Synthesis (Basic Device Voice — Not Studio AI)
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-800 font-semibold text-[10px]">
                          0 Credits • No MP3 Export
                        </span>
                      </div>
                      <p className="text-blue-900/90 leading-snug">
                        Plays your text immediately using your phone or computer&apos;s built-in voice engine. Quality is basic compared to server neural AI voices, and no credits are charged.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) =>
                            speakWithBrowserVoice(prompt, selectedVoiceActor, '__fallback__', e)
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5"
                        >
                          {browserSpeakingId === '__fallback__' ? (
                            <>
                              <Square className="w-3 h-3 fill-current" />
                              Stop Device Voice
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current" />
                              Use Browser Voice
                            </>
                          )}
                        </button>
                        {browserSpeakingId === '__fallback__' && (
                          <button
                            type="button"
                            onClick={togglePauseBrowserSpeech}
                            className="px-3 py-1.5 rounded-lg bg-white border border-blue-300 text-blue-900 font-bold text-xs flex items-center gap-1.5"
                          >
                            {browserPaused ? (
                              <>
                                <Play className="w-3.5 h-3.5 fill-current" />
                                Resume
                              </>
                            ) : (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                Pause
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                {errorDiagnostic && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                    <span className="font-bold block mb-0.5">Diagnostic Details:</span>
                    {errorDiagnostic}
                  </div>
                )}
              </div>
            )}

            {/* Reference Image Upload for Image tools */}
            {activeCategory === 'image' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs">
                  <span className="font-bold text-slate-800 block">
                    Reference Image (Optional for Gen, Recommended for BG Removal / Enhance / Edit)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {uploadedImageBase64
                      ? `Loaded: ${uploadedFileName}`
                      : 'Supports PNG, JPG, WebP'}
                  </span>
                </div>
                <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-blue-500 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileUpload(e, 'image')}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {/* Audio Upload for ASR / Captions */}
            {(currentToolObj.toolId === 'ai_transcribe' ||
              currentToolObj.toolId === 'ai_auto_captions') && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs">
                  <span className="font-bold text-slate-800 block">
                    Upload Audio / Video Track for Speech Recognition (Optional)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {uploadedAudioBase64
                      ? `Loaded: ${uploadedFileName}`
                      : 'Or paste spoken dialogue below for instant timed subtitles'}
                  </span>
                </div>
                <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-purple-500 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5 text-purple-600" />
                  Upload Audio
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    onChange={(e) => handleFileUpload(e, 'audio')}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {/* Prompt Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Prompt / Dialogue / Product Details
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe what you want to generate, enhance, script, or transcribe..."
                className="w-full p-3.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500 leading-relaxed"
              />
            </div>

            {/* Dynamic Tool Parameters */}
            {currentToolObj.toolId === 'ai_voice_gen' ||
            currentToolObj.toolId === 'ai_dialogue_gen' ? (
              <div className="space-y-4">
                {/* 20 Verified AI Voice Actors Selector */}
                <div className="space-y-1.5 relative">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-purple-600" />
                      {currentToolObj.toolId === 'ai_dialogue_gen'
                        ? 'Primary Voice Actor (20 Verified Actors)'
                        : 'Select AI Voice Actor (10 Male + 10 Female)'}
                    </label>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {voicesMeta.source === 'google_v1beta_voices'
                        ? `${voicesMeta.apiAvailableCount}/20 Verified Live`
                        : 'Google Voices Catalog'}
                    </span>
                  </div>

                  {/* Selected Actor Card / Dropdown Trigger */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setVoiceDropdownOpen((o) => !o)}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {selectedVoiceActor.styleLabel}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {selectedVoiceActor.displayName} •{' '}
                          {selectedVoiceActor.gender === 'male' ? 'Male' : 'Female'}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                          {selectedVoiceActor.pitch} pitch
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">
                        {selectedVoiceActor.personality} • Languages:{' '}
                        {selectedVoiceActor.supportedLanguages.join(', ')}
                      </p>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handlePreviewVoice(selectedVoiceActor, e)}
                        disabled={previewLoadingId === selectedVoiceActor.id}
                        className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-xs font-bold flex items-center gap-1.5"
                        title="Preview via AI Server Engine"
                      >
                        {previewLoadingId === selectedVoiceActor.id ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : previewPlayingId === selectedVoiceActor.id ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                        {previewPlayingId === selectedVoiceActor.id ? 'Stop AI' : 'AI Preview'}
                      </button>
                      {browserSupported && (
                        <button
                          type="button"
                          onClick={(e) =>
                            speakWithBrowserVoice(
                              prompt.trim() || selectedVoiceActor.sampleText,
                              selectedVoiceActor,
                              `browser_${selectedVoiceActor.id}`,
                              e
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold flex items-center gap-1.5"
                          title="Free instant preview using your device's built-in voice (0 credits, basic quality)"
                        >
                          {browserSpeakingId === `browser_${selectedVoiceActor.id}` ? (
                            <Square className="w-3 h-3 fill-current" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          {browserSpeakingId === `browser_${selectedVoiceActor.id}`
                            ? 'Stop'
                            : 'Browser Preview'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setVoiceDropdownOpen((o) => !o)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                      >
                        {voiceDropdownOpen ? 'Close List' : 'Change Actor'}
                      </button>
                    </div>
                  </div>

                  {/* Active Engine & Circuit Status Bar */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                    <span className="font-bold text-slate-700">
                      Voice: <span className="text-purple-700">{selectedVoiceActor.styleLabel}</span> ({selectedVoiceActor.displayName})
                    </span>
                    <span className="text-slate-300">|</span>
                    <span
                      className={`font-semibold ${
                        geminiCircuit?.open ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {geminiCircuit?.open
                        ? `Tier 1 Gemini TTS: Cooldown (${geminiCircuit.remainingSeconds}s)`
                        : 'Tier 1: Gemini AI TTS Ready'}
                    </span>
                    {alternativeProviders.length > 0 && (
                      <>
                        <span className="text-slate-300">|</span>
                        <span className="text-blue-700 font-semibold">
                          Tier 2 Backup: {alternativeProviders.join(', ')}
                        </span>
                      </>
                    )}
                    {previewEngineLabel && (
                      <>
                        <span className="text-slate-300">|</span>
                        <span className="text-purple-700 font-semibold">
                          Last Preview: {previewEngineLabel}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Active Browser Speech Playback Banner (Honest Tier 3 Labeling) */}
                  {browserSpeakingId && (
                    <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-950 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">
                          Engine: Browser Speech Synthesis (Basic Device Voice — Not Studio AI)
                        </span>
                        {browserVoiceLabel && (
                          <span className="block text-[10px] text-blue-800">
                            Device voice: {browserVoiceLabel} • 0 credits used
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={togglePauseBrowserSpeech}
                          className="px-2.5 py-1 rounded bg-white border border-blue-300 text-blue-900 font-bold text-[10px] flex items-center gap-1"
                        >
                          {browserPaused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3" />}
                          {browserPaused ? 'Resume' : 'Pause'}
                        </button>
                        <button
                          type="button"
                          onClick={stopBrowserSpeech}
                          className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold text-[10px] flex items-center gap-1"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          Stop
                        </button>
                      </div>
                    </div>
                  )}

                  {previewError && (
                    <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{previewError}</span>
                      </span>
                      {browserSupported && (
                        <button
                          type="button"
                          onClick={(e) =>
                            speakWithBrowserVoice(
                              selectedVoiceActor.sampleText,
                              selectedVoiceActor,
                              `browser_${selectedVoiceActor.id}`,
                              e
                            )
                          }
                          className="px-2 py-1 rounded bg-blue-600 text-white font-bold text-[10px] shrink-0"
                        >
                          Play Free Browser Preview
                        </button>
                      )}
                    </div>
                  )}

                  {/* Grouped Male (10) & Female (10) Voice Actor Picker */}
                  {voiceDropdownOpen && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-4 max-h-[380px] overflow-y-auto shadow-lg">
                      {([
                        { title: `MALE VOICES (${maleVoiceActors.length})`, list: maleVoiceActors },
                        { title: `FEMALE VOICES (${femaleVoiceActors.length})`, list: femaleVoiceActors },
                      ] as const).map((group) => (
                        <div key={group.title} className="space-y-2">
                          <h4 className="text-[11px] font-black tracking-wider text-slate-600 uppercase px-1">
                            {group.title}
                          </h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {group.list.map((actor) => {
                              const isSelected = actor.id === selectedVoiceProfileId;
                              const isUnavailable = actor.available === false;
                              return (
                                <div
                                  key={actor.id}
                                  onClick={() => {
                                    if (isUnavailable) return;
                                    setSelectedVoiceProfileId(actor.id);
                                    setVoiceDropdownOpen(false);
                                  }}
                                  className={`p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                                    isUnavailable
                                      ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200'
                                      : isSelected
                                      ? 'cursor-pointer bg-blue-50 border-blue-500 ring-1 ring-blue-400'
                                      : 'cursor-pointer bg-white border-slate-200 hover:border-purple-400'
                                  }`}
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-bold text-slate-900">
                                        {actor.styleLabel}
                                      </span>
                                      <span className="text-[10px] font-mono text-slate-500">
                                        ({actor.displayName})
                                      </span>
                                    </div>
                                    <p className="text-[10px] text-slate-600">
                                      {actor.gender === 'male' ? 'Male' : 'Female'} • {actor.pitch} pitch •{' '}
                                      {actor.supportedLanguages.join(' / ')}
                                    </p>
                                    <p className="text-[10px] text-slate-500 line-clamp-2">
                                      {actor.personality}
                                    </p>
                                    {actor.verifiedFromApi && (
                                      <span className="inline-block text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                        API Verified
                                      </span>
                                    )}
                                    {isUnavailable && (
                                      <span className="inline-block text-[9px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.2 rounded">
                                        Unavailable
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-col gap-1 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isUnavailable || previewLoadingId === actor.id}
                                      onClick={(e) => handlePreviewVoice(actor, e)}
                                      title={`AI Server Preview for ${actor.styleLabel}`}
                                      className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-[10px] font-bold flex items-center justify-center gap-1"
                                    >
                                      {previewLoadingId === actor.id ? (
                                        <RefreshCw className="w-3 h-3 animate-spin" />
                                      ) : previewPlayingId === actor.id ? (
                                        <Square className="w-2.5 h-2.5 fill-current" />
                                      ) : (
                                        <Play className="w-2.5 h-2.5 fill-current" />
                                      )}
                                      AI
                                    </button>
                                    {browserSupported && (
                                      <button
                                        type="button"
                                        onClick={(e) =>
                                          speakWithBrowserVoice(
                                            actor.sampleText,
                                            actor,
                                            `browser_${actor.id}`,
                                            e
                                          )
                                        }
                                        title={`Free Browser Voice Preview (0 credits, basic device voice)`}
                                        className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[10px] font-bold flex items-center justify-center gap-1"
                                      >
                                        {browserSpeakingId === `browser_${actor.id}` ? (
                                          <Square className="w-2.5 h-2.5 fill-current" />
                                        ) : (
                                          <Volume2 className="w-3 h-3" />
                                        )}
                                        Free
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Language, Delivery Style, Format */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Languages className="w-3.5 h-3.5 text-blue-600" />
                      Language
                    </label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="Hindi">Hindi (हिन्दी)</option>
                      <option value="English">English</option>
                      <option value="Hinglish">Hinglish (Hindi + English)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Delivery Style (10)
                    </label>
                    <select
                      value={voiceStyleId}
                      onChange={(e) => setVoiceStyleId(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      {VOICE_DELIVERY_STYLES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Audio Format
                    </label>
                    <select
                      value={audioOutputFormat}
                      onChange={(e) => setAudioOutputFormat(e.target.value as AudioOutputFormat)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="mp3">MP3 (Compact 192 kbps)</option>
                      <option value="wav">WAV (Studio Lossless)</option>
                    </select>
                  </div>
                </div>

                {/* Speed, Pitch & Volume DSP Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                      <span className="flex items-center gap-1">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                        Speech Speed
                      </span>
                      <span className="font-mono text-blue-700">{speechSpeed.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.75}
                      step={0.05}
                      value={speechSpeed}
                      onChange={(e) => setSpeechSpeed(parseFloat(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>0.5x Slow</span>
                      <span>1.0x Normal</span>
                      <span>1.75x Fast</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>Voice Pitch</span>
                      <span className="font-mono text-purple-700">
                        {pitchSemitones >= 0 ? `+${pitchSemitones}` : pitchSemitones} st
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-6}
                      max={6}
                      step={0.5}
                      value={pitchSemitones}
                      onChange={(e) => setPitchSemitones(parseFloat(e.target.value))}
                      className="w-full accent-purple-600"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>-6 Deeper</span>
                      <span>0 Natural</span>
                      <span>+6 Higher</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                      <span className="flex items-center gap-1">
                        <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
                        Output Volume
                      </span>
                      <span className="font-mono text-indigo-700">
                        {Math.round(speechVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.5}
                      step={0.05}
                      value={speechVolume}
                      onChange={(e) => setSpeechVolume(parseFloat(e.target.value))}
                      className="w-full accent-indigo-600"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>20% Soft</span>
                      <span>100%</span>
                      <span>150% Boost</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : currentToolObj.toolId === 'ai_music_gen' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Music className="w-3.5 h-3.5 text-purple-600" />
                      Music Preset / Mood
                    </label>
                    <select
                      value={musicPresetId}
                      onChange={(e) => setMusicPresetId(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      {MUSIC_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Lyria Engine Model
                    </label>
                    <select
                      value={lyriaModelId}
                      onChange={(e) => setLyriaModelId(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      {LYRIA_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel} ({m.durationHint})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Download Format
                    </label>
                    <select
                      value={audioOutputFormat}
                      onChange={(e) => setAudioOutputFormat(e.target.value as AudioOutputFormat)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="wav">WAV (Lossless Master)</option>
                      <option value="mp3">MP3 (192 kbps Web)</option>
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  {LYRIA_MODELS.find((m) => m.id === lyriaModelId)?.description} Credits are auto-refunded if upstream quota is unavailable.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Languages className="w-3.5 h-3.5 text-blue-600" />
                    Target Language
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="English">English</option>
                    <option value="Hindi (हिंदी)">Hindi (हिंदी)</option>
                    <option value="Hinglish (Conversational)">Hinglish (Conversational)</option>
                    <option value="Hindi & English (Bilingual)">Hindi & English (Bilingual)</option>
                  </select>
                </div>

                {activeCategory === 'image' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Output Aspect Ratio
                    </label>
                    <select
                      value={aspectRatio}
                      onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="1:1">1:1 (Square Post)</option>
                      <option value="16:9">16:9 (YouTube Thumbnail)</option>
                      <option value="9:16">9:16 (Reels / Story)</option>
                      <option value="4:5">4:5 (Instagram Portrait)</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Style / Tone / Platform Context
                    </label>
                    <input
                      type="text"
                      value={context}
                      onChange={(e) => setContext(e.target.value)}
                      placeholder="e.g. High-CTR, 60s Reel, D2C skincare, Cinematic"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                )}
              </div>
            )}

            <button
              onClick={handleExecuteAI}
              disabled={isProcessing || !currentToolObj.enabled}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Processing via Server AI Engine...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {isAdminSession
                    ? 'Generate & Auto-Save (Admin Unlimited)'
                    : `Generate & Auto-Save (${requiredCredits} Credits)`}
                </>
              )}
            </button>
          </div>

          {/* Output Card */}
          {(outputResult || outputAudioUrl || outputImageUrl || outputVideoUrl || outputSrt) && (
            <div className="bg-white rounded-2xl p-6 shadow-xs border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <span className="text-xs font-bold text-slate-800">
                    Saved to Generation History
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {outputImageUrl && (
                    <>
                      <a
                        href={outputImageUrl}
                        download={`vizora_ai_${Date.now()}.png`}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PNG
                      </a>
                      {onOpenInEditor && (
                        <button
                          onClick={() => onOpenInEditor('photo', { imageUrl: outputImageUrl })}
                          className="px-2.5 py-1.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Edit in Photo Studio
                        </button>
                      )}
                    </>
                  )}
                  {outputVideoUrl && (
                    <>
                      <a
                        href={outputVideoUrl}
                        download={`vizora_ai_video_${Date.now()}.mp4`}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download MP4
                      </a>
                      <button
                        onClick={() => {
                          store.setStudioHandoff({
                            targetStudio: 'video',
                            kind: 'video',
                            title: prompt.slice(0, 32) || 'AI Video Clip',
                            url: outputVideoUrl,
                          });
                          onNavigate?.('video-editor');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Film className="w-3.5 h-3.5" />
                        Add to Video Studio
                      </button>
                    </>
                  )}
                  {outputSrt && (
                    <button
                      onClick={downloadSrt}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .SRT
                    </button>
                  )}
                  {(outputResult || outputSrt) && (
                    <button
                      onClick={copyToClipboard}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              </div>

              {outputVideoUrl && (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950 p-2">
                  <video controls src={outputVideoUrl} className="w-full max-h-[420px] rounded-lg" />
                </div>
              )}

              {outputAudioUrl && (
                <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-purple-900 flex-wrap gap-2">
                    <span className="flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-purple-600" />
                      {outputAudioMeta?.actorName
                        ? outputAudioMeta.actorName
                        : `AI Audio (${currentToolObj.toolName})`}
                    </span>
                    <div className="flex items-center flex-wrap gap-2">
                      <a
                        href={outputAudioDownloadUrl || outputAudioUrl}
                        download={`vizora_audio_${Date.now()}.${
                          outputAudioMeta?.format ||
                          (outputAudioUrl.startsWith('data:audio/wav') ? 'wav' : 'mp3')
                        }`}
                        className="px-2.5 py-1 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Download{' '}
                        {(
                          outputAudioMeta?.format ||
                          (outputAudioUrl.startsWith('data:audio/wav') ? 'wav' : 'mp3')
                        ).toUpperCase()}
                      </a>
                      <button
                        type="button"
                        onClick={handleExecuteAI}
                        disabled={isProcessing}
                        className="px-2.5 py-1 rounded-lg bg-white border border-purple-200 hover:bg-purple-100 text-purple-800 text-xs font-bold flex items-center gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                      </button>
                      <button
                        onClick={() => {
                          store.setStudioHandoff({
                            targetStudio: 'video',
                            kind: 'audio',
                            title: prompt.slice(0, 28) || 'AI Audio Track',
                            url: outputAudioUrl,
                            meta: {
                              trackKind: currentToolObj.toolId === 'ai_music_gen' ? 'music' : 'voiceover',
                            },
                          });
                          onNavigate?.('video-editor');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Film className="w-3.5 h-3.5" /> Send to Video Studio
                      </button>
                    </div>
                  </div>
                  {outputAudioMeta && (
                    <div className="flex flex-wrap gap-2 text-[10px] font-semibold text-purple-900">
                      {outputAudioMeta.engineLabel && (
                        <span
                          className={`px-2 py-0.5 rounded border font-bold ${
                            outputAudioMeta.fallbackUsed
                              ? 'bg-amber-50 border-amber-300 text-amber-900'
                              : 'bg-blue-50 border-blue-200 text-blue-800'
                          }`}
                        >
                          Engine: {outputAudioMeta.engineLabel}
                        </span>
                      )}
                      {outputAudioMeta.model && (
                        <span className="px-2 py-0.5 rounded bg-white border border-purple-200 font-mono">
                          Model: {outputAudioMeta.model}
                        </span>
                      )}
                      {outputAudioMeta.language && (
                        <span className="px-2 py-0.5 rounded bg-white border border-purple-200">
                          {outputAudioMeta.language}
                        </span>
                      )}
                      {outputAudioMeta.styleLabel && (
                        <span className="px-2 py-0.5 rounded bg-white border border-purple-200">
                          Style: {outputAudioMeta.styleLabel}
                        </span>
                      )}
                      {outputAudioMeta.presetLabel && (
                        <span className="px-2 py-0.5 rounded bg-white border border-purple-200">
                          Preset: {outputAudioMeta.presetLabel}
                        </span>
                      )}
                      {typeof outputAudioMeta.durationSec === 'number' && (
                        <span className="px-2 py-0.5 rounded bg-white border border-purple-200 tabular-nums">
                          {outputAudioMeta.durationSec.toFixed(1)}s
                        </span>
                      )}
                      {outputAudioMeta.creditStatus && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                          {outputAudioMeta.creditStatus}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleGeneratedPlayback()}
                      className="px-3.5 py-2 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {isGeneratedPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Play
                        </>
                      )}
                    </button>
                    <audio
                      ref={generatedAudioRef}
                      controls
                      src={outputAudioUrl}
                      onPlay={() => setIsGeneratedPlaying(true)}
                      onPause={() => setIsGeneratedPlaying(false)}
                      onEnded={() => setIsGeneratedPlaying(false)}
                      className="w-full h-10"
                    />
                  </div>
                </div>
              )}

              {outputImageUrl && (
                <div className="rounded-xl overflow-hidden border border-slate-200 max-h-[420px] bg-slate-900 flex items-center justify-center p-2">
                  <img
                    src={outputImageUrl}
                    alt="AI Generated"
                    className="max-h-[390px] object-contain rounded-lg"
                  />
                </div>
              )}

              {(outputSrt || outputResult) && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap max-h-96 overflow-y-auto">
                  {outputSrt || outputResult}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
