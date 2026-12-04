import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Play,
  Pause,
  Split,
  Plus,
  Trash2,
  Download,
  Save,
  Volume2,
  VolumeX,
  Sparkles,
  Type,
  Music,
  Layers,
  Check,
  Video as VideoIcon,
  RefreshCw,
  Undo2,
  Redo2,
  Copy,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Captions,
  Sliders,
  Upload,
  Wand2,
  Film,
  Merge,
  KeyRound,
  ArrowLeftRight,
  X,
  Camera,
  Sticker,
  PauseCircle,
  Gauge,
  FolderOpen,
  FileUp,
  AudioWaveform,
  Magnet,
} from 'lucide-react';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import {
  AspectRatio,
  AudioTrackItem,
  OverlayTrackItem,
  SubtitleItem,
  TextOverlay,
  VideoCinematicEffect,
  VideoClip,
  VideoColorCorrection,
  VideoProject,
} from '../../types';
import {
  SAMPLE_MEDIA,
  VIDEO_LUT_PRESETS,
  VIDEO_STICKER_ASSETS,
} from '../../lib/constants';
import {
  generateRequestId,
  getAdminAuthToken,
  getRequestAuthHeaders,
  useVizoraStore,
} from '../../lib/store';
import { safeFetchJson } from '../../lib/http';

interface VideoEditorProps {
  initialProject?: VideoProject | null;
  onNavigate?: (tab: string) => void;
}

interface TimelineSnapshot {
  clips: VideoClip[];
  textOverlays: TextOverlay[];
  subtitles: SubtitleItem[];
  audioTracks: AudioTrackItem[];
  overlayTracks: OverlayTrackItem[];
}

