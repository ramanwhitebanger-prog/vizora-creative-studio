import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  checkAudioApiHealth,
  classifyGoogleApiError,
  createVideoGenerationJob,
  fetchVerifiedGoogleVoices,
  formatGeminiError,
  generateContentText,
  generateMusicTrack,
  generateOrEditImage,
  generateSpeechAudio,
  getGeminiClients,
  getGeminiTtsCircuitStatus,
  hasConfiguredGeminiKey,
  isPaidKeyRequiredMessage,
  isVertexLyria2Configured,
  normalizeVideoParams,
  parseValidatedMediaInput,
  pollVideoGenerationJob,
  resetGeminiTtsCircuit,
  resolveStrictVoiceActor,
  transcribeOrCaptionAudio,
  tripGeminiTtsCircuit,
} from './src/server/geminiService.ts';
import {
  getConfiguredAlternativeTtsProviders,
  tryAlternativeTtsProviders,
} from './src/server/ttsFallbackService.ts';
import {
  checkFfmpegCapabilities,
  probeAudioDuration,
  transformAudioBuffer,
} from './src/server/audioDsp.ts';
import {
  LYRIA_MODELS,
  MUSIC_PRESETS,
  SUPPORTED_TTS_LANGUAGES,
  VOICE_DELIVERY_STYLES,
} from './src/lib/voiceCatalog.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = process.env.VERCEL === '1';
const STATE_FILE = IS_VERCEL
  ? '/tmp/.vizora-server-state.json'
  : path.resolve(__dirname, '.vizora-server-state.json');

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

interface ServerPlanConfig {
  id: 'free' | 'pro_3m' | 'pro_plus_6m' | 'pro_max_12m';
  name: string;
  priceINR: number;
  durationMonths: number;
  durationLabel: string;
  monthlyEquivalentINR: number;
  badge?: 'POPULAR CHOICE' | 'BEST VALUE';
  aiCreditsPerMonth: number;
  storageGB: number;
  exportQuality: '720p' | '1080p' | '4K';
  features: string[];
  enabled: boolean;
  buttonLabel: string;
}

interface ServerVideoJob {
  jobId: string;
  interactionId: string;
  userId: string;
  isAdmin: boolean;
  toolId: string;
  toolName: string;
  cost: number;
  prompt: string;
  aspectRatio: string;
  resolution: string;
  requestId?: string;
  status: 'processing' | 'completed' | 'failed';
  videoUrl?: string;
  errorMessage?: string;
  createdAt: string;
}

interface ServerState {
  adminUsername?: string;
  adminEmail?: string;
  adminRole?: 'super_admin' | 'admin';
  adminPasscodeHash?: string;
  adminPasscodeSalt?: string;
  users: ServerUser[];
  creditTransactions: any[];
  generationHistory: any[];
  projects: any[];
  orders: any[];
  enquiries: any[];
  mediaFiles: any[];
  payments: any[];
  supportTickets: any[];
  notifications: any[];
  providerUsageLogs: any[];
  aiTools: ServerToolConfig[];
  aiProviders: ServerProviderConfig[];
  subscriptionPlans: ServerPlanConfig[];
  aiVideoJobs: Record<string, ServerVideoJob>;
  adminSettings: {
    businessName: string;
    supportPhone: string;
    merchantUpiId: string;
    merchantName: string;
    razorpayKeyId: string;
    testMode: boolean;
    announcementBanner: string;
  };
  audioMonitoring?: {
    lastTtsSuccessAt?: string;
    lastTtsModel?: string;
    lastTtsVoice?: string;
    lastTtsError?: string;
    lastTtsErrorCategory?: string;
    lastTtsErrorAt?: string;
    lastMusicSuccessAt?: string;
    lastMusicModel?: string;
    lastMusicError?: string;
    lastMusicErrorCategory?: string;
    lastMusicErrorAt?: string;
    lastMusicQuotaStatus?: string;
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
  };
}

const DEFAULT_SUBSCRIPTION_PLANS: ServerPlanConfig[] = [
  {
    id: 'free',
    name: 'Free Starter',
    priceINR: 0,
    durationMonths: 12,
    durationLabel: '20 Free Credits Included',
    monthlyEquivalentINR: 0,
    aiCreditsPerMonth: 20,
    storageGB: 0.5,
    exportQuality: '720p',
    enabled: true,
    buttonLabel: 'Get Started Free',
    features: [
      '20 Free AI Credits on first signup (no card needed)',
      'Basic design, photo & video editing',
      'Basic audio trim & volume',
      '500 MB secure cloud storage',
      '720p HD manual exports',
      'Standard community support',
    ],
  },
  {
    id: 'pro_3m',
    name: '3 Months Pro',
    priceINR: 399,
    durationMonths: 3,
    durationLabel: '3 Months',
    monthlyEquivalentINR: 133,
    aiCreditsPerMonth: 100,
    storageGB: 5,
    exportQuality: '1080p',
    enabled: true,
    buttonLabel: 'Upgrade Now',
    features: [
      'Full Design Studio + Multi-track Video',
      'Photoshop-style layered Photo Editor',
      'AI Voice & Lyria Music Studio',
      '100 AI Credits per month',
      '5 GB secure cloud storage',
      '1080p Full HD exports',
      'Priority email customer support',
    ],
  },
  {
    id: 'pro_plus_6m',
    name: '6 Months Pro Plus',
    priceINR: 699,
    durationMonths: 6,
    durationLabel: '6 Months',
    monthlyEquivalentINR: 116.5,
    badge: 'POPULAR CHOICE',
    aiCreditsPerMonth: 150,
    storageGB: 10,
    exportQuality: '1080p',
    enabled: true,
    buttonLabel: 'Upgrade Now',
    features: [
      'All creative studios unlocked',
      '150 AI Credits per month',
      '10 GB secure cloud storage',
      '1080p Full HD exports with no watermark',
      'AI Background Remover & Design Handoff',
      'AI Auto Captions (Hindi & English)',
      'Gemini AI Voice, Dialogue & Lyria Music',
      'Priority WhatsApp & phone support',
    ],
  },
  {
    id: 'pro_max_12m',
    name: '12 Months Pro Max',
    priceINR: 1199,
    durationMonths: 12,
    durationLabel: '12 Months',
    monthlyEquivalentINR: 99.9,
    badge: 'BEST VALUE',
    aiCreditsPerMonth: 250,
    storageGB: 25,
    exportQuality: '4K',
    enabled: true,
    buttonLabel: 'Upgrade Now',
    features: [
      'All premium features & future updates',
      '250 AI Credits per month',
      '25 GB secure cloud storage',
      '4K Ultra HD & 1080p 60fps export',
      'AI Creative Assistant Campaign Builder',
      'Gemini Omni AI Video & Layered Retouching',
      'Dedicated VIP payment & account manager',
      'Direct WhatsApp helpline (+91 7015090945)',
    ],
  },
];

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
  { toolId: 'ai_voice_gen', toolName: 'AI Text-to-Speech (Gemini Neural)', category: 'audio', enabled: true, creditCost: 2, providerId: 'gemini_tts', description: 'Natural Male/Female studio voiceovers across Hindi, English & Hinglish.' },
  { toolId: 'ai_dialogue_gen', toolName: 'AI Multi-Speaker Dialogue (Gemini)', category: 'audio', enabled: true, creditCost: 3, providerId: 'gemini_tts', description: 'Synthesize multi-character podcast and commercial dialogues.' },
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
  { providerId: 'gemini_tts', displayName: 'Gemini Speech & Dialogue API (TTS)', capability: 'speech', modelName: 'gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts', enabled: true, status: 'configuration_required', endpointNote: 'Server-side WAV synthesis' },
  { providerId: 'gemini_asr', displayName: 'Subtitle / Speech Recognition API', capability: 'asr', modelName: 'gemini-3.5-transcribe', enabled: true, status: 'configuration_required', endpointNote: 'Hindi, English & Hinglish ASR' },
  { providerId: 'lyria_music', displayName: 'Lyria AI Music Generation API', capability: 'music', modelName: 'lyria-4 / lyria-3-clip-preview / lyria-3-pro-preview', enabled: true, status: 'configuration_required', endpointNote: 'v1beta Interactions API (requires billing quota > 0)' },
  { providerId: 'bg_removal_engine', displayName: 'Background Removal Engine', capability: 'bg_removal', modelName: 'Client Canvas Chroma + Gemini Masking', enabled: true, status: 'connected', endpointNote: 'Interactive browser + server hybrid' },
  { providerId: 'rendering_engine', displayName: 'Video Rendering & MP4/WebM Pipeline', capability: 'rendering', modelName: 'Browser Canvas + WebCodecs / MediaRecorder', enabled: true, status: 'connected', endpointNote: 'Real 720p/1080p/2K/4K browser rendering' },
  { providerId: 'audio_enhance_engine', displayName: 'Audio Enhancement & Noise Filter', capability: 'audio_enhance', modelName: 'Web Audio Dynamics + OfflineAudioContext DSP', enabled: true, status: 'connected', endpointNote: 'Real-time voice boost & noise reduction' },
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
        aiCreditsBalance: 20,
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
    orders: [],
    enquiries: [],
    mediaFiles: [],
    payments: [],
    supportTickets: [],
    notifications: [
      {
        id: 'notif_welcome',
        userId: null,
        title: 'Vizora Creative AI Studio Upgraded',
        message: 'Multi-track CapCut video timeline, Photoshop-style layered Photo Studio, Gemini Voice & Lyria Music, and 20 Free Credits are now live.',
        kind: 'announcement',
        isRead: false,
        createdAt: now,
      },
    ],
    providerUsageLogs: [],
    aiTools: DEFAULT_TOOLS,
    aiProviders: DEFAULT_PROVIDERS,
    subscriptionPlans: DEFAULT_SUBSCRIPTION_PLANS,
    aiVideoJobs: {},
    adminSettings: {
      businessName: 'Vizora Creative Studio',
      supportPhone: '+91 7015090945',
      merchantUpiId: 'vizorastudio@icici',
      merchantName: 'Vizora Creative Studio',
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || 'rzp_live_vizora_production',
      testMode: true,
      announcementBanner: 'Canva-style Design Studio, CapCut Video Studio, Photoshop-Style Photo Studio & Gemini AI Voice & Lyria Music ready.',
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
        parsed.aiTools.forEach((t: ServerToolConfig) => {
          if (t?.toolId && !t.toolId.startsWith('elevenlabs_')) {
            toolMap.set(t.toolId, t);
          }
        });
      }

      const providerMap = new Map<string, ServerProviderConfig>();
      DEFAULT_PROVIDERS.forEach((p) => providerMap.set(p.providerId, p));
      if (Array.isArray(parsed.aiProviders)) {
        parsed.aiProviders.forEach((p: ServerProviderConfig) => {
          if (!p?.providerId || p.providerId.startsWith('elevenlabs_')) return;
          const normalized = p.providerId === 'gemini_text' && p.modelName === 'gemini-3.8-flash'
            ? { ...p, modelName: 'gemini-4-hydrogen' }
            : p;
          providerMap.set(p.providerId, normalized);
        });
      }

      const planMap = new Map<string, ServerPlanConfig>();
      DEFAULT_SUBSCRIPTION_PLANS.forEach((pl) => planMap.set(pl.id, pl));
      if (Array.isArray(parsed.subscriptionPlans)) {
        parsed.subscriptionPlans.forEach((pl: ServerPlanConfig) => {
          if (pl?.id && !String(pl.features?.join(' ')).toLowerCase().includes('elevenlabs')) {
            planMap.set(pl.id, pl);
          }
        });
      }

      const rawBanner = String(parsed.adminSettings?.announcementBanner || '');
      const cleanBanner = rawBanner.toLowerCase().includes('elevenlabs')
        ? createDefaultState().adminSettings.announcementBanner
        : rawBanner;

      return {
        ...createDefaultState(),
        ...parsed,
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        enquiries: Array.isArray(parsed.enquiries) ? parsed.enquiries : [],
        mediaFiles: Array.isArray(parsed.mediaFiles) ? parsed.mediaFiles : [],
        providerUsageLogs: Array.isArray(parsed.providerUsageLogs) ? parsed.providerUsageLogs : [],
        aiVideoJobs: parsed.aiVideoJobs && typeof parsed.aiVideoJobs === 'object' ? parsed.aiVideoJobs : {},
        aiTools: Array.from(toolMap.values()),
        aiProviders: Array.from(providerMap.values()),
        subscriptionPlans: Array.from(planMap.values()),
        adminSettings: {
          ...createDefaultState().adminSettings,
          ...(parsed.adminSettings || {}),
          announcementBanner: cleanBanner || createDefaultState().adminSettings.announcementBanner,
        },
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

type AdminRole = 'super_admin' | 'admin';
interface AdminSessionRecord {
  username?: string;
  email: string;
  role: AdminRole;
  supabaseUserId?: string;
  createdAt: number;
  expiresAt: number;
}

// Active Admin Sessions stored strictly in server memory
const adminSessions = new Map<string, AdminSessionRecord>();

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

  (req as Request & { adminSession?: AdminSessionRecord }).adminSession = session;
  next();
}

function requireRole(...allowedRoles: AdminRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const session = (req as Request & { adminSession?: AdminSessionRecord }).adminSession;
    if (!session || !allowedRoles.includes(session.role)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: insufficient administrator role permissions.',
      });
    }
    next();
  };
}

// ==========================================
// Server-Side Supabase Admin Client (Service Role Key stays strictly server-side)
// ==========================================
let cachedSupabaseAdmin: SupabaseClient | null = null;
function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey || !url.startsWith('https://') || serviceKey.length < 20) {
    return null;
  }
  if (!cachedSupabaseAdmin) {
    cachedSupabaseAdmin = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedSupabaseAdmin;
}

function getSupabaseAnonAuthClient(): SupabaseClient | null {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || !url.startsWith('https://') || anonKey.length < 20) {
    return null;
  }
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function deriveAdminEmail(username: string, explicitEmail?: string): string {
  const cleanExplicit = String(explicitEmail || '').trim().toLowerCase();
  if (cleanExplicit && cleanExplicit.includes('@')) return cleanExplicit;
  const cleanUser = String(username || '').trim().toLowerCase();
  if (cleanUser.includes('@')) return cleanUser;
  const slug = cleanUser.replace(/[^a-z0-9._-]/g, '') || 'admin';
  return `${slug}@admin.vizoracreative.com`;
}

async function resolveAdminEmailByIdentifier(
  supa: SupabaseClient,
  identifier: string
): Promise<string | null> {
  const clean = identifier.trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes('@')) return clean;

  // Try profiles.username (if 005 migration applied)
  try {
    const { data, error } = await supa
      .from('profiles')
      .select('email, username')
      .ilike('username', clean)
      .maybeSingle();
    if (!error && data?.email) {
      return String(data.email).toLowerCase();
    }
  } catch {
    // ignore if username column not migrated yet
  }

  // Fallback: inspect Supabase Auth user metadata / email prefix for matching username
  try {
    const { data: listData } = await supa.auth.admin.listUsers({ page: 1, perPage: 200 });
    const match = (listData?.users || []).find((u) => {
      const metaUser = String(u.user_metadata?.username || '').trim().toLowerCase();
      const metaName = String(u.user_metadata?.full_name || '').trim().toLowerCase();
      const emailPrefix = String(u.email || '').split('@')[0].toLowerCase();
      return metaUser === clean || metaName === clean || emailPrefix === clean;
    });
    if (match?.email) return match.email.toLowerCase();
  } catch {
    // ignore
  }

  return null;
}

async function ensureSupabaseAdminAccount(params: {
  supa: SupabaseClient;
  username: string;
  email: string;
  password: string;
  role?: AdminRole;
}): Promise<{ userId: string; email: string; role: AdminRole }> {
  const role: AdminRole = params.role || 'admin';
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim();

  let userId = '';
  const { data: existingProfile } = await params.supa
    .from('profiles')
    .select('id')
    .ilike('email', cleanEmail)
    .maybeSingle();

  if (existingProfile?.id) {
    userId = existingProfile.id;
  } else {
    const { data: listData } = await params.supa.auth.admin.listUsers({ page: 1, perPage: 200 });
    const existingAuth = (listData?.users || []).find(
      (u) => String(u.email || '').toLowerCase() === cleanEmail
    );
    if (existingAuth?.id) {
      userId = existingAuth.id;
    }
  }

  if (!userId) {
    const { data: created, error: createErr } = await params.supa.auth.admin.createUser({
      email: cleanEmail,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: cleanUsername,
        username: cleanUsername,
        role,
      },
    });
    if (createErr || !created?.user?.id) {
      throw new Error(createErr?.message || 'Failed to provision Supabase Admin Auth user.');
    }
    userId = created.user.id;
  }

  // Upsert profile (gracefully retry without username if migration 005 hasn't run yet)
  const { error: profErr } = await params.supa.from('profiles').upsert({
    id: userId,
    name: cleanUsername,
    username: cleanUsername,
    email: cleanEmail,
    status: 'active',
    email_verified: true,
  });
  if (profErr && profErr.message.toLowerCase().includes('username')) {
    await params.supa.from('profiles').upsert({
      id: userId,
      name: cleanUsername,
      email: cleanEmail,
      status: 'active',
      email_verified: true,
    });
  }

  await params.supa.from('user_roles').upsert({
    user_id: userId,
    role,
  });

  await params.supa
    .from('credit_wallets')
    .upsert({ user_id: userId, balance: 100, monthly_allowance: 100 }, { onConflict: 'user_id' });

  return { userId, email: cleanEmail, role };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CREDIT_PACK_CATALOG: Record<
  string,
  { name: string; priceINR: number; durationMonths: number; credits: number }
> = {
  credits_50: { name: 'Starter Pack (50 Credits)', priceINR: 99, durationMonths: 1, credits: 50 },
  credits_120: { name: 'Creator Pack (120 Credits)', priceINR: 199, durationMonths: 1, credits: 120 },
  credits_300: { name: 'Studio Pack (300 Credits)', priceINR: 399, durationMonths: 1, credits: 300 },
};

function getPlanCatalogEntry(planId: string): { name: string; priceINR: number; durationMonths: number; credits: number } | undefined {
  const plan = serverState.subscriptionPlans.find((p) => p.id === planId);
  if (plan) {
    return {
      name: plan.name,
      priceINR: plan.priceINR,
      durationMonths: plan.durationMonths,
      credits: plan.aiCreditsPerMonth,
    };
  }
  return CREDIT_PACK_CATALOG[planId];
}

async function verifyCustomerJwtIfPresent(req: Request): Promise<{ id: string; email?: string } | null> {
  const supa = getSupabaseAdmin();
  if (!supa) return null;
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  try {
    const { data, error } = await supa.auth.getUser(token);
    if (error || !data?.user) return null;
    return { id: data.user.id, email: data.user.email || undefined };
  } catch {
    return null;
  }
}

// ==========================================
// Server-Side Provider Telemetry & Boot State
// ==========================================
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

