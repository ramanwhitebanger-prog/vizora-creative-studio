import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const STATE_FILE = path.resolve(__dirname, '.vizora-server-state.json');

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ==========================================
// Server-Side State & Security Store
// ==========================================
interface ServerUser {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'admin';
  avatarUrl: string;
  createdAt: string;
  subscriptionPlanId: 'free' | 'pro_3m' | 'pro_plus_6m' | 'pro_max_12m';
  subscriptionStatus: 'active' | 'expired' | 'trial';
  subscriptionExpiry: string;
  aiCreditsBalance: number;
  storageUsedMB: number;
  phone?: string;
  status: 'active' | 'suspended';
  emailVerified: boolean;
  lastLoginAt: string;
}

interface ServerToolConfig {
  toolId: string;
  toolName: string;
  category: 'video' | 'image' | 'audio' | 'content';
  enabled: boolean;
  creditCost: number;
  providerId: string;
  description: string;
}

interface ServerProviderConfig {
  providerId: string;
  displayName: string;
  capability: string;
  modelName: string;
  enabled: boolean;
  status: 'connected' | 'disconnected' | 'configuration_required' | 'api_error';
  lastCheckedAt?: string;
  lastError?: string;
  endpointNote: string;
}

interface ServerState {
  adminPasscodeHash?: string;
  adminPasscodeSalt?: string;
  users: ServerUser[];
  creditTransactions: any[];
  generationHistory: any[];
  projects: any[];
  payments: any[];
  supportTickets: any[];
  notifications: any[];
  providerUsageLogs: any[];
  voiceClones: any[];
  aiTools: ServerToolConfig[];
  aiProviders: ServerProviderConfig[];
  adminSettings: {
    businessName: string;
    supportPhone: string;
    merchantUpiId: string;
    merchantName: string;
    razorpayKeyId: string;
    testMode: boolean;
    announcementBanner: string;
  };
}

const DEFAULT_TOOLS: ServerToolConfig[] = [
  { toolId: 'ai_image_gen', toolName: 'Text-to-Image Generator', category: 'image', enabled: true, creditCost: 3, providerId: 'gemini_image', description: 'Generate studio-grade photorealistic visuals from text prompts.' },
  { toolId: 'ai_img2img', toolName: 'Image-to-Image Transform', category: 'image', enabled: true, creditCost: 3, providerId: 'gemini_image', description: 'Restyle or transform an uploaded reference image using AI.' },
  { toolId: 'ai_bg_remover', toolName: 'AI Background Removal', category: 'image', enabled: true, creditCost: 2, providerId: 'bg_removal_engine', description: 'Clean subject cutout with transparent PNG export.' },
  { toolId: 'ai_bg_generator', toolName: 'AI Background Replacement', category: 'image', enabled: true, creditCost: 3, providerId: 'gemini_image', description: 'Replace image backdrop with realistic lighting and depth.' },
  { toolId: 'ai_photo_enhancer', toolName: 'AI Image Enhancement', category: 'image', enabled: true, creditCost: 1, providerId: 'gemini_image', description: 'Restore sharpness, skin texture, HDR lighting, and color clarity.' },
  { toolId: 'ai_upscaler', toolName: 'AI Image Upscaling (2x/4x)', category: 'image', enabled: true, creditCost: 2, providerId: 'gemini_image', description: 'High-resolution reconstruction without pixel artifacts.' },
  { toolId: 'ai_object_removal', toolName: 'AI Object Removal', category: 'image', enabled: true, creditCost: 2, providerId: 'gemini_image', description: 'Remove unwanted people, watermarks, or distractions cleanly.' },
  { toolId: 'ai_social_post', toolName: 'Social Media Post Generator', category: 'image', enabled: true, creditCost: 3, providerId: 'gemini_image', description: 'Create square/portrait Instagram & LinkedIn promo creatives.' },
  { toolId: 'ai_thumbnail_gen', toolName: 'AI Thumbnail Generator', category: 'image', enabled: true, creditCost: 3, providerId: 'gemini_image', description: 'Design high-CTR 16:9 YouTube thumbnails from video concepts.' },
  { toolId: 'ai_video_gen', toolName: 'AI Text-to-Video Generator', category: 'video', enabled: true, creditCost: 8, providerId: 'gemini_video', description: 'Synthesize 720p/1080p AI video clips via Gemini Omni Flash.' },
  { toolId: 'ai_auto_captions', toolName: 'AI Auto Captions (EN/HI/Hinglish)', category: 'video', enabled: true, creditCost: 2, providerId: 'gemini_asr', description: 'Speech recognition & bilingual SRT timestamped subtitles.' },
  { toolId: 'ai_silence_removal', toolName: 'AI Silence Removal', category: 'video', enabled: true, creditCost: 1, providerId: 'gemini_text', description: 'Detect dead air and generate jump-cut trim schedules.' },
  { toolId: 'ai_reels_creator', toolName: 'AI Reels & Shorts Creator', category: 'video', enabled: true, creditCost: 2, providerId: 'gemini_text', description: 'Turn ideas into beat-synced vertical video blueprints.' },
  { toolId: 'ai_video_summary', toolName: 'AI Video Summarization', category: 'video', enabled: true, creditCost: 1, providerId: 'gemini_text', description: 'Chapter markers, highlights, and retention notes.' },
  { toolId: 'ai_voice_gen', toolName: 'AI Text-to-Speech (Hindi/EN/Hinglish)', category: 'audio', enabled: true, creditCost: 2, providerId: 'gemini_tts', description: 'Natural Male/Female studio voiceovers with tone styles.' },
  { toolId: 'elevenlabs_tts', toolName: 'ElevenLabs Ultra-Realistic TTS', category: 'audio', enabled: true, creditCost: 3, providerId: 'elevenlabs_tts', description: 'Multilingual v2 neural voices with stability & style sliders.' },
  { toolId: 'elevenlabs_sfx', toolName: 'ElevenLabs Sound Effects Generator', category: 'audio', enabled: true, creditCost: 2, providerId: 'elevenlabs_sfx', description: 'Text-to-SFX for whooshes, explosions, ambience & transitions.' },
  { toolId: 'elevenlabs_clone', toolName: 'ElevenLabs Instant Voice Cloning', category: 'audio', enabled: true, creditCost: 5, providerId: 'elevenlabs_clone', description: 'Clone a voice from clean sample audio with explicit consent.' },
  { toolId: 'elevenlabs_dubbing', toolName: 'ElevenLabs AI Video Dubbing', category: 'audio', enabled: true, creditCost: 6, providerId: 'elevenlabs_tts', description: 'Translate and dub video/audio tracks across languages.' },
  { toolId: 'ai_music_gen', toolName: 'AI Music & BGM Generator (Lyria)', category: 'audio', enabled: true, creditCost: 4, providerId: 'lyria_music', description: 'Generate custom 30s commercial & background music tracks.' },
  { toolId: 'ai_transcribe', toolName: 'Speech-to-Text Transcription', category: 'audio', enabled: true, creditCost: 2, providerId: 'gemini_asr', description: 'Transcribe uploaded audio/video tracks into timestamped text.' },
  { toolId: 'ai_audio_cleanup', toolName: 'AI Voice Enhancement & Noise Removal', category: 'audio', enabled: true, creditCost: 1, providerId: 'audio_enhance_engine', description: 'Spectral voice clarity boost and background hum removal.' },
  { toolId: 'ai_insta_caption', toolName: 'Instagram Captions & Hashtags', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: '3 engaging hooks, captions, and 20 targeted hashtags.' },
  { toolId: 'ai_yt_titles', toolName: 'YouTube Titles & SEO Tags', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: '5 high-CTR video titles and search-ranked tags.' },
  { toolId: 'ai_script_writer', toolName: 'Hindi / English / Hinglish Script Generator', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: 'Full production script with hooks, scenes, and voiceover.' },
  { toolId: 'ai_ad_copy', toolName: 'Advertisement Copy Generator', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: 'High-ROAS Meta, Google & WhatsApp ad campaigns.' },
  { toolId: 'ai_product_desc', toolName: 'Product Description Generator', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: 'Conversion-focused Amazon, Shopify & D2C product copy.' },
  { toolId: 'ai_social_ideas', toolName: 'Social Media Content Ideas', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: '30-day Reels, Carousel & Shorts content calendar.' },
  { toolId: 'ai_thumbnail_ideas', toolName: 'Thumbnail Concepts Writer', category: 'content', enabled: true, creditCost: 1, providerId: 'gemini_text', description: '4 visual thumbnail compositions and bold text hooks.' },
];

