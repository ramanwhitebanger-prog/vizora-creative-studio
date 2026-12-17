import { GoogleGenAI } from '@google/genai';

const VALID_IMAGE_ASPECT_RATIOS = new Set([
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
]);

const VALID_TTS_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
  'audio/mp4',
  'video/mp4',
  'video/webm',
]);

interface GeminiClientsBundle {
  apiKey: string;
  ai: GoogleGenAI;
  audioAi: GoogleGenAI;
  mediaBetaAi: GoogleGenAI;
}

let cachedBundle: GeminiClientsBundle | null = null;

export function getConfiguredGeminiKey(): string {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

export function hasConfiguredGeminiKey(): boolean {
  const apiKey = getConfiguredGeminiKey();
  return Boolean(apiKey && apiKey.length > 10 && apiKey !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClients(): GeminiClientsBundle | null {
  if (!hasConfiguredGeminiKey()) {
    return null;
  }
  const apiKey = getConfiguredGeminiKey();
  if (cachedBundle && cachedBundle.apiKey === apiKey) {
    return cachedBundle;
  }

  // Default v1 client for text (gemini-4-hydrogen / gemini-3.5-flash-lite) & image (gemini-3.1-flash-lite-image) Interactions
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 120_000,
      retryOptions: { attempts: 1 },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // Dedicated v1beta client for TTS (gemini-3.8-flash-*-tts) & ASR (gemini-3.5-transcribe)
  const audioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 120_000,
      retryOptions: { attempts: 1 },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // Dedicated v1beta long-timeout client for Lyria music & Omni Flash video
  const mediaBetaAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      retryOptions: { attempts: 1 },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  cachedBundle = { apiKey, ai, audioAi, mediaBetaAi };
  return cachedBundle;
}

export function isNonTransientQuotaError(msg: string): boolean {
  return /limit:\s*0|per day|Free Tier|FreeTier|upgrade your tier|Please retry in \d+h|billing|paid tier|paid api key/i.test(
    msg
  );
}

export function isQuotaOrRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '');
  return (
    status === 429 ||
    /\b429\b|RESOURCE_EXHAUSTED|quota exceeded|rate limit|Rate limit exceeded|Free Tier|FreeTier/i.test(
      msg
    )
  );
}

export async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || err || '');
      const status = Number(err?.status || err?.code || 0);
      const isPaidOrAuthOrDailyQuota =
        status === 400 ||
        status === 401 ||
        status === 403 ||
        status === 404 ||
        /INVALID_ARGUMENT|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg) ||
        isNonTransientQuotaError(msg);
      const isTransient =
        !isPaidOrAuthOrDailyQuota &&
        (status === 429 ||
          status === 503 ||
          status === 504 ||
          /429|503|UNAVAILABLE|DEADLINE_EXCEEDED|ECONNRESET|ETIMEDOUT/i.test(msg));
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

export function isPaidKeyRequiredMessage(msg: string): boolean {
  return /billing|paid tier|paid api key|PERMISSION_DENIED|RESOURCE_EXHAUSTED|quota exceeded|Rate limit exceeded|Free Tier|FreeTier|upgrade your tier|limit:\s*0/i.test(
    msg
  );
}

export function formatGeminiError(err: any, fallback = 'AI generation failed.'): string {
  const raw = String(err?.message || err || '').trim();
  if (!raw) return fallback;

  // Unwrap up to 3 levels of nested JSON stringified error payloads
  let cleaned = raw;
  for (let depth = 0; depth < 3; depth++) {
    const jsonStart = cleaned.indexOf('{');
    if (jsonStart < 0) break;
    try {
      const parsed = JSON.parse(cleaned.slice(jsonStart));
      const innerMsg = parsed?.error?.message || parsed?.message;
      if (typeof innerMsg === 'string' && innerMsg.trim()) {
        cleaned = innerMsg.trim();
        continue;
      }
      break;
    } catch {
      break;
    }
  }

  // Redact accidental API key echo
  const key = getConfiguredGeminiKey();
  if (key && key.length > 8) {
    cleaned = cleaned.split(key).join('[REDACTED]');
  }

  if (cleaned.length > 400) {
    cleaned = `${cleaned.slice(0, 400)}...`;
  }
  return cleaned;
}