// Refresh initial provider configuration state at boot
serverState.aiProviders = serverState.aiProviders.map((p) => {
  if (p.providerId === 'gemini_text' || p.providerId === 'gemini_tts' || p.providerId === 'gemini_asr') {
    return {
      ...p,
      status: hasConfiguredGeminiKey() ? 'connected' : 'configuration_required',
      lastError: hasConfiguredGeminiKey()
        ? undefined
        : 'GEMINI_API_KEY is not configured in server environment secrets.',
    };
  }
  if (p.providerId === 'gemini_image' || p.providerId === 'gemini_video' || p.providerId === 'lyria_music') {
    return {
      ...p,
      status: hasConfiguredGeminiKey() ? (p.status === 'api_error' ? 'api_error' : 'configuration_required') : 'configuration_required',
      lastError: hasConfiguredGeminiKey()
        ? p.lastError
        : 'GEMINI_API_KEY is not configured in server environment secrets.',
    };
  }
  return p;
});

// ==========================================
// Server-Authoritative Execution Actor, RBAC & Atomic Credit Ledger
// ==========================================
interface ExecutionActor {
  userId: string;
  email?: string;
  isAdmin: boolean;
  isGuest: boolean;
  serverUser: ServerUser;
}

const processedIdempotencyResults = new Map<string, { timestamp: number; statusCode: number; payload: any }>();
const inFlightRequests = new Set<string>();
const inFlightVideoPolls = new Map<string, Promise<any>>();

function cacheIdempotencyResult(key: string, statusCode: number, payload: any) {
  if (!key) return;
  processedIdempotencyResults.set(key, { timestamp: Date.now(), statusCode, payload });
  if (processedIdempotencyResults.size > 500) {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [k, v] of processedIdempotencyResults.entries()) {
      if (v.timestamp < cutoff || processedIdempotencyResults.size > 500) {
        processedIdempotencyResults.delete(k);
      } else {
        break;
      }
    }
  }
}

function ensureUserRecord(userId: string, userEmail?: string, userName?: string): ServerUser {
  const id = (userId || 'usr_guest').trim();
  let user = serverState.users.find((u) => u.id === id);
  if (!user && userEmail && id !== 'usr_guest') {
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
      aiCreditsBalance: id === 'usr_guest' ? 0 : 20,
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

async function resolveExecutionActor(
  req: Request,
  body: { userId?: string; userEmail?: string; userName?: string } = {}
): Promise<ExecutionActor> {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  // 1. Server-issued admin session bearer token (RBAC bypasses credit deduction)
  if (bearerToken) {
    const adminSession = adminSessions.get(bearerToken);
    if (adminSession && adminSession.expiresAt > Date.now()) {
      const adminUserId = adminSession.supabaseUserId || `admin_${adminSession.email}`;
      const serverUser = ensureUserRecord(adminUserId, adminSession.email, adminSession.username || 'Admin');
      serverUser.role = 'admin';
      return {
        userId: adminUserId,
        email: adminSession.email,
        isAdmin: true,
        isGuest: false,
        serverUser,
      };
    }

    // 2. Verified Supabase Auth JWT -> check authoritative DB role (`user_roles`)
    const supa = getSupabaseAdmin();
    if (supa) {
      try {
        const { data: userData, error } = await supa.auth.getUser(bearerToken);
        if (!error && userData?.user) {
          const { data: roleRow } = await supa
            .from('user_roles')
            .select('role')
            .eq('user_id', userData.user.id)
            .maybeSingle();
          const isAdmin = roleRow?.role === 'admin' || roleRow?.role === 'super_admin';
          const serverUser = ensureUserRecord(
            userData.user.id,
            userData.user.email || body.userEmail,
            (userData.user.user_metadata?.full_name as string) || body.userName
          );
          if (isAdmin) serverUser.role = 'admin';
          return {
            userId: userData.user.id,
            email: userData.user.email || body.userEmail,
            isAdmin,
            isGuest: false,
            serverUser,
          };
        }
      } catch {
        // fall through cleanly
      }
    }
  }

  // 3. Fallback customer lookup (never trusts client-supplied balances, admin role claims, or unverified Supabase UUIDs)
  const rawId = String(body.userId || 'usr_guest').trim();
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(rawId)) {
    const guestUser = ensureUserRecord('usr_guest');
    return {
      userId: 'usr_guest',
      email: undefined,
      isAdmin: false,
      isGuest: true,
      serverUser: guestUser,
    };
  }

  const isGuest = !rawId || rawId === 'usr_guest';
  const serverUser = ensureUserRecord(rawId, body.userEmail, body.userName);
  return {
    userId: serverUser.id,
    email: body.userEmail || serverUser.email,
    isAdmin: false,
    isGuest,
    serverUser,
  };
}

async function reserveActorCredits(
  actor: ExecutionActor,
  toolId: string,
  toolName: string,
  requestId?: string
): Promise<
  | { ok: true; cost: number; bypassed: boolean; balanceAfter: number; transactionId?: string }
  | { ok: false; status: number; error: string; balanceAfter: number }
> {
  if (actor.isGuest) {
    return {
      ok: false,
      status: 401,
      error: 'Create a free Vizora account to claim your 20 Free AI Credits and run AI tools.',
      balanceAfter: 0,
    };
  }

  if (!actor.isAdmin && actor.serverUser.status === 'suspended') {
    return {
      ok: false,
      status: 403,
      error: 'Your account is suspended. Contact support at +91 7015090945.',
      balanceAfter: actor.serverUser.aiCreditsBalance,
    };
  }

  const toolCfg = serverState.aiTools.find((t) => t.toolId === toolId);
  if (!actor.isAdmin && toolCfg && !toolCfg.enabled) {
    return {
      ok: false,
      status: 403,
      error: `${toolCfg.toolName} is currently disabled by administrator.`,
      balanceAfter: actor.serverUser.aiCreditsBalance,
    };
  }

  // Server-verified Admin bypass: unlimited tool usage without credit deductions
  if (actor.isAdmin) {
    return {
      ok: true,
      cost: 0,
      bypassed: true,
      balanceAfter: actor.serverUser.aiCreditsBalance,
    };
  }

  const cost = toolCfg ? Math.max(0, Number(toolCfg.creditCost) || 1) : 1;
  const supa = getSupabaseAdmin();

  if (supa && UUID_REGEX.test(actor.userId)) {
    try {
      // Mark expired paid subscription cleanly if past expiry
      const { data: activeSub } = await supa
        .from('subscriptions')
        .select('id, plan_id, expires_at, status')
        .eq('user_id', actor.userId)
        .eq('status', 'active')
        .order('expires_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (activeSub && activeSub.plan_id !== 'free' && new Date(activeSub.expires_at).getTime() < Date.now()) {
        await supa.from('subscriptions').update({ status: 'expired' }).eq('id', activeSub.id);
      }

      // Preferred atomic Postgres RPC (migration 006)
      const { data: rpcRows, error: rpcErr } = await supa.rpc('deduct_credits_atomic', {
        p_user_id: actor.userId,
        p_amount: cost,
        p_tool_name: toolName,
        p_description: `Executed ${toolName}`,
        p_request_id: requestId || null,
      });

      if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
        const r = rpcRows[0] as { ok: boolean; bypassed: boolean; balance_after: number; error_message?: string };
        actor.serverUser.aiCreditsBalance = Number(r.balance_after ?? actor.serverUser.aiCreditsBalance);
        if (r.bypassed) {
          return { ok: true, cost: 0, bypassed: true, balanceAfter: actor.serverUser.aiCreditsBalance };
        }
        if (!r.ok) {
          return {
            ok: false,
            status: 402,
            error:
              r.error_message ||
              `Your free credits are exhausted (${actor.serverUser.aiCreditsBalance} remaining, ${cost} required). Please purchase a subscription plan or credit pack to continue.`,
            balanceAfter: actor.serverUser.aiCreditsBalance,
          };
        }
        persistServerState();
        return { ok: true, cost, bypassed: false, balanceAfter: actor.serverUser.aiCreditsBalance };
      }

      // Fallback table deduction if 006 RPC not yet applied in Supabase
      if (requestId) {
        const { data: dupTxn } = await supa
          .from('credit_transactions')
          .select('balance_after')
          .eq('user_id', actor.userId)
          .eq('reference_id', requestId)
          .eq('type', 'deduction')
          .maybeSingle();
        if (dupTxn) {
          actor.serverUser.aiCreditsBalance = Number(dupTxn.balance_after || 0);
          return { ok: true, cost, bypassed: false, balanceAfter: actor.serverUser.aiCreditsBalance };
        }
      }

      await supa
        .from('credit_wallets')
        .upsert({ user_id: actor.userId, balance: 20, monthly_allowance: 20, total_earned: 20 }, { onConflict: 'user_id', ignoreDuplicates: true });

      const { data: wallet } = await supa
        .from('credit_wallets')
        .select('balance, total_spent')
        .eq('user_id', actor.userId)
        .maybeSingle();

      const currentBal = Number(wallet?.balance ?? 20);
      if (currentBal < cost) {
        actor.serverUser.aiCreditsBalance = currentBal;
        return {
          ok: false,
          status: 402,
          error: `Your credits are exhausted (${currentBal} remaining, ${cost} required). Purchase a subscription plan or credit pack to continue.`,
          balanceAfter: currentBal,
        };
      }

      const { data: updatedWallet, error: updErr } = await supa
        .from('credit_wallets')
        .update({
          balance: currentBal - cost,
          total_spent: Number(wallet?.total_spent || 0) + cost,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', actor.userId)
        .gte('balance', cost)
        .select('balance')
        .maybeSingle();

      if (updErr || !updatedWallet) {
        return {
          ok: false,
          status: 402,
          error: 'Could not reserve credits atomically. Please check your credit balance.',
          balanceAfter: currentBal,
        };
      }

      const nextBal = Number(updatedWallet.balance);
      actor.serverUser.aiCreditsBalance = nextBal;
      await supa.from('credit_transactions').insert({
        user_id: actor.userId,
        tool_name: toolName,
        amount: -cost,
        type: 'deduction',
        balance_after: nextBal,
        description: `Executed ${toolName}`,
        reference_id: requestId || null,
      });
      persistServerState();
      return { ok: true, cost, bypassed: false, balanceAfter: nextBal };
    } catch (err) {
      console.warn('Supabase credit reservation warning:', err);
    }
  }

  // Local / serverState fallback when Supabase service role isn't configured
  const user = actor.serverUser;
  if (requestId) {
    const existingDed = serverState.creditTransactions.find(
      (t) => t.userId === user.id && t.referenceId === requestId && t.type === 'deduction'
    );
    if (existingDed) {
      return {
        ok: true,
        cost,
        bypassed: false,
        balanceAfter: user.aiCreditsBalance,
      };
    }
  }

  if (user.aiCreditsBalance < cost) {
    return {
      ok: false,
      status: 402,
      error: `Your credits are exhausted (${user.aiCreditsBalance} remaining, ${cost} required). Please purchase a subscription or credit pack to continue.`,
      balanceAfter: user.aiCreditsBalance,
    };
  }

  user.aiCreditsBalance -= cost;
  const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  serverState.creditTransactions.unshift({
    id: txId,
    userId: user.id,
    toolName,
    amount: -cost,
    type: 'deduction',
    timestamp: new Date().toISOString(),
    balanceAfter: user.aiCreditsBalance,
    description: `Executed ${toolName}`,
    referenceId: requestId || undefined,
  });
  persistServerState();
  return { ok: true, cost, bypassed: false, balanceAfter: user.aiCreditsBalance, transactionId: txId };
}

async function refundActorCredits(
  actor: ExecutionActor,
  cost: number,
  toolName: string,
  reason: string,
  requestId?: string
): Promise<number> {
  if (actor.isAdmin || cost <= 0) return actor.serverUser.aiCreditsBalance;

  const refundRefId = requestId ? `refund:${requestId}` : undefined;
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(actor.userId)) {
    try {
      const { data: rpcRows, error: rpcErr } = await supa.rpc('refund_credits_atomic', {
        p_user_id: actor.userId,
        p_amount: cost,
        p_tool_name: toolName,
        p_description: `Auto-refund: ${reason}`,
        p_request_id: requestId || null,
      });

      if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
        const bal = Number((rpcRows[0] as any).balance_after ?? actor.serverUser.aiCreditsBalance);
        actor.serverUser.aiCreditsBalance = bal;
        persistServerState();
        return bal;
      }

      if (refundRefId) {
        const { data: existingRef } = await supa
          .from('credit_transactions')
          .select('balance_after')
          .eq('user_id', actor.userId)
          .eq('reference_id', refundRefId)
          .eq('type', 'refund')
          .maybeSingle();
        if (existingRef) {
          const bal = Number(existingRef.balance_after ?? actor.serverUser.aiCreditsBalance);
          actor.serverUser.aiCreditsBalance = bal;
          return bal;
        }
      }

      const { data: wallet } = await supa
        .from('credit_wallets')
        .select('balance, total_spent')
        .eq('user_id', actor.userId)
        .maybeSingle();
      const nextBal = Number(wallet?.balance || 0) + cost;
      await supa
        .from('credit_wallets')
        .update({
          balance: nextBal,
          total_spent: Math.max(0, Number(wallet?.total_spent || 0) - cost),
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', actor.userId);
      await supa.from('credit_transactions').insert({
        user_id: actor.userId,
        tool_name: toolName,
        amount: cost,
        type: 'refund',
        balance_after: nextBal,
        description: `Auto-refund: ${reason}`,
        reference_id: refundRefId || null,
      });
      actor.serverUser.aiCreditsBalance = nextBal;
      persistServerState();
      return nextBal;
    } catch (err) {
      console.warn('Supabase refund warning:', err);
    }
  }

  // Idempotent local refund guard: never double-refund the same requestId
  if (refundRefId) {
    const existingLocalRefund = serverState.creditTransactions.find(
      (t) =>
        t.userId === actor.serverUser.id &&
        t.referenceId === refundRefId &&
        t.type === 'refund'
    );
    if (existingLocalRefund) {
      return actor.serverUser.aiCreditsBalance;
    }
  }

  actor.serverUser.aiCreditsBalance += cost;
  serverState.creditTransactions.unshift({
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: actor.serverUser.id,
    toolName,
    amount: cost,
    type: 'refund',
    timestamp: new Date().toISOString(),
    balanceAfter: actor.serverUser.aiCreditsBalance,
    description: `Auto-refund: ${reason}`,
    ...(refundRefId ? { referenceId: refundRefId } : {}),
  });
  persistServerState();
  return actor.serverUser.aiCreditsBalance;
}

function ensureAudioMonitoring() {
  if (!serverState.audioMonitoring) {
    serverState.audioMonitoring = { failedLogs: [] };
  }
  if (!Array.isArray(serverState.audioMonitoring.failedLogs)) {
    serverState.audioMonitoring.failedLogs = [];
  }
  return serverState.audioMonitoring;
}

function recordAudioMonitorSuccess(service: 'tts' | 'music', model: string, voice?: string) {
  const mon = ensureAudioMonitoring();
  const now = new Date().toISOString();
  if (service === 'tts') {
    mon.lastTtsSuccessAt = now;
    mon.lastTtsModel = model;
    if (voice) mon.lastTtsVoice = voice;
    mon.lastTtsError = undefined;
    mon.lastTtsErrorCategory = undefined;
  } else {
    mon.lastMusicSuccessAt = now;
    mon.lastMusicModel = model;
    mon.lastMusicQuotaStatus = 'ok';
    mon.lastMusicError = undefined;
    mon.lastMusicErrorCategory = undefined;
  }
  persistServerState();
}

function recordAudioMonitorFailure(
  service: 'tts' | 'music',
  model: string,
  httpStatus: number,
  category: string,
  message: string,
  adminDiagnostic?: string
) {
  const mon = ensureAudioMonitoring();
  const now = new Date().toISOString();
  if (service === 'tts') {
    mon.lastTtsError = message;
    mon.lastTtsErrorCategory = category;
    mon.lastTtsErrorAt = now;
    mon.lastTtsModel = model;
  } else {
    mon.lastMusicError = message;
    mon.lastMusicErrorCategory = category;
    mon.lastMusicErrorAt = now;
    mon.lastMusicModel = model;
    mon.lastMusicQuotaStatus = category === 'quota_zero' ? 'limit_0_free_tier' : category;
  }
  mon.failedLogs.unshift({
    id: `alog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    service,
    model,
    httpStatus,
    category,
    message,
    adminDiagnostic,
    createdAt: now,
  });
  if (mon.failedLogs.length > 50) {
    mon.failedLogs = mon.failedLogs.slice(0, 50);
  }
  persistServerState();
}

// Token-protected temporary store for large generated audio tracks (e.g. lossless Lyria 4 WAV)
interface StoredAudioTrack {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  token: string;
  userId: string;
  createdAt: number;
}
const storedAudioTracks = new Map<string, StoredAudioTrack>();
const AUDIO_TRACK_TTL_MS = 2 * 60 * 60 * 1000;
const INLINE_AUDIO_MAX_BYTES = 5 * 1024 * 1024;

function saveTrackForStreaming(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  userId: string;
}): { trackId: string; downloadUrl: string } {
  const now = Date.now();
  for (const [k, v] of storedAudioTracks.entries()) {
    if (now - v.createdAt > AUDIO_TRACK_TTL_MS) storedAudioTracks.delete(k);
  }
  if (storedAudioTracks.size >= 25) {
    const oldest = storedAudioTracks.keys().next().value;
    if (oldest) storedAudioTracks.delete(oldest);
  }
  const trackId = `trk_${crypto.randomBytes(10).toString('hex')}`;
  const token = crypto.randomBytes(16).toString('hex');
  storedAudioTracks.set(trackId, {
    buffer: params.buffer,
    mimeType: params.mimeType,
    fileName: params.fileName,
    token,
    userId: params.userId,
    createdAt: now,
  });
  return {
    trackId,
    downloadUrl: `/api/audio/music/${trackId}/download?token=${token}`,
  };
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
  voiceActorId?: string;
  voiceActorName?: string;
  language?: string;
  modelName?: string;
  durationSec?: number;
  mimeType?: string;
  engineUsed?: string;
  engineLabel?: string;
  creditTransactionId?: string;
  creditStatus?: 'deducted' | 'refunded' | 'bypassed' | 'free';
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

  // Persist user-specific generation history to Supabase when configured
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(entry.userId)) {
    void Promise.resolve(
      supa.from('generation_history').insert({
        user_id: entry.userId,
        project_name: entry.projectName,
        project_type: entry.projectType,
        tool_id: entry.toolId,
        tool_name: entry.toolName,
        prompt: entry.prompt,
        preview_url: entry.previewUrl && entry.previewUrl.length < 1_000_000 ? entry.previewUrl : null,
        output_text: entry.outputText || null,
        status: entry.status,
        error_message: entry.errorMessage || null,
        used_credits: entry.usedCredits,
      })
    ).catch((err: any) => {
      console.warn('Supabase generation_history sync warning:', err?.message || err);
    });
  }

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
// Public Config / Plans / Tool Settings Endpoints
// ==========================================
app.get('/api/public/tools', (_req, res) => {
  return res.json({
    success: true,
    tools: serverState.aiTools,
    announcementBanner: serverState.adminSettings.announcementBanner,
  });
});

app.get('/api/public/plans', async (_req, res) => {
  const supa = getSupabaseAdmin();
  if (supa) {
    try {
      const { data, error } = await supa
        .from('subscription_plans')
        .select('*')
        .order('sort_order', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped: ServerPlanConfig[] = data.map((row: any) => ({
          id: row.id,
          name: row.name,
          priceINR: Number(row.price_inr || 0),
          durationMonths: Number(row.duration_months || 1),
          durationLabel: row.duration_label,
          monthlyEquivalentINR: Number(row.monthly_equivalent_inr || 0),
          badge: row.badge || undefined,
          aiCreditsPerMonth: Number(row.ai_credits_per_month || 0),
          storageGB: Number(row.storage_gb || 0),
          exportQuality: row.export_quality || '1080p',
          features: Array.isArray(row.features) ? row.features : [],
          enabled: Boolean(row.enabled),
          buttonLabel: row.button_label || 'Upgrade Now',
        }));
        serverState.subscriptionPlans = mapped;
        return res.json({ success: true, plans: mapped });
      }
    } catch {
      // fallback cleanly to serverState.subscriptionPlans
    }
  }
  return res.json({ success: true, plans: serverState.subscriptionPlans });
});

app.post('/api/auth/sync-user', async (req, res) => {
  const { id, email, name, avatarUrl } = req.body || {};
  const verifiedJwt = await verifyCustomerJwtIfPresent(req);
  const resolvedId = verifiedJwt?.id || id;
  if (!resolvedId && !email) {
    return res.status(400).json({ success: false, error: 'User id or email required.' });
  }
  const user = ensureUserRecord(resolvedId || `usr_${Date.now()}`, verifiedJwt?.email || email, name);
  if (name) user.name = name;
  if (avatarUrl) user.avatarUrl = avatarUrl;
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
// Contact Enquiries & Customer Orders Endpoints
// ==========================================
app.post('/api/enquiries', async (req, res) => {
  const { userId, name, email, phone, service, subject, message } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanService = String(service || subject || 'General Inquiry').trim();
  const cleanSubject = String(subject || cleanService).trim();
  const cleanMessage = String(message || '').trim();

  if (cleanName.length < 2) {
    return res.status(400).json({ success: false, error: 'Please enter your full name (min 2 characters).' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
  }
  if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 7) {
    return res.status(400).json({ success: false, error: 'Please enter a valid phone number.' });
  }
  if (cleanMessage.length < 5) {
    return res.status(400).json({ success: false, error: 'Message must be at least 5 characters.' });
  }

  // Duplicate submission guard within 30 seconds
  const duplicate = serverState.enquiries.find(
    (e) =>
      e.email?.toLowerCase() === cleanEmail &&
      e.message === cleanMessage &&
      Date.now() - new Date(e.createdAt).getTime() < 30_000
  );
  if (duplicate) {
    return res.status(409).json({
      success: false,
      error: `Duplicate submission detected. Your enquiry (${duplicate.enquiryCode}) was already received.`,
    });
  }

  const verifiedAuthUser = await verifyCustomerJwtIfPresent(req);
  const resolvedUserId = verifiedAuthUser?.id || (UUID_REGEX.test(String(userId || '')) ? String(userId) : undefined);

  const now = new Date().toISOString();
  const enquiryCode = `VIZ-ENQ-${Date.now().toString().slice(-6)}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

  let savedRecord: any = {
    id: `enq_${Date.now()}`,
    enquiryCode,
    userId: resolvedUserId || (userId && userId !== 'usr_guest' ? String(userId) : undefined),
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    service: cleanService,
    subject: cleanSubject,
    message: cleanMessage,
    status: 'new',
    createdAt: now,
    updatedAt: now,
  };

  const supa = getSupabaseAdmin();
  if (supa) {
    const { data, error } = await supa
      .from('enquiries')
      .insert({
        enquiry_code: enquiryCode,
        user_id: resolvedUserId || null,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        service: cleanService,
        subject: cleanSubject,
        message: cleanMessage,
        status: 'new',
      })
      .select()
      .single();

    if (error) {
      return res.status(500).json({ success: false, error: `Database error: ${error.message}` });
    }
    savedRecord = {
      id: data.id,
      enquiryCode: data.enquiry_code,
      userId: data.user_id || undefined,
      name: data.name,
      email: data.email,
      phone: data.phone || '',
      service: data.service,
      subject: data.subject,
      message: data.message,
      status: data.status,
      adminNotes: data.admin_notes || undefined,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  serverState.enquiries.unshift(savedRecord);
  persistServerState();
  return res.status(201).json({ success: true, enquiry: savedRecord });
});

app.get('/api/orders', async (req, res) => {
  const verifiedAuthUser = await verifyCustomerJwtIfPresent(req);
  const requestedUserId = verifiedAuthUser?.id || String(req.query.userId || '').trim();
  if (!requestedUserId || requestedUserId === 'usr_guest') {
    return res.status(401).json({ success: false, error: 'Authentication required to view orders.' });
  }

  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(requestedUserId)) {
    const { data, error } = await supa
      .from('orders')
      .select('*')
      .eq('user_id', requestedUserId)
      .order('created_at', { ascending: false });
    if (!error && Array.isArray(data)) {
      return res.json({
        success: true,
        orders: data.map((row: any) => ({
          id: row.id,
          orderNumber: row.order_number,
          userId: row.user_id,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
          serviceName: row.service_name,
          planId: row.plan_id,
          amountINR: Number(row.amount_inr || 0),
          paymentMethod: row.payment_method,
          status: row.status,
          transactionRef: row.transaction_ref,
          notes: row.notes,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
      });
    }
  }

  return res.json({
    success: true,
    orders: serverState.orders.filter((o) => o.userId === requestedUserId),
  });
});

app.post('/api/orders', async (req, res) => {
  const { userId, customerName, customerEmail, serviceName, planId, amountINR, paymentMethod = 'manual', notes } = req.body || {};
  const verifiedAuthUser = await verifyCustomerJwtIfPresent(req);
  const resolvedUserId = verifiedAuthUser?.id || String(userId || '').trim();
  if (!resolvedUserId || resolvedUserId === 'usr_guest') {
    return res.status(401).json({ success: false, error: 'Please sign in before placing an order.' });
  }
  const cleanService = String(serviceName || '').trim();
  if (!cleanService) {
    return res.status(400).json({ success: false, error: 'Service name is required.' });
  }
  const numericAmount = Math.max(0, Number(amountINR) || 0);
  const now = new Date().toISOString();
  const orderNumber = `VIZ-ORD-${Date.now().toString().slice(-6)}`;

  let savedOrder: any = {
    id: `ord_${Date.now()}`,
    orderNumber,
    userId: resolvedUserId,
    customerName: String(customerName || 'Creator').trim(),
    customerEmail: String(customerEmail || verifiedAuthUser?.email || '').trim(),
    serviceName: cleanService,
    planId: planId ? String(planId) : undefined,
    amountINR: numericAmount,
    paymentMethod,
    status: 'pending',
    notes: notes ? String(notes).trim() : undefined,
    createdAt: now,
    updatedAt: now,
  };

  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(resolvedUserId)) {
    const { data, error } = await supa
      .from('orders')
      .insert({
        order_number: orderNumber,
        user_id: resolvedUserId,
        customer_name: savedOrder.customerName,
        customer_email: savedOrder.customerEmail,
        service_name: cleanService,
        plan_id: savedOrder.planId || null,
        amount_inr: numericAmount,
        payment_method: paymentMethod,
        status: 'pending',
        notes: savedOrder.notes || null,
      })
      .select()
      .single();
    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }
    savedOrder = {
      id: data.id,
      orderNumber: data.order_number,
      userId: data.user_id,
      customerName: data.customer_name,
      customerEmail: data.customer_email,
      serviceName: data.service_name,
      planId: data.plan_id,
      amountINR: Number(data.amount_inr || 0),
      paymentMethod: data.payment_method,
      status: data.status,
      transactionRef: data.transaction_ref,
      notes: data.notes,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  serverState.orders.unshift(savedOrder);
  persistServerState();
  return res.status(201).json({ success: true, order: savedOrder });
});

// ==========================================
// AI Text / Content Generation Endpoint (Gemini Interactions API)
// ==========================================
app.post('/api/ai/content', async (req, res) => {
  const {
    tool = 'instagram_caption',
    toolId = 'ai_insta_caption',
    toolName = 'AI Content Studio',
    prompt,
    language = 'English',
    context = '',
    userId = 'usr_guest',
    userEmail,
    userName,
    requestId,
  } = req.body || {};

  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ success: false, error: 'Prompt is required.' });
  }
  const cleanPrompt = prompt.trim();
  if (cleanPrompt.length > 30_000) {
    return res.status(400).json({
      success: false,
      error: 'Prompt exceeds maximum allowed length (30,000 characters).',
    });
  }

  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  const idemKey = requestId ? `content:${actor.userId}:${requestId}` : '';
  if (idemKey) {
    const cached = processedIdempotencyResults.get(idemKey);
    if (cached) return res.status(cached.statusCode).json(cached.payload);
    if (inFlightRequests.has(idemKey)) {
      return res.status(409).json({ success: false, error: 'Request with this ID is already in progress.' });
    }
    inFlightRequests.add(idemKey);
  }

  let reservation:
    | { ok: true; cost: number; bypassed: boolean; balanceAfter: number }
    | { ok: false; status: number; error: string; balanceAfter: number };
  try {
    reservation = await reserveActorCredits(actor, toolId, toolName, requestId);
    if (!reservation.ok) {
      return res.status(reservation.status).json({
        success: false,
        error: reservation.error,
        creditsBalance: reservation.balanceAfter,
      });
    }

    if (!getGeminiClients()) {
      const refundedBal = await refundActorCredits(
        actor,
        reservation.cost,
        toolName,
        'Gemini API key not configured',
        requestId
      );
      updateProviderStatus('gemini_text', 'configuration_required', 'GEMINI_API_KEY is missing.');
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_text',
        endpoint: '/api/ai/content',
        unitsUsed: 0,
        unitType: 'chars',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: 'GEMINI_API_KEY missing',
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `${toolName}: ${cleanPrompt.slice(0, 36)}`,
        projectType: 'content',
        toolId,
        toolName,
        prompt: cleanPrompt,
        status: 'refunded',
        errorMessage: 'GEMINI_API_KEY is not configured on the server.',
        usedCredits: 0,
      });
      return res.status(503).json({
        success: false,
        status: 'configuration_required',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error:
          'AI Text API is not configured (GEMINI_API_KEY missing in Secrets). Your credits were automatically refunded.',
      });
    }

    try {
      let systemInstruction =
        'You are Vizora Studio AI, an expert multimedia creator, scriptwriter, and digital strategist.';
      let promptText = cleanPrompt;

      if (tool === 'instagram_caption') {
        systemInstruction =
          'Generate 3 high-converting Instagram captions with hooks, story body, CTA, and 20 strategic hashtags.';
        promptText = `Topic: ${cleanPrompt}. Context/Tone: ${context}. Language: ${language}`;
      } else if (tool === 'youtube_title') {
        systemInstruction =
          'Generate 5 high-CTR viral YouTube titles, a compelling video description intro, and 15 SEO keywords/tags.';
        promptText = `Video concept: ${cleanPrompt}. Category: ${context}. Language: ${language}`;
      } else if (tool === 'video_script') {
        systemInstruction =
          'Generate a complete production-ready video script with [0-3s Hook], [Visual Scene Cues], [Voiceover], [B-Roll/SFX], and [Call to Action].';
        promptText = `Topic: ${cleanPrompt}. Style/Length: ${context || '60 seconds'}. Language: ${language}`;
      } else if (tool === 'ad_copy') {
        systemInstruction =
          'Generate 3 high-ROAS advertisement copy variations (Primary Text, Headline, CTA) suitable for Meta Ads, Google Search, and WhatsApp promotions.';
        promptText = `Product/Offer: ${cleanPrompt}. Target Audience/Tone: ${context}. Language: ${language}`;
      } else if (tool === 'product_description') {
        systemInstruction =
          'Write a conversion-focused e-commerce product description with a persuasive headline, 5 benefit-driven bullet points, and SEO keywords.';
        promptText = `Product: ${cleanPrompt}. Platform/Context: ${context}. Language: ${language}`;
      } else if (tool === 'social_ideas') {
        systemInstruction =
          'Generate 10 high-engagement content ideas across Reels, Carousels, and Shorts with hook line and visual concept for each.';
        promptText = `Niche/Brand: ${cleanPrompt}. Audience: ${context}. Language: ${language}`;
      } else if (tool === 'subtitles_generator') {
        systemInstruction =
          'Generate accurate, synchronized SRT format subtitles with timestamps (00:00:01,000 --> 00:00:04,000) in the requested language (including bilingual English/Hindi/Hinglish when requested).';
        promptText = `Dialogue/Script: ${cleanPrompt}. Language: ${language}. Context: ${context}`;
      } else if (tool === 'video_summary') {
        systemInstruction =
          'Summarize this video transcript into chapter markers with timestamps, key highlights, and a crisp 3-bullet recap.';
        promptText = `Transcript/Content: ${cleanPrompt}. Language: ${language}`;
      } else if (tool === 'thumbnail_ideas') {
        systemInstruction =
          'Provide 4 high-CTR YouTube/Reels thumbnail concepts with Visual Composition, Subject Expression, Bold Text Hook (max 4 words), and Color Palette.';
        promptText = `Video Title / Concept: ${cleanPrompt}. Language: ${language}`;
      } else if (tool === 'silence_removal_plan') {
        systemInstruction =
          'Analyze pacing and create a structured jump-cut edit decision list removing dead air, filler words, and slow transitions.';
        promptText = `Footage notes/transcript: ${cleanPrompt}`;
      } else if (tool === 'audio_cleanup') {
        systemInstruction =
          'You are an audio mastering engineer. Provide a clean, concrete Web Audio / EQ / noise-gate / de-esser / loudness normalization recipe tailored to the described recording.';
        promptText = `Recording notes: ${cleanPrompt}. Target Language/Style: ${language} ${context}`;
      } else if (tool === 'hashtags') {
        systemInstruction =
          'Generate 30 strategic hashtags grouped into: High-reach trending (5), Niche specific (15), Brand/Community (10).';
        promptText = `Niche/Topic: ${cleanPrompt}. Language: ${language}`;
      } else {
        promptText = `Tool: ${toolName}. Request: ${cleanPrompt}. Context: ${context}. Language: ${language}`;
      }

      const result = await generateContentText({ promptText, systemInstruction });

      updateProviderStatus('gemini_text', 'connected');
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_text',
        endpoint: '/api/ai/content',
        unitsUsed: result.length,
        unitType: 'chars',
        estimatedCostUSD: Number(((result.length / 1000) * 0.0005).toFixed(4)),
        vizoraCreditsCharged: reservation.cost,
        status: 'success',
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `${toolName}: ${cleanPrompt.slice(0, 36)}`,
        projectType:
          tool === 'subtitles_generator' ||
          tool === 'silence_removal_plan' ||
          tool === 'video_summary'
            ? 'video'
            : tool === 'audio_cleanup'
            ? 'audio'
            : 'content',
        toolId,
        toolName,
        prompt: cleanPrompt,
        outputText: result,
        status: 'completed',
        usedCredits: reservation.cost,
      });

      const payload = {
        success: true,
        result,
        bypassedCredits: reservation.bypassed,
        creditsUsed: reservation.cost,
        creditsBalance: actor.serverUser.aiCreditsBalance,
        historyItem,
      };
      cacheIdempotencyResult(idemKey, 200, payload);
      return res.json(payload);
    } catch (err: any) {
      console.error('Gemini content generation error:', err);
      const errMsg = formatGeminiError(err, 'Failed to generate AI content.');
      const refundedBal = await refundActorCredits(actor, reservation.cost, toolName, errMsg, requestId);
      updateProviderStatus('gemini_text', 'api_error', errMsg);
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_text',
        endpoint: '/api/ai/content',
        unitsUsed: 0,
        unitType: 'chars',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: errMsg,
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `${toolName}: ${cleanPrompt.slice(0, 36)}`,
        projectType: 'content',
        toolId,
        toolName,
        prompt: cleanPrompt,
        status: 'refunded',
        errorMessage: errMsg,
        usedCredits: 0,
      });

      return res.status(502).json({
        success: false,
        status: 'api_error',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: `${errMsg}${reservation.cost > 0 ? ` (${reservation.cost} credits automatically refunded.)` : ''}`,
      });
    }
  } finally {
    if (idemKey) inFlightRequests.delete(idemKey);
  }
});