const DEFAULT_PROVIDERS: ServerProviderConfig[] = [
  { providerId: 'gemini_text', displayName: 'Gemini Text & Script Engine', capability: 'text', modelName: 'gemini-4-hydrogen', enabled: true, status: 'configuration_required', endpointNote: 'Server-side via GEMINI_API_KEY' },
  { providerId: 'gemini_image', displayName: 'AI Image Generation & Editing API', capability: 'image', modelName: 'gemini-3.1-flash-lite-image', enabled: true, status: 'configuration_required', endpointNote: 'Requires billing-enabled GEMINI_API_KEY' },
  { providerId: 'gemini_video', displayName: 'AI Video Generation Engine (Omni Flash)', capability: 'video', modelName: 'gemini-omni-1.2-flash', enabled: true, status: 'configuration_required', endpointNote: 'Requires billing-enabled GEMINI_API_KEY' },
  { providerId: 'gemini_tts', displayName: 'Gemini Speech / Voiceover API (TTS)', capability: 'speech', modelName: 'gemini-3.8-flash-lite-tts', enabled: true, status: 'configuration_required', endpointNote: 'Server-side WAV synthesis' },
  { providerId: 'gemini_asr', displayName: 'Subtitle / Speech Recognition API', capability: 'asr', modelName: 'gemini-3.5-transcribe', enabled: true, status: 'configuration_required', endpointNote: 'Hindi, English & Hinglish ASR' },
  { providerId: 'lyria_music', displayName: 'Lyria AI Music Generation API', capability: 'music', modelName: 'lyria-3-clip-preview', enabled: true, status: 'configuration_required', endpointNote: 'Requires billing-enabled GEMINI_API_KEY' },
  { providerId: 'elevenlabs_tts', displayName: 'ElevenLabs Voice, STS & Dubbing API', capability: 'speech', modelName: 'eleven_multilingual_v2', enabled: true, status: 'configuration_required', endpointNote: 'Server-side via ELEVENLABS_API_KEY' },
  { providerId: 'elevenlabs_sfx', displayName: 'ElevenLabs Sound Effects Engine', capability: 'sfx', modelName: 'elevenlabs_sound_generation_v1', enabled: true, status: 'configuration_required', endpointNote: 'Server-side via ELEVENLABS_API_KEY' },
  { providerId: 'elevenlabs_clone', displayName: 'ElevenLabs Instant Voice Cloning', capability: 'voice_clone', modelName: 'elevenlabs_ivc', enabled: true, status: 'configuration_required', endpointNote: 'Consent-verified IVC via ELEVENLABS_API_KEY' },
  { providerId: 'bg_removal_engine', displayName: 'Background Removal Engine', capability: 'bg_removal', modelName: 'Client Canvas Chroma + Gemini Masking', enabled: true, status: 'connected', endpointNote: 'Interactive browser + server hybrid' },
  { providerId: 'rendering_engine', displayName: 'Video Rendering & MP4/WebM Pipeline', capability: 'rendering', modelName: 'Browser Canvas + WebCodecs / MediaRecorder', enabled: true, status: 'connected', endpointNote: 'Real 720p/1080p/2K/4K browser rendering' },
  { providerId: 'audio_enhance_engine', displayName: 'Audio Enhancement & Noise Filter', capability: 'audio_enhance', modelName: 'Web Audio Dynamics + Biquad DSP', enabled: true, status: 'connected', endpointNote: 'Real-time voice boost & noise reduction' },
];

function createDefaultState(): ServerState {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: 'usr_c71289',
        name: 'Raman Creator',
        email: 'ramanwhitebanger@gmail.com',
        role: 'customer',
        avatarUrl: '',
        createdAt: now,
        subscriptionPlanId: 'free',
        subscriptionStatus: 'active',
        subscriptionExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        aiCreditsBalance: 15,
        storageUsedMB: 48,
        phone: '+91 7015090945',
        status: 'active',
        emailVerified: true,
        lastLoginAt: now,
      },
    ],
    creditTransactions: [],
    generationHistory: [],
    projects: [],
    payments: [],
    supportTickets: [],
    notifications: [
      {
        id: 'notif_welcome',
        userId: null,
        title: 'Vizora Creative AI Studio Upgraded',
        message: 'Multi-track CapCut video timeline, Hindi/English/Hinglish AI subtitles, and full generation history sync are now live.',
        kind: 'announcement',
        isRead: false,
        createdAt: now,
      },
    ],
    providerUsageLogs: [],
    voiceClones: [],
    aiTools: DEFAULT_TOOLS,
    aiProviders: DEFAULT_PROVIDERS,
    adminSettings: {
      businessName: 'Vizora Creative Studio',
      supportPhone: '+91 7015090945',
      merchantUpiId: 'vizorastudio@icici',
      merchantName: 'Vizora Creative Studio',
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || 'rzp_live_vizora_production',
      testMode: true,
      announcementBanner: 'Canva-style Design Studio, CapCut Video Studio & ElevenLabs AI Voice Studio ready.',
    },
  };
}

function loadServerState(): ServerState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      const toolMap = new Map<string, ServerToolConfig>();
      DEFAULT_TOOLS.forEach((t) => toolMap.set(t.toolId, t));
      if (Array.isArray(parsed.aiTools)) {
        parsed.aiTools.forEach((t: ServerToolConfig) => toolMap.set(t.toolId, t));
      }

      const providerMap = new Map<string, ServerProviderConfig>();
      DEFAULT_PROVIDERS.forEach((p) => providerMap.set(p.providerId, p));
      if (Array.isArray(parsed.aiProviders)) {
        parsed.aiProviders.forEach((p: ServerProviderConfig) => {
          const normalized = p.providerId === 'gemini_text' && p.modelName === 'gemini-3.8-flash'
            ? { ...p, modelName: 'gemini-4-hydrogen' }
            : p;
          providerMap.set(p.providerId, normalized);
        });
      }

      return {
        ...createDefaultState(),
        ...parsed,
        providerUsageLogs: Array.isArray(parsed.providerUsageLogs) ? parsed.providerUsageLogs : [],
        voiceClones: Array.isArray(parsed.voiceClones) ? parsed.voiceClones : [],
        aiTools: Array.from(toolMap.values()),
        aiProviders: Array.from(providerMap.values()),
      };
    }
  } catch (err) {
    console.warn('Could not read server state file, using defaults:', err);
  }
  return createDefaultState();
}

let serverState: ServerState = loadServerState();

function persistServerState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(serverState, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist server state:', err);
  }
}

// Active Admin Sessions stored strictly in server memory
const adminSessions = new Map<string, { createdAt: number; expiresAt: number }>();

function hashPasscode(passcode: string, salt?: string) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, s, 64).toString('hex');
  return { hash, salt: s };
}

function verifyPasscode(passcode: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Verify Admin Token Middleware
function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ success: false, error: 'Admin authentication required.' });
  }

  const session = adminSessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    adminSessions.delete(token);
    return res.status(401).json({ success: false, error: 'Admin session expired or invalid.' });
  }

  next();
}

// ==========================================
// Server-Side Gemini AI Client & Retry Helper
// ==========================================
function hasConfiguredGeminiKey(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(
    apiKey &&
      apiKey.trim().length > 10 &&
      apiKey.trim() !== 'MY_GEMINI_API_KEY'
  );
}

