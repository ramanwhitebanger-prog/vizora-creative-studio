export type Role = 'customer' | 'admin';

export type PlanId = 'free' | 'pro_3m' | 'pro_plus_6m' | 'pro_max_12m';

export interface SubscriptionPlan {
  id: PlanId;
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

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string;
  createdAt: string;
  subscriptionPlanId: PlanId;
  subscriptionStatus: 'active' | 'expired' | 'trial';
  subscriptionExpiry: string;
  aiCreditsBalance: number;
  storageUsedMB: number;
  phone?: string;
  status?: 'active' | 'suspended';
  emailVerified?: boolean;
  favouriteTools?: string[];
  lastLoginAt?: string;
}

export interface CreditTransaction {
  id: string;
  userId: string;
  toolName: string;
  amount: number;
  type: 'deduction' | 'monthly_refill' | 'purchase' | 'refund' | 'admin_bonus' | 'admin_adjustment';
  timestamp: string;
  balanceAfter: number;
  description: string;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  receiptId: string;
  userId: string;
  userEmail: string;
  planId: PlanId | string;
  planName: string;
  amountINR: number;
  paymentMethod: 'razorpay' | 'upi';
  status: 'verified' | 'failed' | 'refunded';
  transactionRef: string;
  timestamp: string;
  merchantUpiId?: string;
  notes?: string;
}

export type OrderStatus = 'pending' | 'processing' | 'completed' | 'cancelled' | 'refunded';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  serviceName: string;
  planId?: string;
  amountINR: number;
  paymentMethod: 'razorpay' | 'upi' | 'wallet' | 'manual';
  status: OrderStatus;
  transactionRef?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type EnquiryStatus = 'new' | 'in_review' | 'replied' | 'resolved' | 'closed';

export interface EnquiryRecord {
  id: string;
  enquiryCode: string;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  service: string;
  subject: string;
  message: string;
  status: EnquiryStatus;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MediaFileRecord {
  id: string;
  userId: string;
  projectId?: string;
  fileName: string;
  fileType: 'upload' | 'project' | 'image' | 'video' | 'export' | 'audio' | 'avatar';
  mimeType: string;
  fileSizeBytes: number;
  storageBucket: string;
  storagePath: string;
  publicUrl: string;
  createdAt: string;
}

export type ProjectType = 'video' | 'photo' | 'audio' | 'ai' | 'content' | 'design';

export interface BaseProject {
  id: string;
  userId: string;
  title: string;
  type: ProjectType;
  thumbnailUrl?: string;
  storagePath?: string;
  createdAt: string;
  updatedAt: string;
  sizeMB: number;
  isDraft: boolean;
  isTemplate?: boolean;
}

export interface KeyframePoint {
  timeOffset: number;
  scale: number;
  xPercent: number;
  yPercent: number;
  opacity: number;
}

export interface VideoClip {
  id: string;
  name: string;
  sourceUrl: string;
  duration: number;
  startTime: number;
  endTime: number;
  volume: number;
  speed: number;
  speedRampPreset?: 'none' | 'hero' | 'bullet' | 'jump_cut' | 'montage';
  freezeFrameAt?: number;
  rotation?: number;
  reverse?: boolean;
  cropZoom?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  transitionIn?: 'none' | 'fade' | 'slide' | 'zoom' | 'dissolve' | 'flash' | 'glitch';
  keyframes?: KeyframePoint[];
}

export interface AudioTrackItem {
  id: string;
  name: string;
  sourceUrl: string;
  kind: 'music' | 'voiceover' | 'sfx';
  startTime: number;
  duration: number;
  volume: number;
  fadeInSec: number;
  fadeOutSec: number;
  noiseReduction: boolean;
  eqPreset?: 'flat' | 'voice_clarity' | 'bass_boost' | 'podcast_warm' | 'cinema';
}

export interface OverlayTrackItem {
  id: string;
  name: string;
  imageUrl: string;
  kind?: 'image' | 'sticker' | 'pip' | 'design';
  startTime: number;
  endTime: number;
  xPercent: number;
  yPercent: number;
  scale: number;
  opacity: number;
}

export interface TextOverlay {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  color: string;
  bgColor?: string;
  fontFamily?: string;
  animation?: 'none' | 'fade' | 'pop' | 'slide-up' | 'typewriter';
}

export interface SubtitleItem {
  id: string;
  startTime: number;
  endTime: number;
  textEn: string;
  textHi?: string;
  position?: 'bottom' | 'center' | 'top';
  fontSize?: number;
  color?: string;
  bgColor?: string;
  animation?: 'none' | 'karaoke' | 'pop';
}

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';

export interface VideoColorCorrection {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  temperature?: number;
  exposure?: number;
  sharpen?: number;
}

export type VideoCinematicEffect =
  | 'none'
  | 'slow_motion'
  | 'zoom_in'
  | 'zoom_out'
  | 'motion_blur'
  | 'vignette'
  | 'glitch'
  | 'flash'
  | 'shake'
  | 'glow'
  | 'film_grain'
  | 'rgb_split'
  | 'vintage_lut';

export interface VideoProjectData {
  clips: VideoClip[];
  aspectRatio: AspectRatio;
  filter: string;
  lutPreset?: string;
  cinematicEffect?: VideoCinematicEffect;
  colorCorrection?: VideoColorCorrection;
  textOverlays: TextOverlay[];
  subtitles: SubtitleItem[];
  audioTracks?: AudioTrackItem[];
  overlayTracks?: OverlayTrackItem[];
  beatMarkers?: number[];
  audioEnhancement?: {
    voiceBoost: boolean;
    noiseRemoval: boolean;
    normalize: boolean;
    eqPreset?: 'flat' | 'voice_clarity' | 'bass_boost' | 'podcast_warm' | 'cinema';
  };
  backgroundMusicUrl?: string;
  musicVolume: number;
  duration: number;
}

export interface VideoProject extends BaseProject {
  type: 'video';
  data: VideoProjectData;
}

export interface PhotoAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  sepia: number;
  invert: number;
  hueRotate: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  warmth?: number;
  highlights?: number;
  shadows?: number;
  vignette?: number;
  sharpen?: number;
}