// ==========================================
// Audio Catalog, Verified Voices & Streaming Download
// ==========================================
app.get('/api/audio/voices', async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  const result = await fetchVerifiedGoogleVoices(forceRefresh);
  const maleVoices = result.voices.filter((v) => v.gender === 'male');
  const femaleVoices = result.voices.filter((v) => v.gender === 'female');
  return res.json({
    success: true,
    voices: result.voices,
    maleVoices,
    femaleVoices,
    apiAvailableCount: result.apiAvailableCount,
    totalApiVoices: result.totalApiVoices,
    unavailableVoiceIds: result.unavailableVoiceIds,
    source: result.source,
    warning: result.error,
    languages: SUPPORTED_TTS_LANGUAGES,
    styles: VOICE_DELIVERY_STYLES,
    musicPresets: MUSIC_PRESETS,
    lyriaModels: LYRIA_MODELS,
    geminiCircuit: getGeminiTtsCircuitStatus(),
    alternativeProviders: getConfiguredAlternativeTtsProviders(),
    browserFallbackSupported: true,
  });
});

app.get('/api/audio/music/:trackId/download', (req, res) => {
  const { trackId } = req.params;
  const token = String(req.query.token || '');
  const entry = storedAudioTracks.get(trackId);
  if (!entry || Date.now() - entry.createdAt > AUDIO_TRACK_TTL_MS) {
    return res.status(404).json({ success: false, error: 'Audio track not found or expired.' });
  }
  const expected = Buffer.from(entry.token);
  const supplied = Buffer.from(token);
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
    return res.status(403).json({ success: false, error: 'Invalid track access token.' });
  }
  res.setHeader('Content-Type', entry.mimeType);
  res.setHeader('Content-Length', String(entry.buffer.length));
  res.setHeader('Content-Disposition', `inline; filename="${entry.fileName}"`);
  return res.send(entry.buffer);
});

app.get('/api/ai/history', async (req, res) => {
  const actor = await resolveExecutionActor(req, {
    userId: String(req.query.userId || ''),
  });
  if (actor.isGuest) {
    return res.json({ success: true, history: [] });
  }
  const items = serverState.generationHistory.filter((h) => h.userId === actor.userId);
  return res.json({ success: true, history: items });
});