export function parseValidatedMediaInput(
  rawData: unknown,
  providedMime: unknown,
  kind: 'image' | 'audio',
  maxBytes = 15 * 1024 * 1024
): { ok: true; data: string; mimeType: string } | { ok: false; error: string } {
  if (typeof rawData !== 'string' || !rawData.trim()) {
    return { ok: false, error: `Missing ${kind} base64 payload.` };
  }

  const trimmed = rawData.trim();
  let detectedMime = typeof providedMime === 'string' ? providedMime.trim().toLowerCase() : '';
  let base64Body = trimmed;

  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/is.exec(trimmed);
  if (dataUrlMatch) {
    detectedMime = (dataUrlMatch[1] || detectedMime).trim().toLowerCase();
    base64Body = dataUrlMatch[2].replace(/\s+/g, '');
  } else {
    base64Body = trimmed.replace(/\s+/g, '');
  }

  if (detectedMime === 'image/jpg') detectedMime = 'image/jpeg';
  if (detectedMime === 'audio/wave' || detectedMime === 'audio/x-wav') detectedMime = 'audio/wav';
  if (!detectedMime) {
    detectedMime = kind === 'image' ? 'image/png' : 'audio/mp3';
  }

  const allowedSet = kind === 'image' ? ALLOWED_IMAGE_MIMES : ALLOWED_AUDIO_MIMES;
  if (!allowedSet.has(detectedMime)) {
    return {
      ok: false,
      error: `Unsupported ${kind} MIME type "${detectedMime}".`,
    };
  }

  if (!base64Body || base64Body.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(base64Body)) {
    return { ok: false, error: `Invalid ${kind} base64 encoding.` };
  }

  const estimatedBytes = Math.floor((base64Body.length * 3) / 4);
  if (estimatedBytes > maxBytes) {
    return {
      ok: false,
      error: `Uploaded ${kind} exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    };
  }

  return { ok: true, data: base64Body, mimeType: detectedMime };
}

export function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const chunks: string[] = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'text' && typeof block?.text === 'string') {
          chunks.push(block.text);
        }
      }
    }
  }
  return chunks.join('').trim();
}

export function extractInteractionImage(
  interaction: any
): { data: string; mimeType: string } | null {
  if (interaction?.output_image?.data) {
    return {
      data: String(interaction.output_image.data),
      mimeType: String(interaction.output_image.mime_type || 'image/png'),
    };
  }
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'image' && block?.data) {
          return {
            data: String(block.data),
            mimeType: String(block.mime_type || 'image/png'),
          };
        }
      }
    }
  }
  return null;
}

export function extractInteractionAudio(
  interaction: any
): { data: string; mimeType: string } | null {
  if (interaction?.output_audio?.data) {
    return {
      data: String(interaction.output_audio.data),
      mimeType: String(interaction.output_audio.mime_type || 'audio/wav'),
    };
  }
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'audio' && block?.data) {
          return {
            data: String(block.data),
            mimeType: String(block.mime_type || 'audio/wav'),
          };
        }
      }
    }
  }
  return null;
}

export async function extractResolvedVideoDataUrl(
  interaction: any,
  apiKey: string
): Promise<string | null> {
  const videoPart =
    interaction?.output_video ||
    (Array.isArray(interaction?.outputs)
      ? interaction.outputs.find((o: any) => o?.type === 'video' && (o?.data || o?.uri))
      : null);

  let foundPart = videoPart;
  if (!foundPart) {
    for (const step of interaction?.steps ?? []) {
      if (step?.type === 'model_output') {
        for (const block of step?.content ?? []) {
          if (block?.type === 'video' && (block?.data || block?.uri)) {
            foundPart = block;
            break;
          }
        }
      }
      if (foundPart) break;
    }
  }

  if (!foundPart) return null;

  if (foundPart.data) {
    return `data:${foundPart.mime_type || 'video/mp4'};base64,${foundPart.data}`;
  }

  if (foundPart.uri) {
    const parsedUri = new URL(String(foundPart.uri));
    if (
      parsedUri.protocol !== 'https:' ||
      parsedUri.hostname !== 'generativelanguage.googleapis.com'
    ) {
      throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
    }
    const upstream = await fetch(parsedUri, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!upstream.ok) {
      throw new Error(`Video download failed: HTTP ${upstream.status}`);
    }
    const mime = upstream.headers.get('content-type') || foundPart.mime_type || 'video/mp4';
    const buf = Buffer.from(await upstream.arrayBuffer());
    return `data:${mime};base64,${buf.toString('base64')}`;
  }

  return null;
}

export function extractJsonFromText(raw: string): any {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if present
  }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // continue
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {
      // ignore
    }
  }
  return null;
}

export function mapLanguageToBcp47(language: string): string {
  const lower = String(language || '').toLowerCase();
  if (lower.includes('hindi') && !lower.includes('english') && !lower.includes('hinglish')) {
    return 'hi-IN';
  }
  if (lower.includes('hinglish') || lower.includes('bilingual')) {
    return 'hi-IN';
  }
  return 'en-US';
}

const NO_SDK_RETRY = { retries: { strategy: 'none' } as const };
let hydrogenCooldownState: { key: string; until: number } | null = null;

function shouldSkipHydrogenForCooldown(apiKey: string): boolean {
  return Boolean(
    hydrogenCooldownState &&
      hydrogenCooldownState.key === apiKey &&
      Date.now() < hydrogenCooldownState.until
  );
}

function markHydrogenCooldownIfDailyExhausted(apiKey: string, err: any) {
  const msg = String(err?.message || err || '');
  if (isNonTransientQuotaError(msg)) {
    hydrogenCooldownState = { key: apiKey, until: Date.now() + 5 * 60 * 1000 };
  }
}

export async function generateContentText(params: {
  promptText: string;
  systemInstruction: string;
}): Promise<string> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  let interaction: any;
  if (shouldSkipHydrogenForCooldown(clients.apiKey)) {
    interaction = await withGeminiRetry(() =>
      clients.ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          input: params.promptText,
          system_instruction: params.systemInstruction,
          store: false,
        },
        NO_SDK_RETRY
      )
    );
  } else {
    try {
      interaction = await withGeminiRetry(() =>
        clients.ai.interactions.create(
          {
            model: 'gemini-4-hydrogen',
            input: params.promptText,
            system_instruction: params.systemInstruction,
            store: false,
          },
          NO_SDK_RETRY
        )
      );
    } catch (primaryErr: any) {
      if (!isQuotaOrRateLimitError(primaryErr)) {
        throw primaryErr;
      }
      markHydrogenCooldownIfDailyExhausted(clients.apiKey, primaryErr);
      interaction = await withGeminiRetry(() =>
        clients.ai.interactions.create(
          {
            model: 'gemini-3.5-flash-lite',
            input: params.promptText,
            system_instruction: params.systemInstruction,
            store: false,
          },
          NO_SDK_RETRY
        )
      );
    }
  }

  const text = extractInteractionText(interaction);
  if (!text) {
    throw new Error('Model returned an empty response.');
  }
  return text;
}

export async function generateSpeechAudio(params: {
  text: string;
  voice?: string;
  style?: string;
  language?: string;
  mode?: 'single' | 'dialogue';
}): Promise<{ audioDataUrl: string; mimeType: string; model: string }> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  const cleanText = params.text.trim();
  const cleanVoice = VALID_TTS_VOICES.has(String(params.voice || ''))
    ? String(params.voice)
    : 'Kore';
  const cleanStyle = String(params.style || 'Clear, studio-grade narrator').trim();
  const bcp47 = mapLanguageToBcp47(params.language || 'English');

  if (params.mode === 'dialogue') {
    const rawLines = cleanText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsedBlocks: Array<{ speaker: string; text: string }> = [];
    for (const line of rawLines) {
      const m = /^([A-Za-z][A-Za-z0-9 _-]{0,20}):\s*(.+)$/.exec(line);
      if (m) {
        parsedBlocks.push({ speaker: m[1].trim(), text: line });
      } else if (parsedBlocks.length === 0) {
        parsedBlocks.push({ speaker: 'Alex', text: `Alex: ${line}` });
      } else {
        const nextSpeaker = parsedBlocks.length % 2 === 1 ? 'Sam' : 'Alex';
        parsedBlocks.push({ speaker: nextSpeaker, text: `${nextSpeaker}: ${line}` });
      }
    }

    const distinctSpeakers = Array.from(new Set(parsedBlocks.map((b) => b.speaker))).slice(0, 2);
    if (distinctSpeakers.length === 1) {
      distinctSpeakers.push(distinctSpeakers[0] === 'Sam' ? 'Alex' : 'Sam');
    }
    const voicePool = [cleanVoice, cleanVoice === 'Puck' ? 'Kore' : 'Puck'];
    const speakerConfigs = distinctSpeakers.map((sp, i) => ({
      speaker: sp,
      voice: voicePool[i % voicePool.length],
    }));

    const inputBlocks = parsedBlocks.slice(0, 24).map((b) => {
      const assignedSpeaker = distinctSpeakers.includes(b.speaker)
        ? b.speaker
        : distinctSpeakers[0];
      return {
        type: 'text' as const,
        text: b.text,
        annotations: [
          {
            type: 'speech_metadata' as const,
            speaker: assignedSpeaker,
            style: `${cleanStyle}. Language: ${params.language || 'English'}`,
          },
        ],
      };
    });

    const interaction = await withGeminiRetry(() =>
      clients.audioAi.interactions.create(
        {
          model: 'gemini-3.8-flash-tts',
          input: inputBlocks,
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: {
              speakers: speakerConfigs,
            },
          },
          store: false,
        } as any,
        NO_SDK_RETRY
      )
    );

    const audio = extractInteractionAudio(interaction);
    if (!audio?.data) {
      throw new Error('Multi-speaker TTS model did not return audio waveform data.');
    }
    return {
      audioDataUrl: `data:${audio.mimeType};base64,${audio.data}`,
      mimeType: audio.mimeType,
      model: 'gemini-3.8-flash-tts',
    };
  }

  const interaction = await withGeminiRetry(() =>
    clients.audioAi.interactions.create(
      {
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style: `${cleanStyle}. Language: ${params.language || 'English'}`,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: bcp47,
              voice: cleanVoice,
            },
          ],
        },
        store: false,
      } as any,
      NO_SDK_RETRY
    )
  );

  const audio = extractInteractionAudio(interaction);
  if (!audio?.data) {
    throw new Error('TTS model did not return audio waveform data.');
  }

  return {
    audioDataUrl: `data:${audio.mimeType};base64,${audio.data}`,
    mimeType: audio.mimeType,
    model: 'gemini-3.8-flash-lite-tts',
  };
}

const SUBTITLE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    fullText: { type: 'string', description: 'Complete clean transcript text.' },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          startTime: { type: 'number', description: 'Segment start time in seconds.' },
          endTime: { type: 'number', description: 'Segment end time in seconds.' },
          textEn: { type: 'string', description: 'English or primary subtitle line.' },
          textHi: {
            type: 'string',
            description: 'Hindi/Hinglish subtitle translation if bilingual requested, otherwise empty string.',
          },
        },
        required: ['startTime', 'endTime', 'textEn', 'textHi'],
      },
    },
  },
  required: ['fullText', 'segments'],
};

export async function transcribeOrCaptionAudio(params: {
  audioData?: { data: string; mimeType: string };
  dialogueText?: string;
  language: string;
}): Promise<{
  text: string;
  segments: Array<{ startTime: number; endTime: number; textEn: string; textHi: string }>;
  srt: string;
}> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  let sourceTranscript = String(params.dialogueText || '').trim();

  if (params.audioData) {
    const transcriptionInteraction = await withGeminiRetry(() =>
      clients.audioAi.interactions.create(
        {
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: params.audioData!.data,
              mime_type: params.audioData!.mimeType,
            },
            {
              type: 'text',
              text: `Transcribe all spoken words from this audio accurately. Target language context: ${params.language}.`,
            },
          ],
          store: false,
        } as any,
        NO_SDK_RETRY
      )
    );

    const extracted = extractInteractionText(transcriptionInteraction);
    if (!extracted) {
      throw new Error('Speech recognition returned no transcript text for this audio.');
    }
    sourceTranscript = extracted;
  }

  let parsed: any = null;
  const runSubtitleStructuring = async (model: string) => {
    const structInteraction = await withGeminiRetry(() =>
      clients.ai.interactions.create(
        {
          model,
          input: `Convert the following spoken transcript into timed subtitle segments (${params.language}). Ensure startTime < endTime in seconds and each line is concise for video captions.\n\nTranscript:\n${sourceTranscript}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: SUBTITLE_RESPONSE_SCHEMA,
          } as any,
          store: false,
        },
        NO_SDK_RETRY
      )
    );
    const jsonText = extractInteractionText(structInteraction);
    return extractJsonFromText(jsonText);
  };

  try {
    if (shouldSkipHydrogenForCooldown(clients.apiKey)) {
      parsed = await runSubtitleStructuring('gemini-3.5-flash-lite');
    } else {
      try {
        parsed = await runSubtitleStructuring('gemini-4-hydrogen');
      } catch (primaryErr: any) {
        if (!isQuotaOrRateLimitError(primaryErr)) throw primaryErr;
        markHydrogenCooldownIfDailyExhausted(clients.apiKey, primaryErr);
        parsed = await runSubtitleStructuring('gemini-3.5-flash-lite');
      }
    }
  } catch {
    // Graceful fallback if JSON segment structuring fails after a valid transcription
    parsed = null;
  }

  const rawSegments = Array.isArray(parsed?.segments) ? parsed.segments : [];
  const normalizedSegments: Array<{
    startTime: number;
    endTime: number;
    textEn: string;
    textHi: string;
  }> =
    rawSegments.length > 0
      ? rawSegments.map((seg: any, idx: number) => {
          const start = Math.max(0, Number(seg?.startTime) || idx * 3);
          const end = Math.max(start + 0.5, Number(seg?.endTime) || start + 3);
          return {
            startTime: Number(start.toFixed(2)),
            endTime: Number(end.toFixed(2)),
            textEn: String(seg?.textEn || '').trim() || sourceTranscript,
            textHi: String(seg?.textHi || '').trim(),
          };
        })
      : [
          {
            startTime: 0,
            endTime: 4,
            textEn: sourceTranscript,
            textHi: '',
          },
        ];

  const fmtSrtTime = (secInput: number) => {
    const totalMs = Math.max(0, Math.round(secInput * 1000));
    const ms = totalMs % 1000;
    const totalSec = Math.floor(totalMs / 1000);
    const s = totalSec % 60;
    const m = Math.floor(totalSec / 60) % 60;
    const h = Math.floor(totalSec / 3600);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  const srt = normalizedSegments
    .map((seg, i) => {
      const line =
        seg.textHi && seg.textHi !== seg.textEn ? `${seg.textEn}\n${seg.textHi}` : seg.textEn;
      return `${i + 1}\n${fmtSrtTime(seg.startTime)} --> ${fmtSrtTime(seg.endTime)}\n${line}`;
    })
    .join('\n\n');

  return {
    text: String(parsed?.fullText || sourceTranscript).trim(),
    segments: normalizedSegments,
    srt,
  };
}

