import React, { useState, useRef, useEffect } from 'react';
import {
  Play,
  Pause,
  Scissors,
  Download,
  Save,
  Sparkles,
  RefreshCw,
  Plus,
  Check,
  Mic,
  Sliders,
} from 'lucide-react';
import { AudioProject } from '../../types';
import { SAMPLE_MEDIA } from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';

interface AudioEditorProps {
  initialProject?: AudioProject | null;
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

      const dur = Math.round(decodedBuffer.duration) || 10;
      setDuration(dur);
      setCutStart(0);
      setCutEnd(dur);
      pauseOffsetRef.current = 0;
      setCurrentTime(0);

      drawWaveform(decodedBuffer);
    } catch (err) {
      console.error('Error decoding audio:', err);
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

  const drawWaveform = (buffer: AudioBuffer) => {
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
    const step = Math.ceil(data.length / width);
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
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }
      const y1 = Math.max(0, (1 + min) * amp);
      const y2 = Math.min(height, (1 + max) * amp);
      ctx.fillRect(i, y1, 1, Math.max(1, y2 - y1));
    }

    const startX = (cutStart / (duration || 1)) * width;
    const endX = (cutEnd / (duration || 1)) * width;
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
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  };

  const startPlayback = () => {
    const buffer = audioBufferRef.current;
    if (!buffer) return;

    const ctx =
      audioContextRef.current || new (window.AudioContext || (window as any).webkitAudioContext)();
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

    source.onended = () => {
      setIsPlaying(false);
    };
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
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    pauseOffsetRef.current = currentTime;
    setIsPlaying(false);
  };

  const handleUploadAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    setNotification(`Loaded audio track: ${file.name}!`);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickedTime = (clickX / rect.width) * duration;
    setCurrentTime(clickedTime);
    pauseOffsetRef.current = clickedTime;
    if (isPlaying) {
      stopPlayback();
      setTimeout(startPlayback, 50);
    }
  };

  const handleExportWAV = () => {
    const buffer = audioBufferRef.current;
    if (!buffer) {
      setNotification('No audio buffer available to export.');
      return;
    }

    setIsExporting(true);
    setNotification('Rendering studio-grade WAV file with DSP enhancements...');

    setTimeout(() => {
      const sampleRate = buffer.sampleRate;
      const startSample = Math.floor(cutStart * sampleRate);
      const endSample = Math.floor(cutEnd * sampleRate);
      const length = Math.max(1, endSample - startSample);

      const numChannels = buffer.numberOfChannels;
      const wavBuffer = createWavFile(
        buffer,
        startSample,
        length,
        numChannels,
        volume,
        fadeInSec,
        fadeOutSec,
        normalizeAudio
      );
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });
      const downloadUrl = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${projectTitle.toLowerCase().replace(/\s+/g, '_')}_master.wav`;
      a.click();

      store.addExport({
        id: `exp_${Date.now()}`,
        userId: user.id,
        projectId,
        title: `${projectTitle} (WAV Master)`,
        fileFormat: 'WAV',
        fileSizeMB: Math.round((blob.size / (1024 * 1024)) * 10) / 10 || 4.2,
        downloadUrl,
        projectType: 'audio',
        exportedAt: new Date().toISOString(),
      });

      store.addGenerationHistory({
        id: `gen_${Date.now()}`,
        userId: user.id,
        projectId,
        projectName: projectTitle,
        projectType: 'audio',
        toolId: 'audio_editor',
        toolName: 'Audio Studio Master WAV',
        prompt: `Trim ${cutStart.toFixed(1)}s–${cutEnd.toFixed(1)}s, Voice Boost: ${voiceEnhancement}`,
        previewUrl: downloadUrl,
        status: 'completed',
        usedCredits: 0,
        createdAt: new Date().toISOString(),
      });

      setIsExporting(false);
      setNotification('WAV file exported and saved to Dashboard!');
    }, 300);
  };

  const createWavFile = (
    buffer: AudioBuffer,
    start: number,
    len: number,
    numChannels: number,
    vol: number,
    fIn: number,
    fOut: number,
    normalize: boolean
  ) => {
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = buffer.sampleRate * blockAlign;
    const dataSize = len * blockAlign;
    const wavSize = 44 + dataSize;

    const arrayBuffer = new ArrayBuffer(wavSize);
    const view = new DataView(arrayBuffer);

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    const channels: Float32Array[] = [];
    let peak = 0.01;
    for (let c = 0; c < numChannels; c++) {
      const ch = buffer.getChannelData(c);
      channels.push(ch);
      if (normalize) {
        for (let i = 0; i < len; i++) {
          const v = Math.abs(ch[start + i] || 0);
          if (v > peak) peak = v;
        }
      }
    }

    const normFactor = normalize ? Math.min(2.0, 0.92 / peak) : 1.0;
    let offset = 44;
    const fadeInSamples = fIn * buffer.sampleRate;
    const fadeOutSamples = fOut * buffer.sampleRate;

    for (let i = 0; i < len; i++) {
      let envelope = 1.0;
      if (i < fadeInSamples && fadeInSamples > 0) {
        envelope = i / fadeInSamples;
      } else if (i > len - fadeOutSamples && fadeOutSamples > 0) {
        envelope = (len - i) / fadeOutSamples;
      }

      for (let c = 0; c < numChannels; c++) {
        let sample = (channels[c][start + i] || 0) * vol * normFactor * envelope;
        sample = Math.max(-1, Math.min(1, sample));
        const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        view.setInt16(offset, int16, true);
        offset += 2;
      }
    }

    return arrayBuffer;
  };

  const writeString = (view: DataView, offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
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
                WAV / MP3 Studio
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Waveform trimming, studio noise filter, voice boost, fade in/out, and WAV mastering
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button
            onClick={handleSaveProject}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4 text-slate-600" />
            Save Project
          </button>
          <button
            onClick={handleExportWAV}
            disabled={isExporting}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 flex items-center gap-2 disabled:opacity-50"
          >
            {isExporting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Processing Master...
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Export WAV Audio
              </>
            )}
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
                Web Audio DSP Waveform
              </span>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-slate-800">
              <canvas
                ref={canvasRef}
                width={800}
                height={220}
                onClick={handleCanvasClick}
                className="w-full h-48 cursor-pointer"
              />

              <div
                style={{ left: `${(currentTime / (duration || 1)) * 100}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-md shadow-amber-400/50 pointer-events-none"
              >
                <div className="w-2.5 h-2.5 rounded-full bg-amber-400 -ml-1 -mt-0.5" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-3">
                <button
                  onClick={togglePlay}
                  className="w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-white" />
                  ) : (
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  )}
                </button>
                <span className="text-white text-xs font-semibold">
                  {isPlaying ? 'Playing Selection' : 'Paused'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setCutStart(Math.max(0, currentTime));
                    if (audioBufferRef.current) drawWaveform(audioBufferRef.current);
                    setNotification(`Cut start set to ${currentTime.toFixed(1)}s`);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1 tabular-nums"
                >
                  <Scissors className="w-3.5 h-3.5 text-blue-400" />
                  Set Start [{cutStart.toFixed(1)}s]
                </button>
                <button
                  onClick={() => {
                    setCutEnd(Math.min(duration, currentTime));
                    if (audioBufferRef.current) drawWaveform(audioBufferRef.current);
                    setNotification(`Cut end set to ${currentTime.toFixed(1)}s`);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center gap-1 tabular-nums"
                >
                  <Scissors className="w-3.5 h-3.5 text-rose-400" />
                  Set End [{cutEnd.toFixed(1)}s]
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Mic className="w-5 h-5 text-emerald-600" />
              <div>
                <p className="text-xs font-bold text-slate-800">Load Your Audio Track</p>
                <p className="text-[11px] text-slate-500">Supports MP3, WAV, AAC, and OGG formats</p>
              </div>
            </div>
            <label className="py-2 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              Upload Audio File
              <input type="file" accept="audio/*" onChange={handleUploadAudio} className="hidden" />
            </label>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-emerald-600" />
              Gain & Speed Multipliers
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
              <Sparkles className="w-4 h-4 text-purple-600" />
              Envelopes & AI Audio DSP
            </h4>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Fade In Duration</span>
                <span className="font-mono tabular-nums">{fadeInSec}s</span>
              </div>
              <input
                type="range"
                min="0"
                max="5"
                step="0.5"
                value={fadeInSec}
                onChange={(e) => setFadeInSec(parseFloat(e.target.value))}
                className="w-full accent-purple-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Fade Out Duration</span>
                <span className="font-mono tabular-nums">{fadeOutSec}s</span>
              </div>
              <input
                type="range"
                min="0"
                max="5"
                step="0.5"
                value={fadeOutSec}
                onChange={(e) => setFadeOutSec(parseFloat(e.target.value))}
                className="w-full accent-purple-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              />
            </div>

            {[
              {
                label: 'Background Noise Reduction',
                sub: 'Bandpass filter removes hum & hiss',
                val: noiseReduction,
                set: setNoiseReduction,
              },
              {
                label: 'Voice Clarity Boost',
                sub: '3.2 kHz vocal presence EQ',
                val: voiceEnhancement,
                set: setVoiceEnhancement,
              },
              {
                label: 'Auto Loudness Normalization',
                sub: 'Balances peaks cleanly for export',
                val: normalizeAudio,
                set: setNormalizeAudio,
              },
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
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      toggle.val ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