// Simple per-IP throttle for free voice previews
const previewThrottle = new Map<string, number[]>();
app.post('/api/ai/tts/preview', async (req, res) => {
  const { voiceProfileId, voice, language = 'English', style = 'friendly', text } = req.body || {};

  // Strictly validate requested voice actor — never silently substitute
  let selectedActor;
  try {
    selectedActor = resolveStrictVoiceActor(voice, voiceProfileId);
  } catch (valErr: any) {
    return res.status(400).json({
      success: false,
      error: valErr?.message || 'Invalid voice actor selected.',
    });
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
  const now = Date.now();
  const recent = (previewThrottle.get(clientIp) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 12) {
    return res.status(429).json({
      success: false,
      error: 'Too many preview requests in a minute. Please wait a moment.',
    });
  }
  recent.push(now);
  previewThrottle.set(clientIp, recent);

  const previewText =
    typeof text === 'string' && text.trim()
      ? text.trim().slice(0, 220)
      : selectedActor.sampleText;

  // Circuit breaker check: never repeatedly call Gemini when quota is zero
  const circuit = getGeminiTtsCircuitStatus();
  if (!circuit.open && getGeminiClients()) {
    try {
      await fetchVerifiedGoogleVoices(false);
      const speech = await generateSpeechAudio({
        text: previewText,
        voice: selectedActor.providerVoiceId,
        voiceProfileId: selectedActor.id,
        style: String(style || 'friendly'),
        language: String(language || 'English'),
        mode: 'single',
        usePreviewCache: true,
      });
      const durationSec = await probeAudioDuration(speech.audioBuffer, speech.mimeType);
      recordAudioMonitorSuccess('tts', speech.model, selectedActor.displayName);
      return res.json({
        success: true,
        audioDataUrl: speech.audioDataUrl,
        mimeType: speech.mimeType,
        model: speech.model,
        engineUsed: 'gemini-tts',
        engineLabel: 'Gemini AI TTS (Studio Neural)',
        voiceActorId: selectedActor.id,
        voiceActorName: selectedActor.displayName,
        voiceStyleLabel: selectedActor.styleLabel,
        gender: selectedActor.gender,
        durationSec,
        cacheHit: Boolean(speech.cacheHit),
      });
    } catch (err: any) {
      const classified = classifyGoogleApiError(err, 'Voice Preview (TTS)');
      tripGeminiTtsCircuit(classified);
      recordAudioMonitorFailure(
        'tts',
        'gemini-3.8-flash-lite-tts',
        classified.httpStatus,
        classified.category,
        classified.message,
        classified.adminDiagnostic
      );
      // Try Tier 2 alternative provider below before returning fallback hint
      const altTry = await tryAlternativeTtsProviders({
        text: previewText,
        gender: selectedActor.gender,
        language: String(language || 'English'),
      });
      if (altTry.ok) {
        const durationSec = await probeAudioDuration(altTry.result.audioBuffer, altTry.result.mimeType);
        return res.json({
          success: true,
          audioDataUrl: `data:${altTry.result.mimeType};base64,${altTry.result.audioBuffer.toString('base64')}`,
          mimeType: altTry.result.mimeType,
          model: altTry.result.model,
          engineUsed: altTry.result.provider,
          engineLabel: `${altTry.result.providerLabel} (Fallback AI)`,
          voiceActorId: selectedActor.id,
          voiceActorName: selectedActor.displayName,
          voiceStyleLabel: selectedActor.styleLabel,
          gender: selectedActor.gender,
          durationSec,
          fallbackFromGemini: true,
          geminiReason: classified.message,
        });
      }
      return res.status(classified.httpStatus).json({
        success: false,
        status: classified.category === 'quota_zero' ? 'billing_required' : 'api_error',
        errorCategory: classified.category,
        fallbackRecommended: 'browser_speech_synthesis',
        circuit: getGeminiTtsCircuitStatus(),
        error: classified.message,
        adminDiagnostic: classified.adminDiagnostic,
      });
    }
  }

  // Gemini circuit is open OR key missing — try Tier 2 alternative provider cleanly without hammering Gemini
  const alt = await tryAlternativeTtsProviders({
    text: previewText,
    gender: selectedActor.gender,
    language: String(language || 'English'),
  });
  if (alt.ok) {
    const durationSec = await probeAudioDuration(alt.result.audioBuffer, alt.result.mimeType);
    return res.json({
      success: true,
      audioDataUrl: `data:${alt.result.mimeType};base64,${alt.result.audioBuffer.toString('base64')}`,
      mimeType: alt.result.mimeType,
      model: alt.result.model,
      engineUsed: alt.result.provider,
      engineLabel: `${alt.result.providerLabel} (Fallback AI)`,
      voiceActorId: selectedActor.id,
      voiceActorName: selectedActor.displayName,
      voiceStyleLabel: selectedActor.styleLabel,
      gender: selectedActor.gender,
      durationSec,
      fallbackFromGemini: true,
      geminiReason: circuit.reason || 'Gemini TTS unavailable',
    });
  }

  return res.status(circuit.open ? 429 : 503).json({
    success: false,
    status: circuit.category === 'quota_zero' ? 'billing_required' : 'quota_cooldown',
    errorCategory: circuit.category || 'configuration_required',
    fallbackRecommended: 'browser_speech_synthesis',
    circuit,
    error: circuit.open
      ? `Gemini TTS is paused (${circuit.remainingSeconds}s cooldown) after quota limit error. Use Browser Voice Preview for free.`
      : 'No server AI TTS provider is currently available. Use Browser Voice Preview for free.',
  });
});

// ==========================================
// AI Text-to-Speech & Multi-Speaker Dialogue Endpoint (Smart 3-Tier Engine)
// ==========================================
app.post('/api/ai/tts', async (req, res) => {
  const {
    text,
    voice,
    voiceProfileId,
    style = 'friendly',
    language = 'English',
    speed = 1.0,
    pitchSemitones = 0,
    volume = 1.0,
    outputFormat = 'mp3',
    mode,
    toolId = 'ai_voice_gen',
    toolName = 'AI Voice Generator (TTS)',
    userId = 'usr_guest',
    userEmail,
    userName,
    requestId,
  } = req.body || {};

  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ success: false, error: 'Script text is required for TTS.' });
  }
  const cleanText = text.trim();
  if (cleanText.length > 10_000) {
    return res.status(400).json({
      success: false,
      error: 'TTS script exceeds maximum allowed length (10,000 characters).',
    });
  }

  // Strict voice actor validation BEFORE deducting credits (never silently substitutes another voice)
  let selectedActor;
  try {
    selectedActor = resolveStrictVoiceActor(voice, voiceProfileId);
  } catch (valErr: any) {
    return res.status(400).json({
      success: false,
      error: valErr?.message || 'Selected voice actor is invalid.',
    });
  }

  const targetFormat: 'wav' | 'mp3' = outputFormat === 'wav' ? 'wav' : 'mp3';
  const clampedSpeed = Number.isFinite(Number(speed)) ? Math.min(2.0, Math.max(0.5, Number(speed))) : 1.0;
  const clampedPitch = Number.isFinite(Number(pitchSemitones))
    ? Math.min(6, Math.max(-6, Number(pitchSemitones)))
    : 0;
  const clampedVolume = Number.isFinite(Number(volume))
    ? Math.min(1.5, Math.max(0.1, Number(volume)))
    : 1.0;

  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  const idemKey = requestId ? `tts:${actor.userId}:${requestId}` : '';
  if (idemKey) {
    const cached = processedIdempotencyResults.get(idemKey);
    if (cached) return res.status(cached.statusCode).json(cached.payload);
    if (inFlightRequests.has(idemKey)) {
      return res.status(409).json({ success: false, error: 'Request with this ID is already in progress.' });
    }
    inFlightRequests.add(idemKey);
  }

  try {
    const reservation = await reserveActorCredits(actor, toolId, toolName, requestId);
    if (!reservation.ok) {
      return res.status(reservation.status).json({
        success: false,
        error: reservation.error,
        creditsBalance: reservation.balanceAfter,
      });
    }

    const circuit = getGeminiTtsCircuitStatus();
    let audioBuffer: Buffer | null = null;
    let sourceMimeType = 'audio/wav';
    let modelUsed = 'gemini-3.8-flash-lite-tts';
    let engineUsed = 'gemini-tts';
    let engineLabel = 'Gemini AI TTS (Studio Neural)';
    let fallbackReason: string | null = null;
    let lastClassified = null;

    // TIER 1: Gemini AI TTS (only if key exists AND circuit breaker is NOT open)
    if (getGeminiClients() && !circuit.open) {
      try {
        const resolvedMode: 'single' | 'dialogue' =
          mode === 'dialogue' || toolId === 'ai_dialogue_gen' ? 'dialogue' : 'single';
        await fetchVerifiedGoogleVoices(false);
        const speech = await generateSpeechAudio({
          text: cleanText,
          voice: selectedActor.providerVoiceId,
          voiceProfileId: selectedActor.id,
          style,
          language,
          mode: resolvedMode,
        });
        audioBuffer = speech.audioBuffer;
        sourceMimeType = speech.mimeType;
        modelUsed = speech.model;
        updateProviderStatus('gemini_tts', 'connected');
        recordAudioMonitorSuccess('tts', speech.model, selectedActor.displayName);
      } catch (err: any) {
        console.error('Gemini TTS error:', err);
        lastClassified = classifyGoogleApiError(err, 'Gemini TTS');
        tripGeminiTtsCircuit(lastClassified);
        fallbackReason = lastClassified.message;
        updateProviderStatus('gemini_tts', 'api_error', lastClassified.message);
        recordAudioMonitorFailure(
          'tts',
          'gemini-3.8-flash-lite-tts',
          lastClassified.httpStatus,
          lastClassified.category,
          lastClassified.message,
          lastClassified.adminDiagnostic
        );
      }
    } else if (circuit.open) {
      fallbackReason = `Gemini TTS paused (${circuit.remainingSeconds}s cooldown): ${circuit.reason || 'Quota limit reached.'}`;
    } else {
      fallbackReason = 'GEMINI_API_KEY is not configured on the server.';
    }

    // TIER 2: Configured Alternative Server TTS Provider (ElevenLabs / Google Cloud TTS / OpenAI TTS)
    if (!audioBuffer) {
      const alt = await tryAlternativeTtsProviders({
        text: cleanText,
        gender: selectedActor.gender,
        language,
      });
      if (alt.ok) {
        audioBuffer = alt.result.audioBuffer;
        sourceMimeType = alt.result.mimeType;
        modelUsed = alt.result.model;
        engineUsed = alt.result.provider;
        engineLabel = `${alt.result.providerLabel} (Fallback AI)`;
      } else if (alt.errors.length > 0) {
        fallbackReason = `${fallbackReason || 'Gemini unavailable'} | Fallback errors: ${alt.errors.join('; ')}`;
      }
    }

    // Neither Tier 1 nor Tier 2 succeeded → Guarantee FULL automatic credit refund & honest error
    if (!audioBuffer) {
      const errMsg = fallbackReason || 'All server AI TTS engines are currently unavailable.';
      const refundedBal = await refundActorCredits(actor, reservation.cost, toolName, errMsg, requestId);
      const httpStatus =
        lastClassified?.httpStatus ||
        (circuit.open ? 429 : !getGeminiClients() ? 503 : 502);
      const category = lastClassified?.category || circuit.category || 'configuration_required';

      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_tts',
        endpoint: '/api/ai/tts',
        unitsUsed: 0,
        unitType: 'chars',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: errMsg,
      });

      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `Voiceover (${selectedActor.displayName}): ${cleanText.slice(0, 26)}`,
        projectType: 'audio',
        toolId,
        toolName,
        prompt: cleanText,
        status: 'refunded',
        errorMessage: errMsg,
        usedCredits: 0,
        voiceActorId: selectedActor.id,
        voiceActorName: `${selectedActor.displayName} (${selectedActor.styleLabel})`,
        language,
        modelName: modelUsed,
        engineUsed,
        engineLabel,
        creditTransactionId: reservation.transactionId,
        creditStatus: reservation.cost > 0 ? 'refunded' : 'bypassed',
      });

      return res.status(httpStatus).json({
        success: false,
        status: category === 'quota_zero' ? 'billing_required' : circuit.open ? 'quota_cooldown' : 'api_error',
        errorCategory: category,
        circuit: getGeminiTtsCircuitStatus(),
        fallbackRecommended: 'browser_speech_synthesis',
        configuredAlternatives: getConfiguredAlternativeTtsProviders(),
        adminDiagnostic:
          lastClassified?.adminDiagnostic ||
          'Circuit breaker active to avoid repeated failed requests. Add billing quota to GEMINI_API_KEY or configure ELEVENLABS_API_KEY / GOOGLE_TTS_API_KEY / OPENAI_API_KEY in Secrets for automatic server fallback.',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: `${errMsg}${reservation.cost > 0 ? ` (${reservation.cost} credits automatically refunded.)` : ''}`,
      });
    }

    // Apply real FFmpeg DSP (speed, pitch, volume, MP3/WAV export)
    const transformed = await transformAudioBuffer({
      inputBuffer: audioBuffer,
      inputMimeType: sourceMimeType,
      targetFormat,
      speed: clampedSpeed,
      pitchSemitones: clampedPitch,
      volume: clampedVolume,
    });

    const finalDataUrl = `data:${transformed.mimeType};base64,${transformed.buffer.toString('base64')}`;

    recordProviderUsage({
      userId: actor.userId,
      providerId: engineUsed === 'gemini-tts' ? 'gemini_tts' : engineUsed,
      endpoint: '/api/ai/tts',
      unitsUsed: cleanText.length,
      unitType: 'chars',
      estimatedCostUSD: Number(((cleanText.length / 1000) * 0.002).toFixed(4)),
      vizoraCreditsCharged: reservation.cost,
      status: 'success',
    });

    const creditStatus: 'deducted' | 'bypassed' | 'free' = reservation.bypassed
      ? 'bypassed'
      : reservation.cost > 0
      ? 'deducted'
      : 'free';

    const historyItem = recordGenerationHistory({
      userId: actor.userId,
      projectName:
        mode === 'dialogue' || toolId === 'ai_dialogue_gen'
          ? `Dialogue (${selectedActor.displayName}): ${cleanText.slice(0, 26)}`
          : `Voiceover (${selectedActor.styleLabel}): ${cleanText.slice(0, 26)}`,
      projectType: 'audio',
      toolId,
      toolName,
      prompt: cleanText,
      previewUrl: transformed.buffer.length <= INLINE_AUDIO_MAX_BYTES ? finalDataUrl : undefined,
      outputText: `Generated ${language} audio via ${engineLabel} using ${selectedActor.styleLabel} (${selectedActor.displayName}) — ${clampedSpeed.toFixed(2)}x, pitch ${clampedPitch >= 0 ? '+' : ''}${clampedPitch}st, vol ${Math.round(clampedVolume * 100)}%.`,
      status: 'completed',
      usedCredits: reservation.cost,
      voiceActorId: selectedActor.id,
      voiceActorName: `${selectedActor.styleLabel} (${selectedActor.displayName})`,
      language,
      modelName: modelUsed,
      engineUsed,
      engineLabel,
      durationSec: transformed.durationSec ?? undefined,
      mimeType: transformed.mimeType,
      creditTransactionId: reservation.transactionId,
      creditStatus,
    });

    const payload = {
      success: true,
      audioDataUrl: finalDataUrl,
      mimeType: transformed.mimeType,
      format: targetFormat,
      model: modelUsed,
      engineUsed,
      engineLabel,
      fallbackUsed: engineUsed !== 'gemini-tts',
      fallbackReason: engineUsed !== 'gemini-tts' ? fallbackReason : undefined,
      voiceActorId: selectedActor.id,
      voiceActorName: selectedActor.displayName,
      voiceStyleLabel: selectedActor.styleLabel,
      gender: selectedActor.gender,
      durationSec: transformed.durationSec,
      dspApplied: transformed.dspApplied,
      bypassedCredits: reservation.bypassed,
      creditsUsed: reservation.cost,
      creditTransactionId: reservation.transactionId,
      creditsBalance: actor.serverUser.aiCreditsBalance,
      historyItem,
    };
    cacheIdempotencyResult(idemKey, 200, payload);
    return res.json(payload);
  } finally {
    if (idemKey) inFlightRequests.delete(idemKey);
  }
});

// ==========================================
// AI Audio Transcription & Subtitles (ASR v1beta + Timed Structuring)
// ==========================================
app.post('/api/ai/transcribe', async (req, res) => {
  const {
    audioBase64,
    mimeType = 'audio/mp3',
    dialogueText,
    language = 'Hindi & English (Bilingual)',
    toolId = 'ai_auto_captions',
    toolName = 'AI Auto Captions',
    userId = 'usr_guest',
    userEmail,
    userName,
    requestId,
  } = req.body || {};

  const hasAudio = typeof audioBase64 === 'string' && audioBase64.trim().length > 0;
  const cleanDialogue = typeof dialogueText === 'string' ? dialogueText.trim() : '';

  if (!hasAudio && !cleanDialogue) {
    return res.status(400).json({
      success: false,
      error: 'Please upload an audio/video clip or provide dialogue text to transcribe.',
    });
  }
  if (cleanDialogue.length > 30_000) {
    return res.status(400).json({
      success: false,
      error: 'Dialogue text exceeds maximum allowed length (30,000 characters).',
    });
  }

  let validatedAudio: { data: string; mimeType: string } | undefined;
  if (hasAudio) {
    const mediaCheck = parseValidatedMediaInput(audioBase64, mimeType, 'audio', 20 * 1024 * 1024);
    if (!mediaCheck.ok) {
      return res.status(400).json({ success: false, error: mediaCheck.error });
    }
    validatedAudio = { data: mediaCheck.data, mimeType: mediaCheck.mimeType };
  }

  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  const idemKey = requestId ? `transcribe:${actor.userId}:${requestId}` : '';
  if (idemKey) {
    const cached = processedIdempotencyResults.get(idemKey);
    if (cached) return res.status(cached.statusCode).json(cached.payload);
    if (inFlightRequests.has(idemKey)) {
      return res.status(409).json({ success: false, error: 'Request with this ID is already in progress.' });
    }
    inFlightRequests.add(idemKey);
  }

  try {
    const reservation = await reserveActorCredits(actor, toolId, toolName, requestId);
    if (!reservation.ok) {
      return res.status(reservation.status).json({
        success: false,
        error: reservation.error,
        creditsBalance: reservation.balanceAfter,
      });
    }

    if (!getGeminiClients()) {
      const refundedBal = await refundActorCredits(
        actor,
        reservation.cost,
        toolName,
        'GEMINI_API_KEY missing',
        requestId
      );
      updateProviderStatus('gemini_asr', 'configuration_required', 'GEMINI_API_KEY is missing.');
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_asr',
        endpoint: '/api/ai/transcribe',
        unitsUsed: 0,
        unitType: 'segments',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: 'GEMINI_API_KEY missing',
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `Subtitles: ${(cleanDialogue || 'Audio Track').slice(0, 32)}`,
        projectType: 'video',
        toolId,
        toolName,
        prompt: cleanDialogue || 'Uploaded audio track',
        status: 'refunded',
        errorMessage: 'GEMINI_API_KEY is not configured.',
        usedCredits: 0,
      });
      return res.status(503).json({
        success: false,
        status: 'configuration_required',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: 'Speech Recognition API is not configured. Credits automatically refunded.',
      });
    }

    try {
      const output = await transcribeOrCaptionAudio({
        audioData: validatedAudio,
        dialogueText: cleanDialogue,
        language,
      });

      updateProviderStatus('gemini_asr', 'connected');
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_asr',
        endpoint: '/api/ai/transcribe',
        unitsUsed: output.segments.length || 1,
        unitType: 'segments',
        estimatedCostUSD: 0.001,
        vizoraCreditsCharged: reservation.cost,
        status: 'success',
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `Subtitles (${language})`,
        projectType: 'video',
        toolId,
        toolName,
        prompt: cleanDialogue || 'Audio file transcription',
        outputText: output.srt || output.text,
        status: 'completed',
        usedCredits: reservation.cost,
      });

      const payload = {
        success: true,
        text: output.text,
        segments: output.segments,
        srt: output.srt,
        bypassedCredits: reservation.bypassed,
        creditsUsed: reservation.cost,
        creditsBalance: actor.serverUser.aiCreditsBalance,
        historyItem,
      };
      cacheIdempotencyResult(idemKey, 200, payload);
      return res.json(payload);
    } catch (err: any) {
      console.error('Transcription error:', err);
      const errMsg = formatGeminiError(err, 'Speech recognition failed.');
      const refundedBal = await refundActorCredits(actor, reservation.cost, toolName, errMsg, requestId);
      updateProviderStatus('gemini_asr', 'api_error', errMsg);
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_asr',
        endpoint: '/api/ai/transcribe',
        unitsUsed: 0,
        unitType: 'segments',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: errMsg,
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `Subtitles (${language})`,
        projectType: 'video',
        toolId,
        toolName,
        prompt: cleanDialogue || 'Audio file transcription',
        status: 'refunded',
        errorMessage: errMsg,
        usedCredits: 0,
      });

      return res.status(502).json({
        success: false,
        status: 'api_error',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: `${errMsg}${reservation.cost > 0 ? ` (${reservation.cost} credits automatically refunded.)` : ''}`,
      });
    }
  } finally {
    if (idemKey) inFlightRequests.delete(idemKey);
  }
});