export const VideoEditor: React.FC<VideoEditorProps> = ({ initialProject, onNavigate }) => {
  const { user, store } = useVizoraStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const pendingAutoPlayRef = useRef(false);
  const isAdminSession = Boolean(getAdminAuthToken()) || user.role === 'admin';

  const [projectId, setProjectId] = useState<string>(
    initialProject?.id || `proj_vid_${Date.now()}`
  );
  const [projectTitle, setProjectTitle] = useState(
    initialProject?.title || 'Vizora CapCut Studio Project'
  );

  // Core Multi-Track Timeline State
  const [clips, setClips] = useState<VideoClip[]>(
    initialProject?.data?.clips?.length
      ? initialProject.data.clips
      : [
          {
            id: 'clip_default_1',
            name: 'Main Brand Footage',
            sourceUrl: SAMPLE_MEDIA.sampleVideo,
            duration: 15,
            startTime: 0,
            endTime: 15,
            volume: 1,
            speed: 1,
            rotation: 0,
            reverse: false,
            cropZoom: 1,
            fadeInSec: 0,
            fadeOutSec: 0,
            transitionIn: 'none',
            keyframes: [],
          },
        ]
  );

  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>(
    initialProject?.data?.textOverlays || [
      {
        id: 'txt_init',
        text: 'VIZORA CREATIVE STUDIO',
        startTime: 0,
        endTime: 6,
        xPercent: 50,
        yPercent: 20,
        fontSize: 24,
        color: '#ffffff',
        bgColor: '#2563eb',
        animation: 'pop',
      },
    ]
  );

  const [subtitles, setSubtitles] = useState<SubtitleItem[]>(
    initialProject?.data?.subtitles || [
      {
        id: 'sub_init',
        startTime: 1,
        endTime: 4,
        textEn: 'Create. Edit. Transform.',
        textHi: 'आसानी से प्रो वीडियो एडिट करें',
        position: 'bottom',
        fontSize: 18,
        color: '#ffffff',
        bgColor: 'rgba(15,23,42,0.82)',
      },
    ]
  );

  const [audioTracks, setAudioTracks] = useState<AudioTrackItem[]>(
    initialProject?.data?.audioTracks || []
  );
  const [overlayTracks, setOverlayTracks] = useState<OverlayTrackItem[]>(
    initialProject?.data?.overlayTracks || []
  );

  // Visual / Color / Effects State
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    initialProject?.data?.aspectRatio || '16:9'
  );
  const [filter, setFilter] = useState<string>(initialProject?.data?.filter || 'none');
  const [lutPreset, setLutPreset] = useState<string>(
    initialProject?.data?.lutPreset || 'none'
  );
  const [cinematicEffect, setCinematicEffect] = useState<VideoCinematicEffect>(
    initialProject?.data?.cinematicEffect || 'none'
  );
  const [colorCorrection, setColorCorrection] = useState<VideoColorCorrection>(
    initialProject?.data?.colorCorrection || {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      blur: 0,
      temperature: 0,
      exposure: 0,
      sharpen: 0,
    }
  );
  const [audioEnhance, setAudioEnhance] = useState(
    initialProject?.data?.audioEnhancement || {
      voiceBoost: true,
      noiseRemoval: true,
      normalize: true,
      eqPreset: 'flat' as 'flat' | 'voice_clarity' | 'bass_boost' | 'podcast_warm' | 'cinema',
    }
  );
  const [beatMarkers, setBeatMarkers] = useState<number[]>(
    initialProject?.data?.beatMarkers || [2.5, 5.0, 7.5, 10.0, 12.5]
  );
  const [snapToBeats, setSnapToBeats] = useState(true);

  // Playback & Workspace Navigation
  const [activeClipIndex, setActiveClipIndex] = useState(0);
  const [activeToolPanel, setActiveToolPanel] = useState<
    'media' | 'effects' | 'text' | 'captions' | 'stickers' | 'audio' | 'ai_video'
  >('media');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(15);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // AI Video Generator Tab State
  const [aiVideoPrompt, setAiVideoPrompt] = useState('');
  const [aiVideoStatus, setAiVideoStatus] = useState<string | null>(null);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [generatedAiVideoUrl, setGeneratedAiVideoUrl] = useState<string | null>(null);
  const [aiVideoError, setAiVideoError] = useState<string | null>(null);

  // Undo / Redo History
  const [historyStack, setHistoryStack] = useState<TimelineSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<TimelineSnapshot[]>([]);

  // Forms / AI Captions
  const [newText, setNewText] = useState('');
  const [newTextAnim, setNewTextAnim] = useState<TextOverlay['animation']>('pop');
  const [captionLanguage, setCaptionLanguage] = useState('Hindi & English (Bilingual)');
  const [captionDialogueInput, setCaptionDialogueInput] = useState('');
  const [captionFontSize, setCaptionFontSize] = useState(18);
  const [captionPosition, setCaptionPosition] = useState<'bottom' | 'center' | 'top'>('bottom');
  const [isGeneratingCaptions, setIsGeneratingCaptions] = useState(false);

  // Export Modal State
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportResolution, setExportResolution] = useState<'720p' | '1080p' | '2K' | '4K' | 'custom'>('1080p');
  const [customExportW, setCustomExportW] = useState(1920);
  const [customExportH, setCustomExportH] = useState(1080);
  const [exportFps, setExportFps] = useState<24 | 25 | 30 | 50 | 60>(30);
  const [exportFormat, setExportFormat] = useState<'mp4' | 'webm'>('mp4');
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatusText, setExportStatusText] = useState('');

  const [notification, setNotification] = useState<string | null>(null);

  const showNotify = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3200);
  };

  const pushHistory = useCallback(() => {
    setHistoryStack((prev) => [
      ...prev.slice(-19),
      { clips, textOverlays, subtitles, audioTracks, overlayTracks },
    ]);
    setRedoStack([]);
  }, [clips, textOverlays, subtitles, audioTracks, overlayTracks]);

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const prevSnap = historyStack[historyStack.length - 1];
    setRedoStack((r) => [
      ...r,
      { clips, textOverlays, subtitles, audioTracks, overlayTracks },
    ]);
    setHistoryStack((h) => h.slice(0, -1));
    setClips(prevSnap.clips);
    setTextOverlays(prevSnap.textOverlays);
    setSubtitles(prevSnap.subtitles);
    setAudioTracks(prevSnap.audioTracks);
    setOverlayTracks(prevSnap.overlayTracks);
    showNotify('Undid last timeline edit.');
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextSnap = redoStack[redoStack.length - 1];
    setHistoryStack((h) => [
      ...h,
      { clips, textOverlays, subtitles, audioTracks, overlayTracks },
    ]);
    setRedoStack((r) => r.slice(0, -1));
    setClips(nextSnap.clips);
    setTextOverlays(nextSnap.textOverlays);
    setSubtitles(nextSnap.subtitles);
    setAudioTracks(nextSnap.audioTracks);
    setOverlayTracks(nextSnap.overlayTracks);
    showNotify('Redid timeline edit.');
  };

  // Load initialProject if reopened from Dashboard
  useEffect(() => {
    if (initialProject && initialProject.type === 'video') {
      setProjectId(initialProject.id);
      setProjectTitle(initialProject.title);
      setClips(initialProject.data.clips || []);
      setAspectRatio(initialProject.data.aspectRatio || '16:9');
      setFilter(initialProject.data.filter || 'none');
      setCinematicEffect(initialProject.data.cinematicEffect || 'none');
      setColorCorrection(
        initialProject.data.colorCorrection || {
          brightness: 0,
          contrast: 0,
          saturation: 0,
          blur: 0,
        }
      );
      setTextOverlays(initialProject.data.textOverlays || []);
      setSubtitles(initialProject.data.subtitles || []);
      setAudioTracks(initialProject.data.audioTracks || []);
      setOverlayTracks(initialProject.data.overlayTracks || []);
      setTotalDuration(initialProject.data.duration || 15);
    }
  }, [initialProject]);

  // Consume cross-studio handoffs (Design Studio graphic, Voice Studio audio, AI video, AI Assistant)
  const applyVideoHandoff = useCallback(() => {
    const handoff = store.consumeStudioHandoff('video');
    if (!handoff) return;

    if (handoff.kind === 'video' && handoff.url) {
      setClips((prev) => [
        ...prev,
        {
          id: `clip_ho_${Date.now()}`,
          name: handoff.title.slice(0, 26),
          sourceUrl: handoff.url!,
          duration: 10,
          startTime: 0,
          endTime: 10,
          volume: 1,
          speed: 1,
          transitionIn: 'fade',
        },
      ]);
      showNotify(`Added video "${handoff.title}" to timeline`);
      return;
    }

    if ((handoff.kind === 'design-layer' || handoff.kind === 'image') && handoff.url) {
      setOverlayTracks((prev) => [
        ...prev,
        {
          id: `ov_ho_${Date.now()}`,
          name: handoff.title.slice(0, 22),
          imageUrl: handoff.url!,
          kind: handoff.kind === 'design-layer' ? 'design' : 'image',
          startTime: 0,
          endTime: 8,
          xPercent: 50,
          yPercent: 50,
          scale: 1.6,
          opacity: 1,
        },
      ]);
      showNotify(`Inserted "${handoff.title}" onto Overlay Track!`);
      return;
    }

    if (handoff.kind === 'audio' && handoff.url) {
      const kind = (handoff.meta?.kind as AudioTrackItem['kind']) || 'voiceover';
      setAudioTracks((prev) => [
        ...prev,
        {
          id: `aud_ho_${Date.now()}`,
          name: handoff.title.slice(0, 24),
          sourceUrl: handoff.url!,
          kind,
          startTime: 0,
          duration: 15,
          volume: kind === 'voiceover' ? 1 : 0.7,
          fadeInSec: 0.4,
          fadeOutSec: 0.6,
          noiseReduction: true,
          eqPreset: kind === 'voiceover' ? 'voice_clarity' : 'flat',
        },
      ]);
      showNotify(`Attached ${kind} "${handoff.title}" to Audio Track!`);
      return;
    }

    if (handoff.kind === 'assistant-campaign' && handoff.meta) {
      const m = handoff.meta as any;
      if (m.aspectRatio === '9:16' || m.aspectRatio === '1:1' || m.aspectRatio === '16:9') {
        setAspectRatio(m.aspectRatio);
      }
      if (m.headline) {
        setTextOverlays((prev) => [
          ...prev,
          {
            id: `txt_asst_${Date.now()}`,
            text: String(m.headline),
            startTime: 0,
            endTime: 7,
            xPercent: 50,
            yPercent: 22,
            fontSize: 28,
            color: '#ffffff',
            bgColor: m.colorAccent || '#2563eb',
            animation: 'pop',
          },
        ]);
      }
      if (handoff.url) {
        setOverlayTracks((prev) => [
          ...prev,
          {
            id: `ov_asst_${Date.now()}`,
            name: 'Campaign Visual',
            imageUrl: handoff.url!,
            kind: 'design',
            startTime: 0,
            endTime: 10,
            xPercent: 50,
            yPercent: 55,
            scale: 1.8,
            opacity: 0.96,
          },
        ]);
      }
      if (m.voiceoverUrl) {
        setAudioTracks((prev) => [
          ...prev,
          {
            id: `aud_asst_${Date.now()}`,
            name: 'AI Voiceover',
            sourceUrl: m.voiceoverUrl,
            kind: 'voiceover',
            startTime: 0,
            duration: 15,
            volume: 1,
            fadeInSec: 0.2,
            fadeOutSec: 0.5,
            noiseReduction: true,
            eqPreset: 'voice_clarity',
          },
        ]);
      }
      showNotify('AI Creative Assistant campaign loaded onto Video Timeline!');
    }
  }, [store]);

  useEffect(() => {
    applyVideoHandoff();
    window.addEventListener('vizora_studio_handoff', applyVideoHandoff);
    return () => window.removeEventListener('vizora_studio_handoff', applyVideoHandoff);
  }, [applyVideoHandoff]);

  const activeClip = clips[activeClipIndex] || clips[0];

  const clipSegments = React.useMemo(() => {
    let cursor = 0;
    return clips.map((clip, index) => {
      const segDur = Math.max(0.25, (clip.endTime || clip.duration || 5) - (clip.startTime || 0));
      const segStart = cursor;
      cursor += segDur;
      return { clip, index, segStart, segEnd: cursor, segDur };
    });
  }, [clips]);

  useEffect(() => {
    const sum = clipSegments.reduce((s, seg) => s + seg.segDur, 0);
    setTotalDuration(Number(Math.max(1, sum).toFixed(1)));
  }, [clipSegments]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!activeClip || !vid) return;

    const currentAttrSrc = vid.getAttribute('src') || '';
    const needsLoad = currentAttrSrc !== activeClip.sourceUrl;

    let rate = cinematicEffect === 'slow_motion' ? 0.5 : activeClip.speed || 1;
    if (activeClip.speedRampPreset === 'hero') rate = 0.65;
    else if (activeClip.speedRampPreset === 'bullet') rate = 1.65;
    else if (activeClip.speedRampPreset === 'montage') rate = 1.35;

    const applyPlaybackParams = () => {
      vid.playbackRate = Math.max(0.25, Math.min(4, rate));
      vid.volume = isMuted ? 0 : activeClip.volume ?? 1;
    };

    if (needsLoad) {
      const onReady = () => {
        vid.removeEventListener('loadeddata', onReady);
        vid.currentTime = activeClip.startTime || 0;
        applyPlaybackParams();
        if (pendingAutoPlayRef.current) {
          pendingAutoPlayRef.current = false;
          void vid.play().catch(() => {});
        }
      };
      vid.addEventListener('loadeddata', onReady);
      vid.src = activeClip.sourceUrl;
      vid.load();
    } else {
      applyPlaybackParams();
      if (pendingAutoPlayRef.current) {
        pendingAutoPlayRef.current = false;
        vid.currentTime = activeClip.startTime || 0;
        void vid.play().catch(() => {});
      }
    }
  }, [activeClipIndex, activeClip, isMuted, cinematicEffect]);

  // Compute reverse playback stepping when clip.reverse is toggled
  useEffect(() => {
    if (!isPlaying || !activeClip?.reverse || !videoRef.current) return;
    const seg = clipSegments[activeClipIndex];
    const interval = setInterval(() => {
      if (!videoRef.current) return;
      const nextT = videoRef.current.currentTime - 0.05 * (activeClip.speed || 1);
      if (nextT <= activeClip.startTime) {
        videoRef.current.currentTime = activeClip.endTime;
      } else {
        videoRef.current.currentTime = nextT;
      }
      const localElapsed = Math.max(0, videoRef.current.currentTime - activeClip.startTime);
      setCurrentTime(Number(((seg?.segStart || 0) + localElapsed).toFixed(2)));
    }, 50);
    return () => clearInterval(interval);
  }, [isPlaying, activeClip, activeClipIndex, clipSegments]);

  const handleTimeUpdate = () => {
    if (!videoRef.current || activeClip?.reverse) return;
    const t = videoRef.current.currentTime;
    const seg = clipSegments[activeClipIndex];
    const localElapsed = Math.max(0, t - (activeClip?.startTime || 0));
    setCurrentTime(Number(((seg?.segStart || 0) + localElapsed).toFixed(2)));

    if (activeClip && t >= activeClip.endTime - 0.05 && isPlaying) {
      if (activeClipIndex < clips.length - 1) {
        pendingAutoPlayRef.current = true;
        setActiveClipIndex(activeClipIndex + 1);
      } else {
        videoRef.current.pause();
        bgAudioRef.current?.pause();
        setIsPlaying(false);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    const dur = Math.round(videoRef.current.duration) || 15;
    setClips((prev) =>
      prev.map((c, idx) =>
        idx === activeClipIndex && c.duration === 15 && !c.id.includes('_a') && !c.id.includes('_b')
          ? { ...c, duration: dur, endTime: dur }
          : c
      )
    );
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      bgAudioRef.current?.pause();
      setIsPlaying(false);
    } else {
      if (currentTime >= totalDuration - 0.15 && clips.length > 0) {
        pendingAutoPlayRef.current = true;
        setActiveClipIndex(0);
        setCurrentTime(0);
        if (videoRef.current.getAttribute('src') === clips[0].sourceUrl) {
          videoRef.current.currentTime = clips[0].startTime || 0;
          if (!clips[0].reverse) void videoRef.current.play().catch(() => {});
          pendingAutoPlayRef.current = false;
        }
      } else {
        if (activeClip && videoRef.current.currentTime < activeClip.startTime) {
          videoRef.current.currentTime = activeClip.startTime;
        }
        if (!activeClip?.reverse) {
          void videoRef.current.play().catch(() => {});
        }
      }
      if (bgAudioRef.current && audioTracks.length > 0) {
        bgAudioRef.current.volume = audioTracks[0].volume;
        void bgAudioRef.current.play().catch(() => {});
      }
      setIsPlaying(true);
    }
  };

  const handleSeek = (val: number) => {
    let target = val;
    if (snapToBeats && beatMarkers.length > 0) {
      const nearest = beatMarkers.find((b) => Math.abs(b - val) < 0.25);
      if (typeof nearest === 'number') target = nearest;
    }
    setCurrentTime(target);
    const owningSeg =
      clipSegments.find((s) => target >= s.segStart && target <= s.segEnd) ||
      clipSegments[clipSegments.length - 1];
    if (owningSeg && videoRef.current) {
      const localSeek = owningSeg.clip.startTime + Math.max(0, target - owningSeg.segStart);
      if (owningSeg.index !== activeClipIndex) {
        setActiveClipIndex(owningSeg.index);
      }
      if (videoRef.current.getAttribute('src') === owningSeg.clip.sourceUrl) {
        videoRef.current.currentTime = localSeek;
      }
    }
  };

  const handleCaptureFrameToDesign = () => {
    const vid = videoRef.current;
    if (!vid) return;
    try {
      const c = document.createElement('canvas');
      c.width = vid.videoWidth || 1280;
      c.height = vid.videoHeight || 720;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.filter = computeCanvasFilterString();
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/png');
      const title = `${projectTitle} Frame (${currentTime.toFixed(1)}s)`;
      store.addMediaItem({
        title,
        mediaType: 'image',
        sourceStudio: 'video',
        fileFormat: 'png',
        url: dataUrl,
        thumbnailUrl: dataUrl,
        sizeMB: 0.9,
        width: c.width,
        height: c.height,
        tags: ['video-frame'],
      });
      store.setStudioHandoff({
        targetStudio: 'design',
        kind: 'video-frame',
        title,
        url: dataUrl,
        thumbnailUrl: dataUrl,
      });
      if (onNavigate) {
        onNavigate('design-studio');
      } else {
        showNotify('Frame captured & saved to Shared Media Library!');
      }
    } catch {
      showNotify('Cross-origin video frame capture blocked; upload local clip for full frame export.');
    }
  };

  const handleFreezeFrame = () => {
    const vid = videoRef.current;
    if (!vid) return;
    try {
      const c = document.createElement('canvas');
      c.width = vid.videoWidth || 1280;
      c.height = vid.videoHeight || 720;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/png');
      pushHistory();
      setOverlayTracks((prev) => [
        ...prev,
        {
          id: `ov_freeze_${Date.now()}`,
          name: `Freeze @ ${currentTime.toFixed(1)}s`,
          imageUrl: dataUrl,
          kind: 'image',
          startTime: Number(currentTime.toFixed(1)),
          endTime: Number(Math.min(totalDuration, currentTime + 2.5).toFixed(1)),
          xPercent: 50,
          yPercent: 50,
          scale: 2.2,
          opacity: 1,
        },
      ]);
      showNotify(`Added 2.5s Freeze Frame at ${currentTime.toFixed(1)}s!`);
    } catch {
      showNotify('Freeze frame ready for uploaded local videos.');
    }
  };

  const handleExtractClipAudio = () => {
    if (!activeClip) return;
    pushHistory();
    setAudioTracks((prev) => [
      ...prev,
      {
        id: `aud_ext_${Date.now()}`,
        name: `Extracted: ${activeClip.name}`.slice(0, 24),
        sourceUrl: activeClip.sourceUrl,
        kind: 'voiceover',
        startTime: 0,
        duration: activeClip.duration,
        volume: 1,
        fadeInSec: 0.2,
        fadeOutSec: 0.3,
        noiseReduction: true,
        eqPreset: audioEnhance.eqPreset || 'voice_clarity',
      },
    ]);
    updateActiveClip({ volume: 0 });
    showNotify('Extracted clip audio onto Audio Track and muted clip audio.');
  };

  const handleAddStickerOverlay = (label: string, url: string) => {
    pushHistory();
    setOverlayTracks((prev) => [
      ...prev,
      {
        id: `stk_${Date.now()}`,
        name: label,
        imageUrl: url,
        kind: 'sticker',
        startTime: Math.max(0, Math.round(currentTime)),
        endTime: Math.min(totalDuration, Math.round(currentTime) + 5),
        xPercent: 50,
        yPercent: 25,
        scale: 1.2,
        opacity: 1,
      },
    ]);
    showNotify(`Added sticker "${label}" to Overlay Track`);
  };

  const handleImportSRT = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const blocks = content.trim().split(/\r?\n\r?\n/);
      const toSec = (ts: string) => {
        const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
        if (!m) return 0;
        return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
      };
      const parsed: SubtitleItem[] = [];
      blocks.forEach((b, idx) => {
        const lines = b.split(/\r?\n/).filter(Boolean);
        const tsLine = lines.find((l) => l.includes('-->'));
        if (!tsLine) return;
        const [startStr, endStr] = tsLine.split('-->');
        const tsIndex = lines.indexOf(tsLine);
        const textLines = lines.slice(tsIndex + 1);
        if (textLines.length > 0) {
          parsed.push({
            id: `sub_srt_${Date.now()}_${idx}`,
            startTime: Number(toSec(startStr).toFixed(2)),
            endTime: Number(toSec(endStr).toFixed(2)),
            textEn: textLines[0] || '',
            textHi: textLines[1] || '',
            position: captionPosition,
            fontSize: captionFontSize,
            color: '#ffffff',
            bgColor: 'rgba(15,23,42,0.85)',
          });
        }
      });
      if (parsed.length > 0) {
        pushHistory();
        setSubtitles(parsed);
        showNotify(`Imported ${parsed.length} subtitles from .SRT file!`);
      } else {
        showNotify('Could not parse .SRT blocks. Ensure standard SubRip formatting.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // File Import & Drag/Drop
  const importVideoFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    pushHistory();
    const added: VideoClip[] = [];
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('video/') && !file.name.match(/\.(mp4|mov|webm)$/i)) return;
      const url = URL.createObjectURL(file);
      added.push({
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: file.name.slice(0, 26),
        sourceUrl: url,
        duration: 15,
        startTime: 0,
        endTime: 15,
        volume: 1,
        speed: 1,
        rotation: 0,
        reverse: false,
        cropZoom: 1,
        transitionIn: 'fade',
        keyframes: [],
      });
    });
    if (added.length > 0) {
      setClips((prev) => [...prev, ...added]);
      setActiveClipIndex(clips.length);
      showNotify(`Imported ${added.length} video clip(s) to timeline!`);
    }
  };

  const handleDropFiles = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    importVideoFiles(e.dataTransfer.files);
  };

  // Clip Editing Operations
  const updateActiveClip = (updates: Partial<VideoClip>) => {
    pushHistory();
    setClips((prev) =>
      prev.map((c, idx) => (idx === activeClipIndex ? { ...c, ...updates } : c))
    );
  };

  const handleSplitClip = () => {
    if (!activeClip) return;
    if (currentTime <= activeClip.startTime + 0.4 || currentTime >= activeClip.endTime - 0.4) {
      showNotify('Move playhead at least 0.5s inside the clip before splitting.');
      return;
    }
    pushHistory();
    const firstHalf: VideoClip = {
      ...activeClip,
      id: `clip_${Date.now()}_a`,
      name: `${activeClip.name} (1)`,
      endTime: Number(currentTime.toFixed(1)),
      duration: Number((currentTime - activeClip.startTime).toFixed(1)),
    };
    const secondHalf: VideoClip = {
      ...activeClip,
      id: `clip_${Date.now()}_b`,
      name: `${activeClip.name} (2)`,
      startTime: Number(currentTime.toFixed(1)),
      duration: Number((activeClip.endTime - currentTime).toFixed(1)),
    };
    const next = [...clips];
    next.splice(activeClipIndex, 1, firstHalf, secondHalf);
    setClips(next);
    showNotify(`Split clip cleanly at ${currentTime.toFixed(1)}s.`);
  };

  const handleDuplicateClip = () => {
    if (!activeClip) return;
    pushHistory();
    const copy: VideoClip = {
      ...activeClip,
      id: `clip_${Date.now()}_copy`,
      name: `${activeClip.name} Copy`,
    };
    const next = [...clips];
    next.splice(activeClipIndex + 1, 0, copy);
    setClips(next);
    showNotify('Clip duplicated on timeline.');
  };

  const handleMergeWithNext = () => {
    if (activeClipIndex >= clips.length - 1) {
      showNotify('Select a clip with a following clip to merge.');
      return;
    }
    pushHistory();
    const current = clips[activeClipIndex];
    const nextClip = clips[activeClipIndex + 1];
    const merged: VideoClip = {
      ...current,
      name: `${current.name} + ${nextClip.name}`.slice(0, 28),
      endTime: Math.max(current.endTime, nextClip.endTime),
      duration: Number((current.duration + nextClip.duration).toFixed(1)),
    };
    const next = [...clips];
    next.splice(activeClipIndex, 2, merged);
    setClips(next);
    showNotify('Adjacent clips merged!');
  };

  const handleDeleteClip = (index: number) => {
    if (clips.length <= 1) {
      showNotify('At least one video clip must remain on the timeline.');
      return;
    }
    pushHistory();
    setClips((prev) => prev.filter((_, idx) => idx !== index));
    setActiveClipIndex(Math.max(0, index - 1));
    showNotify('Clip deleted.');
  };

  const handleAddKeyframe = () => {
    if (!activeClip) return;
    const kf = {
      timeOffset: Number(currentTime.toFixed(1)),
      scale: activeClip.cropZoom || 1.15,
      xPercent: 0,
      yPercent: 0,
      opacity: 1,
    };
    const existing = activeClip.keyframes || [];
    updateActiveClip({ keyframes: [...existing, kf] });
    showNotify(`Added motion keyframe at ${currentTime.toFixed(1)}s!`);
  };

  // Overlay & Audio Track Uploaders
  const handleOverlayUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    pushHistory();
    const url = URL.createObjectURL(file);
    setOverlayTracks((prev) => [
      ...prev,
      {
        id: `ov_${Date.now()}`,
        name: file.name.slice(0, 20),
        imageUrl: url,
        startTime: Math.max(0, Math.round(currentTime)),
        endTime: Math.min(totalDuration, Math.round(currentTime) + 5),
        xPercent: 82,
        yPercent: 18,
        scale: 1,
        opacity: 0.95,
      },
    ]);
    showNotify(`Added overlay image "${file.name}" to Overlay Track.`);
  };

  const handleAudioUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: AudioTrackItem['kind'] = 'music'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    pushHistory();
    const url = URL.createObjectURL(file);
    setAudioTracks((prev) => [
      ...prev,
      {
        id: `aud_${Date.now()}`,
        name: file.name.slice(0, 22),
        sourceUrl: url,
        kind,
        startTime: 0,
        duration: totalDuration,
        volume: kind === 'voiceover' ? 1 : 0.65,
        fadeInSec: 1,
        fadeOutSec: 1,
        noiseReduction: audioEnhance.noiseRemoval,
      },
    ]);
    showNotify(`Added ${kind} track "${file.name}".`);
  };

  const handleAddTextOverlay = () => {
    if (!newText.trim()) return;
    pushHistory();
    setTextOverlays((prev) => [
      ...prev,
      {
        id: `txt_${Date.now()}`,
        text: newText.trim(),
        startTime: Math.max(0, Math.round(currentTime)),
        endTime: Math.min(totalDuration, Math.round(currentTime) + 5),
        xPercent: 50,
        yPercent: 72,
        fontSize: 26,
        color: '#ffffff',
        bgColor: '#7c3aed',
        animation: newTextAnim,
      },
    ]);
    setNewText('');
    showNotify('Added animated text to Text Track!');
  };

  // Real AI Captions & ASR Subtitles
  const handleGenerateAICaptions = async () => {
    const cost = store.getToolCost('ai_auto_captions');
    if (!isAdminSession && user.aiCreditsBalance < cost) {
      showNotify(
        user.aiCreditsBalance === 0
          ? 'Free credits used. Please upgrade your subscription to generate AI Captions.'
          : `Insufficient credits (${cost} required for AI Captions).`
      );
      return;
    }
    if (!captionDialogueInput.trim()) {
      showNotify('Enter spoken script/dialogue for AI Auto Captions & Subtitles.');
      return;
    }
    setIsGeneratingCaptions(true);
    try {
      const headers = await getRequestAuthHeaders(true);
      const { ok, data, error } = await safeFetchJson('/api/ai/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          dialogueText: captionDialogueInput,
          language: captionLanguage,
          toolId: 'ai_auto_captions',
          toolName: 'Video Editor AI Captions',
          requestId: generateRequestId(),
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (!ok || !data?.success) {
        if (typeof data?.creditsBalance === 'number') {
          store.syncCreditsFromServer(data.creditsBalance);
        }
        showNotify(data?.error || error || 'AI Caption API unavailable; credits refunded.');
        setIsGeneratingCaptions(false);
        return;
      }

      if (typeof data.creditsBalance === 'number') {
        store.syncCreditsFromServer(
          data.creditsBalance,
          data.creditsUsed > 0 ? 'deduction' : undefined,
          'AI Video Auto Captions',
          data.creditsUsed > 0 ? -data.creditsUsed : undefined,
          `Generated ${captionLanguage} timeline subtitles`
        );
      }
      if (data.historyItem) store.addGenerationHistory(data.historyItem);

      if (Array.isArray(data.segments) && data.segments.length > 0) {
        pushHistory();
        const mapped: SubtitleItem[] = data.segments.map((s: any, idx: number) => ({
          id: `sub_ai_${Date.now()}_${idx}`,
          startTime: Number(s.startTime) || idx * 3,
          endTime: Number(s.endTime) || idx * 3 + 3,
          textEn: s.textEn || '',
          textHi: s.textHi || '',
          position: captionPosition,
          fontSize: captionFontSize,
          color: '#ffffff',
          bgColor: 'rgba(15,23,42,0.85)',
        }));
        setSubtitles(mapped);
        showNotify(`Generated ${mapped.length} AI subtitle segments!`);
      } else {
        showNotify('Transcription completed and saved to History.');
      }
    } catch (err: any) {
      showNotify(err?.message || 'Unable to reach AI Caption service.');
    } finally {
      setIsGeneratingCaptions(false);
    }
  };

  // AI Text-to-Video Generation (with async job polling)
  const handleGenerateAIVideo = async () => {
    const cost = store.getToolCost('ai_video_gen');
    if (!isAdminSession && user.aiCreditsBalance < cost) {
      setAiVideoError(
        user.aiCreditsBalance === 0
          ? 'All 20 free credits have been used. Upgrade your subscription or buy credits to generate AI videos.'
          : `Insufficient credits (${cost} required).`
      );
      return;
    }
    if (!aiVideoPrompt.trim()) {
      setAiVideoError('Describe the scene, camera movement, and lighting for your AI clip.');
      return;
    }
    setIsGeneratingVideo(true);
    setAiVideoError(null);
    setAiVideoStatus('Submitting AI video job...');
    setGeneratedAiVideoUrl(null);

    try {
      const headers = await getRequestAuthHeaders(true);
      const { ok, data, error } = await safeFetchJson('/api/ai/video', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: aiVideoPrompt.trim(),
          aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
          duration: '5s',
          resolution: '720p',
          toolId: 'ai_video_gen',
          toolName: 'Video Studio AI Generator',
          requestId: generateRequestId(),
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
        }),
      });

      if (!ok || !data?.success) {
        if (typeof data?.creditsBalance === 'number') {
          store.syncCreditsFromServer(data.creditsBalance);
        }
        setAiVideoError(data?.error || error || 'AI Video generation failed.');
        setIsGeneratingVideo(false);
        setAiVideoStatus(null);
        return;
      }

      let finalUrl = data.videoUrl as string | undefined;
      let finalBalance = data.creditsBalance as number | undefined;
      let finalUsed = (data.creditsUsed as number | undefined) ?? cost;
      let finalHistory = data.historyItem;

      if (!finalUrl && data.status === 'processing' && data.jobId) {
        setAiVideoStatus('Rendering AI video frames (this takes ~10-25s)...');
        const pollHeaders = await getRequestAuthHeaders(false);
        for (let i = 0; i < 28; i++) {
          await new Promise((r) => setTimeout(r, 2500));
          const pollRes = await safeFetchJson(`/api/ai/jobs/${data.jobId}`, {
            headers: pollHeaders,
          });
          if (!pollRes.ok) continue;
          const job = pollRes.data;
          if (typeof job?.creditsBalance === 'number') finalBalance = job.creditsBalance;
          if (job?.status === 'completed' && job?.videoUrl) {
            finalUrl = job.videoUrl;
            finalUsed = job.creditsUsed ?? finalUsed;
            finalHistory = job.historyItem || finalHistory;
            break;
          }
          if (job?.status === 'failed') {
            if (typeof job?.creditsBalance === 'number') {
              store.syncCreditsFromServer(job.creditsBalance);
            }
            if (job?.historyItem) store.addGenerationHistory(job.historyItem);
            setAiVideoError(job?.error || 'AI Video generation failed; credits refunded.');
            setIsGeneratingVideo(false);
            setAiVideoStatus(null);
            return;
          }
        }
      }

      if (!finalUrl) {
        setAiVideoError('Video job is taking longer than expected. Check History in a moment.');
        setIsGeneratingVideo(false);
        setAiVideoStatus(null);
        return;
      }

      if (typeof finalBalance === 'number') {
        store.syncCreditsFromServer(
          finalBalance,
          finalUsed > 0 ? 'deduction' : undefined,
          'AI Video Clip',
          finalUsed > 0 ? -finalUsed : undefined,
          `Video Studio AI: ${aiVideoPrompt.slice(0, 28)}`
        );
      }
      store.addMediaItem({
        title: `AI Clip: ${aiVideoPrompt.slice(0, 24)}`,
        mediaType: 'video',
        sourceStudio: 'video',
        fileFormat: 'mp4',
        url: finalUrl,
        sizeMB: 6.2,
        tags: ['ai-video', 'timeline'],
      });
      if (finalHistory) store.addGenerationHistory(finalHistory);
      setGeneratedAiVideoUrl(finalUrl);
      setAiVideoStatus(null);
      showNotify('AI Video clip generated! Click "Add Clip to Timeline" to insert.');
    } catch (err: any) {
      setAiVideoError(err?.message || 'Unable to reach AI video generator.');
      setAiVideoStatus(null);
    } finally {
      setIsGeneratingVideo(false);
    }
  };

  const handleDownloadSRT = () => {
    if (subtitles.length === 0) {
      showNotify('No subtitles on track to export.');
      return;
    }
    const fmt = (sec: number) => {
      const ms = Math.round((sec % 1) * 1000);
      const s = Math.floor(sec % 60);
      const m = Math.floor((sec / 60) % 60);
      const h = Math.floor(sec / 3600);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    };
    const srtContent = subtitles
      .map(
        (s, i) =>
          `${i + 1}\n${fmt(s.startTime)} --> ${fmt(s.endTime)}\n${s.textEn}${
            s.textHi ? `\n${s.textHi}` : ''
          }`
      )
      .join('\n\n');
    const blob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectTitle.toLowerCase().replace(/\s+/g, '_')}.srt`;
    a.click();
    showNotify('Downloaded .SRT subtitle track!');
  };

  // Filter, LUT & Effect Computation for Live Preview and Export Canvas
  const computeCanvasFilterString = () => {
    const tempBias = colorCorrection.temperature || 0;
    const expBoost = colorCorrection.exposure || 0;
    let f = `brightness(${100 + colorCorrection.brightness + expBoost}%) contrast(${
      100 + colorCorrection.contrast + (colorCorrection.sharpen || 0) * 0.6
    }%) saturate(${100 + colorCorrection.saturation}%) blur(${
      colorCorrection.blur + (cinematicEffect === 'motion_blur' ? 1.5 : 0)
    }px)`;
    if (tempBias !== 0) {
      f += ` hue-rotate(${Math.round(tempBias * 0.4)}deg)`;
    }
    const lutObj = VIDEO_LUT_PRESETS.find((l) => l.id === lutPreset);
    if (lutObj && lutObj.filter) {
      f += ` ${lutObj.filter}`;
    }
    if (filter === 'vibrant') f += ' saturate(1.5) contrast(1.1)';
    else if (filter === 'cinematic') f += ' contrast(1.2) brightness(0.95) saturate(1.2)';
    else if (filter === 'noir') f += ' grayscale(1) contrast(1.35)';
    else if (filter === 'vintage' || cinematicEffect === 'vintage_lut') f += ' sepia(0.45) contrast(1.1)';
    else if (filter === 'warm') f += ' sepia(0.25) saturate(1.3)';
    else if (cinematicEffect === 'glow') f += ' brightness(1.12) contrast(1.06)';
    return f;
  };

  const getAspectRatioClasses = () => {
    switch (aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] max-h-[400px] max-w-[225px]';
      case '1:1':
        return 'aspect-square max-h-[380px] max-w-[380px]';
      case '4:5':
        return 'aspect-[4/5] max-h-[390px] max-w-[312px]';
      default:
        return 'aspect-video max-h-[380px] w-full max-w-[660px]';
    }
  };

  const computeDynamicZoom = () => {
    let base = activeClip?.cropZoom || 1;
    const progress = totalDuration > 0 ? currentTime / totalDuration : 0;
    if (cinematicEffect === 'zoom_in') base *= 1 + progress * 0.22;
    if (cinematicEffect === 'zoom_out') base *= 1.22 - progress * 0.22;
    if (cinematicEffect === 'shake') base *= 1.06;
    return base;
  };

  const handleSaveProject = () => {
    const proj: VideoProject = {
      id: projectId,
      userId: user.id,
      title: projectTitle || 'Untitled Video Project',
      type: 'video',
      thumbnailUrl: SAMPLE_MEDIA.videoPoster,
      createdAt: initialProject?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sizeMB: 24.5,
      isDraft: false,
      data: {
        clips,
        aspectRatio,
        filter,
        lutPreset,
        cinematicEffect,
        colorCorrection,
        textOverlays,
        subtitles,
        audioTracks,
        overlayTracks,
        beatMarkers,
        audioEnhancement: audioEnhance,
        backgroundMusicUrl: audioTracks[0]?.sourceUrl,
        musicVolume: audioTracks[0]?.volume ?? 0.8,
        duration: totalDuration,
      },
    };
    store.saveProject(proj);
    showNotify('Multi-track video project saved to Customer Dashboard!');
  };

  // Real Browser Video Render & Export (WebCodecs MP4 Muxer OR MediaRecorder WebM/MP4)
  const handleRealVideoExport = async () => {
    const vid = videoRef.current;
    if (!vid) return;

    setIsExporting(true);
    setExportProgress(2);
    setExportStatusText('Initializing hardware encoder & compositor canvas...');

    let width = 1920;
    let height = 1080;
    if (exportResolution === 'custom') {
      width = Math.max(320, Math.min(3840, customExportW));
      height = Math.max(240, Math.min(3840, customExportH));
    } else {
      const scaleBase =
        exportResolution === '4K'
          ? 2160
          : exportResolution === '2K'
          ? 1440
          : exportResolution === '1080p'
          ? 1080
          : 720;
      width = Math.round((scaleBase * 16) / 9);
      height = scaleBase;
      if (aspectRatio === '9:16') {
        width = scaleBase;
        height = Math.round((width * 16) / 9);
      } else if (aspectRatio === '1:1') {
        width = scaleBase;
        height = scaleBase;
      } else if (aspectRatio === '4:5') {
        width = scaleBase;
        height = Math.round((scaleBase * 5) / 4);
      }
    }

    // Ensure even dimensions for H.264/VP9 codecs
    width = width % 2 === 0 ? width : width + 1;
    height = height % 2 === 0 ? height : height + 1;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsExporting(false);
      return;
    }

    const exportSegments = clipSegments.length
      ? clipSegments
      : [{ clip: activeClip, index: 0, segStart: 0, segEnd: 10, segDur: 10 }];
    const renderDuration = Math.max(
      1,
      Math.min(25, exportSegments.reduce((sum, seg) => sum + seg.segDur, 0))
    );

    const resolveExportSegment = (globalSec: number) => {
      const seg =
        exportSegments.find((s) => globalSec >= s.segStart && globalSec <= s.segEnd) ||
        exportSegments[exportSegments.length - 1];
      const localSec = (seg.clip?.startTime || 0) + Math.max(0, globalSec - seg.segStart);
      return { clip: seg.clip, localSec };
    };

    let currentLoadedExportSrc = vid.getAttribute('src') || '';
    const ensureVideoSourceAndSeek = async (sourceUrl: string, localSec: number) => {
      if (currentLoadedExportSrc !== sourceUrl) {
        await new Promise<void>((resolve) => {
          const done = () => {
            vid.removeEventListener('loadeddata', done);
            resolve();
          };
          vid.addEventListener('loadeddata', done);
          vid.src = sourceUrl;
          vid.load();
          setTimeout(done, 1500);
        });
        currentLoadedExportSrc = sourceUrl;
      }
      vid.currentTime = localSec;
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          vid.removeEventListener('seeked', onSeeked);
          resolve();
        };
        vid.addEventListener('seeked', onSeeked);
        setTimeout(onSeeked, 80);
      });
    };

    const drawCompositeFrame = (tSec: number, clipRef?: VideoClip) => {
      const targetClip = clipRef || activeClip;
      ctx.save();
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      ctx.filter = computeCanvasFilterString();

      const zoom =
        (targetClip?.cropZoom || 1) *
        (cinematicEffect === 'zoom_in'
          ? 1 + (tSec / renderDuration) * 0.2
          : cinematicEffect === 'zoom_out'
          ? 1.2 - (tSec / renderDuration) * 0.2
          : 1);

      ctx.translate(width / 2, height / 2);
      if (cinematicEffect === 'shake') {
        ctx.translate(Math.sin(tSec * 28) * 10, Math.cos(tSec * 24) * 8);
      }
      if (targetClip?.rotation) {
        ctx.rotate((targetClip.rotation * Math.PI) / 180);
      }
      ctx.scale(zoom, zoom);
      ctx.drawImage(vid, -width / 2, -height / 2, width, height);
      ctx.restore();

      if (cinematicEffect === 'glitch' || cinematicEffect === 'rgb_split') {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = Math.floor(tSec * 12) % 2 === 0 ? '#06b6d4' : '#ec4899';
        ctx.fillRect(0, ((tSec * 170) % height), width, 14);
        ctx.restore();
      }

      if (cinematicEffect === 'flash' && (tSec % 2) < 0.14) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      if (cinematicEffect === 'film_grain') {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (let g = 0; g < 60; g++) {
          ctx.fillRect(Math.random() * width, Math.random() * height, 3, 3);
        }
        ctx.restore();
      }

      if (cinematicEffect === 'vignette') {
        const grad = ctx.createRadialGradient(
          width / 2,
          height / 2,
          width * 0.25,
          width / 2,
          height / 2,
          width * 0.72
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.65)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Draw Text Track
      textOverlays.forEach((txt) => {
        if (tSec < txt.startTime || tSec > txt.endTime) return;
        ctx.save();
        const fSize = Math.round((txt.fontSize / 24) * (height * 0.05));
        ctx.font = `800 ${fSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const px = (txt.xPercent / 100) * width;
        const py = (txt.yPercent / 100) * height;
        const metrics = ctx.measureText(txt.text);
        if (txt.bgColor) {
          ctx.fillStyle = txt.bgColor;
          ctx.fillRect(
            px - metrics.width / 2 - 20,
            py - fSize * 0.8,
            metrics.width + 40,
            fSize * 1.6
          );
        }
        ctx.fillStyle = txt.color;
        ctx.fillText(txt.text, px, py);
        ctx.restore();
      });

      // Draw Subtitles Track
      subtitles.forEach((sub) => {
        if (tSec < sub.startTime || tSec > sub.endTime) return;
        ctx.save();
        const fSize = Math.round(((sub.fontSize || 18) / 18) * (height * 0.036));
        ctx.font = `700 ${fSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        const py =
          sub.position === 'top'
            ? height * 0.14
            : sub.position === 'center'
            ? height * 0.5
            : height * 0.86;
        const line = sub.textHi ? `${sub.textEn} • ${sub.textHi}` : sub.textEn;
        const m = ctx.measureText(line);
        ctx.fillStyle = sub.bgColor || 'rgba(15,23,42,0.85)';
        ctx.fillRect(width / 2 - m.width / 2 - 20, py - fSize, m.width + 40, fSize * 1.75);
        ctx.fillStyle = sub.color || '#ffffff';
        ctx.fillText(line, width / 2, py);
        ctx.restore();
      });
    };

    try {
      const canUseWebCodecsMp4 =
        exportFormat === 'mp4' && typeof (window as any).VideoEncoder !== 'undefined';

      if (canUseWebCodecsMp4) {
        setExportStatusText(
          `Encoding ${clips.length} clip(s) to ${exportResolution} ${exportFps}fps MP4 (H.264)...`
        );
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: { codec: 'avc', width, height },
          fastStart: 'in-memory',
        });

        let encoderError: any = null;
        const VideoEnc = (window as any).VideoEncoder;
        const encoder = new VideoEnc({
          output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta),
          error: (e: any) => {
            encoderError = e;
          },
        });

        encoder.configure({
          codec: 'avc1.42001f',
          width,
          height,
          bitrate: exportResolution === '4K' ? 12_000_000 : exportResolution === '1080p' ? 5_000_000 : 2_500_000,
          framerate: exportFps,
        });

        const totalFrames = Math.min(exportFps * 12, Math.round(renderDuration * exportFps));
        vid.pause();

        for (let f = 0; f < totalFrames; f++) {
          if (encoderError) throw encoderError;
          const globalSec = (f / totalFrames) * renderDuration;
          const { clip: segClip, localSec } = resolveExportSegment(globalSec);
          if (segClip?.sourceUrl) {
            await ensureVideoSourceAndSeek(segClip.sourceUrl, localSec);
          }
          drawCompositeFrame(globalSec, segClip);
          const FrameCtor = (window as any).VideoFrame;
          const frame = new FrameCtor(canvas, {
            timestamp: Math.round((f * 1_000_000) / exportFps),
          });
          encoder.encode(frame, { keyFrame: f % exportFps === 0 });
          frame.close();
          setExportProgress(Math.min(96, Math.round(((f + 1) / totalFrames) * 95)));
        }

        await encoder.flush();
        muxer.finalize();
        if (activeClip?.sourceUrl && currentLoadedExportSrc !== activeClip.sourceUrl) {
          vid.src = activeClip.sourceUrl;
        }
        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        finalizeDownload(blob, 'MP4', 'mp4');
        return;
      }

      // Real MediaRecorder Canvas Stream Capture across all timeline clips
      setExportStatusText(
        `Recording ${clips.length} clip(s) at ${exportResolution} ${exportFps}fps...`
      );
      const stream = canvas.captureStream(exportFps);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: exportResolution === '4K' ? 8_000_000 : 4_000_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start(200);
      const totalRenderMs = Math.min(renderDuration * 1000, 12000);
      let globalElapsedMs = 0;

      for (const seg of exportSegments) {
        if (globalElapsedMs >= totalRenderMs) break;
        const segBudgetMs = Math.min(seg.segDur * 1000, totalRenderMs - globalElapsedMs);
        await ensureVideoSourceAndSeek(seg.clip.sourceUrl, seg.clip.startTime || 0);
        await vid.play().catch(() => {});
        const segStartedAt = performance.now();

        await new Promise<void>((resolve) => {
          const tick = () => {
            const elapsedSeg = performance.now() - segStartedAt;
            const globalSec = (globalElapsedMs + elapsedSeg) / 1000;
            drawCompositeFrame(globalSec, seg.clip);
            setExportProgress(
              Math.min(95, Math.round(((globalElapsedMs + elapsedSeg) / totalRenderMs) * 95))
            );
            if (elapsedSeg >= segBudgetMs || vid.ended) {
              resolve();
            } else {
              requestAnimationFrame(tick);
            }
          };
          requestAnimationFrame(tick);
        });
        vid.pause();
        globalElapsedMs += segBudgetMs;
      }

      recorder.stop();
      if (activeClip?.sourceUrl && currentLoadedExportSrc !== activeClip.sourceUrl) {
        vid.src = activeClip.sourceUrl;
      }
      const blob = await donePromise;
      finalizeDownload(blob, 'WEBM', 'webm');
    } catch (err: any) {
      console.error('Export pipeline error:', err);
      showNotify(err?.message || 'Video export failed. Try 1080p WebM format.');
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const finalizeDownload = (blob: Blob, formatLabel: string, ext: string) => {
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${projectTitle.toLowerCase().replace(/\s+/g, '_')}_${exportResolution}.${ext}`;
    a.click();

    const sizeMB = Math.max(0.2, Math.round((blob.size / (1024 * 1024)) * 10) / 10);
    store.addExport({
      id: `exp_${Date.now()}`,
      userId: user.id,
      projectId,
      title: `${projectTitle} (${exportResolution} ${exportFps}fps.${ext})`,
      fileFormat: formatLabel,
      fileSizeMB: sizeMB,
      downloadUrl,
      projectType: 'video',
      exportedAt: new Date().toISOString(),
      resolution: exportResolution,
      fps: exportFps,
    });

    store.addGenerationHistory({
      id: `gen_${Date.now()}`,
      userId: user.id,
      projectId,
      projectName: projectTitle,
      projectType: 'video',
      toolId: 'video_editor_export',
      toolName: `Video Render (${exportResolution} ${exportFps}fps)`,
      prompt: `${clips.length} clip(s), ${textOverlays.length} text, ${subtitles.length} subtitles`,
      previewUrl: SAMPLE_MEDIA.videoPoster,
      status: 'completed',
      usedCredits: 0,
      createdAt: new Date().toISOString(),
    });

    setExportProgress(100);
    setTimeout(() => {
      setIsExporting(false);
      setShowExportModal(false);
      setExportProgress(0);
      showNotify(`Real ${formatLabel} video exported (${sizeMB} MB) & saved to Dashboard!`);
    }, 350);
  };

  return (
    <div className="bg-slate-950 text-slate-100 min-h-screen flex flex-col">
      {notification && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 border border-blue-500/40">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      {/* Top Studio Action Bar */}
      <div className="border-b border-slate-800 bg-slate-900/95 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
            <VideoIcon className="w-5 h-5" />
          </div>
          <div>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              className="bg-transparent font-extrabold text-white text-sm sm:text-base border-b border-transparent hover:border-slate-700 focus:border-blue-500 focus:outline-none"
            />
            <p className="text-[11px] text-slate-400">
              CapCut Multi-Track Studio • 5 Tracks • Keyframes • Real MP4/WebM Render
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleUndo}
            disabled={historyStack.length === 0}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40"
            title="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40"
            title="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            onClick={handleCaptureFrameToDesign}
            className="px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-bold flex items-center gap-1.5"
            title="Capture current frame & open in Canva Design Studio"
          >
            <Camera className="w-3.5 h-3.5" />
            Frame → Design Studio
          </button>

          <button
            onClick={handleSaveProject}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5 text-blue-400" />
            Save Project
          </button>

          <button
            onClick={() => setShowExportModal(true)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-md"
          >
            <Download className="w-3.5 h-3.5" />
            Export Video
          </button>
        </div>
      </div>

      {/* Main 3-Pane CapCut Desktop Layout (Responsive Grid) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 border-b border-slate-800">
        {/* Left Tools & Assets Drawer (Cols 1-4) */}
        <div className="lg:col-span-4 border-r border-slate-800 bg-slate-900/60 flex flex-col">
          {/* Drawer Tabs */}
          <div className="grid grid-cols-7 border-b border-slate-800 text-[10px] font-bold">
            {[
              { id: 'media', label: 'Media', icon: Film },
              { id: 'ai_video', label: 'AI Video', icon: Wand2 },
              { id: 'effects', label: 'FX/LUT', icon: Sparkles },
              { id: 'text', label: 'Text', icon: Type },
              { id: 'captions', label: 'Captions', icon: Captions },
              { id: 'stickers', label: 'Stickers', icon: Sticker },
              { id: 'audio', label: 'Audio', icon: Music },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveToolPanel(tab.id as any)}
                  className={`py-2.5 flex flex-col items-center gap-1 transition-colors ${
                    activeToolPanel === tab.id
                      ? 'bg-slate-800 text-blue-400 border-b-2 border-blue-500'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 space-y-4 overflow-y-auto max-h-[440px]">
            {activeToolPanel === 'media' && (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDropFiles}
                  className={`p-4 rounded-xl border-2 border-dashed text-center transition-colors ${
                    isDragOver
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-slate-700 bg-slate-900/80'
                  }`}
                >
                  <Upload className="w-6 h-6 text-blue-400 mx-auto mb-1.5" />
                  <p className="text-xs font-bold text-slate-200">
                    Drag & drop MP4, MOV, WebM clips
                  </p>
                  <label className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer">
                    <Plus className="w-3.5 h-3.5" />
                    Import Video Files
                    <input
                      type="file"
                      multiple
                      accept="video/mp4,video/quicktime,video/webm,video/*"
                      onChange={(e) => importVideoFiles(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Aspect Ratio */}
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Canvas Ratio
                  </span>
                  <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                    {(['16:9', '9:16', '1:1', '4:5'] as AspectRatio[]).map((r) => (
                      <button
                        key={r}
                        onClick={() => setAspectRatio(r)}
                        className={`py-2 rounded-lg border ${
                          aspectRatio === r
                            ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Overlay Image Upload */}
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-200">Logo / Sticker Overlay</p>
                    <p className="text-[10px] text-slate-400">Adds to Overlay Track</p>
                  </div>
                  <label className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-purple-400" />
                    Add
                    <input type="file" accept="image/*" onChange={handleOverlayUpload} className="hidden" />
                  </label>
                </div>

                {/* Active Clip Transform & Trim Controls */}
                {activeClip && (
                  <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-200 truncate">
                        Clip: {activeClip.name}
                      </span>
                      <button
                        onClick={() =>
                          updateActiveClip({ rotation: ((activeClip.rotation || 0) + 90) % 360 })
                        }
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
                      >
                        <RotateCw className="w-3 h-3" /> {activeClip.rotation || 0}°
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-400">Trim In (s)</label>
                        <input
                          type="number"
                          min={0}
                          max={Math.max(0, activeClip.endTime - 0.5)}
                          step={0.5}
                          value={activeClip.startTime}
                          onChange={(e) =>
                            updateActiveClip({ startTime: Math.max(0, Number(e.target.value)) })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Trim Out (s)</label>
                        <input
                          type="number"
                          min={activeClip.startTime + 0.5}
                          max={activeClip.duration || 60}
                          step={0.5}
                          value={activeClip.endTime}
                          onChange={(e) =>
                            updateActiveClip({ endTime: Math.max(0.5, Number(e.target.value)) })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex-1">
                        <label className="text-[10px] text-slate-400 block">
                          Crop / Resize Zoom ({(activeClip.cropZoom || 1).toFixed(2)}x)
                        </label>
                        <input
                          type="range"
                          min={1}
                          max={2.2}
                          step={0.05}
                          value={activeClip.cropZoom || 1}
                          onChange={(e) => updateActiveClip({ cropZoom: Number(e.target.value) })}
                          className="w-full accent-blue-500"
                        />
                      </div>
                      <button
                        onClick={() => updateActiveClip({ reverse: !activeClip.reverse })}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${
                          activeClip.reverse
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        Reverse
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="text-[10px] text-slate-400">
                        Speed Ramp Preset
                        <select
                          value={activeClip.speedRampPreset || 'none'}
                          onChange={(e) => updateActiveClip({ speedRampPreset: e.target.value as any })}
                          className="w-full mt-0.5 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                        >
                          <option value="none">Uniform Speed</option>
                          <option value="hero">Hero (0.65× Smooth)</option>
                          <option value="bullet">Bullet (1.65× Punch)</option>
                          <option value="jump_cut">Jump Cut Ramp</option>
                          <option value="montage">Montage (1.35× Beat)</option>
                        </select>
                      </label>
                      <div className="flex flex-col justify-end gap-1">
                        <button
                          onClick={handleExtractClipAudio}
                          className="w-full py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[10px]"
                        >
                          Extract Audio Track
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Shared Media Library Quick Insert */}
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-200 flex items-center gap-1">
                      <FolderOpen className="w-3.5 h-3.5 text-blue-400" /> Shared Media Library
                    </span>
                    <button
                      onClick={() => onNavigate?.('design-studio')}
                      className="text-purple-400 hover:underline font-semibold"
                    >
                      Open Design Studio
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                    {store.getMediaLibrary('all').slice(0, 8).map((item) => (
                      <button
                        key={item.id}
                        onClick={() => {
                          pushHistory();
                          if (item.mediaType === 'video') {
                            setClips((p) => [...p, { id: `clip_lib_${Date.now()}`, name: item.title.slice(0, 22), sourceUrl: item.url, duration: item.durationSec || 12, startTime: 0, endTime: item.durationSec || 12, volume: 1, speed: 1, transitionIn: 'fade' }]);
                          } else if (item.mediaType === 'audio') {
                            setAudioTracks((p) => [...p, { id: `aud_lib_${Date.now()}`, name: item.title.slice(0, 22), sourceUrl: item.url, kind: 'music', startTime: 0, duration: 15, volume: 0.75, fadeInSec: 0.5, fadeOutSec: 0.5, noiseReduction: true }]);
                          } else {
                            setOverlayTracks((p) => [...p, { id: `ov_lib_${Date.now()}`, name: item.title.slice(0, 20), imageUrl: item.url, kind: 'design', startTime: 0, endTime: 6, xPercent: 50, yPercent: 50, scale: 1.4, opacity: 1 }]);
                          }
                          showNotify(`Added "${item.title}" to timeline`);
                        }}
                        className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-blue-500 text-left truncate text-[10px] text-slate-300"
                      >
                        + {item.mediaType.toUpperCase()}: {item.title}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {activeToolPanel === 'effects' && (
              <div className="space-y-4 text-xs">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                    Pro Color LUT Presets
                  </span>
                  <select
                    value={lutPreset}
                    onChange={(e) => setLutPreset(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-semibold"
                  >
                    {VIDEO_LUT_PRESETS.map((l) => (
                      <option key={l.id} value={l.id}>{l.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                    Color Grade Filters
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'none', label: 'Original' },
                      { id: 'vibrant', label: 'Vibrant' },
                      { id: 'cinematic', label: 'Cinematic' },
                      { id: 'noir', label: 'Noir B&W' },
                      { id: 'vintage', label: 'Vintage' },
                      { id: 'warm', label: 'Warm Glow' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setFilter(f.id)}
                        className={`py-2 px-2 rounded-lg border font-semibold ${
                          filter === f.id
                            ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                    Cinematic Motion & Visual FX
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'none', label: 'None' },
                      { id: 'slow_motion', label: 'Slow Motion (0.5x)' },
                      { id: 'zoom_in', label: 'Smooth Zoom In' },
                      { id: 'zoom_out', label: 'Smooth Zoom Out' },
                      { id: 'glitch', label: 'Digital Glitch' },
                      { id: 'flash', label: 'Beat Flash' },
                      { id: 'shake', label: 'Camera Shake' },
                      { id: 'glow', label: 'Soft Bloom Glow' },
                      { id: 'film_grain', label: '35mm Film Grain' },
                      { id: 'rgb_split', label: 'RGB Chromatic Split' },
                      { id: 'motion_blur', label: 'Dream Blur FX' },
                      { id: 'vignette', label: 'Cinema Vignette' },
                    ].map((fx) => (
                      <button
                        key={fx.id}
                        onClick={() => setCinematicEffect(fx.id as any)}
                        className={`py-2 px-2 rounded-lg border font-semibold ${
                          cinematicEffect === fx.id
                            ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {fx.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-blue-400" />
                    Color Correction
                  </span>
                  {[
                    { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
                    { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
                    { key: 'saturation', label: 'Saturation', min: -50, max: 50 },
                    { key: 'blur', label: 'Blur (px)', min: 0, max: 12 },
                  ].map((item) => (
                    <div key={item.key}>
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>{item.label}</span>
                        <span className="font-mono tabular-nums">
                          {(colorCorrection as any)[item.key]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={item.min}
                        max={item.max}
                        value={(colorCorrection as any)[item.key]}
                        onChange={(e) =>
                          setColorCorrection((c) => ({ ...c, [item.key]: Number(e.target.value) }))
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>
                  ))}
                </div>

                {activeClip && (
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-200 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                        Keyframes ({activeClip.keyframes?.length || 0})
                      </span>
                      <button
                        onClick={handleAddKeyframe}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px]"
                      >
                        + Add at {currentTime.toFixed(1)}s
                      </button>
                    </div>
                    <select
                      value={activeClip.transitionIn || 'none'}
                      onChange={(e) => updateActiveClip({ transitionIn: e.target.value as any })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                    >
                      <option value="none">Clip Transition: None</option>
                      <option value="fade">Transition: Cross Fade</option>
                      <option value="slide">Transition: Smooth Slide</option>
                      <option value="zoom">Transition: Zoom Punch</option>
                      <option value="dissolve">Transition: Cinema Dissolve</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {activeToolPanel === 'text' && (
              <div className="space-y-3 text-xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Animated Text Track
                </span>
                <input
                  type="text"
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Enter hook or title text..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />
                <div className="flex gap-2">
                  <select
                    value={newTextAnim}
                    onChange={(e) => setNewTextAnim(e.target.value as any)}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200"
                  >
                    <option value="pop">Pop Animation</option>
                    <option value="fade">Fade In/Out</option>
                    <option value="slide-up">Slide Up</option>
                    <option value="typewriter">Typewriter</option>
                    <option value="none">Static</option>
                  </select>
                  <button
                    onClick={handleAddTextOverlay}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                  >
                    Add Text
                  </button>
                </div>
                <div className="space-y-1.5 pt-2">
                  {textOverlays.map((txt) => (
                    <div
                      key={txt.id}
                      className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between"
                    >
                      <div className="truncate">
                        <p className="font-bold text-slate-200 truncate">{txt.text}</p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {txt.startTime}s – {txt.endTime}s • {txt.animation || 'none'}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          pushHistory();
                          setTextOverlays((p) => p.filter((x) => x.id !== txt.id));
                        }}
                        className="text-slate-400 hover:text-rose-400 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeToolPanel === 'captions' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    AI Captions & Subtitles
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      ref={srtInputRef}
                      type="file"
                      accept=".srt,text/plain"
                      onChange={handleImportSRT}
                      className="hidden"
                    />
                    <button
                      onClick={() => srtInputRef.current?.click()}
                      className="text-emerald-400 hover:underline font-bold flex items-center gap-1"
                    >
                      <FileUp className="w-3 h-3" /> Import .SRT
                    </button>
                    <button
                      onClick={handleDownloadSRT}
                      className="text-blue-400 hover:underline font-bold flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> Export .SRT
                    </button>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={captionDialogueInput}
                  onChange={(e) => setCaptionDialogueInput(e.target.value)}
                  placeholder="Paste video speech / dialogue to auto-generate synced Hindi, English, or Hinglish captions..."
                  className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={captionLanguage}
                    onChange={(e) => setCaptionLanguage(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200"
                  >
                    <option value="Hindi & English (Bilingual)">Bilingual (EN + HI)</option>
                    <option value="English">English</option>
                    <option value="Hindi">Hindi</option>
                    <option value="Hinglish">Hinglish</option>
                  </select>
                  <select
                    value={captionPosition}
                    onChange={(e) => setCaptionPosition(e.target.value as any)}
                    className="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200"
                  >
                    <option value="bottom">Bottom Position</option>
                    <option value="center">Center Highlight</option>
                    <option value="top">Top Hook</option>
                  </select>
                </div>

                <button
                  onClick={handleGenerateAICaptions}
                  disabled={isGeneratingCaptions}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isGeneratingCaptions ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Generating Captions...
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" />
                      Generate AI Captions ({store.getToolCost('ai_auto_captions')} cr)
                    </>
                  )}
                </button>

                <div className="space-y-1.5 pt-1">
                  {subtitles.map((sub, i) => (
                    <div
                      key={sub.id}
                      className="p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>
                          #{i + 1} • {sub.startTime}s – {sub.endTime}s
                        </span>
                        <button
                          onClick={() =>
                            setSubtitles((prev) => prev.filter((s) => s.id !== sub.id))
                          }
                          className="text-rose-400"
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={sub.textEn}
                        onChange={(e) =>
                          setSubtitles((prev) =>
                            prev.map((s) =>
                              s.id === sub.id ? { ...s, textEn: e.target.value } : s
                            )
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-white text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeToolPanel === 'stickers' && (
              <div className="space-y-3 text-xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Animated Stickers & Promo Badges
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {VIDEO_STICKER_ASSETS.map((stk) => (
                    <button
                      key={stk.id}
                      onClick={() => handleAddStickerOverlay(stk.label, stk.url)}
                      className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-purple-500 transition"
                    >
                      <img src={stk.url} alt={stk.label} className="w-full h-11 object-contain" />
                    </button>
                  ))}
                </div>
                <div className="pt-2 border-t border-slate-800">
                  <button
                    onClick={() => onNavigate?.('design-studio')}
                    className="w-full py-2 rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300 font-bold"
                  >
                    Create Custom Sticker in Design Studio →
                  </button>
                </div>
              </div>
            )}

            {activeToolPanel === 'audio' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Audio & AI Voice Studio Sync
                  </span>
                  <button
                    onClick={() => onNavigate?.('voice-studio')}
                    className="text-[11px] text-purple-400 hover:underline font-semibold"
                  >
                    Generate Voice/SFX →
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="py-2 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500 text-center font-bold cursor-pointer">
                    + Music Track
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={(e) => handleAudioUpload(e, 'music')}
                      className="hidden"
                    />
                  </label>
                  <label className="py-2 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-blue-500 text-center font-bold cursor-pointer">
                    + Voiceover
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={(e) => handleAudioUpload(e, 'voiceover')}
                      className="hidden"
                    />
                  </label>
                </div>

                <label className="block font-bold text-slate-300">
                  Web Audio EQ Preset
                  <select
                    value={audioEnhance.eqPreset || 'flat'}
                    onChange={(e) =>
                      setAudioEnhance((p) => ({ ...p, eqPreset: e.target.value as any }))
                    }
                    className="w-full mt-1 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200"
                  >
                    <option value="flat">Studio Flat (Natural)</option>
                    <option value="voice_clarity">Voice Clarity (+3kHz Presence)</option>
                    <option value="podcast_warm">Podcast Warmth</option>
                    <option value="bass_boost">Commercial Bass Boost</option>
                    <option value="cinema">Cinema Sub-Depth</option>
                  </select>
                </label>

                {/* AI Audio Enhancement switches */}
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  {[
                    { key: 'voiceBoost', label: 'AI Voice Clarity Enhancement' },
                    { key: 'noiseRemoval', label: 'Background Noise Removal' },
                    { key: 'normalize', label: 'Loudness Normalization' },
                  ].map((opt) => (
                    <label
                      key={opt.key}
                      className="flex items-center justify-between text-slate-300 cursor-pointer"
                    >
                      <span>{opt.label}</span>
                      <input
                        type="checkbox"
                        checked={(audioEnhance as any)[opt.key]}
                        onChange={(e) =>
                          setAudioEnhance((p) => ({ ...p, [opt.key]: e.target.checked }))
                        }
                        className="accent-emerald-500"
                      />
                    </label>
                  ))}
                </div>

                {audioTracks.map((trk) => (
                  <div
                    key={trk.id}
                    className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-300 truncate">{trk.name}</span>
                      <button
                        onClick={() =>
                          setAudioTracks((p) => p.filter((a) => a.id !== trk.id))
                        }
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span>Vol {Math.round(trk.volume * 100)}%</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={trk.volume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAudioTracks((p) =>
                            p.map((a) => (a.id === trk.id ? { ...a, volume: v } : a))
                          );
                          if (bgAudioRef.current) bgAudioRef.current.volume = v;
                        }}
                        className="flex-1 accent-emerald-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeToolPanel === 'ai_video' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    AI Text-to-Video Generator
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-bold text-[10px]">
                    {isAdminSession
                      ? 'Admin Unlimited'
                      : `${store.getToolCost('ai_video_gen')} cr`}
                  </span>
                </div>

                {aiVideoError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 space-y-2">
                    <p>{aiVideoError}</p>
                    {!isAdminSession && user.aiCreditsBalance <= 0 && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('pricing')}
                        className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold"
                      >
                        Upgrade Plan / Buy Credits
                      </button>
                    )}
                  </div>
                )}

                <textarea
                  rows={4}
                  value={aiVideoPrompt}
                  onChange={(e) => setAiVideoPrompt(e.target.value)}
                  placeholder="Describe your scene: e.g., Slow-motion aerial drone pan over misty mountains at golden hour, cinematic 4k..."
                  className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
                />

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Target Ratio: {aspectRatio === '9:16' ? '9:16 Vertical' : '16:9 Landscape'}</span>
                  <span>5s • 720p MP4</span>
                </div>

                <button
                  type="button"
                  onClick={handleGenerateAIVideo}
                  disabled={isGeneratingVideo}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isGeneratingVideo ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {aiVideoStatus || 'Generating AI Video...'}
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" />
                      {isAdminSession
                        ? 'Generate AI Video (Admin Unlimited)'
                        : `Generate AI Video (${store.getToolCost('ai_video_gen')} cr)`}
                    </>
                  )}
                </button>

                {generatedAiVideoUrl && (
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-700 space-y-2">
                    <video
                      src={generatedAiVideoUrl}
                      controls
                      className="w-full max-h-40 rounded-lg bg-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        setClips((prev) => [
                          ...prev,
                          {
                            id: `clip_ai_${Date.now()}`,
                            name: `AI: ${aiVideoPrompt.slice(0, 18) || 'Scene'}`,
                            sourceUrl: generatedAiVideoUrl,
                            duration: 5,
                            startTime: 0,
                            endTime: 5,
                            volume: 1,
                            speed: 1,
                            transitionIn: 'fade',
                          },
                        ]);
                        showNotify('AI Video clip added to timeline!');
                      }}
                      className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Clip to Timeline
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center/Right: Frame-Accurate Preview Monitor (Cols 5-12) */}
        <div className="lg:col-span-8 p-4 sm:p-6 flex flex-col items-center justify-center bg-slate-950 relative">
          <div
            className={`relative flex items-center justify-center overflow-hidden rounded-xl shadow-2xl bg-black border border-slate-800 ${getAspectRatioClasses()}`}
          >
            <video
              ref={videoRef}
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              onEnded={() => {
                if (activeClipIndex < clips.length - 1) {
                  pendingAutoPlayRef.current = true;
                  setActiveClipIndex(activeClipIndex + 1);
                } else {
                  bgAudioRef.current?.pause();
                  setIsPlaying(false);
                }
              }}
              style={{
                filter: computeCanvasFilterString(),
                transform: `rotate(${activeClip?.rotation || 0}deg) scale(${computeDynamicZoom()})`,
                transition: 'transform 0.15s linear',
              }}
              className="w-full h-full object-cover"
              playsInline
              crossOrigin="anonymous"
            />

            {cinematicEffect === 'vignette' && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle, transparent 48%, rgba(0,0,0,0.68) 100%)',
                }}
              />
            )}

            {/* Overlay Images */}
            {overlayTracks.map((ov) => {
              if (currentTime < ov.startTime || currentTime > ov.endTime) return null;
              return (
                <img
                  key={ov.id}
                  src={ov.imageUrl}
                  alt={ov.name}
                  style={{
                    left: `${ov.xPercent}%`,
                    top: `${ov.yPercent}%`,
                    transform: `translate(-50%, -50%) scale(${ov.scale})`,
                    opacity: ov.opacity,
                  }}
                  className="absolute max-w-[90px] max-h-[90px] object-contain pointer-events-none z-10"
                />
              );
            })}

            {/* Text Track Overlays */}
            {textOverlays.map((overlay) => {
              if (currentTime < overlay.startTime || currentTime > overlay.endTime) return null;
              return (
                <div
                  key={overlay.id}
                  style={{
                    left: `${overlay.xPercent}%`,
                    top: `${overlay.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    fontSize: `${overlay.fontSize}px`,
                    color: overlay.color,
                    backgroundColor: overlay.bgColor,
                  }}
                  className="absolute font-extrabold px-3 py-1 rounded-lg pointer-events-none text-center shadow-lg uppercase tracking-wide z-20"
                >
                  {overlay.text}
                </div>
              );
            })}

            {/* Subtitle Track Overlays */}
            {subtitles.map((sub) => {
              if (currentTime < sub.startTime || currentTime > sub.endTime) return null;
              const posClass =
                sub.position === 'top'
                  ? 'top-4'
                  : sub.position === 'center'
                  ? 'top-1/2 -translate-y-1/2'
                  : 'bottom-4';
              return (
                <div
                  key={sub.id}
                  style={{
                    fontSize: `${sub.fontSize || 15}px`,
                    color: sub.color || '#ffffff',
                    backgroundColor: sub.bgColor || 'rgba(15,23,42,0.85)',
                  }}
                  className={`absolute left-1/2 -translate-x-1/2 ${posClass} px-3.5 py-1.5 rounded-lg text-center max-w-[90%] font-bold shadow-md z-20`}
                >
                  <p>{sub.textEn}</p>
                  {sub.textHi && (
                    <p className="text-[11px] text-amber-300 font-semibold mt-0.5">{sub.textHi}</p>
                  )}
                </div>
              );
            })}
          </div>

          {audioTracks[0] && <audio ref={bgAudioRef} src={audioTracks[0].sourceUrl} loop />}

          {/* Monitor Transport Controls */}
          <div className="w-full max-w-2xl mt-4 flex items-center justify-between gap-3 px-2 text-xs">
            <div className="flex items-center gap-3">
              <button
                onClick={togglePlay}
                className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-md"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                )}
              </button>
              <span className="font-mono text-slate-300 tabular-nums">
                {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleFreezeFrame}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 hover:border-cyan-500 flex items-center gap-1"
                title="Insert 2.5s Freeze Frame at Playhead"
              >
                <PauseCircle className="w-3.5 h-3.5 text-cyan-400" /> Freeze
              </button>
              <button
                onClick={() => setIsMuted(!isMuted)}
                className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <select
                value={activeClip?.speed || 1}
                onChange={(e) => updateActiveClip({ speed: Number(e.target.value) })}
                className="bg-slate-900 text-slate-200 text-xs font-bold rounded-lg px-2.5 py-1.5 border border-slate-800"
              >
                <option value={0.5}>0.5x Speed</option>
                <option value={1}>1.0x Normal</option>
                <option value={1.5}>1.5x Speed</option>
                <option value={2}>2.0x Fast</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 5-Track CapCut Timeline Dock */}
      <div className="bg-slate-900/95 p-4 space-y-3">
        {/* Timeline Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={handleSplitClip}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1"
            >
              <Split className="w-3.5 h-3.5 text-blue-400" /> Split
            </button>
            <button
              onClick={handleDuplicateClip}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5 text-purple-400" /> Duplicate
            </button>
            <button
              onClick={handleMergeWithNext}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1"
            >
              <Merge className="w-3.5 h-3.5 text-emerald-400" /> Merge Next
            </button>
            <button
              onClick={() => {
                const t = Number(currentTime.toFixed(1));
                setBeatMarkers((prev) =>
                  prev.includes(t) ? prev : [...prev, t].sort((a, b) => a - b)
                );
                showNotify(`Added beat marker at ${t}s`);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center gap-1"
            >
              <AudioWaveform className="w-3.5 h-3.5" /> + Beat Mark
            </button>
            <button
              onClick={() => setSnapToBeats((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border font-bold flex items-center gap-1 ${
                snapToBeats ? 'border-blue-500 bg-blue-500/20 text-blue-300' : 'border-slate-700 text-slate-400'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" /> Snap
            </button>
          </div>

          <div className="flex items-center gap-2 text-slate-400">
            <ZoomOut className="w-3.5 h-3.5" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.25}
              value={timelineZoom}
              onChange={(e) => setTimelineZoom(Number(e.target.value))}
              className="w-24 accent-blue-500"
            />
            <ZoomIn className="w-3.5 h-3.5" />
            <span className="font-mono text-[11px] tabular-nums">{Math.round(timelineZoom * 100)}%</span>
          </div>
        </div>

        {/* Playhead Scrubber */}
        <input
          type="range"
          min={0}
          max={totalDuration || 15}
          step={0.1}
          value={currentTime}
          onChange={(e) => handleSeek(Number(e.target.value))}
          className="w-full accent-blue-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
        />

        {/* Multi-Track Lanes */}
        <div className="overflow-x-auto pb-2">
          <div style={{ minWidth: `${Math.round(100 * timelineZoom)}%` }} className="space-y-1.5 text-[11px]">
            {/* 1. Video Track */}
            <div className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-bold text-blue-400 uppercase text-[10px]">
                Video ({clips.length})
              </span>
              <div className="flex-1 flex gap-1.5 bg-slate-950 p-1.5 rounded-lg border border-slate-800">
                {clips.map((clip, idx) => (
                  <div
                    key={clip.id}
                    onClick={() => setActiveClipIndex(idx)}
                    className={`flex-1 min-w-[110px] px-2.5 py-1.5 rounded-md cursor-pointer flex items-center justify-between border ${
                      idx === activeClipIndex
                        ? 'bg-blue-600/30 border-blue-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <span className="truncate font-semibold">{clip.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {clip.startTime}–{clip.endTime}s
                      </span>
                      {clips.length > 1 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteClip(idx);
                          }}
                          className="text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 2. Overlay Track */}
            <div className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-bold text-indigo-400 uppercase text-[10px]">
                Overlays ({overlayTracks.length})
              </span>
              <div className="flex-1 flex gap-1.5 bg-slate-950 p-1.5 rounded-lg border border-slate-800 min-h-[32px] items-center">
                {overlayTracks.length === 0 ? (
                  <span className="text-slate-600 px-2">No image/logo overlays</span>
                ) : (
                  overlayTracks.map((ov) => (
                    <span
                      key={ov.id}
                      className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 flex items-center gap-1.5"
                    >
                      {ov.name} ({ov.startTime}s–{ov.endTime}s)
                      <button
                        onClick={() =>
                          setOverlayTracks((p) => p.filter((x) => x.id !== ov.id))
                        }
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* 3. Text Track */}
            <div className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-bold text-purple-400 uppercase text-[10px]">
                Text ({textOverlays.length})
              </span>
              <div className="flex-1 flex gap-1.5 bg-slate-950 p-1.5 rounded-lg border border-slate-800 min-h-[32px] items-center overflow-x-auto">
                {textOverlays.length === 0 ? (
                  <span className="text-slate-600 px-2">No text overlays</span>
                ) : (
                  textOverlays.map((txt) => (
                    <span
                      key={txt.id}
                      className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-200 whitespace-nowrap"
                    >
                      {txt.text} ({txt.startTime}–{txt.endTime}s)
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* 4. Subtitle Track */}
            <div className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-bold text-amber-400 uppercase text-[10px]">
                Subtitles ({subtitles.length})
              </span>
              <div className="flex-1 flex gap-1.5 bg-slate-950 p-1.5 rounded-lg border border-slate-800 min-h-[32px] items-center overflow-x-auto">
                {subtitles.length === 0 ? (
                  <span className="text-slate-600 px-2">No subtitles yet — open Captions tab</span>
                ) : (
                  subtitles.map((sub) => (
                    <span
                      key={sub.id}
                      className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 whitespace-nowrap"
                    >
                      {sub.textEn.slice(0, 22)} ({sub.startTime}–{sub.endTime}s)
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* 5. Audio Track */}
            <div className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-bold text-emerald-400 uppercase text-[10px]">
                Audio ({audioTracks.length})
              </span>
              <div className="flex-1 flex gap-1.5 bg-slate-950 p-1.5 rounded-lg border border-slate-800 min-h-[32px] items-center">
                {audioTracks.length === 0 ? (
                  <span className="text-slate-600 px-2">No music/voiceover tracks attached</span>
                ) : (
                  audioTracks.map((aud) => (
                    <span
                      key={aud.id}
                      className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200"
                    >
                      {aud.kind.toUpperCase()}: {aud.name} ({Math.round(aud.volume * 100)}%)
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Real Video Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 text-slate-100 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-extrabold text-base font-['Space_Grotesk']">
                Export & Render Video
              </h3>
              <button
                onClick={() => !isExporting && setShowExportModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-bold">Resolution</label>
                <select
                  value={exportResolution}
                  onChange={(e) => setExportResolution(e.target.value as any)}
                  disabled={isExporting}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="2K">2K QHD (1440p)</option>
                  <option value="4K">4K Ultra HD</option>
                  <option value="custom">Custom W×H</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-bold">Frame Rate</label>
                <select
                  value={exportFps}
                  onChange={(e) => setExportFps(Number(e.target.value) as any)}
                  disabled={isExporting}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  <option value={24}>24 FPS (Cinema)</option>
                  <option value={25}>25 FPS (PAL)</option>
                  <option value={30}>30 FPS (Standard)</option>
                  <option value={50}>50 FPS</option>
                  <option value={60}>60 FPS (Smooth)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-bold">Container</label>
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as any)}
                  disabled={isExporting}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="mp4">MP4 (H.264)</option>
                  <option value="webm">WebM (VP9)</option>
                </select>
              </div>
            </div>

            {exportResolution === 'custom' && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="text-slate-400">
                  Custom Width
                  <input
                    type="number"
                    value={customExportW}
                    onChange={(e) => setCustomExportW(Number(e.target.value) || 1920)}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
                <label className="text-slate-400">
                  Custom Height
                  <input
                    type="number"
                    value={customExportH}
                    onChange={(e) => setCustomExportH(Number(e.target.value) || 1080)}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </label>
              </div>
            )}

            {isExporting && (
              <div className="space-y-2 pt-2">
                <div className="flex justify-between text-xs">
                  <span className="text-blue-300 font-semibold">{exportStatusText}</span>
                  <span className="font-mono font-bold tabular-nums">{exportProgress}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${exportProgress}%` }}
                    className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all"
                  />
                </div>
              </div>
            )}

            <button
              onClick={handleRealVideoExport}
              disabled={isExporting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:opacity-95 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isExporting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Rendering Video ({exportProgress}%)...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Start Real Render ({exportResolution} • {exportFps}fps)
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