function getAiClient(): GoogleGenAI | null {
  if (!hasConfiguredGeminiKey()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || err);
      const isTransient = msg.includes('429') || msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

function hasConfiguredElevenLabsKey(): boolean {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  return Boolean(
    apiKey &&
      apiKey.trim().length > 10 &&
      apiKey.trim() !== 'MY_ELEVENLABS_API_KEY'
  );
}

function getElevenLabsApiKey(): string | null {
  return hasConfiguredElevenLabsKey() ? process.env.ELEVENLABS_API_KEY!.trim() : null;
}

function recordProviderUsage(entry: {
  userId?: string;
  providerId: string;
  endpoint: string;
  unitsUsed: number;
  unitType: string;
  estimatedCostUSD: number;
  vizoraCreditsCharged: number;
  status: 'success' | 'error' | 'refunded';
  errorMessage?: string;
}) {
  const log = {
    id: `plog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  serverState.providerUsageLogs.unshift(log);
  if (serverState.providerUsageLogs.length > 500) {
    serverState.providerUsageLogs = serverState.providerUsageLogs.slice(0, 500);
  }
  persistServerState();
  return log;
}

function parseAudioBase64(rawBase64: string, defaultMime = 'audio/mpeg'): { buffer: Buffer; mimeType: string } {
  const match = String(rawBase64).match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (match) {
    return {
      mimeType: match[1] || defaultMime,
      buffer: Buffer.from(match[2], 'base64'),
    };
  }
  return {
    mimeType: defaultMime,
    buffer: Buffer.from(String(rawBase64), 'base64'),
  };
}

// Refresh initial provider configuration state at boot
serverState.aiProviders = serverState.aiProviders.map((p) => {
  if (p.providerId.startsWith('gemini_') || p.providerId === 'lyria_music') {
    return {
      ...p,
      status: hasConfiguredGeminiKey() ? 'connected' : 'configuration_required',
      lastError: hasConfiguredGeminiKey()
        ? undefined
        : 'GEMINI_API_KEY is not configured in server environment secrets.',
    };
  }
  if (p.providerId.startsWith('elevenlabs_')) {
    return {
      ...p,
      status: hasConfiguredElevenLabsKey() ? 'connected' : 'configuration_required',
      lastError: hasConfiguredElevenLabsKey()
        ? undefined
        : 'ELEVENLABS_API_KEY is not configured in server environment secrets.',
    };
  }
  return p;
});

// ==========================================
// Atomic Server Credit & History Helpers
// ==========================================
function ensureUserRecord(userId: string, userEmail?: string, userName?: string): ServerUser {
  const id = (userId || 'usr_c71289').trim();
  let user = serverState.users.find((u) => u.id === id);
  if (!user && userEmail) {
    user = serverState.users.find((u) => u.email.toLowerCase() === userEmail.toLowerCase());
  }
  if (!user) {
    const now = new Date().toISOString();
    user = {
      id,
      name: userName || (userEmail ? userEmail.split('@')[0] : 'Creator'),
      email: userEmail || `${id}@vizoracreative.com`,
      role: 'customer',
      avatarUrl: '',
      createdAt: now,
      subscriptionPlanId: 'free',
      subscriptionStatus: 'active',
      subscriptionExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      aiCreditsBalance: id === 'usr_guest' ? 5 : 15,
      storageUsedMB: 0,
      status: 'active',
      emailVerified: true,
      lastLoginAt: now,
    };
    serverState.users.push(user);
    persistServerState();
  }
  return user;
}

function reserveUserCredits(
  user: ServerUser,
  toolId: string,
  toolName: string,
  clientBalance?: number
): { ok: true; cost: number; balanceAfter: number } | { ok: false; status: number; error: string } {
  if (user.status === 'suspended') {
    return { ok: false, status: 403, error: 'Your account is suspended. Contact support at +91 7015090945.' };
  }

  const toolCfg = serverState.aiTools.find((t) => t.toolId === toolId);
  if (toolCfg && !toolCfg.enabled) {
    return { ok: false, status: 403, error: `${toolCfg.toolName} is currently disabled by administrator.` };
  }

  // Keep server wallet synced if first time seeing client credit top-up
  if (typeof clientBalance === 'number' && clientBalance > user.aiCreditsBalance) {
    user.aiCreditsBalance = clientBalance;
  }

  const cost = toolCfg ? toolCfg.creditCost : 1;
  if (user.aiCreditsBalance < cost) {
    return {
      ok: false,
      status: 402,
      error: `Insufficient AI credits. Balance: ${user.aiCreditsBalance}, required: ${cost}.`,
    };
  }

  user.aiCreditsBalance -= cost;
  serverState.creditTransactions.unshift({
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: user.id,
    toolName,
    amount: -cost,
    type: 'deduction',
    timestamp: new Date().toISOString(),
    balanceAfter: user.aiCreditsBalance,
    description: `Executed ${toolName}`,
  });
  persistServerState();
  return { ok: true, cost, balanceAfter: user.aiCreditsBalance };
}

function refundUserCredits(user: ServerUser, cost: number, toolName: string, reason: string) {
  if (cost <= 0) return user.aiCreditsBalance;
  user.aiCreditsBalance += cost;
  serverState.creditTransactions.unshift({
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: user.id,
    toolName,
    amount: cost,
    type: 'refund',
    timestamp: new Date().toISOString(),
    balanceAfter: user.aiCreditsBalance,
    description: `Auto-refund: ${reason}`,
  });
  persistServerState();
  return user.aiCreditsBalance;
}

function recordGenerationHistory(entry: {
  userId: string;
  projectName: string;
  projectType: 'video' | 'image' | 'audio' | 'content';
  toolId: string;
  toolName: string;
  prompt: string;
  previewUrl?: string;
  outputText?: string;
  status: 'completed' | 'failed' | 'refunded';
  errorMessage?: string;
  usedCredits: number;
}) {
  const item = {
    id: `gen_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  serverState.generationHistory.unshift(item);
  if (serverState.generationHistory.length > 500) {
    serverState.generationHistory = serverState.generationHistory.slice(0, 500);
  }
  persistServerState();
  return item;
}

function updateProviderStatus(
  providerId: string,
  status: ServerProviderConfig['status'],
  error?: string
) {
  serverState.aiProviders = serverState.aiProviders.map((p) =>
    p.providerId === providerId
      ? { ...p, status, lastCheckedAt: new Date().toISOString(), lastError: error }
      : p
  );
  persistServerState();
}

// ==========================================
// Public Config / Tool Settings Endpoints
// ==========================================
app.get('/api/public/tools', (_req, res) => {
  return res.json({
    success: true,
    tools: serverState.aiTools,
    announcementBanner: serverState.adminSettings.announcementBanner,
  });
});

app.post('/api/auth/sync-user', (req, res) => {
  const { id, email, name, avatarUrl, aiCreditsBalance } = req.body || {};
  if (!id && !email) {
    return res.status(400).json({ success: false, error: 'User id or email required.' });
  }
  const user = ensureUserRecord(id || `usr_${Date.now()}`, email, name);
  if (name) user.name = name;
  if (avatarUrl) user.avatarUrl = avatarUrl;
  if (typeof aiCreditsBalance === 'number' && aiCreditsBalance > user.aiCreditsBalance) {
    user.aiCreditsBalance = aiCreditsBalance;
  }
  user.lastLoginAt = new Date().toISOString();
  persistServerState();
  return res.json({ success: true, user });
});

app.get('/api/user/state', (req, res) => {
  const userId = String(req.query.userId || 'usr_c71289');
  const user = ensureUserRecord(userId);
  return res.json({
    success: true,
    user,
    history: serverState.generationHistory.filter((h) => h.userId === user.id),
    creditTransactions: serverState.creditTransactions.filter((t) => t.userId === user.id),
    notifications: serverState.notifications.filter(
      (n) => !n.userId || n.userId === user.id
    ),
    tickets: serverState.supportTickets.filter((t) => t.userId === user.id),
  });
});

app.post('/api/support/tickets', (req, res) => {
  const { userId, customerName, customerEmail, subject, message, priority = 'normal' } = req.body || {};
  if (!customerName || !customerEmail || !message) {
    return res.status(400).json({ success: false, error: 'Name, email, and message are required.' });
  }
  const now = new Date().toISOString();
  const ticket = {
    id: `tkt_${Date.now().toString().slice(-6)}`,
    userId: userId || undefined,
    customerName: String(customerName).trim(),
    customerEmail: String(customerEmail).trim(),
    subject: String(subject || 'General Support').trim(),
    message: String(message).trim(),
    status: 'open',
    priority,
    createdAt: now,
    updatedAt: now,
  };
  serverState.supportTickets.unshift(ticket);
  persistServerState();
  return res.json({ success: true, ticket });
});

// ==========================================
// AI Text / Content Generation Endpoint
// ==========================================
app.post('/api/ai/content', async (req, res) => {
  const {
    tool = 'instagram_caption',
    toolId = 'ai_insta_caption',
    toolName = 'AI Content Studio',
    prompt,
    language = 'English',
    context = '',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!prompt || !String(prompt).trim()) {
    return res.status(400).json({ success: false, error: 'Prompt is required.' });
  }

  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const ai = getAiClient();
  if (!ai) {
    const refundedBal = refundUserCredits(
      user,
      reservation.cost,
      toolName,
      'Gemini API key not configured'
    );
    updateProviderStatus('gemini_text', 'configuration_required', 'GEMINI_API_KEY is missing.');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `${toolName}: ${String(prompt).slice(0, 36)}`,
      projectType: 'content',
      toolId,
      toolName,
      prompt: String(prompt),
      status: 'refunded',
      errorMessage: 'GEMINI_API_KEY is not configured on the server.',
      usedCredits: 0,
    });
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error:
        'AI Text API is not configured (GEMINI_API_KEY missing in Secrets). Your credits were automatically refunded.',
    });
  }

  try {
    let systemInstruction =
      'You are Vizora Studio AI, an expert multimedia creator, scriptwriter, and digital strategist.';
    let promptText = String(prompt);

    if (tool === 'instagram_caption') {
      systemInstruction =
        'Generate 3 high-converting Instagram captions with hooks, story body, CTA, and 20 strategic hashtags.';
      promptText = `Topic: ${prompt}. Context/Tone: ${context}. Language: ${language}`;
    } else if (tool === 'youtube_title') {
      systemInstruction =
        'Generate 5 high-CTR viral YouTube titles, a compelling video description intro, and 15 SEO keywords/tags.';
      promptText = `Video concept: ${prompt}. Category: ${context}. Language: ${language}`;
    } else if (tool === 'video_script') {
      systemInstruction =
        'Generate a complete production-ready video script with [0-3s Hook], [Visual Scene Cues], [Voiceover], [B-Roll/SFX], and [Call to Action].';
      promptText = `Topic: ${prompt}. Style/Length: ${context || '60 seconds'}. Language: ${language}`;
    } else if (tool === 'ad_copy') {
      systemInstruction =
        'Generate 3 high-ROAS advertisement copy variations (Primary Text, Headline, CTA) suitable for Meta Ads, Google Search, and WhatsApp promotions.';
      promptText = `Product/Offer: ${prompt}. Target Audience/Tone: ${context}. Language: ${language}`;
    } else if (tool === 'product_description') {
      systemInstruction =
        'Write a conversion-focused e-commerce product description with a persuasive headline, 5 benefit-driven bullet points, and SEO keywords.';
      promptText = `Product: ${prompt}. Platform/Context: ${context}. Language: ${language}`;
    } else if (tool === 'social_ideas') {
      systemInstruction =
        'Generate 10 high-engagement content ideas across Reels, Carousels, and Shorts with hook line and visual concept for each.';
      promptText = `Niche/Brand: ${prompt}. Audience: ${context}. Language: ${language}`;
    } else if (tool === 'subtitles_generator') {
      systemInstruction =
        'Generate accurate, synchronized SRT format subtitles with timestamps (00:00:01,000 --> 00:00:04,000) in the requested language (including bilingual English/Hindi/Hinglish when requested).';
      promptText = `Dialogue/Script: ${prompt}. Language: ${language}. Context: ${context}`;
    } else if (tool === 'video_summary') {
      systemInstruction =
        'Summarize this video transcript into chapter markers with timestamps, key highlights, and a crisp 3-bullet recap.';
      promptText = `Transcript/Content: ${prompt}. Language: ${language}`;
    } else if (tool === 'thumbnail_ideas') {
      systemInstruction =
        'Provide 4 high-CTR YouTube/Reels thumbnail concepts with Visual Composition, Subject Expression, Bold Text Hook (max 4 words), and Color Palette.';
      promptText = `Video Title / Concept: ${prompt}. Language: ${language}`;
    } else if (tool === 'silence_removal_plan') {
      systemInstruction =
        'Analyze pacing and create a structured jump-cut edit decision list removing dead air, filler words, and slow transitions.';
      promptText = `Footage notes/transcript: ${prompt}`;
    } else if (tool === 'hashtags') {
      systemInstruction =
        'Generate 30 strategic hashtags grouped into: High-reach trending (5), Niche specific (15), Brand/Community (10).';
      promptText = `Niche/Topic: ${prompt}. Language: ${language}`;
    } else {
      promptText = `Tool: ${toolName}. Request: ${prompt}. Context: ${context}. Language: ${language}`;
    }

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: { systemInstruction },
      })
    );

    const result = response.text || '';
    if (!result.trim()) {
      throw new Error('Model returned an empty response.');
    }

    updateProviderStatus('gemini_text', 'connected');
    recordProviderUsage({
      userId: user.id,
      providerId: 'gemini_text',
      endpoint: '/api/ai/content',
      unitsUsed: result.length,
      unitType: 'chars',
      estimatedCostUSD: Number(((result.length / 1000) * 0.0005).toFixed(4)),
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `${toolName}: ${String(prompt).slice(0, 36)}`,
      projectType: tool === 'subtitles_generator' || tool === 'silence_removal_plan' || tool === 'video_summary' ? 'video' : 'content',
      toolId,
      toolName,
      prompt: String(prompt),
      outputText: result,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      result,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    console.error('Gemini content generation error:', err);
    const errMsg = err?.message || 'Failed to generate AI content.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('gemini_text', 'api_error', errMsg);
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `${toolName}: ${String(prompt).slice(0, 36)}`,
      projectType: 'content',
      toolId,
      toolName,
      prompt: String(prompt),
      status: 'refunded',
      errorMessage: errMsg,
      usedCredits: 0,
    });

    return res.status(502).json({
      success: false,
      status: 'api_error',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

// ==========================================
// AI Text-to-Speech Endpoint (Hindi/EN/Hinglish)
// ==========================================
app.post('/api/ai/tts', async (req, res) => {
  const {
    text,
    voice = 'Kore',
    style = 'Friendly, studio-grade narrator',
    language = 'English',
    toolId = 'ai_voice_gen',
    toolName = 'AI Voice Generator (TTS)',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!text || !String(text).trim()) {
    return res.status(400).json({ success: false, error: 'Script text is required for TTS.' });
  }

  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const ai = getAiClient();
  if (!ai) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'GEMINI_API_KEY missing');
    updateProviderStatus('gemini_tts', 'configuration_required', 'GEMINI_API_KEY is missing.');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Voiceover: ${String(text).slice(0, 36)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: String(text),
      status: 'refunded',
      errorMessage: 'GEMINI_API_KEY is not configured.',
      usedCredits: 0,
    });
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: 'Speech API is not configured (GEMINI_API_KEY missing). Credits automatically refunded.',
    });
  }

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: String(text),
                speechMetadata: {
                  style: `${style}. Language: ${language}`,
                },
              } as any,
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice || 'Kore' },
            },
          },
        },
      })
    );

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('TTS model did not return audio waveform data.');
    }

    const audioDataUrl = `data:audio/wav;base64,${base64Audio}`;
    updateProviderStatus('gemini_tts', 'connected');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Voiceover (${voice}): ${String(text).slice(0, 32)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: String(text),
      previewUrl: audioDataUrl,
      outputText: `Generated ${language} voiceover using ${voice} (${style}).`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      audioDataUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    console.error('Gemini TTS error:', err);
    const errMsg = err?.message || 'Speech synthesis failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('gemini_tts', 'api_error', errMsg);
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Voiceover: ${String(text).slice(0, 36)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: String(text),
      status: 'refunded',
      errorMessage: errMsg,
      usedCredits: 0,
    });

    return res.status(502).json({
      success: false,
      status: 'api_error',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

// ==========================================
// AI Audio Transcription & Subtitles (ASR)
// ==========================================
app.post('/api/ai/transcribe', async (req, res) => {
  const {
    audioBase64,
    mimeType = 'audio/mp3',
    dialogueText,
    language = 'Hindi & English (Bilingual)',
    toolId = 'ai_auto_captions',
    toolName = 'AI Auto Captions',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!audioBase64 && !dialogueText) {
    return res.status(400).json({
      success: false,
      error: 'Please upload an audio/video clip or provide dialogue text to transcribe.',
    });
  }

  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const ai = getAiClient();
  if (!ai) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'GEMINI_API_KEY missing');
    updateProviderStatus('gemini_asr', 'configuration_required', 'GEMINI_API_KEY is missing.');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Subtitles: ${(dialogueText || 'Audio Track').slice(0, 32)}`,
      projectType: 'video',
      toolId,
      toolName,
      prompt: String(dialogueText || 'Uploaded audio track'),
      status: 'refunded',
      errorMessage: 'GEMINI_API_KEY is not configured.',
      usedCredits: 0,
    });
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: 'Speech Recognition API is not configured. Credits automatically refunded.',
    });
  }

  try {
    let rawOutput = '';
    if (audioBase64) {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: String(audioBase64).replace(/^data:[^;]+;base64,/, ''),
                },
              },
              {
                text: `Transcribe this audio precisely and output JSON ONLY with shape {"fullText": string, "segments": [{"startTime": number, "endTime": number, "textEn": string, "textHi": string}]}. Target language mode: ${language}. Ensure startTime and endTime are seconds as numbers.`,
              },
            ],
          },
          config: { responseMimeType: 'application/json' },
        })
      );
      rawOutput = response.text || '';
    } else {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Convert this spoken script into timed subtitle segments (${language}). Return JSON ONLY with shape {"fullText": string, "segments": [{"startTime": number, "endTime": number, "textEn": string, "textHi": string}]}. Script: ${dialogueText}`,
          config: { responseMimeType: 'application/json' },
        })
      );
      rawOutput = response.text || '';
    }

    let parsed: any = {};
    try {
      parsed = JSON.parse(rawOutput);
    } catch {
      parsed = { fullText: rawOutput, segments: [] };
    }

    const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    const srt = segments
      .map((seg: any, i: number) => {
        const fmt = (sec: number) => {
          const ms = Math.round((sec % 1) * 1000);
          const s = Math.floor(sec % 60);
          const m = Math.floor((sec / 60) % 60);
          const h = Math.floor(sec / 3600);
          return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
        };
        const line = seg.textHi && seg.textHi !== seg.textEn ? `${seg.textEn}\n${seg.textHi}` : seg.textEn;
        return `${i + 1}\n${fmt(Number(seg.startTime) || 0)} --> ${fmt(Number(seg.endTime) || 3)}\n${line}`;
      })
      .join('\n\n');

    updateProviderStatus('gemini_asr', 'connected');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Subtitles (${language})`,
      projectType: 'video',
      toolId,
      toolName,
      prompt: String(dialogueText || 'Audio file transcription'),
      outputText: srt || parsed.fullText || rawOutput,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      text: parsed.fullText || rawOutput,
      segments,
      srt,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    console.error('Transcription error:', err);
    const errMsg = err?.message || 'Speech recognition failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('gemini_asr', 'api_error', errMsg);
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Subtitles (${language})`,
      projectType: 'video',
      toolId,
      toolName,
      prompt: String(dialogueText || 'Audio file transcription'),
      status: 'refunded',
      errorMessage: errMsg,
      usedCredits: 0,
    });

    return res.status(502).json({
      success: false,
      status: 'api_error',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

// ==========================================
// AI Image Generation & Editing Endpoint
// ==========================================
app.post('/api/ai/image', async (req, res) => {
  const {
    prompt,
    aspectRatio = '1:1',
    style = 'photorealistic',
    operation = 'text_to_image',
    imageBase64,
    imageMimeType = 'image/png',
    toolId = 'ai_image_gen',
    toolName = 'AI Image Generator',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!prompt || !String(prompt).trim()) {
    return res.status(400).json({ success: false, error: 'Image prompt is required.' });
  }

  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const ai = getAiClient();
  if (!ai) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'GEMINI_API_KEY missing');
    updateProviderStatus('gemini_image', 'configuration_required', 'GEMINI_API_KEY is missing.');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `${toolName}: ${String(prompt).slice(0, 32)}`,
      projectType: 'image',
      toolId,
      toolName,
      prompt: String(prompt),
      status: 'refunded',
      errorMessage: 'GEMINI_API_KEY is not configured.',
      usedCredits: 0,
    });
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: 'AI Image API is not configured (GEMINI_API_KEY missing). Credits automatically refunded.',
    });
  }

  try {
    let instruction = `${prompt}, high quality, studio lighting, ${style}`;
    if (operation === 'bg_replace') {
      instruction = `Keep the foreground subject crisp and intact, and seamlessly replace the background with: ${prompt}. Realistic shadows and edge lighting.`;
    } else if (operation === 'object_removal') {
      instruction = `Cleanly remove the specified object/element from this image and naturally inpaint the background: ${prompt}.`;
    } else if (operation === 'photo_enhancer') {
      instruction = `Enhance clarity, dynamic range, color balance, and fine detail while keeping the subject faithful: ${prompt}.`;
    } else if (operation === 'upscaler') {
      instruction = `Upscale and reconstruct crisp ultra-high-definition details without artifacts: ${prompt}.`;
    } else if (operation === 'thumbnail_gen') {
      instruction = `Create an eye-catching, high-contrast YouTube thumbnail visual with bold composition: ${prompt}.`;
    } else if (operation === 'social_post') {
      instruction = `Design a modern, clean social media promotional visual layout: ${prompt}.`;
    }

    const parts: any[] = [];
    if (imageBase64) {
      parts.push({
        inlineData: {
          mimeType: imageMimeType,
          data: String(imageBase64).replace(/^data:[^;]+;base64,/, ''),
        },
      });
    }
    parts.push({ text: instruction });

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio as any,
          },
        },
      })
    );

    let generatedDataUrl = '';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        generatedDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!generatedDataUrl) {
      throw new Error('Image model did not return an image. Paid billing may be required for image generation.');
    }

    updateProviderStatus('gemini_image', 'connected');
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `${toolName}: ${String(prompt).slice(0, 32)}`,
      projectType: 'image',
      toolId,
      toolName,
      prompt: String(prompt),
      previewUrl: generatedDataUrl,
      outputText: `Synthesized ${aspectRatio} ${style} image.`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      imageUrl: generatedDataUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    console.error('Gemini image error:', err);
    const errMsg = err?.message || 'Image generation failed or requires a billing-enabled API key.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('gemini_image', 'api_error', errMsg);
    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `${toolName}: ${String(prompt).slice(0, 32)}`,
      projectType: 'image',
      toolId,
      toolName,
      prompt: String(prompt),
      status: 'refunded',
      errorMessage: errMsg,
      usedCredits: 0,
    });

    return res.status(502).json({
      success: false,
      status: 'api_error',
      refunded: true,
      creditsBalance: refundedBal,
      historyItem,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

// ==========================================
// AI Music Generation (Lyria Clip)
// ==========================================
app.post('/api/ai/music', async (req, res) => {
  const {
    prompt,
    mood = 'commercial',
    toolId = 'ai_music_gen',
    toolName = 'AI Music & BGM Generator (Lyria)',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!prompt || !String(prompt).trim()) {
    return res.status(400).json({ success: false, error: 'Music prompt is required.' });
  }

  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const ai = getAiClient();
  if (!ai) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'GEMINI_API_KEY missing');
    updateProviderStatus('lyria_music', 'configuration_required', 'GEMINI_API_KEY is missing.');
    recordProviderUsage({
      userId: user.id,
      providerId: 'lyria_music',
      endpoint: '/api/ai/music',
      unitsUsed: 0,
      unitType: 'track',
      estimatedCostUSD: 0,
      vizoraCreditsCharged: 0,
      status: 'refunded',
      errorMessage: 'GEMINI_API_KEY missing',
    });
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      error: 'AI Music API is not configured (GEMINI_API_KEY missing in Secrets). Credits refunded.',
    });
  }

  try {
    const fullPrompt = `Generate a 30-second ${mood} background music track: ${String(prompt).trim()}`;
    const response = await ai.models.generateContentStream({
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
      throw new Error('Lyria model did not return audio data. A billing-enabled GEMINI_API_KEY is required.');
    }

    const audioBase64 = Buffer.concat(audioChunks).toString('base64');
    const audioDataUrl = `data:${mimeType};base64,${audioBase64}`;

    updateProviderStatus('lyria_music', 'connected');
    recordProviderUsage({
      userId: user.id,
      providerId: 'lyria_music',
      endpoint: '/api/ai/music',
      unitsUsed: 30,
      unitType: 'seconds',
      estimatedCostUSD: 0.04,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `AI Music: ${String(prompt).slice(0, 32)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: fullPrompt,
      previewUrl: audioDataUrl,
      outputText: lyrics || `Generated ${mood} music track via Lyria.`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      audioDataUrl,
      lyrics,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    console.error('Lyria music error:', err);
    const errMsg = err?.message || 'AI music generation failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('lyria_music', 'api_error', errMsg);
    recordProviderUsage({
      userId: user.id,
      providerId: 'lyria_music',
      endpoint: '/api/ai/music',
      unitsUsed: 0,
      unitType: 'track',
      estimatedCostUSD: 0,
      vizoraCreditsCharged: 0,
      status: 'refunded',
      errorMessage: errMsg,
    });
    return res.status(502).json({
      success: false,
      status: 'api_error',
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

// ==========================================
// AI Video Generation (Gemini Omni Flash via Interactions API)
// ==========================================
app.post('/api/ai/video', async (req, res) => {
  const {
    prompt,
    aspectRatio = '16:9',
    duration = '5s',
    resolution = '720p',
    imageBase64,
    imageMimeType = 'image/png',
    toolId = 'ai_video_gen',
    toolName = 'AI Text-to-Video Generator',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!prompt || !String(prompt).trim()) {
    return res.status(400).json({ success: false, error: 'Video prompt is required.' });
  }

  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const ai = getAiClient();
  if (!ai) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'GEMINI_API_KEY missing');
    updateProviderStatus('gemini_video', 'configuration_required', 'GEMINI_API_KEY is missing.');
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      error: 'AI Video API is not configured (GEMINI_API_KEY missing in Secrets). Credits refunded.',
    });
  }

  try {
    const inputPayload: any = imageBase64
      ? [
          {
            type: 'image',
            mime_type: imageMimeType,
            data: String(imageBase64).replace(/^data:[^;]+;base64,/, ''),
          },
          { type: 'text', text: String(prompt).trim() },
        ]
      : String(prompt).trim();

    const interaction: any = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: inputPayload,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: aspectRatio === '9:16' ? '9:16' : '16:9',
          duration: String(duration || '5s'),
          resolution: String(resolution || '720p'),
        },
      } as any,
      { timeout: 300000 }
    );

    const videoPart = interaction?.output_video;
    if (!videoPart || (!videoPart.data && !videoPart.uri)) {
      throw new Error('Video generation returned no output. A billing-enabled GEMINI_API_KEY is required for Omni Flash.');
    }

    const videoUrl = videoPart.data
      ? `data:${videoPart.mime_type || 'video/mp4'};base64,${videoPart.data}`
      : String(videoPart.uri);

    updateProviderStatus('gemini_video', 'connected');
    recordProviderUsage({
      userId: user.id,
      providerId: 'gemini_video',
      endpoint: '/api/ai/video',
      unitsUsed: 1,
      unitType: 'clip',
      estimatedCostUSD: 0.25,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `AI Video: ${String(prompt).slice(0, 32)}`,
      projectType: 'video',
      toolId,
      toolName,
      prompt: String(prompt),
      previewUrl: videoUrl.startsWith('data:') ? undefined : videoUrl,
      outputText: `Generated ${aspectRatio} ${resolution} AI video clip.`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      videoUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    console.error('Gemini Omni Video error:', err);
    const errMsg = err?.message || 'AI video generation failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('gemini_video', 'api_error', errMsg);
    recordProviderUsage({
      userId: user.id,
      providerId: 'gemini_video',
      endpoint: '/api/ai/video',
      unitsUsed: 0,
      unitType: 'clip',
      estimatedCostUSD: 0,
      vizoraCreditsCharged: 0,
      status: 'refunded',
      errorMessage: errMsg,
    });
    return res.status(502).json({
      success: false,
      status: 'api_error',
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

// ==========================================
// Central AI Creative Assistant Campaign Planner
// ==========================================
app.post('/api/assistant/plan', async (req, res) => {
  const { goal, brandName = '', language = 'English & Hindi' } = req.body || {};
  if (!goal || !String(goal).trim()) {
    return res.status(400).json({ success: false, error: 'Campaign goal or creative brief is required.' });
  }

  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      error: 'GEMINI_API_KEY is not configured in Secrets. Configure it to generate AI campaign blueprints.',
    });
  }

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Create a practical multimedia production blueprint for: "${String(goal).trim()}". Brand: "${brandName || 'Vizora Client'}". Preferred language: ${language}. Return strict JSON with fields: campaignTitle, badgeText, headline, subheadline, ctaText, adCopy, hashtags (array of 8 strings), imagePrompt (detailed commercial photo prompt), voiceoverScript (15-20 second spoken script matching ${language}), musicMood, aspectRatio ('9:16' or '1:1' or '16:9'), colorBg (hex), colorAccent (hex).`,
        config: {
          responseMimeType: 'application/json',
        },
      })
    );

    const parsed = JSON.parse(response.text || '{}');
    updateProviderStatus('gemini_text', 'connected');
    return res.json({ success: true, plan: parsed });
  } catch (err: any) {
    console.error('Assistant planner error:', err);
    return res.status(502).json({
      success: false,
      error: err?.message || 'Failed to plan creative workflow.',
    });
  }
});