export async function generateOrEditImage(params: {
  prompt: string;
  aspectRatio?: string;
  style?: string;
  operation?: string;
  sourceImage?: { data: string; mimeType: string };
}): Promise<{ imageUrl: string; aspectRatio: string }> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  const aspect = VALID_IMAGE_ASPECT_RATIOS.has(String(params.aspectRatio || ''))
    ? String(params.aspectRatio)
    : '1:1';
  const style = String(params.style || 'photorealistic').trim();
  const op = String(params.operation || 'text_to_image').trim();
  const prompt = params.prompt.trim();

  let instruction = `${prompt}, high quality, studio lighting, ${style}`;
  if (op === 'bg_replace') {
    instruction = `Keep the foreground subject crisp and intact, and seamlessly replace the background with: ${prompt}. Realistic shadows and edge lighting.`;
  } else if (op === 'object_removal') {
    instruction = `Cleanly remove the specified object/element from this image and naturally inpaint the background: ${prompt}.`;
  } else if (op === 'photo_enhancer') {
    instruction = `Enhance clarity, dynamic range, color balance, and fine detail while keeping the subject faithful: ${prompt}.`;
  } else if (op === 'upscaler') {
    instruction = `Upscale and reconstruct crisp ultra-high-definition details without artifacts: ${prompt}.`;
  } else if (op === 'thumbnail_gen') {
    instruction = `Create an eye-catching, high-contrast YouTube thumbnail visual with bold composition: ${prompt}.`;
  } else if (op === 'social_post') {
    instruction = `Design a modern, clean social media promotional visual layout: ${prompt}.`;
  }

  const inputPayload: any = params.sourceImage
    ? [
        {
          type: 'image',
          data: params.sourceImage.data,
          mime_type: params.sourceImage.mimeType,
        },
        {
          type: 'text',
          text: instruction,
        },
      ]
    : instruction;

  const interaction = await withGeminiRetry(() =>
    clients.ai.interactions.create(
      {
        model: 'gemini-3.1-flash-lite-image',
        input: inputPayload,
        response_format: {
          type: 'image',
          aspect_ratio: aspect,
        },
        store: false,
      } as any,
      NO_SDK_RETRY
    )
  );

  const img = extractInteractionImage(interaction);
  if (!img?.data) {
    throw new Error(
      'Image model did not return image bytes. A billing-enabled GEMINI_API_KEY may be required for image generation.'
    );
  }

  return {
    imageUrl: `data:${img.mimeType};base64,${img.data}`,
    aspectRatio: aspect,
  };
}