// ==========================================
// AI Image Generation & Editing Endpoint (Interactions API)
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
    userId = 'usr_guest',
    userEmail,
    userName,
    requestId,
  } = req.body || {};

  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ success: false, error: 'Image prompt is required.' });
  }
  const cleanPrompt = prompt.trim();
  if (cleanPrompt.length > 4_000) {
    return res.status(400).json({
      success: false,
      error: 'Image prompt exceeds maximum allowed length (4,000 characters).',
    });
  }

  let validatedImage: { data: string; mimeType: string } | undefined;
  if (typeof imageBase64 === 'string' && imageBase64.trim()) {
    const imgCheck = parseValidatedMediaInput(imageBase64, imageMimeType, 'image', 15 * 1024 * 1024);
    if (!imgCheck.ok) {
      return res.status(400).json({ success: false, error: imgCheck.error });
    }
    validatedImage = { data: imgCheck.data, mimeType: imgCheck.mimeType };
  }

  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  const idemKey = requestId ? `image:${actor.userId}:${requestId}` : '';
  if (idemKey) {
    const cached = processedIdempotencyResults.get(idemKey);
    if (cached) return res.status(cached.statusCode).json(cached.payload);
    if (inFlightRequests.has(idemKey)) {
      return res.status(409).json({ success: false, error: 'Request with this ID is already in progress.' });
    }
    inFlightRequests.add(idemKey);
  }

  try {
    const reservation = await reserveActorCredits(actor, toolId, toolName, requestId);
    if (!reservation.ok) {
      return res.status(reservation.status).json({
        success: false,
        error: reservation.error,
        creditsBalance: reservation.balanceAfter,
      });
    }

    if (!getGeminiClients()) {
      const refundedBal = await refundActorCredits(
        actor,
        reservation.cost,
        toolName,
        'GEMINI_API_KEY missing',
        requestId
      );
      updateProviderStatus('gemini_image', 'configuration_required', 'GEMINI_API_KEY is missing.');
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_image',
        endpoint: '/api/ai/image',
        unitsUsed: 0,
        unitType: 'image',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: 'GEMINI_API_KEY missing',
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `${toolName}: ${cleanPrompt.slice(0, 32)}`,
        projectType: 'image',
        toolId,
        toolName,
        prompt: cleanPrompt,
        status: 'refunded',
        errorMessage: 'GEMINI_API_KEY is not configured.',
        usedCredits: 0,
      });
      return res.status(503).json({
        success: false,
        status: 'configuration_required',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: 'AI Image API is not configured (GEMINI_API_KEY missing). Credits automatically refunded.',
      });
    }

    try {
      const imgResult = await generateOrEditImage({
        prompt: cleanPrompt,
        aspectRatio,
        style,
        operation,
        sourceImage: validatedImage,
      });

      updateProviderStatus('gemini_image', 'connected');
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_image',
        endpoint: '/api/ai/image',
        unitsUsed: 1,
        unitType: 'image',
        estimatedCostUSD: 0.03,
        vizoraCreditsCharged: reservation.cost,
        status: 'success',
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `${toolName}: ${cleanPrompt.slice(0, 32)}`,
        projectType: 'image',
        toolId,
        toolName,
        prompt: cleanPrompt,
        previewUrl: imgResult.imageUrl,
        outputText: `Synthesized ${imgResult.aspectRatio} ${style} image.`,
        status: 'completed',
        usedCredits: reservation.cost,
      });

      const payload = {
        success: true,
        imageUrl: imgResult.imageUrl,
        aspectRatio: imgResult.aspectRatio,
        bypassedCredits: reservation.bypassed,
        creditsUsed: reservation.cost,
        creditsBalance: actor.serverUser.aiCreditsBalance,
        historyItem,
      };
      cacheIdempotencyResult(idemKey, 200, payload);
      return res.json(payload);
    } catch (err: any) {
      console.error('Gemini image error:', err);
      const errMsg = formatGeminiError(
        err,
        'Image generation failed or requires a billing-enabled GEMINI_API_KEY.'
      );
      const paidReq = isPaidKeyRequiredMessage(errMsg);
      const refundedBal = await refundActorCredits(actor, reservation.cost, toolName, errMsg, requestId);
      updateProviderStatus('gemini_image', 'api_error', errMsg);
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_image',
        endpoint: '/api/ai/image',
        unitsUsed: 0,
        unitType: 'image',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: errMsg,
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `${toolName}: ${cleanPrompt.slice(0, 32)}`,
        projectType: 'image',
        toolId,
        toolName,
        prompt: cleanPrompt,
        status: 'refunded',
        errorMessage: errMsg,
        usedCredits: 0,
      });

      return res.status(502).json({
        success: false,
        status: paidReq ? 'billing_required' : 'api_error',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: `${errMsg}${reservation.cost > 0 ? ` (${reservation.cost} credits automatically refunded.)` : ''}`,
      });
    }
  } finally {
    if (idemKey) inFlightRequests.delete(idemKey);
  }
});

// ==========================================
// AI Music Generation (Lyria 4 / 3 Clip / 3 Pro / 3.5 via v1beta Interactions)
// ==========================================
app.post('/api/ai/music', async (req, res) => {
  const {
    prompt,
    mood = 'commercial',
    presetId,
    model = 'lyria-4',
    outputFormat = 'wav',
    toolId = 'ai_music_gen',
    toolName = 'AI Music & BGM Generator (Lyria)',
    userId = 'usr_guest',
    userEmail,
    userName,
    requestId,
  } = req.body || {};

  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ success: false, error: 'Music prompt is required.' });
  }
  const cleanPrompt = prompt.trim();
  if (cleanPrompt.length > 2_000) {
    return res.status(400).json({
      success: false,
      error: 'Music prompt exceeds maximum allowed length (2,000 characters).',
    });
  }

  const allowedModelIds = new Set(LYRIA_MODELS.map((m) => m.id));
  const selectedModel = String(model || 'lyria-4').trim();
  if (!allowedModelIds.has(selectedModel as any)) {
    return res.status(400).json({
      success: false,
      error: `Unsupported Lyria model "${selectedModel}". Supported models: ${Array.from(allowedModelIds).join(', ')}.`,
    });
  }

  const targetFormat: 'wav' | 'mp3' = outputFormat === 'mp3' ? 'mp3' : 'wav';
  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  const idemKey = requestId ? `music:${actor.userId}:${requestId}` : '';
  if (idemKey) {
    const cached = processedIdempotencyResults.get(idemKey);
    if (cached) return res.status(cached.statusCode).json(cached.payload);
    if (inFlightRequests.has(idemKey)) {
      return res.status(409).json({ success: false, error: 'A music generation request with this ID is already in progress.' });
    }
    inFlightRequests.add(idemKey);
  }

  try {
    const reservation = await reserveActorCredits(actor, toolId, toolName, requestId);
    if (!reservation.ok) {
      return res.status(reservation.status).json({
        success: false,
        error: reservation.error,
        creditsBalance: reservation.balanceAfter,
      });
    }

    if (!getGeminiClients()) {
      const refundedBal = await refundActorCredits(
        actor,
        reservation.cost,
        toolName,
        'GEMINI_API_KEY missing',
        requestId
      );
      updateProviderStatus('lyria_music', 'configuration_required', 'GEMINI_API_KEY is missing.');
      recordAudioMonitorFailure(
        'music',
        selectedModel,
        503,
        'configuration_required',
        'GEMINI_API_KEY is not configured.'
      );
      recordProviderUsage({
        userId: actor.userId,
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
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        error: 'AI Music API is not configured (GEMINI_API_KEY missing in Secrets). Credits refunded.',
      });
    }

    try {
      const track = await generateMusicTrack({
        prompt: cleanPrompt,
        mood,
        presetId,
        model: selectedModel,
        outputFormat: targetFormat,
      });

      const processed = await transformAudioBuffer({
        inputBuffer: track.audioBuffer,
        inputMimeType: track.mimeType,
        targetFormat,
      });

      const isInlineSafe = processed.buffer.length <= INLINE_AUDIO_MAX_BYTES;
      const fileExt = targetFormat === 'mp3' ? 'mp3' : 'wav';
      const streamInfo = saveTrackForStreaming({
        buffer: processed.buffer,
        mimeType: processed.mimeType,
        fileName: `vizora_lyria_${Date.now()}.${fileExt}`,
        userId: actor.userId,
      });
      const audioUrl = isInlineSafe
        ? `data:${processed.mimeType};base64,${processed.buffer.toString('base64')}`
        : streamInfo.downloadUrl;

      updateProviderStatus('lyria_music', 'connected');
      recordAudioMonitorSuccess('music', track.model);
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'lyria_music',
        endpoint: '/api/ai/music',
        unitsUsed: processed.durationSec || 30,
        unitType: 'seconds',
        estimatedCostUSD: track.model === 'lyria-3-clip-preview' ? 0.04 : 0.08,
        vizoraCreditsCharged: reservation.cost,
        status: 'success',
      });

      const creditStatus: 'deducted' | 'bypassed' | 'free' = reservation.bypassed
        ? 'bypassed'
        : reservation.cost > 0
        ? 'deducted'
        : 'free';

      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `AI Music (${track.presetLabel}): ${cleanPrompt.slice(0, 26)}`,
        projectType: 'audio',
        toolId,
        toolName,
        prompt: cleanPrompt,
        previewUrl: audioUrl,
        outputText: track.lyrics || `Generated ${track.presetLabel} track via ${track.model} (${fileExt.toUpperCase()}).`,
        status: 'completed',
        usedCredits: reservation.cost,
        modelName: track.model,
        durationSec: processed.durationSec ?? undefined,
        mimeType: processed.mimeType,
        creditTransactionId: reservation.transactionId,
        creditStatus,
      });

      const payload = {
        success: true,
        audioDataUrl: audioUrl,
        downloadUrl: streamInfo.downloadUrl,
        mimeType: processed.mimeType,
        format: targetFormat,
        model: track.model,
        presetLabel: track.presetLabel,
        durationSec: processed.durationSec,
        lyrics: track.lyrics,
        bypassedCredits: reservation.bypassed,
        creditsUsed: reservation.cost,
        creditTransactionId: reservation.transactionId,
        creditsBalance: actor.serverUser.aiCreditsBalance,
        historyItem,
      };
      cacheIdempotencyResult(idemKey, 200, payload);
      return res.json(payload);
    } catch (err: any) {
      console.error('Lyria music error:', err);
      const classified = classifyGoogleApiError(err, `Lyria Music (${selectedModel})`);
      const refundedBal = await refundActorCredits(
        actor,
        reservation.cost,
        toolName,
        classified.message,
        requestId
      );
      updateProviderStatus('lyria_music', 'api_error', classified.message);
      recordAudioMonitorFailure(
        'music',
        selectedModel,
        classified.httpStatus,
        classified.category,
        classified.message,
        classified.adminDiagnostic
      );
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'lyria_music',
        endpoint: '/api/ai/music',
        unitsUsed: 0,
        unitType: 'track',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: classified.message,
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `AI Music (${selectedModel}): ${cleanPrompt.slice(0, 26)}`,
        projectType: 'audio',
        toolId,
        toolName,
        prompt: cleanPrompt,
        status: 'refunded',
        errorMessage: classified.message,
        usedCredits: 0,
        modelName: selectedModel,
        creditTransactionId: reservation.transactionId,
        creditStatus: reservation.cost > 0 ? 'refunded' : 'bypassed',
      });
      const responseCode = classified.httpStatus >= 400 && classified.httpStatus < 600 ? classified.httpStatus : 502;
      return res.status(responseCode).json({
        success: false,
        status: classified.category === 'quota_zero' ? 'billing_required' : 'api_error',
        errorCategory: classified.category,
        model: selectedModel,
        adminDiagnostic: classified.adminDiagnostic,
        vertexFallbackConfigured: isVertexLyria2Configured(),
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: `${classified.message}${reservation.cost > 0 ? ` (${reservation.cost} credits automatically refunded.)` : ''}`,
      });
    }
  } finally {
    if (idemKey) inFlightRequests.delete(idemKey);
  }
});

// ==========================================
// AI Video Generation (Async Background Omni Flash on v1beta + Job Polling)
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
    userId = 'usr_guest',
    userEmail,
    userName,
    requestId,
  } = req.body || {};

  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ success: false, error: 'Video prompt is required.' });
  }
  const cleanPrompt = prompt.trim();
  if (cleanPrompt.length > 4_000) {
    return res.status(400).json({
      success: false,
      error: 'Video prompt exceeds maximum allowed length (4,000 characters).',
    });
  }

  let validatedImage: { data: string; mimeType: string } | undefined;
  if (typeof imageBase64 === 'string' && imageBase64.trim()) {
    const imgCheck = parseValidatedMediaInput(imageBase64, imageMimeType, 'image', 15 * 1024 * 1024);
    if (!imgCheck.ok) {
      return res.status(400).json({ success: false, error: imgCheck.error });
    }
    validatedImage = { data: imgCheck.data, mimeType: imgCheck.mimeType };
  }

  const normalizedParams = normalizeVideoParams({ aspectRatio, duration, resolution });
  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  const idemKey = requestId ? `video:${actor.userId}:${requestId}` : '';
  if (idemKey) {
    const cached = processedIdempotencyResults.get(idemKey);
    if (cached) return res.status(cached.statusCode).json(cached.payload);
    if (inFlightRequests.has(idemKey)) {
      return res.status(409).json({ success: false, error: 'Request with this ID is already in progress.' });
    }
    inFlightRequests.add(idemKey);
  }

  try {
    const reservation = await reserveActorCredits(actor, toolId, toolName, requestId);
    if (!reservation.ok) {
      return res.status(reservation.status).json({
        success: false,
        error: reservation.error,
        creditsBalance: reservation.balanceAfter,
      });
    }

    if (!getGeminiClients()) {
      const refundedBal = await refundActorCredits(
        actor,
        reservation.cost,
        toolName,
        'GEMINI_API_KEY missing',
        requestId
      );
      updateProviderStatus('gemini_video', 'configuration_required', 'GEMINI_API_KEY is missing.');
      return res.status(503).json({
        success: false,
        status: 'configuration_required',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        error: 'AI Video API is not configured (GEMINI_API_KEY missing in Secrets). Credits refunded.',
      });
    }

    try {
      const jobCreated = await createVideoGenerationJob({
        prompt: cleanPrompt,
        aspectRatio: normalizedParams.aspectRatio,
        duration: normalizedParams.duration,
        resolution: normalizedParams.resolution,
        sourceImage: validatedImage,
      });

      if (jobCreated.videoUrl) {
        updateProviderStatus('gemini_video', 'connected');
        recordProviderUsage({
          userId: actor.userId,
          providerId: 'gemini_video',
          endpoint: '/api/ai/video',
          unitsUsed: 1,
          unitType: 'clip',
          estimatedCostUSD: 0.25,
          vizoraCreditsCharged: reservation.cost,
          status: 'success',
        });

        const historyItem = recordGenerationHistory({
          userId: actor.userId,
          projectName: `AI Video: ${cleanPrompt.slice(0, 32)}`,
          projectType: 'video',
          toolId,
          toolName,
          prompt: cleanPrompt,
          outputText: `Generated ${jobCreated.aspectRatio} ${jobCreated.resolution} AI video clip.`,
          status: 'completed',
          usedCredits: reservation.cost,
        });

        const payload = {
          success: true,
          status: 'completed',
          jobId: jobCreated.jobId,
          videoUrl: jobCreated.videoUrl,
          bypassedCredits: reservation.bypassed,
          creditsUsed: reservation.cost,
          creditsBalance: actor.serverUser.aiCreditsBalance,
          historyItem,
        };
        cacheIdempotencyResult(idemKey, 200, payload);
        return res.json(payload);
      }

      serverState.aiVideoJobs[jobCreated.jobId] = {
        jobId: jobCreated.jobId,
        interactionId: jobCreated.jobId,
        userId: actor.userId,
        isAdmin: actor.isAdmin,
        toolId,
        toolName,
        cost: reservation.cost,
        prompt: cleanPrompt,
        aspectRatio: jobCreated.aspectRatio,
        resolution: jobCreated.resolution,
        requestId,
        status: 'processing',
        createdAt: new Date().toISOString(),
      };
      persistServerState();

      return res.json({
        success: true,
        status: 'processing',
        jobId: jobCreated.jobId,
        bypassedCredits: reservation.bypassed,
        creditsUsed: reservation.cost,
        creditsBalance: actor.serverUser.aiCreditsBalance,
      });
    } catch (err: any) {
      console.error('Gemini Omni Video error:', err);
      const errMsg = formatGeminiError(err, 'AI video generation failed.');
      const paidReq = isPaidKeyRequiredMessage(errMsg);
      const refundedBal = await refundActorCredits(actor, reservation.cost, toolName, errMsg, requestId);
      updateProviderStatus('gemini_video', 'api_error', errMsg);
      recordProviderUsage({
        userId: actor.userId,
        providerId: 'gemini_video',
        endpoint: '/api/ai/video',
        unitsUsed: 0,
        unitType: 'clip',
        estimatedCostUSD: 0,
        vizoraCreditsCharged: 0,
        status: 'refunded',
        errorMessage: errMsg,
      });
      const historyItem = recordGenerationHistory({
        userId: actor.userId,
        projectName: `AI Video: ${cleanPrompt.slice(0, 32)}`,
        projectType: 'video',
        toolId,
        toolName,
        prompt: cleanPrompt,
        status: 'refunded',
        errorMessage: errMsg,
        usedCredits: 0,
      });
      return res.status(502).json({
        success: false,
        status: paidReq ? 'billing_required' : 'api_error',
        refunded: reservation.cost > 0,
        creditsBalance: refundedBal,
        historyItem,
        error: `${errMsg}${reservation.cost > 0 ? ` (${reservation.cost} credits automatically refunded.)` : ''}`,
      });
    }
  } finally {
    if (idemKey) inFlightRequests.delete(idemKey);
  }
});

