import React, { useEffect, useState } from 'react';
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
  FREE_TTS_LANGUAGES,
  FREE_TTS_STYLES,
  FREE_TTS_VOICES,
  normalizeFreeTtsLanguage,
  type FreeTtsGender,
} from '../../lib/freeTtsCatalog';

interface AIToolsStudioProps {
  initialCategory?: 'image' | 'video' | 'audio' | 'content';
  initialToolId?: string;
  initialPrompt?: string;
  compactHeader?: boolean;
  onOpenInEditor?: (type: ProjectType, payload?: any) => void;
  onNavigate?: (tab: string) => void;
}


const VOICE_OPTIONS = FREE_TTS_VOICES;
const VOICE_STYLES = FREE_TTS_STYLES;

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
  const [voiceName, setVoiceName] = useState<string>(VOICE_OPTIONS[0].id);
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<'all' | FreeTtsGender>('all');
  const [voiceStyle, setVoiceStyle] = useState<string>(VOICE_STYLES[0].id);
  const [isPreviewingVoice, setIsPreviewingVoice] = useState<boolean>(false);
  const [outputAudioFormat, setOutputAudioFormat] = useState<'mp3' | 'wav'>('mp3');
  const [outputAudioMeta, setOutputAudioMeta] = useState<string | null>(null);

  // Uploaded media for Image-to-Image / BG removal / Audio transcription
  const [uploadedImageBase64, setUploadedImageBase64] = useState<string | null>(null);
  const [uploadedImageMime, setUploadedImageMime] = useState<string>('image/png');
  const [uploadedAudioBase64, setUploadedAudioBase64] = useState<string | null>(null);
  const [uploadedAudioMime, setUploadedAudioMime] = useState<string>('audio/mp3');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [outputResult, setOutputResult] = useState<string | null>(null);
  const [outputSrt, setOutputSrt] = useState<string | null>(null);
  const [outputAudioUrl, setOutputAudioUrl] = useState<string | null>(null);
  const [outputImageUrl, setOutputImageUrl] = useState<string | null>(null);
  const [outputVideoUrl, setOutputVideoUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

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
  const isTtsTool =
    currentToolObj?.toolId === 'ai_voice_gen' || currentToolObj?.toolId === 'ai_dialogue_gen';
  const requiredCredits = isTtsTool ? 0 : currentToolObj ? currentToolObj.creditCost : 1;
  const isFavourite = (user.favouriteTools || []).includes(currentToolObj.toolId);

  const filteredVoices =
    voiceGenderFilter === 'all'
      ? VOICE_OPTIONS
      : VOICE_OPTIONS.filter((v) => v.gender === voiceGenderFilter);

  const handleBrowserVoiceFallback = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setErrorMsg('Browser speech playback is not supported on this device.');
      return;
    }
    const textToSpeak = prompt.trim();
    if (!textToSpeak) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(textToSpeak);
    const normLang = normalizeFreeTtsLanguage(language);
    utter.lang = normLang === 'English' ? 'en-IN' : 'hi-IN';
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) =>
      v.lang.toLowerCase().startsWith(normLang === 'English' ? 'en' : 'hi')
    );
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
    setNotification('Playing via built-in browser voice (free offline playback, not MP3).');
  };

  const handlePreviewVoice = async () => {
    setIsPreviewingVoice(true);
    setErrorMsg(null);
    try {
      const { ok, data, error } = await safeFetchJson('/api/tts/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceId: voiceName,
          style: voiceStyle,
          language: normalizeFreeTtsLanguage(language),
        }),
      });
      if (!ok || !data?.success || !data?.audioDataUrl) {
        setErrorMsg(data?.error || error || 'Preview unavailable right now.');
        return;
      }
      const audio = new Audio(data.audioDataUrl);
      await audio.play().catch(() => {
        setOutputAudioUrl(data.audioDataUrl);
        setOutputAudioFormat(data.format === 'wav' ? 'wav' : 'mp3');
      });
      setNotification(`Previewing ${data.voiceName} (Free • 0 Credits)`);
    } catch {
      setErrorMsg('Could not preview voice right now.');
    } finally {
      setIsPreviewingVoice(false);
    }
  };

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

    setIsProcessing(true);
    setErrorMsg(null);
    setErrorStatus(null);
    setOutputResult(null);
    setOutputSrt(null);
    setOutputAudioUrl(null);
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

      // 1c. AI Music (Lyria) Route
      if (toolId === 'ai_music_gen') {
        const { ok, data, error } = await safeFetchJson('/api/ai/music', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            prompt,
            mood: context || 'commercial',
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
          setErrorMsg(data?.error || error || 'AI Music generation failed.');
          setIsProcessing(false);
          return;
        }
        store.syncCreditsFromServer(
          data.creditsBalance,
          'deduction',
          currentToolObj.toolName,
          -data.creditsUsed,
          `AI Music: ${prompt.slice(0, 32)}`
        );
        setOutputAudioUrl(data.audioDataUrl);
        setOutputResult(data.lyrics || 'Generated custom AI music soundtrack.');
        store.addMediaItem({
          title: `AI Music: ${prompt.slice(0, 26)}`,
          mediaType: 'audio',
          sourceStudio: 'ai',
          fileFormat: 'mp3',
          url: data.audioDataUrl,
          sizeMB: 1.5,
          tags: ['music', 'lyria'],
        });
        if (data.historyItem) store.addGenerationHistory(data.historyItem);
        setNotification(`Music track generated! ${data.creditsUsed} Credits deducted.`);
        setIsProcessing(false);
        return;
      }

      // 2. Free Open-Source TTS Voiceover & Multi-Speaker Dialogue Route
      if (toolId === 'ai_voice_gen' || toolId === 'ai_dialogue_gen') {
        const ttsMode = toolId === 'ai_dialogue_gen' ? 'dialogue' : 'single';
        const normLang = normalizeFreeTtsLanguage(language);
        const { ok, data, error } = await safeFetchJson('/api/ai/tts', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...baseAuthPayload,
            text: prompt,
            voice: voiceName,
            voiceId: voiceName,
            style: voiceStyle,
            language: normLang,
            mode: ttsMode,
          }),
        });
        if (!ok || !data?.success) {
          if (data?.historyItem) store.addGenerationHistory(data.historyItem);
          setErrorStatus(data?.status || 'engine_unavailable');
          setErrorMsg(data?.error || error || 'Free voice generation failed (0 credits deducted).');
          setIsProcessing(false);
          return;
        }

        const audioFmt: 'mp3' | 'wav' = data.format === 'wav' ? 'wav' : 'mp3';
        const chosenVoiceLabel =
          data.voiceName || VOICE_OPTIONS.find((v) => v.id === voiceName)?.displayName || voiceName;
        setOutputAudioUrl(data.audioDataUrl);
        setOutputAudioFormat(audioFmt);
        setOutputAudioMeta(
          `${data.providerName || 'Kokoro-82M Open-Source'} • ${data.license || 'Apache-2.0'} • ${audioFmt.toUpperCase()}${
            data.fallbackUsed ? ' (Auto Backup)' : ''
          }${data.durationSec ? ` • ${data.durationSec}s` : ''}`
        );
        setOutputResult(
          ttsMode === 'dialogue'
            ? `Free ${audioFmt.toUpperCase()} multi-speaker dialogue generated (${normLang}).`
            : `Free ${audioFmt.toUpperCase()} voiceover generated using ${chosenVoiceLabel} (${normLang}).`
        );
        const aiProj: AIProject = {
          id: `proj_ai_${Date.now()}`,
          userId: user.id,
          title:
            ttsMode === 'dialogue'
              ? `Dialogue: ${prompt.slice(0, 24)}`
              : `Voiceover (${chosenVoiceLabel}): ${prompt.slice(0, 24)}`,
          type: 'ai',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          sizeMB: 0.4,
          isDraft: false,
          data: {
            tool: currentToolObj.toolName,
            toolId,
            category: 'audio',
            prompt,
            language: normLang,
            outputResult:
              ttsMode === 'dialogue'
                ? `Free Multi-Speaker Dialogue (${normLang})`
                : `Free Voiceover (${chosenVoiceLabel})`,
            outputAudioUrl: data.audioDataUrl,
            creditsUsed: 0,
          },
        };
        store.saveProject(aiProj);
        store.addMediaItem({
          title: aiProj.title,
          mediaType: 'audio',
          sourceStudio: 'ai',
          fileFormat: audioFmt,
          url: data.audioDataUrl,
          sizeMB: 0.4,
          tags: ['tts', 'free', ttsMode, normLang.toLowerCase()],
        });
        if (data.historyItem) store.addGenerationHistory({ ...data.historyItem, projectId: aiProj.id });
        setNotification(
          `Free ${audioFmt.toUpperCase()} voice audio ready! (0 Credits deducted)`
        );
        setIsProcessing(false);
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
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {errorStatus === 'configuration_required' ? (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-bold uppercase text-[10px] tracking-wider">
                      {errorStatus === 'configuration_required'
                        ? 'Configuration Required'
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Languages className="w-3.5 h-3.5 text-blue-600" />
                  Target Language
                </label>
                <select
                  value={isTtsTool ? normalizeFreeTtsLanguage(language) : language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                >
                  {isTtsTool ? (
                    FREE_TTS_LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="English">English</option>
                      <option value="Hindi (हिंदी)">Hindi (हिंदी)</option>
                      <option value="Hinglish (Conversational)">Hinglish (Conversational)</option>
                      <option value="Hindi & English (Bilingual)">Hindi & English (Bilingual)</option>
                    </>
                  )}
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
              ) : isTtsTool ? (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      {currentToolObj.toolId === 'ai_dialogue_gen'
                        ? 'Primary Host Voice (10M / 10F)'
                        : 'Voice Actor (10M / 10F Free)'}
                    </label>
                    <div className="flex items-center gap-1">
                      {(['all', 'female', 'male'] as const).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            setVoiceGenderFilter(g);
                            if (g !== 'all') {
                              const current = VOICE_OPTIONS.find((v) => v.id === voiceName);
                              if (current && current.gender !== g) {
                                const first = VOICE_OPTIONS.find((v) => v.gender === g);
                                if (first) setVoiceName(first.id);
                              }
                            }
                          }}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold capitalize border ${
                            voiceGenderFilter === g
                              ? 'bg-purple-600 text-white border-purple-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <select
                      value={voiceName}
                      onChange={(e) => setVoiceName(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    >
                      {voiceGenderFilter === 'all' ? (
                        <>
                          <optgroup label="Female Voices (10)">
                            {VOICE_OPTIONS.filter((v) => v.gender === 'female').map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.displayName} • {v.roleLabel}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Male Voices (10)">
                            {VOICE_OPTIONS.filter((v) => v.gender === 'male').map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.displayName} • {v.roleLabel}
                              </option>
                            ))}
                          </optgroup>
                        </>
                      ) : (
                        filteredVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.displayName} • {v.roleLabel}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={handlePreviewVoice}
                      disabled={isPreviewingVoice}
                      title="Preview selected voice (Free)"
                      className="px-2.5 py-2 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {isPreviewingVoice ? '...' : 'Try'}
                    </button>
                  </div>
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

            {isTtsTool && (
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Voice Delivery Style
                  </label>
                  <select
                    value={voiceStyle}
                    onChange={(e) => setVoiceStyle(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    {VOICE_STYLES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} — {s.description}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-slate-500">
                  100% free open-source engine (Kokoro-82M / Sherpa-ONNX, Apache-2.0) • Exports downloadable MP3 • 0 credits deducted.
                  {normalizeFreeTtsLanguage(language) !== 'English'
                    ? ' Hindi & Hinglish use Kokoro’s 4 native Hindi neural base speakers tuned into 10 female + 10 male profiles.'
                    : ''}
                </p>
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
                  {isTtsTool
                    ? 'Synthesizing Free MP3 Audio...'
                    : 'Processing via Server AI Engine...'}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {isTtsTool
                    ? 'Generate Free MP3 Voiceover (0 Credits)'
                    : isAdminSession
                    ? 'Generate & Auto-Save (Admin Unlimited)'
                    : `Generate & Auto-Save (${requiredCredits} Credits)`}
                </>
              )}
            </button>

            {isTtsTool && errorMsg && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                <span>Server voice engine unavailable? You can still listen instantly offline (no MP3 file).</span>
                <button
                  type="button"
                  onClick={handleBrowserVoiceFallback}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Play via Browser Voice
                </button>
              </div>
            )}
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
                <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-purple-900 flex-wrap gap-2">
                    <span className="flex items-center gap-2 flex-wrap">
                      <Volume2 className="w-4 h-4 text-purple-600" />
                      AI Audio ({currentToolObj.toolName})
                      {outputAudioMeta && (
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          {outputAudioMeta}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={outputAudioUrl}
                        download={`vizora_voice_${Date.now()}.${
                          outputAudioUrl.startsWith('data:audio/wav')
                            ? 'wav'
                            : outputAudioFormat || 'mp3'
                        }`}
                        className="text-blue-700 underline flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Download{' '}
                        {outputAudioUrl.startsWith('data:audio/wav') ? 'WAV' : 'MP3'}
                      </a>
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
                  <audio controls src={outputAudioUrl} className="w-full h-10" />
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