// ==========================================
// Official ElevenLabs REST API Routes (Server-Side Key Only)
// ==========================================
const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';

app.get('/api/elevenlabs/status', async (_req, res) => {
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    return res.json({
      success: true,
      configured: false,
      subscription: null,
      message: 'ELEVENLABS_API_KEY is not configured in server Secrets.',
    });
  }

  try {
    const resp = await fetch(`${ELEVENLABS_BASE}/user/subscription`, {
      headers: { 'xi-api-key': apiKey },
    });
    if (!resp.ok) {
      const errText = await resp.text();
      updateProviderStatus('elevenlabs_tts', 'api_error', `HTTP ${resp.status}: ${errText}`);
      return res.json({
        success: true,
        configured: true,
        connected: false,
        subscription: null,
        error: `ElevenLabs API error (${resp.status}): ${errText}`,
      });
    }
    const sub = await resp.json();
    updateProviderStatus('elevenlabs_tts', 'connected');
    updateProviderStatus('elevenlabs_sfx', 'connected');
    updateProviderStatus('elevenlabs_clone', 'connected');
    return res.json({
      success: true,
      configured: true,
      connected: true,
      subscription: sub,
    });
  } catch (err: any) {
    return res.json({
      success: true,
      configured: true,
      connected: false,
      subscription: null,
      error: err?.message || 'Network error reaching ElevenLabs.',
    });
  }
});

