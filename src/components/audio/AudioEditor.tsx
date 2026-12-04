import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Layers,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AudioProject } from '../../types';
import { SAMPLE_MEDIA } from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';

interface AudioEditorProps {
  initialProject?: AudioProject | null;
}

interface QueuedAudioClip {
  id: string;
  name: string;
  url: string;
  durationSec: number;
}

export const AudioEditor: React.FC<AudioEditorProps> = ({ initialProject }) => {
  const { user, store } = useVizoraStore();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);

  const [projectId, setProjectId] = useState<string>(
    initialProject?.id || `proj_audio_${Date.now()}`
  );
  const [audioUrl, setAudioUrl] = useState<string>(
    initialProject?.data?.audioUrl || SAMPLE_MEDIA.sampleAudio
  );
  const [projectTitle, setProjectTitle] = useState(
    initialProject?.title || 'Voiceover & Soundtrack Mix'
  );
  const [queuedClips, setQueuedClips] = useState<QueuedAudioClip[]>([]);
  const [exportFormat, setExportFormat] = useState<'wav' | 'webm' | 'ogg'>('wav');

  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(initialProject?.data?.duration || 25);
  const [currentTime, setCurrentTime] = useState(0);
  const [cutStart, setCutStart] = useState(initialProject?.data?.cutStart || 0);
  const [cutEnd, setCutEnd] = useState(initialProject?.data?.cutEnd || 25);
  const [volume, setVolume] = useState(initialProject?.data?.volume || 1);
  const [speed, setSpeed] = useState(initialProject?.data?.speed || 1);
  const [fadeInSec, setFadeInSec] = useState(initialProject?.data?.fadeInSec ?? 1);
  const [fadeOutSec, setFadeOutSec] = useState(initialProject?.data?.fadeOutSec ?? 1.5);
  const [noiseReduction, setNoiseReduction] = useState(
    initialProject?.data?.noiseReduction ?? true
  );
  const [voiceEnhancement, setVoiceEnhancement] = useState(
    initialProject?.data?.voiceEnhancement ?? true
  );
  const [normalizeAudio, setNormalizeAudio] = useState(
    initialProject?.data?.normalizeAudio ?? true
  );
  const [notification, setNotification] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const playbackStartTimeRef = useRef<number>(0);
  const pauseOffsetRef = useRef<number>(0);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialProject && initialProject.type === 'audio') {
      setProjectId(initialProject.id);
      setProjectTitle(initialProject.title);
      setAudioUrl(initialProject.data.audioUrl);
      setCutStart(initialProject.data.cutStart);
      setCutEnd(initialProject.data.cutEnd);
      setVolume(initialProject.data.volume);
      setSpeed(initialProject.data.speed);
      setFadeInSec(initialProject.data.fadeInSec);
      setFadeOutSec(initialProject.data.fadeOutSec);
      setNoiseReduction(initialProject.data.noiseReduction);
      setVoiceEnhancement(Boolean(initialProject.data.voiceEnhancement));
      setNormalizeAudio(Boolean(initialProject.data.normalizeAudio));
    }
  }, [initialProject]);

  useEffect(() => {
    void loadAndDecodeAudio(audioUrl);
    return () => {
      stopPlayback();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        void audioContextRef.current.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  const loadAndDecodeAudio = async (url: string) => {
    try {
      const response = await fetch(url);
      const arrayBuffer = await response.arrayBuffer();

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;

      const decodedBuffer = await ctx.decodeAudioData(arrayBuffer);
      audioBufferRef.current = decodedBuffer;

      const dur = Math.max(1, Math.round(decodedBuffer.duration * 10) / 10);
      setDuration(dur);
      setCutStart(0);
      setCutEnd(dur);
      pauseOffsetRef.current = 0;
      setCurrentTime(0);

      drawWaveform(decodedBuffer, 0, dur, dur);
    } catch {
      generateSyntheticWaveform();
    }
  };

  const generateSyntheticWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < canvas.width; x += 3) {
      const h = Math.sin(x * 0.05) * Math.cos(x * 0.02) * (canvas.height / 2.5);
      ctx.moveTo(x, canvas.height / 2 - h);
      ctx.lineTo(x, canvas.height / 2 + h);
    }
    ctx.stroke();
  };

  const drawWaveform = (
    buffer: AudioBuffer,
    startSec = cutStart,
    endSec = cutEnd,
    totalDur = duration
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.ceil(data.length / width));
    const amp = height / 2;

    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#3b82f6');
    gradient.addColorStop(0.5, '#8b5cf6');
    gradient.addColorStop(1, '#10b981');
    ctx.fillStyle = gradient;

    for (let i = 0; i < width; i++) {
      let min = 1.0;
      let max = -1.0;
      for (let j = 0; j < step; j++) {
        const datum = data[i * step + j];
        if (datum === undefined) break;
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }
      const y1 = Math.max(0, (1 + min) * amp);
      const y2 = Math.min(height, (1 + max) * amp);
      ctx.fillRect(i, y1, 1, Math.max(1, y2 - y1));
    }

    const startX = (startSec / (totalDur || 1)) * width;
    const endX = (endSec / (totalDur || 1)) * width;
    ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
    ctx.fillRect(startX, 0, Math.max(0, endX - startX), height);

    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX, height);
    ctx.moveTo(endX, 0);
    ctx.lineTo(endX, height);
    ctx.stroke();
  };

  const togglePlay = () => {
    if (isPlaying) stopPlayback();
    else startPlayback();
  };

  const startPlayback = () => {
    const buffer = audioBufferRef.current;
    if (!buffer) return;

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = audioContextRef.current || new AudioCtx();
    audioContextRef.current = ctx;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;

    const gain = ctx.createGain();
    gain.gain.value = volume;
    gainNodeRef.current = gain;

    let lastNode: AudioNode = source;
    if (noiseReduction) {
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 90;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 9500;
      lastNode.connect(highpass);
      highpass.connect(lowpass);
      lastNode = lowpass;
    }

    if (voiceEnhancement) {
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 3200;
      presence.gain.value = 4.5;
      lastNode.connect(presence);
      lastNode = presence;
    }

    if (normalizeAudio) {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.ratio.value = 4;
      lastNode.connect(compressor);
      lastNode = compressor;
    }

    lastNode.connect(gain);
    gain.connect(ctx.destination);

    const startOffset = Math.max(cutStart, Math.min(pauseOffsetRef.current, cutEnd));
    const playDuration = Math.max(0.1, cutEnd - startOffset);

    source.start(0, startOffset, playDuration);
    sourceNodeRef.current = source;
    playbackStartTimeRef.current = ctx.currentTime - startOffset / speed;
    setIsPlaying(true);

    const updatePlayhead = () => {
      if (sourceNodeRef.current && audioContextRef.current) {
        const cur = (audioContextRef.current.currentTime - playbackStartTimeRef.current) * speed;
        if (cur >= cutEnd) {
          stopPlayback();
          pauseOffsetRef.current = cutStart;
          setCurrentTime(cutStart);
          return;
        }
        setCurrentTime(cur);
        animationFrameRef.current = requestAnimationFrame(updatePlayhead);
      }
    };
    animationFrameRef.current = requestAnimationFrame(updatePlayhead);

    source.onended = () => setIsPlaying(false);
  };

  const stopPlayback = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // already stopped
      }
      sourceNodeRef.current = null;
    }
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    pauseOffsetRef.current = currentTime;
    setIsPlaying(false);
  };

  const handleUploadMultipleAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const tempCtx = new AudioCtx();

    const added: QueuedAudioClip[] = [];
    for (const file of files) {
      const url = URL.createObjectURL(file);
      let dur = 5;
      try {
        const buf = await tempCtx.decodeAudioData(await file.arrayBuffer());
        dur = Math.round(buf.duration * 10) / 10;
      } catch {
        // fallback duration
      }
      added.push({
        id: `aclip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        url,
        durationSec: dur,
      });
    }
    await tempCtx.close().catch(() => {});

    setQueuedClips((prev) => [...prev, ...added]);
    if (added[0]) {
      setAudioUrl(added[0].url);
    }
    setNotification(`Added ${added.length} audio clip(s) to studio queue!`);
  };

  const handleMergeQueuedClips = async () => {
    if (queuedClips.length < 2) {
      setNotification('Add at least 2 audio files to merge.');
      return;
    }

    setIsExporting(true);
    setNotification('Merging audio tracks cleanly...');
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = audioContextRef.current || new AudioCtx();
      audioContextRef.current = ctx;

      const decodedList: AudioBuffer[] = [];
      for (const clip of queuedClips) {
        const resp = await fetch(clip.url);
        const ab = await resp.arrayBuffer();
        const buf = await ctx.decodeAudioData(ab);
        decodedList.push(buf);
      }

      const sampleRate = decodedList[0].sampleRate;
      const channels = Math.max(...decodedList.map((b) => b.numberOfChannels));
      const totalLength = decodedList.reduce((acc, b) => acc + b.length, 0);
      const mergedBuffer = ctx.createBuffer(channels, totalLength, sampleRate);

      let offset = 0;
      for (const buf of decodedList) {
        for (let ch = 0; ch < channels; ch++) {
          const srcData = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1));
          mergedBuffer.getChannelData(ch).set(srcData, offset);
        }
        offset += buf.length;
      }

      audioBufferRef.current = mergedBuffer;
      const dur = Math.round(mergedBuffer.duration * 10) / 10;
      setDuration(dur);
      setCutStart(0);
      setCutEnd(dur);
      setCurrentTime(0);
      drawWaveform(mergedBuffer, 0, dur, dur);

      const wavAb = encodeAudioBufferToWav(mergedBuffer);
      const mergedBlob = new Blob([wavAb], { type: 'audio/wav' });
      const mergedUrl = URL.createObjectURL(mergedBlob);
      setAudioUrl(mergedUrl);
      setNotification(`Merged ${queuedClips.length} tracks into ${dur}s master timeline!`);
    } catch (err: any) {
      setNotification(err?.message || 'Failed to merge selected clips.');
    } finally {
      setIsExporting(false);
    }
  };

  const renderProcessedBufferOffline = async (buffer: AudioBuffer): Promise<AudioBuffer> => {
    const trimDuration = Math.max(0.2, cutEnd - cutStart);
    const outDuration = Math.max(0.2, trimDuration / speed);
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;

    const offline = new OfflineAudioContext(
      numChannels,
      Math.ceil(outDuration * sampleRate),
      sampleRate
    );
    const src = offline.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = speed;

    let node: AudioNode = src;
    if (noiseReduction) {
      const hp = offline.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 90;
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 9500;
      node.connect(hp);
      hp.connect(lp);
      node = lp;
    }
    if (voiceEnhancement) {
      const presence = offline.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 3200;
      presence.gain.value = 4.5;
      node.connect(presence);
      node = presence;
    }
    if (normalizeAudio) {
      const comp = offline.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.ratio.value = 4;
      node.connect(comp);
      node = comp;
    }

    const gain = offline.createGain();
    gain.gain.setValueAtTime(fadeInSec > 0 ? 0.001 : volume, 0);
    if (fadeInSec > 0) {
      gain.gain.linearRampToValueAtTime(volume, Math.min(outDuration * 0.45, fadeInSec));
    }
    if (fadeOutSec > 0) {
      const fadeStart = Math.max(0, outDuration - Math.min(outDuration * 0.45, fadeOutSec));
      gain.gain.setValueAtTime(volume, fadeStart);
      gain.gain.linearRampToValueAtTime(0.001, outDuration);
    }
    node.connect(gain);
    gain.connect(offline.destination);

    src.start(0, cutStart, trimDuration);
    return await offline.startRendering();
  };

  const handleExportMaster = async () => {
    const buffer = audioBufferRef.current;
    if (!buffer) {
      setNotification('No audio buffer available to export.');
      return;
    }

    setIsExporting(true);
    setNotification(`Rendering studio DSP ${exportFormat.toUpperCase()} master via OfflineAudioContext...`);

    try {
      const rendered = await renderProcessedBufferOffline(buffer);
      let finalBlob: Blob;
      let ext = exportFormat;

      if (exportFormat === 'wav') {
        finalBlob = new Blob([encodeAudioBufferToWav(rendered)], { type: 'audio/wav' });
      } else {
        const mimeCandidate =
          exportFormat === 'ogg'
            ? MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
              ? 'audio/ogg;codecs=opus'
              : 'audio/webm;codecs=opus'
            : 'audio/webm;codecs=opus';
        if (!MediaRecorder.isTypeSupported(mimeCandidate)) {
          finalBlob = new Blob([encodeAudioBufferToWav(rendered)], { type: 'audio/wav' });
          ext = 'wav';
        } else {
          finalBlob = await encodeAudioBufferViaMediaRecorder(rendered, mimeCandidate);
          if (mimeCandidate.includes('webm')) ext = 'webm';
        }
      }

      const downloadUrl = URL.createObjectURL(finalBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${projectTitle.toLowerCase().replace(/\s+/g, '_')}_master.${ext}`;
      a.click();

      store.addExport({
        id: `exp_${Date.now()}`,
        userId: user.id,
        projectId,
        title: `${projectTitle} (${ext.toUpperCase()} Master)`,
        fileFormat: ext.toUpperCase(),
        fileSizeMB: Math.round((finalBlob.size / (1024 * 1024)) * 10) / 10 || 1.2,
        downloadUrl,
        projectType: 'audio',
        exportedAt: new Date().toISOString(),
      });

      setNotification(`${ext.toUpperCase()} master exported and saved to Dashboard!`);
    } catch (err: any) {
      setNotification(err?.message || 'Audio export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const encodeAudioBufferViaMediaRecorder = (buffer: AudioBuffer, mimeType: string): Promise<Blob> =>
    new Promise((resolve) => {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(dest);

      const chunks: Blob[] = [];
      const rec = new MediaRecorder(dest.stream, { mimeType });
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        void ctx.close();
        resolve(new Blob(chunks, { type: mimeType }));
      };
      rec.start();
      src.start(0);
      src.onended = () => {
        if (rec.state !== 'inactive') rec.stop();
      };
    });

  const encodeAudioBufferToWav = (buffer: AudioBuffer) => {
    const numChannels = buffer.numberOfChannels;
    const len = buffer.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = buffer.sampleRate * blockAlign;
    const dataSize = len * blockAlign;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);

    const writeStr = (off: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < numChannels; c++) {
        const sample = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i] || 0));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return arrayBuffer;
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickedTime = ((e.clientX - rect.left) / rect.width) * duration;
    setCurrentTime(clickedTime);
    pauseOffsetRef.current = clickedTime;
    if (isPlaying) {
      stopPlayback();
      setTimeout(startPlayback, 50);
    }
  };

  const handleSaveProject = () => {
    const proj: AudioProject = {
      id: projectId,
      userId: user.id,
      title: projectTitle || 'Untitled Audio Track',
      type: 'audio',
      thumbnailUrl: SAMPLE_MEDIA.audioPoster,
      createdAt: initialProject?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sizeMB: 6.4,
      isDraft: false,
      data: {
        audioUrl,
        duration,
        cutStart,
        cutEnd,
        volume,
        speed,
        fadeInSec,
        fadeOutSec,
        noiseReduction,
        voiceEnhancement,
        normalizeAudio,
      },
    };
    store.saveProject(proj);
    setNotification('Audio project saved to Customer Dashboard!');
  };

  return (
    <div className="bg-slate-50 min-h-screen py-6 px-4 sm:px-6 lg:px-8">
      {notification && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      <div className="max-w-7xl mx-auto mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white p-4 rounded-2xl shadow-xs border border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
            <Mic className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                className="font-extrabold text-slate-900 text-base sm:text-lg border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none"
              />
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                Multi-Track Merge + Converter
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Waveform trimming, track merging, OfflineAudioContext DSP mastering & WAV/WebM/OGG converter
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <select
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
          >
            <option value="wav">WAV (PCM Lossless)</option>
            <option value="webm">WebM (Opus)</option>
            <option value="ogg">OGG (Opus)</option>
          </select>

          <button onClick={handleSaveProject} className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5">
            <Save className="w-4 h-4 text-slate-600" /> Save Project
          </button>

          <button
            onClick={() => void handleExportMaster()}
            disabled={isExporting}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 flex items-center gap-2 disabled:opacity-50"
          >
            {isExporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Export {exportFormat.toUpperCase()}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-slate-950 rounded-2xl p-6 shadow-xl border border-slate-800 space-y-4">
            <div className="flex items-center justify-between text-white text-xs">
              <span className="font-mono text-slate-400 tabular-nums">
                Timecode: {currentTime.toFixed(2)}s / {duration}s
              </span>
              <span className="font-bold text-emerald-400 uppercase tracking-widest text-[10px]">
                OfflineAudioContext DSP Waveform
              </span>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-slate-800">
              <canvas ref={canvasRef} width={800} height={220} onClick={handleCanvasClick} className="w-full h-48 cursor-pointer" />
              <div style={{ left: `${(currentTime / (duration || 1)) * 100}%` }} className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-md pointer-events-none">
                <div className="w-2.5 h-2.5 rounded-full bg-amber-400 -ml-1 -mt-0.5" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-3">
                <button onClick={togglePlay} className="w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg">
                  {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white ml-0.5" />}
                </button>
                <span className="text-white text-xs font-semibold">{isPlaying ? 'Playing Selection' : 'Paused'}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setCutStart(Math.max(0, currentTime));
                    if (audioBufferRef.current) drawWaveform(audioBufferRef.current, Math.max(0, currentTime), cutEnd, duration);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1 tabular-nums"
                >
                  <Scissors className="w-3.5 h-3.5 text-blue-400" /> Set Start [{cutStart.toFixed(1)}s]
                </button>
                <button
                  onClick={() => {
                    setCutEnd(Math.min(duration, currentTime));
                    if (audioBufferRef.current) drawWaveform(audioBufferRef.current, cutStart, Math.min(duration, currentTime), duration);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1 tabular-nums"
                >
                  <Scissors className="w-3.5 h-3.5 text-rose-400" /> Set End [{cutEnd.toFixed(1)}s]
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Track Merger Queue */}
          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Layers className="w-5 h-5 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-slate-800">Audio Track Queue & Multi-File Merger</p>
                  <p className="text-[11px] text-slate-500">Upload one or multiple MP3/WAV/AAC/OGG tracks to trim, convert, or join sequentially</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="py-2 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold cursor-pointer flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" /> Add Audio Clips
                  <input type="file" multiple accept="audio/*" onChange={(e) => void handleUploadMultipleAudio(e)} className="hidden" />
                </label>
                {queuedClips.length >= 2 && (
                  <button
                    onClick={() => void handleMergeQueuedClips()}
                    disabled={isExporting}
                    className="py-2 px-3.5 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    Merge All ({queuedClips.length})
                  </button>
                )}
              </div>
            </div>

            {queuedClips.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                {queuedClips.map((c, idx) => (
                  <div key={c.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <button onClick={() => setAudioUrl(c.url)} className="font-semibold text-slate-800 hover:text-emerald-700 truncate">
                      {idx + 1}. {c.name} ({c.durationSec}s)
                    </button>
                    <button
                      onClick={() => setQueuedClips((prev) => prev.filter((item) => item.id !== c.id))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-emerald-600" /> Gain & Speed
            </h4>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Output Volume</span>
                <span className="font-bold tabular-nums">{Math.round(volume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={volume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setVolume(val);
                  if (gainNodeRef.current) gainNodeRef.current.gain.value = val;
                }}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Playback Speed</span>
                <span className="font-bold tabular-nums">{speed}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={speed}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setSpeed(val);
                  if (sourceNodeRef.current) sourceNodeRef.current.playbackRate.value = val;
                }}
                className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-purple-600" /> Envelopes & Audio DSP
            </h4>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Fade In Duration</span>
                <span className="font-mono tabular-nums">{fadeInSec}s</span>
              </div>
              <input type="range" min="0" max="5" step="0.5" value={fadeInSec} onChange={(e) => setFadeInSec(parseFloat(e.target.value))} className="w-full accent-purple-600 h-1.5" />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Fade Out Duration</span>
                <span className="font-mono tabular-nums">{fadeOutSec}s</span>
              </div>
              <input type="range" min="0" max="5" step="0.5" value={fadeOutSec} onChange={(e) => setFadeOutSec(parseFloat(e.target.value))} className="w-full accent-purple-600 h-1.5" />
            </div>

            {[
              { label: 'Background Noise Reduction', sub: 'Bandpass filter baked into export', val: noiseReduction, set: setNoiseReduction },
              { label: 'Voice Clarity Boost', sub: '3.2 kHz vocal EQ baked into export', val: voiceEnhancement, set: setVoiceEnhancement },
              { label: 'Auto Loudness Normalization', sub: 'Dynamics compression for export', val: normalizeAudio, set: setNormalizeAudio },
            ].map((toggle) => (
              <div key={toggle.label} className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <span className="block text-xs font-bold text-slate-800">{toggle.label}</span>
                  <span className="text-[10px] text-slate-400">{toggle.sub}</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggle.set(!toggle.val)}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    toggle.val ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${toggle.val ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