app.get('/api/ai/jobs/:jobId', async (req, res) => {
  const { jobId } = req.params;
  if (!jobId) {
    return res.status(400).json({ success: false, error: 'Missing jobId parameter.' });
  }

  const job = serverState.aiVideoJobs[jobId];
  const supa = getSupabaseAdmin();
  if (job && supa && UUID_REGEX.test(job.userId)) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminSess = bearer ? adminSessions.get(bearer) : undefined;
    if (!adminSess || adminSess.expiresAt < Date.now()) {
      const jwtUser = await verifyCustomerJwtIfPresent(req);
      if (!jwtUser || jwtUser.id !== job.userId) {
        return res.status(403).json({ success: false, error: 'Unauthorized to poll this video job.' });
      }
    }
  }

  if (job?.status === 'completed' && job.videoUrl) {
    const userRec = ensureUserRecord(job.userId);
    return res.json({
      success: true,
      status: 'completed',
      jobId,
      videoUrl: job.videoUrl,
      creditsBalance: userRec.aiCreditsBalance,
    });
  }
  if (job?.status === 'failed') {
    const userRec = ensureUserRecord(job.userId);
    return res.json({
      success: true,
      status: 'failed',
      jobId,
      refunded: job.cost > 0,
      creditsBalance: userRec.aiCreditsBalance,
      error: job.errorMessage || 'Video generation failed.',
    });
  }

  if (!getGeminiClients()) {
    return res.status(503).json({ success: false, error: 'GEMINI_API_KEY is not configured.' });
  }

  // Coalesce concurrent polls for the same jobId so refunds/completions never double-fire
  let pollPromise = inFlightVideoPolls.get(jobId);
  if (!pollPromise) {
    pollPromise = (async () => {
      try {
        const pollRes = await pollVideoGenerationJob(jobId);
        if (pollRes.status === 'completed' && pollRes.videoUrl) {
          updateProviderStatus('gemini_video', 'connected');
          if (job && job.status === 'processing') {
            job.status = 'completed';
            job.videoUrl = pollRes.videoUrl;
            recordProviderUsage({
              userId: job.userId,
              providerId: 'gemini_video',
              endpoint: '/api/ai/video',
              unitsUsed: 1,
              unitType: 'clip',
              estimatedCostUSD: 0.25,
              vizoraCreditsCharged: job.cost,
              status: 'success',
            });
            const historyItem = recordGenerationHistory({
              userId: job.userId,
              projectName: `AI Video: ${job.prompt.slice(0, 32)}`,
              projectType: 'video',
              toolId: job.toolId,
              toolName: job.toolName,
              prompt: job.prompt,
              outputText: `Generated ${job.aspectRatio} ${job.resolution} AI video clip.`,
              status: 'completed',
              usedCredits: job.cost,
            });
            persistServerState();
            const userRec = ensureUserRecord(job.userId);
            return {
              statusCode: 200,
              body: {
                success: true,
                status: 'completed',
                jobId,
                videoUrl: pollRes.videoUrl,
                creditsBalance: userRec.aiCreditsBalance,
                historyItem,
              },
            };
          }
          return {
            statusCode: 200,
            body: { success: true, status: 'completed', jobId, videoUrl: pollRes.videoUrl },
          };
        }

        if (pollRes.status === 'failed') {
          const errMsg = formatGeminiError(pollRes.errorMessage, 'AI video job failed.');
          let refundedBal: number | undefined;
          let historyItem: any;
          if (job && job.status === 'processing') {
            job.status = 'failed';
            job.errorMessage = errMsg;
            const userRec = ensureUserRecord(job.userId);
            const actor: ExecutionActor = {
              userId: job.userId,
              email: userRec.email,
              isAdmin: job.isAdmin,
              isGuest: false,
              serverUser: userRec,
            };
            refundedBal = await refundActorCredits(actor, job.cost, job.toolName, errMsg, job.requestId);
            historyItem = recordGenerationHistory({
              userId: job.userId,
              projectName: `AI Video: ${job.prompt.slice(0, 32)}`,
              projectType: 'video',
              toolId: job.toolId,
              toolName: job.toolName,
              prompt: job.prompt,
              status: 'refunded',
              errorMessage: errMsg,
              usedCredits: 0,
            });
            persistServerState();
          }
          return {
            statusCode: 200,
            body: {
              success: true,
              status: 'failed',
              jobId,
              refunded: Boolean(job && job.cost > 0),
              creditsBalance: refundedBal,
              historyItem,
              error: `${errMsg}${job && job.cost > 0 ? ` (${job.cost} credits automatically refunded.)` : ''}`,
            },
          };
        }

        return { statusCode: 200, body: { success: true, status: 'processing', jobId } };
      } catch (err: any) {
        return {
          statusCode: 502,
          body: {
            success: false,
            error: formatGeminiError(err, 'Failed to poll AI video job.'),
          },
        };
      } finally {
        inFlightVideoPolls.delete(jobId);
      }
    })();
    inFlightVideoPolls.set(jobId, pollPromise);
  }

  const outcome = await pollPromise;
  return res.status(outcome.statusCode).json(outcome.body);
});

// ==========================================
// Payment Verification Endpoint (Creates Verified Order + Payment + Subscription)
// ==========================================
app.post('/api/payment/verify', async (req, res) => {
  const {
    paymentMethod = 'razorpay',
    orderId,
    transactionRef,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    amount,
    planId,
    userId,
    userName,
    userEmail,
    planName,
  } = req.body || {};

  if (!orderId || !planId) {
    return res.status(400).json({ success: false, error: 'Missing payment verification details.' });
  }

  const catalogEntry = getPlanCatalogEntry(String(planId));
  if (!catalogEntry) {
    return res.status(400).json({ success: false, error: `Unknown subscription plan or credit pack: ${planId}.` });
  }

  const requestedAmount = Number(amount);
  if (Number.isFinite(requestedAmount) && requestedAmount !== catalogEntry.priceINR) {
    return res.status(400).json({
      success: false,
      error: `Payment amount mismatch for ${catalogEntry.name}. Expected ₹${catalogEntry.priceINR}.`,
    });
  }

  const cleanRef = String(razorpayPaymentId || transactionRef || '').trim();
  if (paymentMethod === 'upi') {
    if (!cleanRef || cleanRef.length < 10 || !/^[a-zA-Z0-9_-]{10,40}$/.test(cleanRef)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid UPI UTR / Bank Reference number (minimum 10 alphanumeric characters).',
      });
    }
  }

  // Optional strict Razorpay HMAC-SHA256 verification when live RAZORPAY_KEY_SECRET is set
  const rzpSecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (paymentMethod === 'razorpay' && rzpSecret && !serverState.adminSettings.testMode) {
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        error: 'Missing Razorpay signature fields for live gateway verification.',
      });
    }
    const expectedSig = crypto
      .createHmac('sha256', rzpSecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    if (!safeCompareStrings(expectedSig, String(razorpaySignature))) {
      return res.status(400).json({
        success: false,
        error: 'Invalid Razorpay HMAC payment signature.',
      });
    }
  }

  // Duplicate payment / replay protection in server state
  const dupLocal = serverState.payments.find(
    (p) => p.orderId === String(orderId) || (cleanRef && p.transactionRef === cleanRef && p.status === 'verified')
  );
  if (dupLocal) {
    return res.status(409).json({
      success: false,
      error: `Duplicate payment detected (Order ${dupLocal.orderId}). Credits were already allocated.`,
    });
  }

  const actor = await resolveExecutionActor(req, { userId, userEmail, userName });
  if (actor.isGuest) {
    return res.status(401).json({
      success: false,
      error: 'Please sign in before completing payment verification.',
    });
  }

  const resolvedUserId = actor.userId;
  const resolvedEmail = String(actor.email || userEmail || 'customer@vizoracreative.com').trim();
  const resolvedName = String(userName || resolvedEmail.split('@')[0] || 'Creator').trim();

  const receiptId = `VIZ-REC-${Date.now().toString().slice(-6)}`;
  const verifiedAt = new Date().toISOString();
  const txRef = cleanRef || `TXN_${Date.now()}`;
  const finalAmount = catalogEntry.priceINR;
  const finalPlanName = catalogEntry.name || String(planName || planId);
  const creditsDelta = catalogEntry.credits || 0;
  const durationMonths = catalogEntry.durationMonths || 1;
  const expiresAt = new Date(Date.now() + durationMonths * 30 * 24 * 60 * 60 * 1000).toISOString();

  let paymentRecord: any = {
    id: `pay_${Date.now()}`,
    orderId: String(orderId),
    receiptId,
    userId: resolvedUserId,
    userEmail: resolvedEmail,
    planId: String(planId),
    planName: finalPlanName,
    amountINR: finalAmount,
    paymentMethod: paymentMethod === 'upi' ? 'upi' : 'razorpay',
    status: 'verified',
    transactionRef: txRef,
    timestamp: verifiedAt,
    merchantUpiId: serverState.adminSettings.merchantUpiId,
  };

  let orderRecord: any = {
    id: `ord_${Date.now()}`,
    orderNumber: String(orderId),
    userId: resolvedUserId,
    customerName: resolvedName,
    customerEmail: resolvedEmail,
    serviceName: finalPlanName,
    planId: String(planId),
    amountINR: finalAmount,
    paymentMethod: paymentMethod === 'upi' ? 'upi' : 'razorpay',
    status: 'completed',
    transactionRef: txRef,
    notes: `Verified via ${paymentMethod.toUpperCase()} (${receiptId})`,
    createdAt: verifiedAt,
    updatedAt: verifiedAt,
  };

  let nextBalance = actor.serverUser.aiCreditsBalance + creditsDelta;
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(resolvedUserId)) {
    try {
      // Check Supabase for duplicate order/transaction reference before inserting
      const { data: existingSupaPay } = await supa
        .from('payments')
        .select('id')
        .or(`order_id.eq.${String(orderId)},transaction_ref.eq.${txRef}`)
        .limit(1)
        .maybeSingle();

      if (existingSupaPay) {
        return res.status(409).json({
          success: false,
          error: 'Duplicate transaction reference or order ID detected.',
        });
      }

      const [{ data: ordRow, error: ordErr }, { data: payRow, error: payErr }] = await Promise.all([
        supa
          .from('orders')
          .insert({
            order_number: String(orderId),
            user_id: resolvedUserId,
            customer_name: resolvedName,
            customer_email: resolvedEmail,
            service_name: finalPlanName,
            plan_id: String(planId),
            amount_inr: finalAmount,
            payment_method: paymentMethod === 'upi' ? 'upi' : 'razorpay',
            status: 'completed',
            transaction_ref: txRef,
            notes: orderRecord.notes,
          })
          .select()
          .single(),
        supa
          .from('payments')
          .insert({
            user_id: resolvedUserId,
            user_email: resolvedEmail,
            order_id: String(orderId),
            receipt_id: receiptId,
            plan_id: String(planId),
            plan_name: finalPlanName,
            amount_inr: finalAmount,
            payment_method: paymentMethod === 'upi' ? 'upi' : 'razorpay',
            status: 'verified',
            transaction_ref: txRef,
            merchant_upi_id: serverState.adminSettings.merchantUpiId,
            notes: `Activated ${finalPlanName}`,
          })
          .select()
          .single(),
      ]);

      if (ordErr) return res.status(500).json({ success: false, error: ordErr.message });
      if (payErr) return res.status(500).json({ success: false, error: payErr.message });

      if (ordRow) orderRecord = { ...orderRecord, id: ordRow.id, createdAt: ordRow.created_at, updatedAt: ordRow.updated_at };
      if (payRow) paymentRecord = { ...paymentRecord, id: payRow.id, timestamp: payRow.created_at };

      if (!String(planId).startsWith('credits_')) {
        await supa.from('subscriptions').insert({
          user_id: resolvedUserId,
          plan_id: String(planId),
          plan_name: finalPlanName,
          status: 'active',
          expires_at: expiresAt,
        });
      }

      if (creditsDelta > 0) {
        const { data: wallet } = await supa
          .from('credit_wallets')
          .select('balance, total_earned')
          .eq('user_id', resolvedUserId)
          .maybeSingle();
        nextBalance = Number(wallet?.balance || 0) + creditsDelta;
        await supa
          .from('credit_wallets')
          .upsert({
            user_id: resolvedUserId,
            balance: nextBalance,
            total_earned: Number(wallet?.total_earned || 0) + creditsDelta,
            updated_at: verifiedAt,
          });
        await supa.from('credit_transactions').insert({
          user_id: resolvedUserId,
          tool_name: finalPlanName,
          amount: creditsDelta,
          type: 'purchase',
          balance_after: nextBalance,
          description: `Activated ${finalPlanName} (${receiptId})`,
          reference_id: receiptId,
        });
      }
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Supabase billing sync failed.' });
    }
  }

  actor.serverUser.aiCreditsBalance = nextBalance;
  if (!String(planId).startsWith('credits_')) {
    actor.serverUser.subscriptionPlanId = planId as ServerUser['subscriptionPlanId'];
    actor.serverUser.subscriptionStatus = 'active';
    actor.serverUser.subscriptionExpiry = expiresAt;
  }

  serverState.payments.unshift(paymentRecord);
  serverState.orders.unshift(orderRecord);
  persistServerState();

  return res.json({
    success: true,
    verified: true,
    receiptId,
    transactionRef: txRef,
    verifiedAt,
    creditsAdded: creditsDelta,
    newBalance: nextBalance,
    payment: paymentRecord,
    order: orderRecord,
    message: 'Payment successfully verified by Vizora Merchant Gateway.',
  });
});

// ==========================================
// Public Website Settings (Non-secret fields only)
// ==========================================
app.get('/api/public/settings', (_req, res) => {
  return res.json({
    success: true,
    settings: {
      businessName: serverState.adminSettings.businessName,
      supportPhone: serverState.adminSettings.supportPhone,
      announcementBanner: serverState.adminSettings.announcementBanner,
    },
  });
});

// ==========================================
// Admin Authentication & Role-Based Access
// ==========================================
app.get('/api/admin/auth/status', async (_req, res) => {
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const supa = getSupabaseAdmin();
  let supabaseAdminExists = false;
  if (supa) {
    try {
      const { count } = await supa
        .from('user_roles')
        .select('user_id', { count: 'exact', head: true })
        .in('role', ['admin', 'super_admin']);
      supabaseAdminExists = Boolean(count && count > 0);
    } catch {
      // ignore if tables not migrated yet
    }
  }
  const initialized = envConfigured || Boolean(serverState.adminPasscodeHash) || supabaseAdminExists;
  return res.json({
    success: true,
    initialized,
    envPasscodeConfigured: envConfigured,
    supabaseConnected: Boolean(supa),
    supabaseAdminExists,
    requiresEmail: true,
  });
});

app.get('/api/admin/auth/me', requireAdmin, (req, res) => {
  const session = (req as Request & { adminSession?: AdminSessionRecord }).adminSession;
  return res.json({
    success: true,
    admin: session
      ? {
          username: session.username || session.email,
          email: session.email,
          role: session.role,
          supabaseUserId: session.supabaseUserId,
        }
      : null,
  });
});

app.post('/api/admin/auth/setup', async (req, res) => {
  const { username, email, password, passcode } = req.body || {};
  const supa = getSupabaseAdmin();
  let supabaseAdminExists = false;
  if (supa) {
    try {
      const { count } = await supa
        .from('user_roles')
        .select('user_id', { count: 'exact', head: true })
        .in('role', ['admin', 'super_admin']);
      supabaseAdminExists = Boolean(count && count > 0);
    } catch {
      // ignore
    }
  }

  if (process.env.ADMIN_PASSCODE || serverState.adminPasscodeHash || supabaseAdminExists) {
    return res.status(409).json({
      success: false,
      error: 'Admin account is already configured. Please sign in.',
    });
  }

  const rawIdentifier = String(username || email || '').trim();
  const cleanPass = String(password || passcode || '').trim();
  if (!rawIdentifier || rawIdentifier.length < 3) {
    return res.status(400).json({
      success: false,
      error: 'Admin username or email must be at least 3 characters.',
    });
  }
  if (!cleanPass || cleanPass.length < 6) {
    return res.status(400).json({
      success: false,
      error: 'Admin password must be at least 6 characters.',
    });
  }

  const cleanUsername = rawIdentifier.includes('@')
    ? rawIdentifier.split('@')[0]
    : rawIdentifier;
  const resolvedEmail = deriveAdminEmail(rawIdentifier, email);

  const { hash, salt } = hashPasscode(cleanPass);
  serverState.adminUsername = cleanUsername.toLowerCase();
  serverState.adminEmail = resolvedEmail;
  serverState.adminRole = 'admin';
  serverState.adminPasscodeHash = hash;
  serverState.adminPasscodeSalt = salt;

  let supabaseUserId: string | undefined;
  let supabaseSession: { access_token: string; refresh_token: string } | undefined;

  if (supa) {
    try {
      const provisioned = await ensureSupabaseAdminAccount({
        supa,
        username: cleanUsername,
        email: resolvedEmail,
        password: cleanPass,
        role: 'admin',
      });
      supabaseUserId = provisioned.userId;

      const anonClient = getSupabaseAnonAuthClient();
      if (anonClient) {
        const { data: signInData } = await anonClient.auth.signInWithPassword({
          email: provisioned.email,
          password: cleanPass,
        });
        if (signInData?.session) {
          supabaseSession = {
            access_token: signInData.session.access_token,
            refresh_token: signInData.session.refresh_token,
          };
        }
      }
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to create initial Supabase admin account.',
      });
    }
  }

  persistServerState();

  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, {
    username: cleanUsername,
    email: resolvedEmail,
    role: 'admin',
    supabaseUserId,
    createdAt: Date.now(),
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });

  return res.json({
    success: true,
    token,
    admin: {
      username: cleanUsername,
      email: resolvedEmail,
      role: 'admin',
      supabaseUserId,
    },
    ...(supabaseSession ? { supabaseSession } : {}),
    message: 'Initial admin account created and secured.',
  });
});