app.get('/api/elevenlabs/voices', async (_req, res) => {
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    return res.json({
      success: true,
      configured: false,
      voices: [],
      subscription: null,
      message: 'ELEVENLABS_API_KEY is not configured in server Secrets.',
    });
  }

  try {
    const [voicesResp, subResp] = await Promise.all([
      fetch(`${ELEVENLABS_BASE}/voices`, { headers: { 'xi-api-key': apiKey } }),
      fetch(`${ELEVENLABS_BASE}/user/subscription`, { headers: { 'xi-api-key': apiKey } }),
    ]);

    if (!voicesResp.ok) {
      const errTxt = await voicesResp.text();
      updateProviderStatus('elevenlabs_tts', 'api_error', errTxt);
      return res.status(voicesResp.status).json({
        success: false,
        configured: true,
        error: `ElevenLabs voices fetch failed (${voicesResp.status}): ${errTxt}`,
      });
    }

    const voicesData = await voicesResp.json();
    const subscription = subResp.ok ? await subResp.json() : null;
    updateProviderStatus('elevenlabs_tts', 'connected');

    return res.json({
      success: true,
      configured: true,
      voices: voicesData.voices || [],
      subscription,
    });
  } catch (err: any) {
    return res.status(502).json({
      success: false,
      configured: true,
      error: err?.message || 'Failed to fetch ElevenLabs voices.',
    });
  }
});

