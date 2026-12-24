import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { spawn, spawnSync } from 'child_process';
import { Mp3Encoder } from '@breezystack/lamejs';
import sherpa_onnx from 'sherpa-onnx-node';
import {
  findFreeTtsStyle,
  findFreeTtsVoice,
  FREE_TTS_VOICES,
  normalizeFreeTtsLanguage,
  type FreeTtsLanguage,
  type FreeTtsStyleOption,
  type FreeTtsVoiceOption,
} from '../lib/freeTtsCatalog.ts';
import { ipaToCodepoints, splitIntoSentences, textToKokoroIpa } from './indicPhonemizer.ts';

const MODEL_FOLDER_NAME = 'kokoro-int8-multi-lang-v1_0';
const MODEL_REPO_BASE_URL =
  'https://huggingface.co/csukuangfj/kokoro-int8-multi-lang-v1_0/resolve/main';
const REQUIRED_MODEL_FILES: Array<{ name: string; minBytes: number }> = [
  { name: 'tokens.txt', minBytes: 200 },
  { name: 'voices.bin', minBytes: 20_000_000 },
  { name: 'model.int8.onnx', minBytes: 100_000_000 },
];

function isAllowedModelDownloadHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'huggingface.co' ||
    h.endsWith('.huggingface.co') ||
    h.endsWith('.hf.co')
  );
}

const DEFAULT_SAMPLE_RATE = 24_000;
const FFMPEG_BIN = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

export interface FreeTtsEngineStatus {
  primaryEngine: 'kokoro_local';
  modelLoaded: boolean;
  modelPresentOnDisk: boolean;
  modelDir: string;
  ffmpegAvailable: boolean;
  espeakAvailable: boolean;
  selfHostedFallbackConfigured: boolean;
  lastError?: string;
  license: string;
}

export interface FreeTtsResult {
  audioDataUrl: string;
  mimeType: string;
  format: 'mp3' | 'wav';
  providerId: 'kokoro_local' | 'self_hosted_http' | 'espeak_local';
  providerName: string;
  model: string;
  license: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  durationSec: number;
  voiceId: string;
  voiceName: string;
  language: FreeTtsLanguage;
  styleId: string;
}

let cachedTts: InstanceType<typeof sherpa_onnx.OfflineTts> | null = null;
let cachedValidChars: Set<string> | null = null;
let loadingPromise: Promise<{
  tts: InstanceType<typeof sherpa_onnx.OfflineTts>;
  validChars: Set<string>;
}> | null = null;
let lastEngineError: string | undefined;

function getCandidateModelDirs(): string[] {
  const dirs: string[] = [];
  const envDir = String(process.env.FREE_TTS_MODEL_DIR || '').trim();
  if (envDir) dirs.push(path.resolve(envDir));
  dirs.push(path.join('/tmp/vizora-tts-models', MODEL_FOLDER_NAME));
  dirs.push(path.resolve(process.cwd(), 'models', MODEL_FOLDER_NAME));
  return dirs;
}

function hasValidModelFiles(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'model.int8.onnx')) &&
    fs.existsSync(path.join(dir, 'voices.bin')) &&
    fs.existsSync(path.join(dir, 'tokens.txt'))
  );
}

function resolveExistingModelDir(): string | null {
  for (const dir of getCandidateModelDirs()) {
    if (hasValidModelFiles(dir)) return dir;
  }
  return null;
}

function hasEspeakBinary(): boolean {
  try {
    const res = spawnSync('which', ['espeak-ng'], { encoding: 'utf8' });
    return res.status === 0 && Boolean(res.stdout && res.stdout.trim());
  } catch {
    return false;
  }
}

function hasFfmpegBinary(): boolean {
  const res = spawnSync(FFMPEG_BIN, ['-version'], { encoding: 'utf8' });
  return res.status === 0;
}