app.post('/api/admin/auth/login', async (req, res) => {
  const { username, email, password, passcode } = req.body || {};
  const rawIdentifier = String(username || email || '').trim();
  const cleanIdentifier = rawIdentifier.toLowerCase();
  const cleanPass = String(password || passcode || '').trim();

  if (!cleanIdentifier || !cleanPass) {
    return res.status(400).json({
      success: false,
      error: 'Admin username and password are required.',
    });
  }

  const supa = getSupabaseAdmin();
  const anonClient = getSupabaseAnonAuthClient();
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const envUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  // 1. Primary path: Real Supabase Auth + user_roles verification when Supabase is configured
  if (supa && anonClient) {
    let targetEmail = await resolveAdminEmailByIdentifier(supa, cleanIdentifier);

    // If env ADMIN_PASSCODE is configured and matches and Supabase admin hasn't been created yet, provision once
    if (
      !targetEmail &&
      envPass &&
      safeCompareStrings(cleanPass, envPass) &&
      (!envUsername || safeCompareStrings(cleanIdentifier, envUsername))
    ) {
      const derived = deriveAdminEmail(rawIdentifier, envEmail);
      await ensureSupabaseAdminAccount({
        supa,
        username: rawIdentifier,
        email: derived,
        password: cleanPass,
        role: 'admin',
      });
      targetEmail = derived;
    }

    if (!targetEmail) {
      return res.status(401).json({
        success: false,
        error: 'Invalid admin username or password.',
      });
    }

    const { data: authData, error: authErr } = await anonClient.auth.signInWithPassword({
      email: targetEmail,
      password: cleanPass,
    });

    if (authErr || !authData?.user || !authData?.session) {
      return res.status(401).json({
        success: false,
        error: 'Invalid admin username or password.',
      });
    }

    const [{ data: roleRow }, { data: profileRow }] = await Promise.all([
      supa.from('user_roles').select('role').eq('user_id', authData.user.id).maybeSingle(),
      supa.from('profiles').select('name, status').eq('id', authData.user.id).maybeSingle(),
    ]);

    const dbRole = roleRow?.role;
    if (dbRole !== 'admin' && dbRole !== 'super_admin') {
      return res.status(403).json({
        success: false,
        error: 'Access denied: customer accounts cannot access the Admin Dashboard.',
      });
    }

    if (profileRow?.status === 'suspended') {
      return res.status(403).json({
        success: false,
        error: 'This administrator account is suspended.',
      });
    }

    const assignedRole: AdminRole = dbRole === 'super_admin' ? 'super_admin' : 'admin';
    const resolvedUsername =
      (authData.user.user_metadata?.username as string) ||
      profileRow?.name ||
      rawIdentifier;

    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, {
      username: resolvedUsername,
      email: authData.user.email || targetEmail,
      role: assignedRole,
      supabaseUserId: authData.user.id,
      createdAt: Date.now(),
      expiresAt: Date.now() + 8 * 60 * 60 * 1000,
    });

    return res.json({
      success: true,
      token,
      admin: {
        username: resolvedUsername,
        email: authData.user.email || targetEmail,
        role: assignedRole,
        supabaseUserId: authData.user.id,
      },
      supabaseSession: {
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
      },
      expiresInSeconds: 8 * 3600,
    });
  }

  // 2. Server-verified scrypt / env fallback when Supabase Service Role is not yet configured in Secrets
  let validPass = false;
  let validIdentifier = false;
  const assignedRole: AdminRole = serverState.adminRole || 'admin';
  let resolvedEmail = cleanIdentifier.includes('@') ? cleanIdentifier : deriveAdminEmail(cleanIdentifier);
  let resolvedUsername = rawIdentifier;

  if (envPass) {
    validPass = safeCompareStrings(cleanPass, envPass);
    if (envUsername && safeCompareStrings(cleanIdentifier, envUsername)) {
      validIdentifier = true;
      resolvedUsername = process.env.ADMIN_USERNAME!.trim();
      resolvedEmail = envEmail || deriveAdminEmail(resolvedUsername);
    } else if (envEmail && safeCompareStrings(cleanIdentifier, envEmail)) {
      validIdentifier = true;
      resolvedEmail = envEmail;
    } else if (serverState.adminUsername && safeCompareStrings(cleanIdentifier, serverState.adminUsername.toLowerCase())) {
      validIdentifier = true;
      resolvedUsername = serverState.adminUsername;
      resolvedEmail = serverState.adminEmail || deriveAdminEmail(resolvedUsername);
    } else if (serverState.adminEmail && safeCompareStrings(cleanIdentifier, serverState.adminEmail.toLowerCase())) {
      validIdentifier = true;
      resolvedEmail = serverState.adminEmail;
    } else if (!envUsername && !envEmail && !serverState.adminUsername && !serverState.adminEmail) {
      validIdentifier = cleanIdentifier.length >= 3;
    }
  } else if (serverState.adminPasscodeHash && serverState.adminPasscodeSalt) {
    validPass = verifyPasscode(cleanPass, serverState.adminPasscodeHash, serverState.adminPasscodeSalt);
    if (serverState.adminUsername && safeCompareStrings(cleanIdentifier, serverState.adminUsername.toLowerCase())) {
      validIdentifier = true;
      resolvedUsername = serverState.adminUsername;
      resolvedEmail = serverState.adminEmail || deriveAdminEmail(resolvedUsername);
    } else if (serverState.adminEmail && safeCompareStrings(cleanIdentifier, serverState.adminEmail.toLowerCase())) {
      validIdentifier = true;
      resolvedEmail = serverState.adminEmail;
      resolvedUsername = serverState.adminUsername || rawIdentifier;
    } else if (!serverState.adminUsername && !serverState.adminEmail) {
      validIdentifier = cleanIdentifier.length >= 3;
      serverState.adminUsername = cleanIdentifier;
      persistServerState();
    }
  } else {
    return res.status(412).json({
      success: false,
      error: 'Admin account not yet initialized. Complete first-run setup.',
    });
  }

  if (!validPass || !validIdentifier) {
    return res.status(401).json({
      success: false,
      error: 'Invalid admin username or password.',
    });
  }

  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, {
    username: resolvedUsername,
    email: resolvedEmail,
    role: assignedRole,
    createdAt: Date.now(),
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });

  return res.json({
    success: true,
    token,
    admin: { username: resolvedUsername, email: resolvedEmail, role: assignedRole },
    expiresInSeconds: 8 * 3600,
  });
});

app.post('/api/admin/auth/change-password', requireAdmin, requireRole('admin', 'super_admin'), async (req, res) => {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    return res.status(409).json({
      success: false,
      error: 'ADMIN_PASSCODE is managed via environment Secrets. Update it in Secrets settings.',
    });
  }
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || String(newPassword).trim().length < 6) {
    return res.status(400).json({
      success: false,
      error: 'Current password and new password (min 6 chars) are required.',
    });
  }
  const session = (req as Request & { adminSession?: AdminSessionRecord }).adminSession;
  const supa = getSupabaseAdmin();

  if (supa && session?.supabaseUserId) {
    const anon = getSupabaseAnonAuthClient();
    if (anon) {
      const { error: checkErr } = await anon.auth.signInWithPassword({
        email: session.email,
        password: String(currentPassword).trim(),
      });
      if (checkErr) {
        return res.status(401).json({ success: false, error: 'Current admin password is incorrect.' });
      }
    }
    const { error: updErr } = await supa.auth.admin.updateUserById(session.supabaseUserId, {
      password: String(newPassword).trim(),
    });
    if (updErr) {
      return res.status(500).json({ success: false, error: updErr.message });
    }
  } else {
    if (!serverState.adminPasscodeHash || !serverState.adminPasscodeSalt) {
      return res.status(400).json({ success: false, error: 'Admin password store missing.' });
    }
    const validCurrent = verifyPasscode(
      String(currentPassword).trim(),
      serverState.adminPasscodeHash,
      serverState.adminPasscodeSalt
    );
    if (!validCurrent) {
      return res.status(401).json({ success: false, error: 'Current admin password is incorrect.' });
    }
  }

  const { hash, salt } = hashPasscode(String(newPassword).trim());
  serverState.adminPasscodeHash = hash;
  serverState.adminPasscodeSalt = salt;
  persistServerState();
  return res.json({ success: true, message: 'Admin password updated securely.' });
});

app.post('/api/admin/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) adminSessions.delete(token);
  return res.json({ success: true });
});

app.post('/api/admin/auth/supabase-exchange', async (req, res) => {
  const supa = getSupabaseAdmin();
  if (!supa) {
    return res.status(503).json({
      success: false,
      error: 'Server SUPABASE_SERVICE_ROLE_KEY is not configured. Use Admin Username & Password sign-in.',
    });
  }
  const authHeader = req.headers.authorization || '';
  const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!accessToken) {
    return res.status(401).json({ success: false, error: 'Supabase access token required.' });
  }

  const { data: userData, error: userErr } = await supa.auth.getUser(accessToken);
  if (userErr || !userData?.user) {
    return res.status(401).json({ success: false, error: 'Invalid or expired Supabase session.' });
  }

  const { data: roleRow } = await supa
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  const dbRole = roleRow?.role;
  if (dbRole !== 'admin' && dbRole !== 'super_admin') {
    return res.status(403).json({
      success: false,
      error: 'Access denied: customer accounts cannot access the Admin Dashboard.',
    });
  }

  const token = crypto.randomBytes(32).toString('hex');
  const assignedRole: AdminRole = dbRole === 'super_admin' ? 'super_admin' : 'admin';
  const username =
    (userData.user.user_metadata?.username as string) ||
    (userData.user.user_metadata?.full_name as string) ||
    userData.user.email ||
    'Admin';

  adminSessions.set(token, {
    username,
    email: userData.user.email || 'admin@vizoracreative.com',
    role: assignedRole,
    supabaseUserId: userData.user.id,
    createdAt: Date.now(),
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  });

  return res.json({
    success: true,
    token,
    admin: {
      username,
      email: userData.user.email,
      role: assignedRole,
      supabaseUserId: userData.user.id,
    },
    expiresInSeconds: 8 * 3600,
  });
});

