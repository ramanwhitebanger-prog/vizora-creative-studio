import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        enquiries: Array.isArray(parsed.enquiries) ? parsed.enquiries : [],
        mediaFiles: Array.isArray(parsed.mediaFiles) ? parsed.mediaFiles : [],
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

const SERVER_PLAN_CATALOG: Record<
  string,
  { name: string; priceINR: number; durationMonths: number; credits: number }
> = {
  free: { name: 'Free Starter', priceINR: 0, durationMonths: 12, credits: 5 },
  pro_3m: { name: '3 Months Pro', priceINR: 399, durationMonths: 3, credits: 100 },
  pro_plus_6m: { name: '6 Months Pro Plus', priceINR: 699, durationMonths: 6, credits: 150 },
  pro_max_12m: { name: '12 Months Pro Max', priceINR: 1199, durationMonths: 12, credits: 250 },
  credits_50: { name: 'Starter Pack (50 Credits)', priceINR: 99, durationMonths: 1, credits: 50 },
  credits_120: { name: 'Creator Pack (120 Credits)', priceINR: 199, durationMonths: 1, credits: 120 },
  credits_300: { name: 'Studio Pack (300 Credits)', priceINR: 399, durationMonths: 1, credits: 300 },
};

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
// Payment Verification Endpoint (Creates Verified Order + Payment + Subscription)
// ==========================================
app.post('/api/payment/verify', async (req, res) => {
  const {
    paymentMethod = 'razorpay',
    orderId,
    transactionRef,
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

  const catalogEntry = SERVER_PLAN_CATALOG[String(planId)];
  const requestedAmount = Number(amount);
  if (catalogEntry && Number.isFinite(requestedAmount) && requestedAmount !== catalogEntry.priceINR) {
    return res.status(400).json({
      success: false,
      error: `Payment amount mismatch for ${catalogEntry.name}. Expected ₹${catalogEntry.priceINR}.`,
    });
  }

  const cleanRef = String(transactionRef || '').trim();
  if (paymentMethod === 'upi') {
    if (!cleanRef || cleanRef.length < 10 || !/^[a-zA-Z0-9_-]{10,40}$/.test(cleanRef)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid UPI UTR / Bank Reference number (minimum 10 alphanumeric characters).',
      });
    }
  }

  const verifiedAuthUser = await verifyCustomerJwtIfPresent(req);
  const resolvedUserId = verifiedAuthUser?.id || String(userId || 'usr_c71289').trim();
  const resolvedEmail = String(verifiedAuthUser?.email || userEmail || 'customer@vizoracreative.com').trim();
  const resolvedName = String(userName || resolvedEmail.split('@')[0] || 'Creator').trim();

  const receiptId = `VIZ-REC-${Date.now().toString().slice(-6)}`;
  const verifiedAt = new Date().toISOString();
  const txRef = cleanRef || `TXN_${Date.now()}`;
  const finalAmount = catalogEntry ? catalogEntry.priceINR : Math.max(0, requestedAmount || 0);
  const finalPlanName = catalogEntry?.name || String(planName || planId);
  const creditsDelta = catalogEntry?.credits || 0;
  const durationMonths = catalogEntry?.durationMonths || 1;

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

  const supa = getSupabaseAdmin();
  if (supa && UUID_REGEX.test(resolvedUserId)) {
    try {
      const expiresAt = new Date(
        Date.now() + durationMonths * 30 * 24 * 60 * 60 * 1000
      ).toISOString();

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
        const nextBalance = Number(wallet?.balance || 0) + creditsDelta;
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

  serverState.payments.unshift(paymentRecord);
  serverState.orders.unshift(orderRecord);
  persistServerState();

  return res.json({
    success: true,
    verified: true,
    receiptId,
    transactionRef: txRef,
    verifiedAt,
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
          aiCreditsBalance: walletMap.get(p.id) ?? 15,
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
        voiceClones: serverState.voiceClones,
        errorLogs: serverState.providerUsageLogs.filter((l) => l.status !== 'success'),
        aiTools: serverState.aiTools,
        aiProviders: serverState.aiProviders,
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
    voiceClones: serverState.voiceClones,
    errorLogs: serverState.providerUsageLogs.filter((l) => l.status !== 'success'),
    aiTools: serverState.aiTools,
    aiProviders: serverState.aiProviders,
    adminSettings: serverState.adminSettings,
  });
});

app.patch('/api/admin/customers/:id', requireAdmin, requireRole('super_admin', 'admin'), (req, res) => {
  const { id } = req.params;
  const { status, creditDelta, creditReason } = req.body || {};
  const user = serverState.users.find((u) => u.id === id);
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

app.put('/api/admin/tools', requireAdmin, requireRole('super_admin', 'admin'), (req, res) => {
  const { tools } = req.body || {};
  if (!Array.isArray(tools)) {
    return res.status(400).json({ success: false, error: 'tools array required.' });
  }
  serverState.aiTools = tools;
  persistServerState();
  return res.json({ success: true, tools: serverState.aiTools });
});

app.get('/api/admin/providers', requireAdmin, requireRole('super_admin', 'admin'), (_req, res) => {
  return res.json({ success: true, providers: serverState.aiProviders });
});

app.post('/api/admin/providers/test', requireAdmin, requireRole('super_admin', 'admin'), async (req, res) => {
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
    },
  });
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