export async function generateMusicTrack(params: {
  prompt: string;
  mood?: string;
}): Promise<{ audioDataUrl: string; lyrics: string; mimeType: string }> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  const mood = String(params.mood || 'commercial').trim();
  const fullPrompt = `Generate a 30-second ${mood} background music track: ${params.prompt.trim()}`;

  const response = await clients.mediaBetaAi.models.generateContentStream({
    model: 'lyria-3-clip-preview',
    contents: fullPrompt,
  });

  const audioChunks: Buffer[] = [];
  let lyrics = '';
  let mimeType = 'audio/mpeg';

  for await (const chunk of response) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!parts) continue;
    for (const part of parts) {
      if (part.inlineData?.data) {
        if (audioChunks.length === 0 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
      }
      if (part.text) {
        lyrics += part.text;
      }
    }
  }

  if (audioChunks.length === 0) {
    throw new Error(
      'Lyria model did not return audio data. A billing-enabled GEMINI_API_KEY is required.'
    );
  }

  const audioBase64 = Buffer.concat(audioChunks).toString('base64');
  return {
    audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
    lyrics: lyrics.trim(),
    mimeType,
  };
}

export function normalizeVideoParams(params: {
  aspectRatio?: unknown;
  duration?: unknown;
  resolution?: unknown;
}) {
  const aspectRatio = params.aspectRatio === '9:16' ? '9:16' : '16:9';

  const rawDurMatch = /(\d+)/.exec(String(params.duration || '5s'));
  const clampedSec = Math.min(15, Math.max(3, Number(rawDurMatch?.[1] || 5)));
  const duration = `${clampedSec}s`;

  const rawRes = String(params.resolution || '720p').toLowerCase();
  const resolution = ['360p', '720p', '1080p', '4k'].includes(rawRes) ? rawRes : '720p';

  return { aspectRatio, duration, resolution };
}