// ==========================================
// Protected Admin Management APIs (Role-Checked)
// ==========================================
app.get('/api/admin/overview', requireAdmin, requireRole('admin', 'super_admin'), async (req, res) => {
  const session = (req as Request & { adminSession?: AdminSessionRecord }).adminSession;
  const supa = getSupabaseAdmin();

  if (supa) {
    try {
      const [profRes, rolesRes, walletRes, subRes, ordRes, enqRes, payRes, projRes, mfRes, tktRes, histRes, txnRes, notifRes] =
        await Promise.all([
          supa.from('profiles').select('*').order('created_at', { ascending: false }),
          supa.from('user_roles').select('*'),
          supa.from('credit_wallets').select('*'),
          supa.from('subscriptions').select('*').order('created_at', { ascending: false }),
          supa.from('orders').select('*').order('created_at', { ascending: false }),
          supa.from('enquiries').select('*').order('created_at', { ascending: false }),
          supa.from('payments').select('*').order('created_at', { ascending: false }),
          supa.from('projects').select('*').order('updated_at', { ascending: false }),
          supa.from('media_files').select('*').order('created_at', { ascending: false }),
          supa.from('support_tickets').select('*').order('created_at', { ascending: false }),
          supa.from('generation_history').select('*').order('created_at', { ascending: false }).limit(250),
          supa.from('credit_transactions').select('*').order('created_at', { ascending: false }).limit(250),
          supa.from('notifications').select('*').order('created_at', { ascending: false }),
        ]);

      const roleMap = new Map<string, string>();
      (rolesRes.data || []).forEach((r: any) => roleMap.set(r.user_id, r.role));
      const walletMap = new Map<string, number>();
      (walletRes.data || []).forEach((w: any) => walletMap.set(w.user_id, Number(w.balance || 0)));
      const subMap = new Map<string, any>();
      (subRes.data || []).forEach((s: any) => {
        if (!subMap.has(s.user_id)) subMap.set(s.user_id, s);
      });

      const supaUsers = (profRes.data || []).map((p: any) => {
        const sub = subMap.get(p.id);
        const r = roleMap.get(p.id) || 'customer';
        return {
          id: p.id,
          name: p.name,
          email: p.email,
          role: r === 'admin' || r === 'super_admin' ? 'admin' : 'customer',
          avatarUrl: p.avatar_url || '',
          createdAt: p.created_at,
          subscriptionPlanId: sub?.plan_id || 'free',
          subscriptionStatus: sub?.status || 'active',
          subscriptionExpiry: sub?.expires_at || p.created_at,
          aiCreditsBalance: walletMap.get(p.id) ?? 20,
          storageUsedMB: Number(p.storage_used_mb || 0),
          phone: p.phone || undefined,
          status: p.status || 'active',
          emailVerified: Boolean(p.email_verified),
          lastLoginAt: p.last_login_at || p.created_at,
        };
      });

      return res.json({
        success: true,
        source: 'supabase',
        currentAdmin: session ? { email: session.email, role: session.role } : null,
        users: supaUsers.length > 0 ? supaUsers : serverState.users,
        orders: (ordRes.data || []).map((row: any) => ({
          id: row.id,
          orderNumber: row.order_number,
          userId: row.user_id || '',
          customerName: row.customer_name,
          customerEmail: row.customer_email,
          serviceName: row.service_name,
          planId: row.plan_id || undefined,
          amountINR: Number(row.amount_inr || 0),
          paymentMethod: row.payment_method,
          status: row.status,
          transactionRef: row.transaction_ref || undefined,
          notes: row.notes || undefined,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
        enquiries: (enqRes.data || []).map((row: any) => ({
          id: row.id,
          enquiryCode: row.enquiry_code,
          userId: row.user_id || undefined,
          name: row.name,
          email: row.email,
          phone: row.phone || '',
          service: row.service,
          subject: row.subject,
          message: row.message,
          status: row.status,
          adminNotes: row.admin_notes || undefined,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
        mediaFiles: (mfRes.data || []).map((row: any) => ({
          id: row.id,
          userId: row.user_id,
          projectId: row.project_id || undefined,
          fileName: row.file_name,
          fileType: row.file_type,
          mimeType: row.mime_type,
          fileSizeBytes: Number(row.file_size_bytes || 0),
          storageBucket: row.storage_bucket,
          storagePath: row.storage_path,
          publicUrl: row.public_url,
          createdAt: row.created_at,
        })),
        projects: (projRes.data || []).map((row: any) => ({
          id: row.id,
          userId: row.user_id,
          title: row.title,
          type: row.type,
          thumbnailUrl: row.thumbnail_url || undefined,
          storagePath: row.storage_path || undefined,
          sizeMB: Number(row.size_mb || 0),
          isDraft: Boolean(row.is_draft),
          isTemplate: Boolean(row.is_template),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          data: row.data || {},
        })),
        generationHistory: (histRes.data || []).map((row: any) => ({
          id: row.id,
          userId: row.user_id,
          projectId: row.project_id || undefined,
          projectName: row.project_name,
          projectType: row.project_type,
          toolId: row.tool_id,
          toolName: row.tool_name,
          prompt: row.prompt || '',
          previewUrl: row.preview_url || undefined,
          outputText: row.output_text || undefined,
          status: row.status,
          errorMessage: row.error_message || undefined,
          usedCredits: Number(row.used_credits || 0),
          createdAt: row.created_at,
        })),
        creditTransactions: (txnRes.data || []).map((row: any) => ({
          id: row.id,
          userId: row.user_id,
          toolName: row.tool_name,
          amount: Number(row.amount || 0),
          type: row.type,
          timestamp: row.created_at,
          balanceAfter: Number(row.balance_after || 0),
          description: row.description,
        })),
        payments: (payRes.data || []).map((row: any) => ({
          id: row.id,
          orderId: row.order_id,
          receiptId: row.receipt_id,
          userId: row.user_id,
          userEmail: row.user_email,
          planId: row.plan_id,
          planName: row.plan_name,
          amountINR: Number(row.amount_inr || 0),
          paymentMethod: row.payment_method,
          status: row.status,
          transactionRef: row.transaction_ref,
          timestamp: row.created_at,
          merchantUpiId: row.merchant_upi_id || undefined,
          notes: row.notes || undefined,
        })),
        supportTickets: (tktRes.data || []).map((row: any) => ({
          id: row.id,
          userId: row.user_id || undefined,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
          subject: row.subject,
          message: row.message,
          status: row.status,
          priority: row.priority || 'normal',
          adminReply: row.admin_reply || undefined,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
        notifications: (notifRes.data || []).map((row: any) => ({
          id: row.id,
          userId: row.user_id,
          title: row.title,
          message: row.message,
          kind: row.kind,
          isRead: Boolean(row.is_read),
          createdAt: row.created_at,
        })),
        providerUsageLogs: serverState.providerUsageLogs,
        errorLogs: serverState.providerUsageLogs.filter((l) => l.status !== 'success'),
        aiTools: serverState.aiTools,
        aiProviders: serverState.aiProviders,
        subscriptionPlans: serverState.subscriptionPlans,
        adminSettings: serverState.adminSettings,
      });
    } catch (err) {
      console.warn('Supabase admin overview fallback to server state:', err);
    }
  }

  return res.json({
    success: true,
    source: 'server_state',
    currentAdmin: session ? { email: session.email, role: session.role } : null,
    users: serverState.users,
    orders: serverState.orders,
    enquiries: serverState.enquiries,
    mediaFiles: serverState.mediaFiles,
    projects: serverState.projects,
    generationHistory: serverState.generationHistory,
    creditTransactions: serverState.creditTransactions,
    payments: serverState.payments,
    supportTickets: serverState.supportTickets,
    notifications: serverState.notifications,
    providerUsageLogs: serverState.providerUsageLogs,
    errorLogs: serverState.providerUsageLogs.filter((l) => l.status !== 'success'),
    aiTools: serverState.aiTools,
    aiProviders: serverState.aiProviders,
    subscriptionPlans: serverState.subscriptionPlans,
    adminSettings: serverState.adminSettings,
  });
});

app.patch('/api/admin/customers/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const { status, creditDelta, creditReason } = req.body || {};
  const supa = getSupabaseAdmin();

  let user = serverState.users.find((u) => u.id === id);

  if (supa && UUID_REGEX.test(id)) {
    try {
      const { data: prof } = await supa.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!prof) {
        return res.status(404).json({ success: false, error: 'Customer not found in Supabase.' });
      }
      if (!user) {
        user = ensureUserRecord(prof.id, prof.email, prof.name);
      }

      if (status === 'active' || status === 'suspended') {
        await supa.from('profiles').update({ status }).eq('id', id);
        user.status = status;
      }

      if (typeof creditDelta === 'number' && Number.isFinite(creditDelta) && creditDelta !== 0) {
        const { data: wallet } = await supa
          .from('credit_wallets')
          .select('balance, total_earned')
          .eq('user_id', id)
          .maybeSingle();

        const currentBal = Number(wallet?.balance ?? 20);
        const nextBalance = Math.max(0, currentBal + creditDelta);
        const addedEarned = creditDelta > 0 ? creditDelta : 0;

        await supa.from('credit_wallets').upsert({
          user_id: id,
          balance: nextBalance,
          total_earned: Number(wallet?.total_earned || 20) + addedEarned,
          updated_at: new Date().toISOString(),
        });

        await supa.from('credit_transactions').insert({
          user_id: id,
          tool_name: 'Admin Credit Adjustment',
          amount: creditDelta,
          type: 'admin_adjustment',
          balance_after: nextBalance,
          description: String(creditReason || 'Manual adjustment by administrator'),
        });

        user.aiCreditsBalance = nextBalance;
        serverState.creditTransactions.unshift({
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: user.id,
          toolName: 'Admin Credit Adjustment',
          amount: creditDelta,
          type: 'admin_adjustment',
          timestamp: new Date().toISOString(),
          balanceAfter: nextBalance,
          description: String(creditReason || 'Manual adjustment by administrator'),
        });
      }

      persistServerState();
      return res.json({ success: true, user });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Supabase customer update failed.' });
    }
  }

  if (!user) {
    return res.status(404).json({ success: false, error: 'Customer not found.' });
  }

  if (status === 'active' || status === 'suspended') {
    user.status = status;
  }

  if (typeof creditDelta === 'number' && Number.isFinite(creditDelta) && creditDelta !== 0) {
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

app.put('/api/admin/plans/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const idx = serverState.subscriptionPlans.findIndex((p) => p.id === id);
  if (idx < 0) {
    return res.status(404).json({ success: false, error: 'Subscription plan not found.' });
  }

  const body = req.body || {};
  const current = serverState.subscriptionPlans[idx];
  const updated: ServerPlanConfig = {
    ...current,
    ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
    ...(typeof body.priceINR === 'number' && body.priceINR >= 0 ? { priceINR: body.priceINR } : {}),
    ...(typeof body.durationMonths === 'number' && body.durationMonths >= 1 ? { durationMonths: body.durationMonths } : {}),
    ...(typeof body.durationLabel === 'string' ? { durationLabel: body.durationLabel.trim() } : {}),
    ...(typeof body.aiCreditsPerMonth === 'number' && body.aiCreditsPerMonth >= 0
      ? { aiCreditsPerMonth: body.aiCreditsPerMonth }
      : {}),
    ...(typeof body.storageGB === 'number' && body.storageGB >= 0 ? { storageGB: body.storageGB } : {}),
    ...(body.exportQuality === '720p' || body.exportQuality === '1080p' || body.exportQuality === '4K'
      ? { exportQuality: body.exportQuality }
      : {}),
    ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
    ...(typeof body.buttonLabel === 'string' ? { buttonLabel: body.buttonLabel.trim() } : {}),
    ...(Array.isArray(body.features) ? { features: body.features.map(String) } : {}),
  };
  updated.monthlyEquivalentINR =
    updated.priceINR > 0 && updated.durationMonths > 0
      ? Number((updated.priceINR / updated.durationMonths).toFixed(1))
      : 0;

  serverState.subscriptionPlans[idx] = updated;
  persistServerState();

  const supa = getSupabaseAdmin();
  if (supa) {
    try {
      await supa.from('subscription_plans').upsert({
        id: updated.id,
        name: updated.name,
        price_inr: updated.priceINR,
        duration_months: updated.durationMonths,
        duration_label: updated.durationLabel,
        monthly_equivalent_inr: updated.monthlyEquivalentINR,
        badge: updated.badge || null,
        ai_credits_per_month: updated.aiCreditsPerMonth,
        storage_gb: updated.storageGB,
        export_quality: updated.exportQuality,
        features: updated.features,
        enabled: updated.enabled,
        button_label: updated.buttonLabel,
        updated_at: new Date().toISOString(),
      });
    } catch {
      // keep non-fatal if 006 migration has not yet been applied
    }
  }

  return res.json({ success: true, plan: updated, plans: serverState.subscriptionPlans });
});

app.put('/api/admin/tools', requireAdmin, requireRole('super_admin', 'admin'), (req, res) => {
  const { tools } = req.body || {};
  if (!Array.isArray(tools)) {
    return res.status(400).json({ success: false, error: 'tools array required.' });
  }
  serverState.aiTools = tools.filter((t: any) => !String(t?.toolId || '').startsWith('elevenlabs_'));
  persistServerState();
  return res.json({ success: true, tools: serverState.aiTools });
});

app.get('/api/admin/providers', requireAdmin, requireRole('super_admin', 'admin'), (_req, res) => {
  return res.json({ success: true, providers: serverState.aiProviders });
});

app.post('/api/admin/providers/test', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { providerId } = req.body || {};
  const clients = getGeminiClients();

  const targets = providerId
    ? serverState.aiProviders.filter((p) => p.providerId === providerId)
    : serverState.aiProviders;

  for (const prov of targets) {
    if (prov.providerId === 'gemini_text') {
      if (!clients) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      try {
        await generateContentText({
          promptText: 'Reply with OK.',
          systemInstruction: 'Connectivity test.',
        });
        updateProviderStatus(prov.providerId, 'connected');
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', formatGeminiError(err, 'Text API test failed.'));
      }
      continue;
    }

    if (prov.providerId === 'gemini_tts') {
      if (!clients) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      try {
        await generateSpeechAudio({ text: 'OK.', voice: 'Kore', language: 'English', mode: 'single' });
        updateProviderStatus(prov.providerId, 'connected');
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', formatGeminiError(err, 'TTS API test failed.'));
      }
      continue;
    }

    if (prov.providerId === 'gemini_asr') {
      if (!clients) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      try {
        await transcribeOrCaptionAudio({ dialogueText: 'Hello world.', language: 'English' });
        updateProviderStatus(prov.providerId, 'connected');
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', formatGeminiError(err, 'ASR API test failed.'));
      }
      continue;
    }

    if (prov.providerId === 'gemini_image') {
      if (!clients) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      try {
        await generateOrEditImage({ prompt: 'Minimal blue dot on white', aspectRatio: '1:1' });
        updateProviderStatus(prov.providerId, 'connected');
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', formatGeminiError(err, 'Image API test failed.'));
      }
      continue;
    }

    if (prov.providerId === 'lyria_music') {
      if (!clients) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      if (!providerId) {
        updateProviderStatus(
          prov.providerId,
          prov.status === 'connected' ? 'connected' : 'configuration_required',
          prov.lastError || 'Click Test on Lyria Music specifically to verify paid billing quota > 0.'
        );
        continue;
      }
      try {
        await generateMusicTrack({ prompt: 'Calm ambient sine tone', mood: 'background_music', model: 'lyria-4' });
        updateProviderStatus(prov.providerId, 'connected');
        recordAudioMonitorSuccess('music', 'lyria-4');
      } catch (err: any) {
        const classified = classifyGoogleApiError(err, 'Lyria Music');
        updateProviderStatus(prov.providerId, 'api_error', classified.message);
        recordAudioMonitorFailure('music', 'lyria-4', classified.httpStatus, classified.category, classified.message, classified.adminDiagnostic);
      }
      continue;
    }

    if (prov.providerId === 'gemini_video') {
      if (!clients) {
        updateProviderStatus(prov.providerId, 'configuration_required', 'GEMINI_API_KEY is missing in Secrets.');
        continue;
      }
      if (!providerId) {
        updateProviderStatus(
          prov.providerId,
          prov.status === 'connected' ? 'connected' : 'configuration_required',
          prov.lastError || 'Click Test on Omni Video specifically to verify paid billing access.'
        );
        continue;
      }
      try {
        await createVideoGenerationJob({ prompt: 'Blue wave motion', aspectRatio: '16:9', duration: '5s', resolution: '720p' });
        updateProviderStatus(prov.providerId, 'connected');
      } catch (err: any) {
        updateProviderStatus(prov.providerId, 'api_error', formatGeminiError(err, 'Video API test failed.'));
      }
      continue;
    }

    updateProviderStatus(prov.providerId, 'connected');
  }

  return res.json({ success: true, providers: serverState.aiProviders });
});

// ==========================================
// Admin-Only Audio API Monitoring (NEVER exposes secret API keys)
// ==========================================
app.get('/api/admin/audio/monitor', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  const [health, ffmpeg] = await Promise.all([
    checkAudioApiHealth(forceRefresh),
    checkFfmpegCapabilities(),
  ]);
  const mon = ensureAudioMonitoring();
  const ttsProvider = serverState.aiProviders.find((p) => p.providerId === 'gemini_tts');
  const musicProvider = serverState.aiProviders.find((p) => p.providerId === 'lyria_music');

  return res.json({
    success: true,
    checkedAt: health.checkedAt,
    keyConfigured: health.keyConfigured,
    ffmpegAvailable: ffmpeg.available,
    rubberbandPitchSupport: ffmpeg.hasRubberband,
    tts: {
      status: ttsProvider?.status || (health.keyConfigured ? 'configured' : 'configuration_required'),
      activeModel: mon.lastTtsModel || 'gemini-3.8-flash-lite-tts',
      availableModels: health.ttsModelsAvailable,
      availableVoiceCount: health.availableVoiceCount,
      totalConfiguredVoices: health.totalConfiguredVoices,
      voicesSource: health.voicesSource,
      unavailableVoiceIds: health.unavailableVoiceIds,
      lastSuccessAt: mon.lastTtsSuccessAt || null,
      lastSuccessVoice: mon.lastTtsVoice || null,
      lastError: mon.lastTtsError || ttsProvider?.lastError || null,
      lastErrorCategory: mon.lastTtsErrorCategory || null,
      lastErrorAt: mon.lastTtsErrorAt || null,
      circuitBreaker: getGeminiTtsCircuitStatus(),
      alternativeProvidersConfigured: getConfiguredAlternativeTtsProviders(),
    },
    music: {
      status: musicProvider?.status || (health.keyConfigured ? 'configuration_required' : 'disconnected'),
      activeModel: mon.lastMusicModel || 'lyria-4',
      availableModels: health.lyriaModelsAvailable,
      quotaStatus: mon.lastMusicQuotaStatus || 'unchecked',
      vertexLyria2Configured: health.vertexLyria2Configured,
      lastSuccessAt: mon.lastMusicSuccessAt || null,
      lastError: mon.lastMusicError || musicProvider?.lastError || null,
      lastErrorCategory: mon.lastMusicErrorCategory || null,
      lastErrorAt: mon.lastMusicErrorAt || null,
    },
    healthError: health.error || null,
    failedLogs: mon.failedLogs.slice(0, 25),
  });
});

app.post('/api/admin/audio/reset-circuit', requireAdmin, requireRole('super_admin', 'admin'), (_req, res) => {
  resetGeminiTtsCircuit();
  return res.json({
    success: true,
    circuitBreaker: getGeminiTtsCircuitStatus(),
    message: 'Gemini TTS circuit breaker reset. Next request will re-check live quota.',
  });
});

app.post('/api/admin/audio/test', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const target = String(req.body?.target || 'health');
  const model = String(req.body?.model || 'lyria-4');

  if (target === 'voices' || target === 'health') {
    const health = await checkAudioApiHealth(true);
    return res.json({
      success: !health.error,
      target,
      health,
      message: health.error
        ? health.error
        : `Verified ${health.availableVoiceCount}/${health.totalConfiguredVoices} voice actors, ${health.ttsModelsAvailable.length} TTS models, and ${health.lyriaModelsAvailable.length} Lyria models.`,
    });
  }

  if (target === 'tts') {
    try {
      const result = await generateSpeechAudio({
        text: 'Vizora Audio connectivity test successful.',
        voice: 'Algieba',
        voiceProfileId: 'male_professional_narrator',
        style: 'professional',
        language: 'English',
        mode: 'single',
        usePreviewCache: true,
      });
      updateProviderStatus('gemini_tts', 'connected');
      recordAudioMonitorSuccess('tts', result.model, result.voiceActorName);
      return res.json({
        success: true,
        target: 'tts',
        model: result.model,
        voice: result.voiceActorName,
        cacheHit: Boolean(result.cacheHit),
        message: `TTS connectivity test succeeded (${result.model} • ${result.voiceActorName}).`,
      });
    } catch (err: any) {
      const classified = classifyGoogleApiError(err, 'Admin TTS Test');
      updateProviderStatus('gemini_tts', 'api_error', classified.message);
      recordAudioMonitorFailure('tts', 'gemini-3.8-flash-lite-tts', classified.httpStatus, classified.category, classified.message, classified.adminDiagnostic);
      return res.status(classified.httpStatus).json({
        success: false,
        target: 'tts',
        errorCategory: classified.category,
        error: classified.message,
        adminDiagnostic: classified.adminDiagnostic,
      });
    }
  }

  if (target === 'music') {
    try {
      const result = await generateMusicTrack({
        prompt: 'Short soft ambient synth chord connectivity check.',
        presetId: 'background_music',
        model,
        outputFormat: 'wav',
      });
      updateProviderStatus('lyria_music', 'connected');
      recordAudioMonitorSuccess('music', result.model);
      return res.json({
        success: true,
        target: 'music',
        model: result.model,
        bytes: result.audioBuffer.length,
        message: `Music API connectivity test succeeded (${result.model}, ${result.audioBuffer.length} bytes).`,
      });
    } catch (err: any) {
      const classified = classifyGoogleApiError(err, `Admin Music Test (${model})`);
      updateProviderStatus('lyria_music', 'api_error', classified.message);
      recordAudioMonitorFailure('music', model, classified.httpStatus, classified.category, classified.message, classified.adminDiagnostic);
      return res.status(classified.httpStatus).json({
        success: false,
        target: 'music',
        model,
        errorCategory: classified.category,
        error: classified.message,
        adminDiagnostic: classified.adminDiagnostic,
      });
    }
  }

  return res.status(400).json({ success: false, error: `Unknown test target "${target}".` });
});

app.put('/api/admin/settings', requireAdmin, requireRole('admin', 'super_admin'), (req, res) => {
  const body = req.body || {};
  const allowedUpdates: Partial<ServerState['adminSettings']> = {};
  if (typeof body.businessName === 'string') allowedUpdates.businessName = body.businessName.trim();
  if (typeof body.supportPhone === 'string') allowedUpdates.supportPhone = body.supportPhone.trim();
  if (typeof body.merchantUpiId === 'string') allowedUpdates.merchantUpiId = body.merchantUpiId.trim();
  if (typeof body.merchantName === 'string') allowedUpdates.merchantName = body.merchantName.trim();
  if (typeof body.razorpayKeyId === 'string') allowedUpdates.razorpayKeyId = body.razorpayKeyId.trim();
  if (typeof body.testMode === 'boolean') allowedUpdates.testMode = body.testMode;
  if (typeof body.announcementBanner === 'string') {
    allowedUpdates.announcementBanner = body.announcementBanner.trim();
  }
  serverState.adminSettings = { ...serverState.adminSettings, ...allowedUpdates };
  persistServerState();
  return res.json({ success: true, adminSettings: serverState.adminSettings });
});

app.post('/api/admin/notifications', requireAdmin, requireRole('super_admin', 'admin'), (req, res) => {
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

app.patch('/api/admin/tickets/:id', requireAdmin, requireRole('super_admin', 'admin'), (req, res) => {
  const { id } = req.params;
  const { status, adminReply } = req.body || {};
  const ticket = serverState.supportTickets.find((t) => t.id === id);
  if (!ticket) {
    return res.status(404).json({ success: false, error: 'Ticket not found.' });
  }
  if (status === 'open' || status === 'in_progress' || status === 'resolved') {
    ticket.status = status;
  }
  if (typeof adminReply === 'string') ticket.adminReply = adminReply;
  ticket.updatedAt = new Date().toISOString();
  persistServerState();
  return res.json({ success: true, ticket });
});

app.patch('/api/admin/orders/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body || {};
  const allowedStatuses = ['pending', 'processing', 'completed', 'cancelled', 'refunded'];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ success: false, error: 'Invalid order status.' });
  }

  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(id)) {
    const { data, error } = await supa
      .from('orders')
      .update({ status, ...(typeof notes === 'string' ? { notes: notes.trim() } : {}) })
      .eq('id', id)
      .select()
      .single();
    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true, order: data });
  }

  const order = serverState.orders.find((o) => o.id === id);
  if (!order) return res.status(404).json({ success: false, error: 'Order not found.' });
  order.status = status;
  if (typeof notes === 'string') order.notes = notes.trim();
  order.updatedAt = new Date().toISOString();
  persistServerState();
  return res.json({ success: true, order });
});

app.delete('/api/admin/orders/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(id)) {
    const { error } = await supa.from('orders').delete().eq('id', id);
    if (error) return res.status(500).json({ success: false, error: error.message });
  }
  serverState.orders = serverState.orders.filter((o) => o.id !== id);
  persistServerState();
  return res.json({ success: true });
});

app.patch('/api/admin/enquiries/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const { status, adminNotes } = req.body || {};
  const allowedStatuses = ['new', 'in_review', 'replied', 'resolved', 'closed'];
  if (status && !allowedStatuses.includes(status)) {
    return res.status(400).json({ success: false, error: 'Invalid enquiry status.' });
  }

  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(id)) {
    const { data, error } = await supa
      .from('enquiries')
      .update({
        ...(status ? { status } : {}),
        ...(typeof adminNotes === 'string' ? { admin_notes: adminNotes.trim() } : {}),
      })
      .eq('id', id)
      .select()
      .single();
    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.json({ success: true, enquiry: data });
  }

  const enquiry = serverState.enquiries.find((e) => e.id === id);
  if (!enquiry) return res.status(404).json({ success: false, error: 'Enquiry not found.' });
  if (status) enquiry.status = status;
  if (typeof adminNotes === 'string') enquiry.adminNotes = adminNotes.trim();
  enquiry.updatedAt = new Date().toISOString();
  persistServerState();
  return res.json({ success: true, enquiry });
});

app.delete('/api/admin/enquiries/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(id)) {
    const { error } = await supa.from('enquiries').delete().eq('id', id);
    if (error) return res.status(500).json({ success: false, error: error.message });
  }
  serverState.enquiries = serverState.enquiries.filter((e) => e.id !== id);
  persistServerState();
  return res.json({ success: true });
});

app.delete('/api/admin/projects/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(id)) {
    const { error } = await supa.from('projects').delete().eq('id', id);
    if (error) return res.status(500).json({ success: false, error: error.message });
  }
  serverState.projects = serverState.projects.filter((p) => p.id !== id);
  persistServerState();
  return res.json({ success: true });
});

app.delete('/api/admin/media/:id', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
  const { id } = req.params;
  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(id)) {
    const { data: row } = await supa
      .from('media_files')
      .select('storage_bucket, storage_path')
      .eq('id', id)
      .maybeSingle();
    if (row?.storage_path) {
      await supa.storage.from(row.storage_bucket || 'vizora-media').remove([row.storage_path]).catch(() => {});
    }
    const { error } = await supa.from('media_files').delete().eq('id', id);
    if (error) return res.status(500).json({ success: false, error: error.message });
  }
  serverState.mediaFiles = serverState.mediaFiles.filter((m) => m.id !== id);
  persistServerState();
  return res.json({ success: true });
});

app.get('/api/admin/sql-scripts', requireAdmin, requireRole('admin', 'super_admin'), (_req, res) => {
  const migrationsDir = path.resolve(__dirname, 'supabase', 'migrations');
  const readSql = (filename: string): string => {
    try {
      const target = path.join(migrationsDir, filename);
      if (fs.existsSync(target)) {
        return fs.readFileSync(target, 'utf-8');
      }
    } catch {
      // ignore missing file
    }
    return `-- ${filename} not found`;
  };

  return res.json({
    success: true,
    scripts: {
      schema001: readSql('001_vizora_schema.sql'),
      schema002: readSql('002_creative_studios.sql'),
      admin003: readSql('003_admin_sql.sql'),
      schema004: readSql('004_orders_enquiries_media.sql'),
      schema005: readSql('005_admin_auth_rbac.sql'),
      schema006: readSql('006_credits_plans_rbac.sql'),
    },
  });
});

// ==========================================
// API Fallback & Error Handlers (Registered synchronously for Vercel Serverless + Express)
// ==========================================
app.all('/api/*', (_req, res) => {
  return res.status(404).json({ success: false, error: 'API endpoint not found.' });
});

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

// ==========================================
// Vite Middleware / Static Server (Skipped inside Vercel Serverless Function)
// ==========================================
async function startServer() {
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

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
  });
}

export default app;