function parseTokensFile(tokensPath: string): Set<string> {
  const validChars = new Set<string>();
  const raw = fs.readFileSync(tokensPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = /^(\S)\s+\d+$/.exec(line);
    if (m) {
      validChars.add(m[1]);
    } else if (/^\s+\d+$/.test(line)) {
      validChars.add(' ');
    }
  }
  return validChars;
}

function validateSelfHostedFallbackUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata services
    if (host === '169.254.169.254' || host === 'metadata.google.internal' || host === 'metadata') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function downloadSingleModelFile(
  fileName: string,
  minBytes: number,
  destDir: string
): Promise<void> {
  const resolvedDest = path.resolve(destDir);
  const finalPath = path.resolve(resolvedDest, fileName);
  if (!finalPath.startsWith(resolvedDest + path.sep)) {
    throw new Error(`Unsafe model file path: ${fileName}`);
  }
  if (fs.existsSync(finalPath) && fs.statSync(finalPath).size >= minBytes) {
    return;
  }

  const partPath = `${finalPath}.part`;
  const sourceUrl = `${MODEL_REPO_BASE_URL}/${encodeURIComponent(fileName)}`;
  const parsedSource = new URL(sourceUrl);
  if (parsedSource.protocol !== 'https:' || !isAllowedModelDownloadHost(parsedSource.hostname)) {
    throw new Error('Blocked untrusted TTS model download host.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180_000);
  try {
    const response = await fetch(sourceUrl, {
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Failed to download ${fileName} (HTTP ${response.status}).`);
    }
    const finalParsed = new URL(response.url);
    if (finalParsed.protocol !== 'https:' || !isAllowedModelDownloadHost(finalParsed.hostname)) {
      throw new Error(`Redirected to untrusted model host: ${finalParsed.hostname}`);
    }
    if (!response.body) {
      throw new Error(`Empty response body while downloading ${fileName}.`);
    }

    const expectedLen = Number(response.headers.get('content-length') || '0');
    const writeStream = fs.createWriteStream(partPath);
    await pipeline(Readable.fromWeb(response.body as any), writeStream);

    const actualSize = fs.statSync(partPath).size;
    if (actualSize < minBytes || (expectedLen > 0 && actualSize !== expectedLen)) {
      throw new Error(
        `Downloaded ${fileName} is incomplete (${actualSize} bytes, expected >= ${minBytes}).`
      );
    }
    fs.renameSync(partPath, finalPath);
  } catch (err) {
    try {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadModelFilesDirectly(targetBaseDir: string): Promise<string> {
  const finalDir = path.join(targetBaseDir, MODEL_FOLDER_NAME);
  if (hasValidModelFiles(finalDir)) return finalDir;

  fs.mkdirSync(finalDir, { recursive: true });
  for (const file of REQUIRED_MODEL_FILES) {
    await downloadSingleModelFile(file.name, file.minBytes, finalDir);
  }
  if (!hasValidModelFiles(finalDir)) {
    throw new Error('Model directory is missing required Kokoro-82M files after download.');
  }
  return finalDir;
}

async function ensureKokoroLoaded(): Promise<{
  tts: InstanceType<typeof sherpa_onnx.OfflineTts>;
  validChars: Set<string>;
}> {
  if (cachedTts && cachedValidChars) {
    return { tts: cachedTts, validChars: cachedValidChars };
  }
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      let modelDir = resolveExistingModelDir();
      if (!modelDir) {
        modelDir = await downloadModelFilesDirectly('/tmp/vizora-tts-models');
      }
      const tokensPath = path.join(modelDir, 'tokens.txt');
      const validChars = parseTokensFile(tokensPath);

      const tts = await sherpa_onnx.OfflineTts.createAsync({
        model: {
          kokoro: {
            model: path.join(modelDir, 'model.int8.onnx'),
            voices: path.join(modelDir, 'voices.bin'),
            tokens: tokensPath,
            lang: '',
          },
          numThreads: 2,
          debug: 0,
          provider: 'cpu',
        },
        maxNumSentences: 1,
      });

      cachedTts = tts;
      cachedValidChars = validChars;
      lastEngineError = undefined;
      return { tts, validChars };
    } catch (err: any) {
      lastEngineError = String(err?.message || err || 'Failed to initialize Kokoro-82M engine.');
      throw err;
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

function encodeFloat32ToWavBuffer(samples: Float32Array, sampleRate: number): Buffer {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped < 0 ? clamped * 32768 : clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function concatFloat32Arrays(chunks: Float32Array[], pauseMs = 240, sampleRate = DEFAULT_SAMPLE_RATE): Float32Array {
  if (chunks.length === 0) return new Float32Array(0);
  if (chunks.length === 1) return chunks[0];
  const pauseSamples = Math.round((sampleRate * pauseMs) / 1000);
  const totalLen =
    chunks.reduce((acc, c) => acc + c.length, 0) + pauseSamples * (chunks.length - 1);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].length;
    if (i < chunks.length - 1) offset += pauseSamples;
  }
  return merged;
}

function buildMasteringFilter(
  voice: FreeTtsVoiceOption,
  style: FreeTtsStyleOption,
  language: FreeTtsLanguage,
  sampleRate = DEFAULT_SAMPLE_RATE
): string {
  const filters: string[] = [];
  // Apply subtle pitch differentiation for Hindi/Hinglish (since 4 base neural speakers back 20 profiles)
  const combinedPitch =
    (language === 'Hindi' || language === 'Hinglish' ? voice.hiPitchRatio : 1.0) * style.pitchRatio;
  if (Math.abs(combinedPitch - 1.0) > 0.005) {
    const safePitch = Math.max(0.84, Math.min(1.16, combinedPitch));
    const tempoComp = Math.max(0.8, Math.min(1.25, 1 / safePitch));
    filters.push(`asetrate=${Math.round(sampleRate * safePitch)}`);
    filters.push(`aresample=${sampleRate}`);
    filters.push(`atempo=${tempoComp.toFixed(3)}`);
  }
  if (voice.eqFilter) filters.push(voice.eqFilter);
  if (style.ffmpegFilter) filters.push(style.ffmpegFilter);
  filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  return filters.join(',');
}

function encodeWavBufferToMp3PureJs(wavBuf: Buffer): Buffer | null {
  try {
    if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') return null;
    const sampleRate = wavBuf.readUInt32LE(24) || DEFAULT_SAMPLE_RATE;
    const channels = Math.max(1, Math.min(2, wavBuf.readUInt16LE(22) || 1));
    const numSamples = Math.floor((wavBuf.length - 44) / 2);
    if (numSamples <= 0) return null;

    const pcm = new Int16Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      pcm[i] = wavBuf.readInt16LE(44 + i * 2);
    }

    const encoder = new Mp3Encoder(channels, sampleRate, 128);
    const mp3Chunks: Uint8Array[] = [];
    const blockSize = 1152;
    for (let i = 0; i < pcm.length; i += blockSize) {
      const encoded = encoder.encodeBuffer(pcm.subarray(i, i + blockSize));
      if (encoded.length > 0) mp3Chunks.push(new Uint8Array(encoded));
    }
    const tail = encoder.flush();
    if (tail.length > 0) mp3Chunks.push(new Uint8Array(tail));
    const out = Buffer.concat(mp3Chunks.map((c) => Buffer.from(c)));
    return out.length > 256 ? out : null;
  } catch {
    return null;
  }
}

async function masterWavToMp3(
  wavBuf: Buffer,
  filterChain: string
): Promise<{ buffer: Buffer; mimeType: string; format: 'mp3' | 'wav' }> {
  const fallbackEncode = (): { buffer: Buffer; mimeType: string; format: 'mp3' | 'wav' } => {
    const pureMp3 = encodeWavBufferToMp3PureJs(wavBuf);
    if (pureMp3) {
      return { buffer: pureMp3, mimeType: 'audio/mpeg', format: 'mp3' };
    }
    return { buffer: wavBuf, mimeType: 'audio/wav', format: 'wav' };
  };

  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'wav',
      '-i',
      'pipe:0',
      ...(filterChain ? ['-af', filterChain] : []),
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-ar',
      String(DEFAULT_SAMPLE_RATE),
      '-ac',
      '1',
      '-f',
      'mp3',
      'pipe:1',
    ];

    const child = spawn(FFMPEG_BIN, args, { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    const outChunks: Buffer[] = [];
    let settled = false;
    const finish = (result: { buffer: Buffer; mimeType: string; format: 'mp3' | 'wav' }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    child.stdout.on('data', (chunk: Buffer) => outChunks.push(chunk));
    child.on('error', () => {
      finish(fallbackEncode());
    });
    child.on('close', (code) => {
      const mp3Buf = Buffer.concat(outChunks);
      if (code === 0 && mp3Buf.length > 256) {
        finish({ buffer: mp3Buf, mimeType: 'audio/mpeg', format: 'mp3' });
      } else {
        finish(fallbackEncode());
      }
    });

    child.stdin.on('error', () => {
      // ignore EPIPE if ffmpeg closed early
    });
    child.stdin.write(wavBuf);
    child.stdin.end();
  });
}

async function synthesizeWithKokoro(params: {
  text: string;
  voice: FreeTtsVoiceOption;
  style: FreeTtsStyleOption;
  language: FreeTtsLanguage;
  mode: 'single' | 'dialogue';
}): Promise<{ buffer: Buffer; mimeType: string; format: 'mp3' | 'wav'; durationSec: number }> {
  const { tts, validChars } = await ensureKokoroLoaded();
  const sampleRate = tts.sampleRate || DEFAULT_SAMPLE_RATE;
  const speed = Math.max(0.75, Math.min(1.35, params.voice.baseSpeed * params.style.speedMultiplier));

  const pickSpeakerId = (v: FreeTtsVoiceOption) =>
    params.language === 'Hindi' || params.language === 'Hinglish' ? v.hiSpeakerId : v.enSpeakerId;

  const partnerVoice =
    FREE_TTS_VOICES.find((v) => v.gender !== params.voice.gender) || FREE_TTS_VOICES[1];

  const segments: Array<{ text: string; voice: FreeTtsVoiceOption }> = [];

  if (params.mode === 'dialogue') {
    const lines = params.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const speakerMap = new Map<string, FreeTtsVoiceOption>();
    let toggle = 0;
    for (const line of lines.slice(0, 24)) {
      const m = /^([A-Za-z0-9 _\u0900-\u097F-]{1,24}):\s*(.+)$/.exec(line);
      if (m) {
        const sp = m[1].trim().toLowerCase();
        if (!speakerMap.has(sp)) {
          speakerMap.set(sp, speakerMap.size % 2 === 0 ? params.voice : partnerVoice);
        }
        segments.push({ text: m[2].trim(), voice: speakerMap.get(sp)! });
      } else {
        segments.push({ text: line, voice: toggle % 2 === 0 ? params.voice : partnerVoice });
        toggle++;
      }
    }
  } else {
    for (const sentence of splitIntoSentences(params.text, 220)) {
      segments.push({ text: sentence, voice: params.voice });
    }
  }

  const audioChunks: Float32Array[] = [];
  for (const seg of segments) {
    const ipa = await textToKokoroIpa(seg.text, params.language, seg.voice.accent === 'UK' ? 'UK' : 'US');
    const codepoints = ipaToCodepoints(ipa, validChars);
    if (codepoints.length === 0) continue;

    // Split extremely long phoneme lists below Kokoro's 510-token hard limit
    for (let offset = 0; offset < codepoints.length; offset += 280) {
      const slice = codepoints.slice(offset, offset + 280);
      if (slice.length === 0) continue;
      const generated = await tts.generateAsync({
        text: '',
        sid: pickSpeakerId(seg.voice),
        speed,
        generationConfig: {
          speed,
          phonemeCodepoints: [slice],
        },
      });
      if (generated?.samples && generated.samples.length > 0) {
        audioChunks.push(generated.samples);
      }
    }
  }

  const merged = concatFloat32Arrays(
    audioChunks,
    params.mode === 'dialogue' ? 280 : 190,
    sampleRate
  );
  if (merged.length === 0) {
    throw new Error('Could not convert the input text into playable phonemes.');
  }

  const durationSec = Number((merged.length / sampleRate).toFixed(2));
  const rawWav = encodeFloat32ToWavBuffer(merged, sampleRate);
  const filterChain = buildMasteringFilter(params.voice, params.style, params.language, sampleRate);
  const encoded = await masterWavToMp3(rawWav, filterChain);
  return { ...encoded, durationSec };
}

async function synthesizeWithSelfHostedHttp(params: {
  text: string;
  voice: FreeTtsVoiceOption;
  style: FreeTtsStyleOption;
  language: FreeTtsLanguage;
}): Promise<{ buffer: Buffer; mimeType: string; format: 'mp3' | 'wav'; durationSec: number }> {
  const rawUrl = String(process.env.SELF_HOSTED_TTS_URL || '').trim();
  const baseUrl = validateSelfHostedFallbackUrl(rawUrl);
  if (!baseUrl) {
    throw new Error('SELF_HOSTED_TTS_URL is not configured or invalid.');
  }
  const endpoint = new URL(
    baseUrl.pathname.endsWith('/speech') ? baseUrl.pathname : '/v1/audio/speech',
    baseUrl.origin
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'kokoro',
        input: params.text,
        voice: params.language === 'English' ? params.voice.id : params.voice.gender === 'female' ? 'hf_alpha' : 'hm_omega',
        response_format: 'mp3',
        speed: Number((params.voice.baseSpeed * params.style.speedMultiplier).toFixed(2)),
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Self-hosted fallback TTS returned HTTP ${resp.status}.`);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 256) {
      throw new Error('Self-hosted fallback TTS returned empty audio.');
    }
    const mime = (resp.headers.get('content-type') || 'audio/mpeg').toLowerCase();
    const isWav = mime.includes('wav');
    return {
      buffer: buf,
      mimeType: isWav ? 'audio/wav' : 'audio/mpeg',
      format: isWav ? 'wav' : 'mp3',
      durationSec: Math.max(1, Number((params.text.length / 14).toFixed(1))),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithEspeakLocal(params: {
  text: string;
  voice: FreeTtsVoiceOption;
  style: FreeTtsStyleOption;
  language: FreeTtsLanguage;
}): Promise<{ buffer: Buffer; mimeType: string; format: 'mp3' | 'wav'; durationSec: number }> {
  if (!hasEspeakBinary()) {
    throw new Error('espeak-ng binary is not installed on this server.');
  }
  const lang = params.language === 'English' ? 'en-us' : 'hi';
  const pitch = params.voice.gender === 'female' ? '62' : '38';
  const rate = String(Math.round(165 * params.voice.baseSpeed * params.style.speedMultiplier));
  const wavBuf = await new Promise<Buffer>((resolve, reject) => {
    const child = spawn('espeak-ng', ['-v', lang, '-p', pitch, '-s', rate, '--stdout', params.text], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.on('error', reject);
    child.on('close', (code) => {
      const out = Buffer.concat(chunks);
      if (code === 0 && out.length > 256) resolve(out);
      else reject(new Error(`espeak-ng exited with code ${code}`));
    });
  });
  const encoded = await masterWavToMp3(wavBuf, params.style.ffmpegFilter);
  return {
    ...encoded,
    durationSec: Math.max(1, Number((params.text.length / 14).toFixed(1))),
  };
}

export function getFreeTtsEngineStatus(): FreeTtsEngineStatus {
  const existing = resolveExistingModelDir();
  return {
    primaryEngine: 'kokoro_local',
    modelLoaded: Boolean(cachedTts),
    modelPresentOnDisk: Boolean(existing),
    modelDir: existing || getCandidateModelDirs()[0],
    ffmpegAvailable: hasFfmpegBinary(),
    espeakAvailable: hasEspeakBinary(),
    selfHostedFallbackConfigured: Boolean(
      validateSelfHostedFallbackUrl(String(process.env.SELF_HOSTED_TTS_URL || '').trim())
    ),
    lastError: lastEngineError,
    license: 'Apache-2.0 (Sherpa-ONNX + Kokoro-82M + phonemizer)',
  };
}

export async function synthesizeFreeTts(params: {
  text: string;
  voiceId?: string;
  style?: string;
  language?: string;
  mode?: 'single' | 'dialogue';
}): Promise<FreeTtsResult> {
  const cleanText = String(params.text || '').trim();
  if (!cleanText) {
    throw new Error('Script text is required for TTS.');
  }

  const voice = findFreeTtsVoice(params.voiceId) || FREE_TTS_VOICES[0];
  const style = findFreeTtsStyle(params.style);
  const language = normalizeFreeTtsLanguage(params.language);
  const mode = params.mode === 'dialogue' ? 'dialogue' : 'single';

  const attempts: string[] = [];

  // Tier 1: Primary self-hosted open-source Kokoro-82M Multi-Lang INT8 (Apache-2.0)
  try {
    const out = await synthesizeWithKokoro({ text: cleanText, voice, style, language, mode });
    return {
      audioDataUrl: `data:${out.mimeType};base64,${out.buffer.toString('base64')}`,
      mimeType: out.mimeType,
      format: out.format,
      providerId: 'kokoro_local',
      providerName: 'Kokoro-82M Open-Source (Self-Hosted)',
      model: 'kokoro-int8-multi-lang-v1_0',
      license: 'Apache-2.0',
      fallbackUsed: false,
      durationSec: out.durationSec,
      voiceId: voice.id,
      voiceName: voice.displayName,
      language,
      styleId: style.id,
    };
  } catch (err: any) {
    attempts.push(`Kokoro-82M local failed: ${String(err?.message || err)}`);
  }

  // Tier 2: Optional self-hosted open-source HTTP TTS server (e.g. Kokoro-FastAPI / Indic Parler-TTS)
  if (String(process.env.SELF_HOSTED_TTS_URL || '').trim()) {
    try {
      const out = await synthesizeWithSelfHostedHttp({ text: cleanText, voice, style, language });
      return {
        audioDataUrl: `data:${out.mimeType};base64,${out.buffer.toString('base64')}`,
        mimeType: out.mimeType,
        format: out.format,
        providerId: 'self_hosted_http',
        providerName: 'Self-Hosted Open-Source TTS Backup',
        model: 'self-hosted-http',
        license: 'Self-hosted',
        fallbackUsed: true,
        fallbackReason: attempts.join(' | '),
        durationSec: out.durationSec,
        voiceId: voice.id,
        voiceName: voice.displayName,
        language,
        styleId: style.id,
      };
    } catch (err: any) {
      attempts.push(`Self-hosted HTTP fallback failed: ${String(err?.message || err)}`);
    }
  }

  // Tier 3: Optional local espeak-ng binary (offline emergency fallback)
  if (hasEspeakBinary()) {
    try {
      const out = await synthesizeWithEspeakLocal({ text: cleanText, voice, style, language });
      return {
        audioDataUrl: `data:${out.mimeType};base64,${out.buffer.toString('base64')}`,
        mimeType: out.mimeType,
        format: out.format,
        providerId: 'espeak_local',
        providerName: 'eSpeak-NG Offline Fallback',
        model: 'espeak-ng',
        license: 'GPL-3.0',
        fallbackUsed: true,
        fallbackReason: attempts.join(' | '),
        durationSec: out.durationSec,
        voiceId: voice.id,
        voiceName: voice.displayName,
        language,
        styleId: style.id,
      };
    } catch (err: any) {
      attempts.push(`eSpeak-NG fallback failed: ${String(err?.message || err)}`);
    }
  }

  throw new Error(
    `All free open-source TTS engines are currently unavailable. ${attempts.join(' | ')}`
  );
}