export async function createVideoGenerationJob(params: {
  prompt: string;
  aspectRatio?: unknown;
  duration?: unknown;
  resolution?: unknown;
  sourceImage?: { data: string; mimeType: string };
}): Promise<{
  jobId: string;
  status: string;
  videoUrl: string | null;
  aspectRatio: string;
  duration: string;
  resolution: string;
}> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  const { aspectRatio, duration, resolution } = normalizeVideoParams(params);
  const inputPayload: any = params.sourceImage
    ? [
        {
          type: 'image',
          mime_type: params.sourceImage.mimeType,
          data: params.sourceImage.data,
        },
        { type: 'text', text: params.prompt.trim() },
      ]
    : params.prompt.trim();

  const interaction: any = await clients.mediaBetaAi.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input: inputPayload,
      background: true,
      store: true,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        duration,
        resolution,
      },
    } as any,
    { timeout_ms: 60_000, ...NO_SDK_RETRY }
  );

  const videoUrl = await extractResolvedVideoDataUrl(interaction, clients.apiKey);
  const jobId = String(interaction?.id || `vid_${Date.now()}`);
  const rawStatus = String(interaction?.status || 'processing').toLowerCase();

  return {
    jobId,
    status: videoUrl ? 'completed' : rawStatus,
    videoUrl,
    aspectRatio,
    duration,
    resolution,
  };
}

export async function pollVideoGenerationJob(jobId: string): Promise<{
  status: 'processing' | 'completed' | 'failed';
  videoUrl?: string;
  errorMessage?: string;
}> {
  const clients = getGeminiClients();
  if (!clients) throw new Error('GEMINI_API_KEY is not configured on the server.');

  const interaction: any = await (clients.mediaBetaAi.interactions as any).get(jobId, undefined, NO_SDK_RETRY);
  const rawStatus = String(interaction?.status || '').toLowerCase();
  const videoUrl = await extractResolvedVideoDataUrl(interaction, clients.apiKey);

  if (videoUrl) {
    return { status: 'completed', videoUrl };
  }
  if (rawStatus === 'completed') {
    return {
      status: 'failed',
      errorMessage: 'Completed video interaction contained no video stream.',
    };
  }
  if (rawStatus === 'failed' || rawStatus === 'cancelled') {
    return {
      status: 'failed',
      errorMessage: interaction?.error?.message || 'AI video job failed.',
    };
  }
  return { status: 'processing' };
}
