import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Mic,
  Music,
  RefreshCw,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import { getAdminAuthToken } from '../../lib/store';
import { safeFetchJson } from '../../lib/http';

interface AudioMonitorData {
  checkedAt: string;
  keyConfigured: boolean;
  ffmpegAvailable: boolean;
  rubberbandPitchSupport: boolean;
  tts: {
    status: string;
    activeModel: string;
    availableModels: string[];
    availableVoiceCount: number;
    totalConfiguredVoices: number;
    voicesSource: string;
    unavailableVoiceIds: string[];
    lastSuccessAt: string | null;
    lastSuccessVoice: string | null;
    lastError: string | null;
    lastErrorCategory: string | null;
    lastErrorAt: string | null;
    circuitBreaker?: {
      open: boolean;
      openUntil: string | null;
      remainingSeconds: number;
      category: string | null;
      reason: string | null;
    };
    alternativeProvidersConfigured?: string[];
  };
  music: {
    status: string;
    activeModel: string;
    availableModels: string[];
    quotaStatus: string;
    vertexLyria2Configured: boolean;
    lastSuccessAt: string | null;
    lastError: string | null;
    lastErrorCategory: string | null;
    lastErrorAt: string | null;
  };
  healthError: string | null;
  failedLogs: Array<{
    id: string;
    service: 'tts' | 'music';
    model: string;
    httpStatus: number;
    category: string;
    message: string;
    adminDiagnostic?: string;
    createdAt: string;
  }>;
}