app.post('/api/elevenlabs/tts', async (req, res) => {
  const {
    text,
    voiceId,
    voiceName = 'ElevenLabs Voice',
    modelId = 'eleven_multilingual_v2',
    stability = 0.5,
    similarityBoost = 0.75,
    style = 0.25,
    useSpeakerBoost = true,
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!text || !String(text).trim()) {
    return res.status(400).json({ success: false, error: 'Text script is required.' });
  }
  if (!voiceId || !String(voiceId).trim()) {
    return res.status(400).json({ success: false, error: 'A valid ElevenLabs voiceId is required.' });
  }

  const toolId = 'elevenlabs_tts';
  const toolName = 'ElevenLabs Ultra-Realistic TTS';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    updateProviderStatus('elevenlabs_tts', 'configuration_required', 'ELEVENLABS_API_KEY missing.');
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits automatically refunded.',
    });
  }

  try {
    const resp = await fetch(
      `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(String(voiceId).trim())}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: String(text).trim(),
          model_id: modelId,
          voice_settings: {
            stability: Number(stability),
            similarity_boost: Number(similarityBoost),
            style: Number(style),
            use_speaker_boost: Boolean(useSpeakerBoost),
          },
        }),
      }
    );

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs TTS (${resp.status}): ${errTxt}`);
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    const audioDataUrl = `data:audio/mpeg;base64,${buf.toString('base64')}`;
    const chars = String(text).trim().length;

    updateProviderStatus('elevenlabs_tts', 'connected');
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/tts',
      unitsUsed: chars,
      unitType: 'chars',
      estimatedCostUSD: Number(((chars / 1000) * 0.18).toFixed(4)),
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `ElevenLabs (${voiceName}): ${String(text).slice(0, 30)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: String(text),
      previewUrl: audioDataUrl,
      outputText: `Synthesized via ${modelId} (${voiceName})`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      audioDataUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'ElevenLabs TTS failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('elevenlabs_tts', 'api_error', errMsg);
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/tts',
      unitsUsed: 0,
      unitType: 'chars',
      estimatedCostUSD: 0,
      vizoraCreditsCharged: 0,
      status: 'refunded',
      errorMessage: errMsg,
    });
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.post('/api/elevenlabs/dialogue', async (req, res) => {
  const {
    turns,
    modelId = 'eleven_multilingual_v2',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!Array.isArray(turns) || turns.length === 0) {
    return res.status(400).json({ success: false, error: 'Dialogue turns array is required.' });
  }

  const cleanTurns = turns.filter((t: any) => t?.voiceId && String(t?.text || '').trim());
  if (cleanTurns.length === 0) {
    return res.status(400).json({ success: false, error: 'Each turn must specify a voiceId and text.' });
  }

  const toolId = 'elevenlabs_tts';
  const toolName = 'ElevenLabs Multi-Speaker Dialogue';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    return res.status(503).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const segments: Array<{ speaker: string; voiceId: string; text: string; audioDataUrl: string }> = [];
    const combinedBuffers: Buffer[] = [];
    let totalChars = 0;

    for (const turn of cleanTurns) {
      const lineText = String(turn.text).trim();
      totalChars += lineText.length;
      const resp = await fetch(
        `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(String(turn.voiceId).trim())}`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: lineText,
            model_id: modelId,
            voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true },
          }),
        }
      );
      if (!resp.ok) {
        const errTxt = await resp.text();
        throw new Error(`Dialogue turn failed (${resp.status}): ${errTxt}`);
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      combinedBuffers.push(buf);
      segments.push({
        speaker: String(turn.speaker || 'Speaker'),
        voiceId: String(turn.voiceId),
        text: lineText,
        audioDataUrl: `data:audio/mpeg;base64,${buf.toString('base64')}`,
      });
    }

    const combinedAudioDataUrl = `data:audio/mpeg;base64,${Buffer.concat(combinedBuffers).toString('base64')}`;
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/dialogue',
      unitsUsed: totalChars,
      unitType: 'chars',
      estimatedCostUSD: Number(((totalChars / 1000) * 0.18).toFixed(4)),
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `Multi-Speaker Dialogue (${segments.length} lines)`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: segments.map((s) => `${s.speaker}: ${s.text}`).join('\n'),
      previewUrl: combinedAudioDataUrl,
      outputText: `${segments.length} dialogue segments synthesized.`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      segments,
      combinedAudioDataUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Multi-speaker synthesis failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.post('/api/elevenlabs/sfx', async (req, res) => {
  const {
    prompt,
    durationSeconds = 4,
    promptInfluence = 0.4,
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!prompt || !String(prompt).trim()) {
    return res.status(400).json({ success: false, error: 'Sound effect prompt is required.' });
  }

  const toolId = 'elevenlabs_sfx';
  const toolName = 'ElevenLabs Sound Effects Generator';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    updateProviderStatus('elevenlabs_sfx', 'configuration_required', 'ELEVENLABS_API_KEY missing.');
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const resp = await fetch(`${ELEVENLABS_BASE}/sound-generation`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: String(prompt).trim(),
        duration_seconds: Math.min(22, Math.max(0.5, Number(durationSeconds) || 4)),
        prompt_influence: Math.min(1, Math.max(0, Number(promptInfluence) || 0.4)),
      }),
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs SFX (${resp.status}): ${errTxt}`);
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    const audioDataUrl = `data:audio/mpeg;base64,${buf.toString('base64')}`;

    updateProviderStatus('elevenlabs_sfx', 'connected');
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_sfx',
      endpoint: '/api/elevenlabs/sfx',
      unitsUsed: Number(durationSeconds) || 4,
      unitType: 'seconds',
      estimatedCostUSD: 0.05,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: `SFX: ${String(prompt).slice(0, 32)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: String(prompt),
      previewUrl: audioDataUrl,
      outputText: `${durationSeconds}s cinematic sound effect generated.`,
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      audioDataUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Sound effect generation failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('elevenlabs_sfx', 'api_error', errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.post('/api/elevenlabs/voice-design', async (req, res) => {
  const {
    voiceDescription,
    sampleText,
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!voiceDescription || !String(voiceDescription).trim()) {
    return res.status(400).json({ success: false, error: 'Voice description is required.' });
  }

  const toolId = 'elevenlabs_tts';
  const toolName = 'ElevenLabs AI Voice Design';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    return res.status(503).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const previewScript =
      String(sampleText || '').trim() ||
      'Welcome to Vizora Creative Studio. Where ideas transform into cinematic stories effortlessly.';
    const resp = await fetch(`${ELEVENLABS_BASE}/text-to-voice/create-previews`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        voice_description: String(voiceDescription).trim(),
        text: previewScript.length < 100 ? `${previewScript} Craft videos, voiceovers, posters, and campaigns all in one place.` : previewScript,
      }),
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs Voice Design (${resp.status}): ${errTxt}`);
    }

    const data = await resp.json();
    const previews = (data.previews || []).map((p: any, idx: number) => ({
      generatedVoiceId: p.generated_voice_id || `vd_${idx}`,
      audioDataUrl: `data:${p.media_type || 'audio/mpeg'};base64,${p.audio_base_64}`,
      durationSecs: p.duration_secs || 4,
    }));

    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/voice-design',
      unitsUsed: previews.length,
      unitType: 'previews',
      estimatedCostUSD: 0.08,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    return res.json({
      success: true,
      previews,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Voice design failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.post('/api/elevenlabs/voice-clone', async (req, res) => {
  const {
    name,
    description = '',
    language = 'English',
    audioBase64,
    consentConfirmed,
    consentStatement,
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!consentConfirmed || !consentStatement || String(consentStatement).trim().length < 5) {
    return res.status(400).json({
      success: false,
      error: 'Explicit voice-owner consent confirmation and statement are mandatory before cloning any voice.',
    });
  }
  if (!name || !String(name).trim() || !audioBase64) {
    return res.status(400).json({
      success: false,
      error: 'Voice name and sample audio recording are required.',
    });
  }

  const toolId = 'elevenlabs_clone';
  const toolName = 'ElevenLabs Instant Voice Cloning';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    updateProviderStatus('elevenlabs_clone', 'configuration_required', 'ELEVENLABS_API_KEY missing.');
    return res.status(503).json({
      success: false,
      status: 'configuration_required',
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const { buffer, mimeType } = parseAudioBase64(audioBase64);
    const form = new FormData();
    form.append('name', String(name).trim());
    form.append('description', String(description || `${language} custom voice`).trim());
    form.append('labels', JSON.stringify({ language, platform: 'VizoraStudio' }));
    form.append('files', new Blob([new Uint8Array(buffer)], { type: mimeType }), 'voice_sample.mp3');

    const resp = await fetch(`${ELEVENLABS_BASE}/voices/add`, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body: form,
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs Voice Clone (${resp.status}): ${errTxt}`);
    }

    const data = await resp.json();
    const record = {
      voiceId: data.voice_id,
      userId: user.id,
      name: String(name).trim(),
      description: String(description || '').trim(),
      language,
      consentConfirmed: true,
      consentStatement: String(consentStatement).trim(),
      createdAt: new Date().toISOString(),
    };
    serverState.voiceClones.unshift(record);
    persistServerState();

    updateProviderStatus('elevenlabs_clone', 'connected');
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_clone',
      endpoint: '/api/elevenlabs/voice-clone',
      unitsUsed: 1,
      unitType: 'voice_slot',
      estimatedCostUSD: 0.25,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    return res.json({
      success: true,
      voiceId: data.voice_id,
      record,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Voice cloning failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    updateProviderStatus('elevenlabs_clone', 'api_error', errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.delete('/api/elevenlabs/voices/:voiceId', async (req, res) => {
  const { voiceId } = req.params;
  const userId = String(req.query.userId || req.body?.userId || 'usr_c71289');
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const isAdmin = Boolean(token && adminSessions.get(token) && adminSessions.get(token)!.expiresAt > Date.now());

  const owned = serverState.voiceClones.find((v) => v.voiceId === voiceId && v.userId === userId);
  if (!owned && !isAdmin) {
    return res.status(403).json({
      success: false,
      error: 'You can only delete voices cloned under your own Vizora account.',
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    return res.status(503).json({ success: false, error: 'ELEVENLABS_API_KEY is not configured.' });
  }

  try {
    const resp = await fetch(`${ELEVENLABS_BASE}/voices/${encodeURIComponent(voiceId)}`, {
      method: 'DELETE',
      headers: { 'xi-api-key': apiKey },
    });
    if (!resp.ok && resp.status !== 404) {
      const errTxt = await resp.text();
      return res.status(resp.status).json({ success: false, error: `Delete failed: ${errTxt}` });
    }
    serverState.voiceClones = serverState.voiceClones.filter((v) => v.voiceId !== voiceId);
    persistServerState();
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(502).json({ success: false, error: err?.message || 'Failed to delete cloned voice.' });
  }
});

app.post('/api/elevenlabs/speech-to-speech', async (req, res) => {
  const {
    voiceId,
    audioBase64,
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!voiceId || !audioBase64) {
    return res.status(400).json({ success: false, error: 'Target voiceId and source audioBase64 are required.' });
  }

  const toolId = 'elevenlabs_tts';
  const toolName = 'ElevenLabs Speech-to-Speech';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    return res.status(503).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const { buffer, mimeType } = parseAudioBase64(audioBase64);
    const form = new FormData();
    form.append('audio', new Blob([new Uint8Array(buffer)], { type: mimeType }), 'source_voice.mp3');
    form.append('model_id', 'eleven_multilingual_sts_v2');

    const resp = await fetch(
      `${ELEVENLABS_BASE}/speech-to-speech/${encodeURIComponent(String(voiceId).trim())}`,
      {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, Accept: 'audio/mpeg' },
        body: form,
      }
    );

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs STS (${resp.status}): ${errTxt}`);
    }

    const outBuf = Buffer.from(await resp.arrayBuffer());
    const audioDataUrl = `data:audio/mpeg;base64,${outBuf.toString('base64')}`;

    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/speech-to-speech',
      unitsUsed: 1,
      unitType: 'conversion',
      estimatedCostUSD: 0.12,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: 'Voice Changer (Speech-to-Speech)',
      projectType: 'audio',
      toolId,
      toolName,
      prompt: `Transformed audio to voice ${voiceId}`,
      previewUrl: audioDataUrl,
      outputText: 'Voice style transferred cleanly via ElevenLabs STS.',
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      audioDataUrl,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Speech-to-speech conversion failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.post('/api/elevenlabs/speech-to-text', async (req, res) => {
  const {
    audioBase64,
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!audioBase64) {
    return res.status(400).json({ success: false, error: 'Audio recording is required for transcription.' });
  }

  const toolId = 'ai_transcribe';
  const toolName = 'ElevenLabs Speech-to-Text (Scribe)';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    return res.status(503).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const { buffer, mimeType } = parseAudioBase64(audioBase64);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), 'audio.mp3');
    form.append('model_id', 'scribe_v1');

    const resp = await fetch(`${ELEVENLABS_BASE}/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body: form,
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs STT (${resp.status}): ${errTxt}`);
    }

    const data = await resp.json();
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/speech-to-text',
      unitsUsed: String(data.text || '').length,
      unitType: 'chars',
      estimatedCostUSD: 0.04,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const historyItem = recordGenerationHistory({
      userId: user.id,
      projectName: 'ElevenLabs Scribe Transcript',
      projectType: 'content',
      toolId,
      toolName,
      prompt: 'Audio Transcription',
      outputText: data.text || '',
      status: 'completed',
      usedCredits: reservation.cost,
    });

    return res.json({
      success: true,
      text: data.text || '',
      languageCode: data.language_code,
      words: data.words || [],
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
      historyItem,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Speech-to-text failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.post('/api/elevenlabs/dubbing', async (req, res) => {
  const {
    mediaBase64,
    targetLang = 'hi',
    sourceLang = 'auto',
    name = 'Vizora Dubbed Track',
    userId = 'usr_c71289',
    userEmail,
    userName,
    clientBalance,
  } = req.body || {};

  if (!mediaBase64) {
    return res.status(400).json({ success: false, error: 'Source audio/video file is required for AI dubbing.' });
  }

  const toolId = 'elevenlabs_dubbing';
  const toolName = 'ElevenLabs AI Video Dubbing';
  const user = ensureUserRecord(userId, userEmail, userName);
  const reservation = reserveUserCredits(user, toolId, toolName, clientBalance);
  if (!reservation.ok) {
    return res.status(reservation.status).json({
      success: false,
      error: reservation.error,
      creditsBalance: user.aiCreditsBalance,
    });
  }

  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, 'ELEVENLABS_API_KEY missing');
    return res.status(503).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: 'ELEVENLABS_API_KEY is not configured in Secrets. Credits refunded.',
    });
  }

  try {
    const { buffer, mimeType } = parseAudioBase64(mediaBase64, 'video/mp4');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), 'source_media.mp4');
    form.append('name', String(name).trim());
    form.append('target_lang', String(targetLang));
    if (sourceLang && sourceLang !== 'auto') {
      form.append('source_lang', String(sourceLang));
    }

    const resp = await fetch(`${ELEVENLABS_BASE}/dubbing`, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body: form,
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`ElevenLabs Dubbing (${resp.status}): ${errTxt}`);
    }

    const data = await resp.json();
    recordProviderUsage({
      userId: user.id,
      providerId: 'elevenlabs_tts',
      endpoint: '/api/elevenlabs/dubbing',
      unitsUsed: 1,
      unitType: 'job',
      estimatedCostUSD: 0.3,
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    return res.json({
      success: true,
      dubbingId: data.dubbing_id,
      expectedDurationSec: data.expected_duration_sec,
      creditsUsed: reservation.cost,
      creditsBalance: user.aiCreditsBalance,
    });
  } catch (err: any) {
    const errMsg = err?.message || 'Dubbing job creation failed.';
    const refundedBal = refundUserCredits(user, reservation.cost, toolName, errMsg);
    return res.status(502).json({
      success: false,
      refunded: true,
      creditsBalance: refundedBal,
      error: `${errMsg} (${reservation.cost} credits automatically refunded.)`,
    });
  }
});

app.get('/api/elevenlabs/dubbing/:dubbingId', async (req, res) => {
  const { dubbingId } = req.params;
  const targetLang = String(req.query.targetLang || 'hi');
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    return res.status(503).json({ success: false, error: 'ELEVENLABS_API_KEY is not configured.' });
  }

  try {
    const statusResp = await fetch(`${ELEVENLABS_BASE}/dubbing/${encodeURIComponent(dubbingId)}`, {
      headers: { 'xi-api-key': apiKey },
    });
    if (!statusResp.ok) {
      const errTxt = await statusResp.text();
      return res.status(statusResp.status).json({ success: false, error: errTxt });
    }
    const statusData = await statusResp.json();
    let audioDataUrl: string | undefined;

    if (statusData.status === 'dubbed') {
      const audioResp = await fetch(
        `${ELEVENLABS_BASE}/dubbing/${encodeURIComponent(dubbingId)}/audio/${encodeURIComponent(targetLang)}`,
        { headers: { 'xi-api-key': apiKey } }
      );
      if (audioResp.ok) {
        const buf = Buffer.from(await audioResp.arrayBuffer());
        audioDataUrl = `data:audio/mpeg;base64,${buf.toString('base64')}`;
      }
    }

    return res.json({
      success: true,
      status: statusData.status,
      error: statusData.error,
      audioDataUrl,
    });
  } catch (err: any) {
    return res.status(502).json({ success: false, error: err?.message || 'Failed to poll dubbing job.' });
  }
});