export interface PhotoLayer {
  id: string;
  type: 'text' | 'shape' | 'sticker' | 'paint';
  content: string;
  x: number;
  y: number;
  size: number;
  color: string;
  rotation?: number;
  opacity?: number;
  blendMode?: GlobalCompositeOperation;
  width?: number;
  height?: number;
  visible?: boolean;
}

export interface PhotoProjectData {
  imageUrl: string;
  adjustments: PhotoAdjustments;
  filter: string;
  layers: PhotoLayer[];
  width: number;
  height: number;
  paintDataUrl?: string;
}

export interface PhotoProject extends BaseProject {
  type: 'photo';
  data: PhotoProjectData;
}

export interface AudioProjectData {
  audioUrl: string;
  duration: number;
  cutStart: number;
  cutEnd: number;
  volume: number;
  speed: number;
  fadeInSec: number;
  fadeOutSec: number;
  noiseReduction: boolean;
  voiceEnhancement?: boolean;
  normalizeAudio?: boolean;
}

export interface AudioProject extends BaseProject {
  type: 'audio';
  data: AudioProjectData;
}

export interface DesignPageData {
  id: string;
  name: string;
  backgroundColor: string;
  canvasJson: Record<string, unknown>;
  thumbnailUrl?: string;
}

export interface DesignProjectData {
  category: string;
  width: number;
  height: number;
  pages: DesignPageData[];
  activePageIndex: number;
}

export interface DesignProject extends BaseProject {
  type: 'design';
  data: DesignProjectData;
}

export type DesignTemplateCategory =
  | 'Instagram Posts'
  | 'Instagram Stories'
  | 'Instagram Reel Covers'
  | 'Facebook Posts'
  | 'YouTube Thumbnails'
  | 'YouTube Banners'
  | 'Business Posters'
  | 'Promotional Advertisements'
  | 'Festival Posters'
  | 'Wedding Invitations'
  | 'Product Advertisements'
  | 'Visiting Cards'
  | 'Presentations'
  | 'Custom Designs';

export interface DesignTemplate {
  id: string;
  title: string;
  category: DesignTemplateCategory;
  width: number;
  height: number;
  backgroundColor: string;
  accentColor: string;
  badgeText?: string;
  headline: string;
  subheadline: string;
  ctaText?: string;
  enabled: boolean;
  createdAt?: string;
}

export interface AIProjectData {
  tool: string;
  toolId?: string;
  category: 'image' | 'video' | 'audio' | 'content';
  prompt: string;
  language?: string;
  outputResult: string;
  outputImageUrl?: string;
  outputAudioUrl?: string;
  outputVideoUrl?: string;
  creditsUsed: number;
}

export interface AIProject extends BaseProject {
  type: 'ai' | 'content';
  data: AIProjectData;
}

export type Project = VideoProject | PhotoProject | AudioProject | DesignProject | AIProject;

export type SharedMediaType = 'image' | 'video' | 'audio' | 'design' | 'template' | 'export';

