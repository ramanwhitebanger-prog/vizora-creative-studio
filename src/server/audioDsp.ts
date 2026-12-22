import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const TEMP_DIR = path.join(os.tmpdir(), 'vizora-audio-dsp');

let ffmpegAvailableCache: { checkedAt: number; available: boolean; hasRubberband: boolean } | null = null;

async function ensureTempDir(): Promise<void> {
  await fs.mkdir(TEMP_DIR, { recursive: true });
}

function getExtForMime(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp3') || lower.includes('mpeg')) return '.mp3';
  if (lower.includes('ogg')) return '.ogg';
  if (lower.includes('flac')) return '.flac';
  if (lower.includes('m4a') || lower.includes('mp4')) return '.m4a';
  return '.wav';
}

export async function checkFfmpegCapabilities(): Promise<{ available: boolean; hasRubberband: boolean }> {
  if (ffmpegAvailableCache && Date.now() - ffmpegAvailableCache.checkedAt < 10 * 60 * 1000) {
    return {
      available: ffmpegAvailableCache.available,
      hasRubberband: ffmpegAvailableCache.hasRubberband,
    };
  }
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-filters'], { timeout: 5000 });
    const hasRubberband = stdout.includes('rubberband');
    ffmpegAvailableCache = { checkedAt: Date.now(), available: true, hasRubberband };
    return { available: true, hasRubberband };
  } catch {
    ffmpegAvailableCache = { checkedAt: Date.now(), available: false, hasRubberband: false };
    return { available: false, hasRubberband: false };
  }
}

export async function probeAudioDuration(buffer: Buffer, mimeType: string): Promise<number | null> {
  await ensureTempDir();
  const id = crypto.randomBytes(8).toString('hex');
  const inputPath = path.join(TEMP_DIR, `probe_${id}${getExtForMime(mimeType)}`);
  try {
    await fs.writeFile(inputPath, buffer);
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        inputPath,
      ],
      { timeout: 8000 }
    );
    const parsed = parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
  } catch {
    return null;
  } finally {
    await fs.unlink(inputPath).catch(() => {});
  }
}

function buildAtempoChain(speed: number): string[] {
  const filters: string[] = [];
  let remaining = Math.min(2.0, Math.max(0.5, speed));
  while (remaining > 2.0) {
    filters.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1.0) > 0.01) {
    filters.push(`atempo=${remaining.toFixed(3)}`);
  }
  return filters;
}

export interface AudioTransformOptions {
  inputBuffer: Buffer;
  inputMimeType: string;
  targetFormat: 'wav' | 'mp3';
  speed?: number;
  pitchSemitones?: number;
  volume?: number;
}

export interface AudioTransformResult {
  buffer: Buffer;
  mimeType: string;
  durationSec: number | null;
  dspApplied: boolean;
  pitchApplied: boolean;
  speedApplied: boolean;
  volumeApplied: boolean;
}

export async function transformAudioBuffer(opts: AudioTransformOptions): Promise<AudioTransformResult> {
  const speed = Number.isFinite(opts.speed) ? Math.min(2.0, Math.max(0.5, Number(opts.speed))) : 1.0;
  const pitchSemitones = Number.isFinite(opts.pitchSemitones)
    ? Math.min(6, Math.max(-6, Number(opts.pitchSemitones)))
    : 0;
  const volume = Number.isFinite(opts.volume) ? Math.min(1.5, Math.max(0.1, Number(opts.volume))) : 1.0;

  const isWavInput = (opts.inputMimeType || '').toLowerCase().includes('wav');
  const isMp3Input =
    (opts.inputMimeType || '').toLowerCase().includes('mp3') ||
    (opts.inputMimeType || '').toLowerCase().includes('mpeg');

  const needsSpeed = Math.abs(speed - 1.0) > 0.02;
  const needsPitch = Math.abs(pitchSemitones) >= 0.25;
  const needsVolume = Math.abs(volume - 1.0) > 0.03;
  const needsFormatConvert =
    (opts.targetFormat === 'wav' && !isWavInput) ||
    (opts.targetFormat === 'mp3' && !isMp3Input);

  if (!needsSpeed && !needsPitch && !needsVolume && !needsFormatConvert) {
    const durationSec = await probeAudioDuration(opts.inputBuffer, opts.inputMimeType);
    return {
      buffer: opts.inputBuffer,
      mimeType: opts.targetFormat === 'mp3' ? 'audio/mpeg' : 'audio/wav',
      durationSec,
      dspApplied: false,
      pitchApplied: false,
      speedApplied: false,
      volumeApplied: false,
    };
  }

  const caps = await checkFfmpegCapabilities();
  if (!caps.available) {
    if (needsFormatConvert || needsSpeed || needsPitch || needsVolume) {
      throw new Error('FFmpeg audio processing engine is not available on the server.');
    }
  }

  await ensureTempDir();
  const id = crypto.randomBytes(8).toString('hex');
  const inputPath = path.join(TEMP_DIR, `in_${id}${getExtForMime(opts.inputMimeType)}`);
  const outputExt = opts.targetFormat === 'mp3' ? '.mp3' : '.wav';
  const outputPath = path.join(TEMP_DIR, `out_${id}${outputExt}`);

  const filters: string[] = ['aresample=44100'];
  let pitchApplied = false;
  let speedApplied = false;
  const volumeApplied = needsVolume;

  if (needsPitch && caps.hasRubberband) {
    const pitchRatio = Math.pow(2, pitchSemitones / 12);
    filters.push(`rubberband=tempo=${speed.toFixed(3)}:pitch=${pitchRatio.toFixed(4)}`);
    pitchApplied = true;
    speedApplied = needsSpeed;
  } else if (needsPitch) {
    const pitchRatio = Math.pow(2, pitchSemitones / 12);
    filters.push(`asetrate=${Math.round(44100 * pitchRatio)}`);
    filters.push('aresample=44100');
    const compensatedSpeed = speed / pitchRatio;
    filters.push(...buildAtempoChain(compensatedSpeed));
    pitchApplied = true;
    speedApplied = needsSpeed;
  } else if (needsSpeed) {
    filters.push(...buildAtempoChain(speed));
    speedApplied = true;
  }

  if (needsVolume) {
    filters.push(`volume=${volume.toFixed(2)}`);
  }

  const codecArgs =
    opts.targetFormat === 'mp3'
      ? ['-codec:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100']
      : ['-codec:a', 'pcm_s16le', '-ar', '44100'];

  const args = [
    '-y',
    '-i', inputPath,
    '-vn',
    '-af', filters.join(','),
    ...codecArgs,
    outputPath,
  ];

  try {
    await fs.writeFile(inputPath, opts.inputBuffer);
    await execFileAsync('ffmpeg', args, { timeout: 45000, maxBuffer: 8 * 1024 * 1024 });
    const outBuffer = await fs.readFile(outputPath);
    const outMime = opts.targetFormat === 'mp3' ? 'audio/mpeg' : 'audio/wav';
    const durationSec = await probeAudioDuration(outBuffer, outMime);
    return {
      buffer: outBuffer,
      mimeType: outMime,
      durationSec,
      dspApplied: true,
      pitchApplied,
      speedApplied,
      volumeApplied,
    };
  } finally {
    await fs.unlink(inputPath).catch(() => {});
    await fs.unlink(outputPath).catch(() => {});
  }
}