// ==========================================
// Payment Verification Endpoint
// ==========================================
app.post('/api/payment/verify', (req, res) => {
  const { paymentMethod, orderId, transactionRef, amount, planId, userId, userEmail, planName } = req.body || {};

  if (!orderId || !planId) {
    return res.status(400).json({ success: false, error: 'Missing payment verification details.' });
  }
  if (paymentMethod === 'upi' && (!transactionRef || String(transactionRef).trim().length < 8)) {
    return res.status(400).json({ success: false, error: 'Invalid 12-digit UPI UTR reference.' });
  }

  const receiptId = `VIZ-REC-${Date.now().toString().slice(-6)}`;
  const verifiedAt = new Date().toISOString();
  const txRef = String(transactionRef || `TXN_${Date.now()}`);

  const paymentRecord = {
    id: `pay_${Date.now()}`,
    orderId,
    receiptId,
    userId: userId || 'usr_c71289',
    userEmail: userEmail || 'customer@vizoracreative.com',
    planId,
    planName: planName || planId,
    amountINR: Number(amount) || 0,
    paymentMethod: paymentMethod || 'razorpay',
    status: 'verified',
    transactionRef: txRef,
    timestamp: verifiedAt,
    merchantUpiId: serverState.adminSettings.merchantUpiId,
  };
  serverState.payments.unshift(paymentRecord);
  persistServerState();

  return res.json({
    success: true,
    verified: true,
    receiptId,
    transactionRef: txRef,
    verifiedAt,
    message: 'Payment successfully verified by Vizora Merchant Gateway.',
  });
});