export const AudioEngineMonitor: React.FC = () => {
  const [monitor, setMonitor] = useState<AudioMonitorData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [testingTarget, setTestingTarget] = useState<string | null>(null);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const loadMonitor = useCallback(async (refresh = false) => {
    const token = getAdminAuthToken();
    if (!token) return;
    setLoading(true);
    try {
      const { ok, data } = await safeFetchJson(
        `/api/admin/audio/monitor${refresh ? '?refresh=1' : ''}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (ok && data?.success) {
        setMonitor(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonitor(false);
  }, [loadMonitor]);

  const runTest = async (target: 'voices' | 'tts' | 'music', model?: string) => {
    const token = getAdminAuthToken();
    if (!token) return;
    setTestingTarget(target);
    setTestBanner(null);
    try {
      const { ok, data, error } = await safeFetchJson('/api/admin/audio/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target, model }),
      });
      if (ok && data?.success) {
        setTestBanner({ ok: true, text: data.message || `${target.toUpperCase()} test passed.` });
      } else {
        setTestBanner({
          ok: false,
          text:
            data?.adminDiagnostic ||
            data?.error ||
            error ||
            `${target.toUpperCase()} connectivity test failed.`,
        });
      }
      await loadMonitor(false);
    } finally {
      setTestingTarget(null);
    }
  };

  const resetCircuitBreaker = async () => {
    const token = getAdminAuthToken();
    if (!token) return;
    setTestingTarget('reset-circuit');
    setTestBanner(null);
    try {
      const { ok, data, error } = await safeFetchJson('/api/admin/audio/reset-circuit', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (ok && data?.success) {
        setTestBanner({
          ok: true,
          text: data.message || 'Gemini TTS circuit breaker reset.',
        });
      } else {
        setTestBanner({
          ok: false,
          text: data?.error || error || 'Could not reset circuit breaker.',
        });
      }
      await loadMonitor(false);
    } finally {
      setTestingTarget(null);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-white font-['Space_Grotesk'] flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-purple-400" />
            Audio Engine Monitoring (TTS & Lyria Music)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Live read-only diagnostics for voice catalog availability, Lyria quota status, FFmpeg DSP, and error logs. Secret API keys are never displayed.
          </p>
        </div>
        <button
          onClick={() => void loadMonitor(true)}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Health
        </button>
      </div>

      {testBanner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
            testBanner.ok
              ? 'bg-emerald-950/50 border-emerald-800 text-emerald-200'
              : 'bg-amber-950/50 border-amber-800 text-amber-200'
          }`}
        >
          {testBanner.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          )}
          <span>{testBanner.text}</span>
        </div>
      )}

      {!monitor ? (
        <div className="py-6 text-center text-xs text-slate-500">
          {loading ? 'Loading Audio API diagnostics...' : 'Click Refresh Health to load Audio API status.'}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* TTS Status Card */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Mic className="w-4 h-4 text-blue-400" />
                  Text-to-Speech API (Gemini TTS)
                </span>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                    monitor.tts.status === 'connected'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {monitor.tts.status.replace('_', ' ')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Active Model</span>
                  <span className="font-mono text-slate-200">{monitor.tts.activeModel}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Verified Voices</span>
                  <span className="font-bold text-emerald-300 tabular-nums">
                    {monitor.tts.availableVoiceCount} / {monitor.tts.totalConfiguredVoices}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">FFmpeg DSP</span>
                  <span className="text-slate-200">
                    {monitor.ffmpegAvailable
                      ? monitor.rubberbandPitchSupport
                        ? 'Ready (Rubberband Pitch)'
                        : 'Ready (Basic)'
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Last Success</span>
                  <span className="text-slate-200">
                    {monitor.tts.lastSuccessAt
                      ? new Date(monitor.tts.lastSuccessAt).toLocaleString()
                      : 'None recorded'}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Circuit Breaker</span>
                  <span
                    className={`font-bold ${
                      monitor.tts.circuitBreaker?.open ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {monitor.tts.circuitBreaker?.open
                      ? `OPEN (${monitor.tts.circuitBreaker.remainingSeconds}s left)`
                      : 'CLOSED (Healthy)'}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Tier 2 Fallback Providers</span>
                  <span className="text-slate-200 font-mono text-[10px]">
                    {monitor.tts.alternativeProvidersConfigured &&
                    monitor.tts.alternativeProvidersConfigured.length > 0
                      ? monitor.tts.alternativeProvidersConfigured.join(', ')
                      : 'None configured'}
                  </span>
                </div>
              </div>

              {monitor.tts.circuitBreaker?.open && monitor.tts.circuitBreaker.reason && (
                <p className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-900/60 p-2 rounded-lg">
                  Circuit open ({monitor.tts.circuitBreaker.category || 'cooldown'}):{' '}
                  {monitor.tts.circuitBreaker.reason}
                </p>
              )}

              {monitor.tts.lastError && (
                <p className="text-[11px] text-amber-300 bg-amber-950/30 border border-amber-900/60 p-2 rounded-lg">
                  Last error: {monitor.tts.lastError}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void runTest('voices')}
                  disabled={testingTarget !== null}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                >
                  {testingTarget === 'voices' ? 'Verifying...' : 'Verify 20 Voices'}
                </button>
                <button
                  onClick={() => void runTest('tts')}
                  disabled={testingTarget !== null}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                >
                  {testingTarget === 'tts' ? 'Testing TTS...' : 'Test TTS Connectivity'}
                </button>
                {monitor.tts.circuitBreaker?.open && (
                  <button
                    onClick={() => void resetCircuitBreaker()}
                    disabled={testingTarget !== null}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                  >
                    {testingTarget === 'reset-circuit' ? 'Resetting...' : 'Reset Circuit Breaker'}
                  </button>
                )}
              </div>
            </div>

            {/* Music / Lyria Status Card */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Music className="w-4 h-4 text-purple-400" />
                  Music Generator API (Lyria)
                </span>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                    monitor.music.status === 'connected'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : monitor.music.quotaStatus === 'limit_0_free_tier'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {monitor.music.quotaStatus === 'limit_0_free_tier'
                    ? 'quota limit: 0'
                    : monitor.music.status.replace('_', ' ')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Active Model</span>
                  <span className="font-mono text-slate-200">{monitor.music.activeModel}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Quota Status</span>
                  <span className="font-bold text-amber-300">{monitor.music.quotaStatus}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Vertex Lyria 2 Fallback</span>
                  <span className="text-slate-200">
                    {monitor.music.vertexLyria2Configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-500 block">Last Success</span>
                  <span className="text-slate-200">
                    {monitor.music.lastSuccessAt
                      ? new Date(monitor.music.lastSuccessAt).toLocaleString()
                      : 'None recorded'}
                  </span>
                </div>
              </div>

              {monitor.music.availableModels.length > 0 && (
                <p className="text-[11px] text-slate-400 font-mono">
                  Project models: {monitor.music.availableModels.join(', ')}
                </p>
              )}

              {monitor.music.lastError && (
                <p className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-900/60 p-2 rounded-lg">
                  {monitor.music.lastError}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void runTest('music', 'lyria-4')}
                  disabled={testingTarget !== null}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold"
                >
                  {testingTarget === 'music' ? 'Testing Lyria...' : 'Test Lyria 4 Connectivity'}
                </button>
              </div>
            </div>
          </div>

          {/* Failed Audio Generation Logs */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5 text-xs">
            <h4 className="font-bold text-white flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-rose-400" />
              Failed Audio Generation Logs ({monitor.failedLogs.length})
            </h4>
            {monitor.failedLogs.length === 0 ? (
              <p className="text-slate-500 text-[11px] py-2">
                No failed audio generation logs recorded yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {monitor.failedLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-900/70 text-[11px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-rose-200 font-bold">
                      <span className="flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 text-rose-400" />
                        {log.service.toUpperCase()} • {log.model} • HTTP {log.httpStatus} ({log.category})
                      </span>
                      <span className="text-[10px] font-normal text-rose-300/80">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-rose-200/90">{log.message}</p>
                    {log.adminDiagnostic && (
                      <p className="text-amber-200/85 text-[10px]">{log.adminDiagnostic}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