export interface SharedMediaItem {
  id: string;
  userId: string;
  title: string;
  mediaType: SharedMediaType;
  sourceStudio: 'design' | 'video' | 'photo' | 'audio' | 'voice' | 'ai' | 'assistant' | 'upload';
  fileFormat: string;
  url: string;
  thumbnailUrl?: string;
  storagePath?: string;
  sizeMB: number;
  width?: number;
  height?: number;
  durationSec?: number;
  tags?: string[];
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ProviderUsageLog {
  id: string;
  userId?: string;
  providerId: string;
  endpoint: string;
  unitsUsed: number;
  unitType: string;
  estimatedCostUSD: number;
  vizoraCreditsCharged: number;
  status: 'success' | 'error' | 'refunded';
  errorMessage?: string;
  createdAt: string;
}

export interface StudioHandoffPayload {
  targetStudio: 'design' | 'video' | 'photo' | 'voice';
  kind: 'image' | 'audio' | 'video' | 'design-layer' | 'video-frame' | 'assistant-campaign';
  title: string;
  url?: string;
  thumbnailUrl?: string;
  text?: string;
  designProject?: DesignProject;
  videoProject?: VideoProject;
  meta?: Record<string, unknown>;
}

export interface CreativeAssistantStep {
  id: string;
  title: string;
  studio: 'ai-content' | 'ai-image' | 'design' | 'voice' | 'video';
  toolId?: string;
  estimatedCredits: number;
  status: 'pending' | 'running' | 'completed' | 'error';
  outputText?: string;
  outputUrl?: string;
  errorMessage?: string;
}

export interface GenerationHistoryItem {
  id: string;
  userId: string;
  projectId?: string;
  projectName: string;
  projectType: 'video' | 'image' | 'audio' | 'content' | 'design';
  toolId: string;
  toolName: string;
  prompt: string;
  previewUrl?: string;
  outputText?: string;
  status: 'completed' | 'failed' | 'refunded' | 'processing';
  errorMessage?: string;
  usedCredits: number;
  createdAt: string;
  sourceData?: Record<string, unknown>;
  voiceActorId?: string;
  voiceActorName?: string;
  language?: string;
  modelName?: string;
  engineUsed?: string;
  engineLabel?: string;
  durationSec?: number;
  mimeType?: string;
  creditTransactionId?: string;
  creditStatus?: 'deducted' | 'refunded' | 'bypassed' | 'free';
}

export interface SavedTemplate {
  id: string;
  userId: string;
  title: string;
  category: 'video' | 'image' | 'audio' | 'content' | 'design';
  description: string;
  aspectRatio?: AspectRatio;
  presetConfig: Record<string, unknown>;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId?: string | null;
  title: string;
  message: string;
  kind: 'info' | 'success' | 'warning' | 'announcement';
  isRead: boolean;
  createdAt: string;
}

export interface AIToolSetting {
  toolId: string;
  toolName: string;
  category: 'video' | 'image' | 'audio' | 'content';
  enabled: boolean;
  creditCost: number;
  providerId: string;
  description: string;
}

export type AIProviderStatus = 'connected' | 'disconnected' | 'configuration_required' | 'api_error';

export interface AIProviderConfig {
  providerId: string;
  displayName: string;
  capability:
    | 'text'
    | 'image'
    | 'video'
    | 'speech'
    | 'asr'
    | 'bg_removal'
    | 'rendering'
    | 'audio_enhance'
    | 'music';
  modelName: string;
  enabled: boolean;
  status: AIProviderStatus;
  lastCheckedAt?: string;
  lastError?: string;
  endpointNote: string;
}

export interface SupabaseConnectionConfig {
  url: string;
  anonKey: string;
  storageBucket: string;
}

export interface SupabaseConnectionTestResult {
  connected: boolean;
  authStatus: 'connected' | 'disconnected' | 'error';
  databaseStatus: 'connected' | 'missing_schema' | 'disconnected' | 'error';
  storageStatus: 'connected' | 'missing_bucket' | 'disconnected' | 'error';
  message: string;
  testedAt: string;
}

export interface ExportItem {
  id: string;
  userId: string;
  projectId?: string;
  title: string;
  fileFormat: string;
  fileSizeMB: number;
  downloadUrl: string;
  projectType: ProjectType;
  exportedAt: string;
  resolution?: string;
  fps?: number;
}

export interface AdminSettings {
  businessName: string;
  supportPhone: string;
  merchantUpiId: string;
  merchantName: string;
  razorpayKeyId: string;
  testMode: boolean;
  announcementBanner?: string;
  creditCosts: {
    bgRemover: number;
    photoEnhancer: number;
    imageUpscaler: number;
    imageGenerator: number;
    autoCaptions: number;
    voiceGenerator: number;
    contentWriter: number;
    audioCleanup: number;
    sfxGenerator?: number;
    voiceClone?: number;
    aiDubbing?: number;
    aiMusic?: number;
    aiVideo?: number;
  };
  enabledStudios?: {
    designStudio: boolean;
    videoStudio: boolean;
    voiceStudio: boolean;
    photoEditor: boolean;
    aiTools: boolean;
    aiAssistant: boolean;
  };
}