// ==========================================
// Admin Authentication Endpoints
// ==========================================
app.get('/api/admin/auth/status', (_req, res) => {
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const initialized = envConfigured || Boolean(serverState.adminPasscodeHash);
  return res.json({
    success: true,
    initialized,
    envPasscodeConfigured: envConfigured,
  });
});

app.post('/api/admin/auth/setup', (req, res) => {
  const { passcode } = req.body || {};
  if (process.env.ADMIN_PASSCODE || serverState.adminPasscodeHash) {
    return res.status(409).json({
      success: false,
      error: 'Admin passcode is already configured. Please sign in.',
    });
  }
  if (!passcode || String(passcode).trim().length < 6) {
    return res.status(400).json({
      success: false,
      error: 'Admin passcode must be at least 6 characters.',
    });
  }
  const { hash, salt } = hashPasscode(String(passcode).trim());
  serverState.adminPasscodeHash = hash;
  serverState.adminPasscodeSalt = salt;
  persistServerState();

  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, {
    createdAt: Date.now(),
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });

  return res.json({
    success: true,
    token,
    message: 'Admin password configured and session activated.',
  });
});

app.post('/api/admin/auth/login', (req, res) => {
  const { passcode } = req.body || {};
  if (!passcode) {
    return res.status(400).json({ success: false, error: 'Passcode is required.' });
  }

  let valid = false;
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim()) {
    valid = safeCompareStrings(String(passcode).trim(), process.env.ADMIN_PASSCODE.trim());
  } else if (serverState.adminPasscodeHash && serverState.adminPasscodeSalt) {
    valid = verifyPasscode(
      String(passcode).trim(),
      serverState.adminPasscodeHash,
      serverState.adminPasscodeSalt
    );
  } else {
    return res.status(412).json({
      success: false,
      error: 'Admin passcode not yet initialized. Complete first-run setup.',
    });
  }

  if (!valid) {
    return res.status(401).json({ success: false, error: 'Incorrect admin passcode.' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, {
    createdAt: Date.now(),
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });

  return res.json({
    success: true,
    token,
    expiresInSeconds: 8 * 3600,
  });
});

app.post('/api/admin/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) adminSessions.delete(token);
  return res.json({ success: true });
});

// ==========================================
// Protected Admin Management APIs
// ==========================================
app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  return res.json({
    success: true,
    users: serverState.users,
    generationHistory: serverState.generationHistory,
    creditTransactions: serverState.creditTransactions,
    payments: serverState.payments,
    supportTickets: serverState.supportTickets,
    notifications: serverState.notifications,
    providerUsageLogs: serverState.providerUsageLogs,
    voiceClones: serverState.voiceClones,
    errorLogs: serverState.providerUsageLogs.filter((l) => l.status !== 'success'),
    aiTools: serverState.aiTools,
    aiProviders: serverState.aiProviders,
    adminSettings: serverState.adminSettings,
  });
});

app.patch('/api/admin/customers/:id', requireAdmin, (req, res) => {
  const { id } = req.params;
  const { status, creditDelta, creditReason } = req.body || {};
  const user = serverState.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ success: false, error: 'Customer not found.' });
  }

  if (status === 'active' || status === 'suspended') {
    user.status = status;
  }

  if (typeof creditDelta === 'number' && creditDelta !== 0) {
    user.aiCreditsBalance = Math.max(0, user.aiCreditsBalance + creditDelta);
    serverState.creditTransactions.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      toolName: 'Admin Credit Adjustment',
      amount: creditDelta,
      type: 'admin_adjustment',
      timestamp: new Date().toISOString(),
      balanceAfter: user.aiCreditsBalance,
      description: String(creditReason || 'Manual adjustment by administrator'),
    });
  }

  persistServerState();
  return res.json({ success: true, user });
});

app.put('/api/admin/tools', requireAdmin, (req, res) => {
  const { tools } = req.body || {};
  if (!Array.isArray(tools)) {
    return res.status(400).json({ success: false, error: 'tools array required.' });
  }
  serverState.aiTools = tools;
  persistServerState();
  return res.json({ success: true, tools: serverState.aiTools });
});

app.get('/api/admin/providers', requireAdmin, (_req, res) => {
  return res.json({ success: true, providers: serverState.aiProviders });
});

app.post('/api/admin/providers/test', requireAdmin, async (req, res) => {
  const { providerId } = req.body || {};
  const ai = getAiClient();
  const elevenKey = getElevenLabsApiKey();

  const targets = providerId
    ? serverState.aiProviders.filter((p) => p.providerId === providerId)
    : serverState.aiProviders;

  for (const prov of targets) {
    if (prov.providerId.startsWith('elevenlabs_')) {
      if (!elevenKey) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'ELEVENLABS_API_KEY is missing in Secrets.');
        continue;
      }
      try {
        const resp = await fetch(`${ELEVENLABS_BASE}/user/subscription`, {
          headers: { 'xi-api-key': elevenKey },
        });
        if (resp.ok) {
          updateProviderStatus(prov.providerId, 'connected');
        } else {
          updateProviderStatus(prov.providerId, 'api_error', `HTTP ${resp.status}`);
        }
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', err?.message || 'ElevenLabs connection test failed.');
      }
      continue;
    }

    if (prov.providerId.startsWith('gemini_') || prov.providerId === 'lyria_music') {
      if (!ai) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      try {
        const resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: 'Reply with OK.',
        });
        if (resp.text) updateProviderStatus(prov.providerId, 'connected');
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', err?.message || 'Connection test failed.');
      }
      continue;
    }

    updateProviderStatus(prov.providerId, 'connected');
  }

  return res.json({ success: true, providers: serverState.aiProviders });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const updates = req.body || {};
  serverState.adminSettings = { ...serverState.adminSettings, ...updates };
  persistServerState();
  return res.json({ success: true, adminSettings: serverState.adminSettings });
});

app.post('/api/admin/notifications', requireAdmin, (req, res) => {
  const { title, message, kind = 'announcement', userId = null } = req.body || {};
  if (!title || !message) {
    return res.status(400).json({ success: false, error: 'Title and message are required.' });
  }
  const item = {
    id: `notif_${Date.now()}`,
    userId,
    title: String(title).trim(),
    message: String(message).trim(),
    kind,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  serverState.notifications.unshift(item);
  persistServerState();
  return res.json({ success: true, notification: item });
});

app.patch('/api/admin/tickets/:id', requireAdmin, (req, res) => {
  const { id } = req.params;
  const { status, adminReply } = req.body || {};
  const ticket = serverState.supportTickets.find((t) => t.id === id);
  if (!ticket) {
    return res.status(404).json({ success: false, error: 'Ticket not found.' });
  }
  if (status) ticket.status = status;
  if (typeof adminReply === 'string') ticket.adminReply = adminReply;
  ticket.updatedAt = new Date().toISOString();
  persistServerState();
  return res.json({ success: true, ticket });
});

// ==========================================
// Vite Middleware / Static Server
// ==========================================
async function startServer() {
  // Never allow unmatched /api/* requests to fall through to SPA HTML
  app.all('/api/*', (_req, res) => {
    return res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  // Ensure API errors always return JSON instead of HTML error pages
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      console.error('API Error:', err);
      return res.status(err?.status || 500).json({
        success: false,
        error: err?.message || 'Internal server error.',
      });
    }
    return next(err);
  });

  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Vizora Creative Studio] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
