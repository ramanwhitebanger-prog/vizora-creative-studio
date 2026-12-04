import { useState, useEffect } from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import {
  AdminSettings,
  AIToolSetting,
  CreditTransaction,
  DesignProject,
  DesignTemplate,
  EnquiryRecord,
  EnquiryStatus,
  ExportItem,
  GenerationHistoryItem,
  MediaFileRecord,
  NotificationItem,
  OrderRecord,
  OrderStatus,
  PaymentTransaction,
  PlanId,
  Project,
  ProjectType,
  SavedTemplate,
  SharedMediaItem,
  SharedMediaType,
  StudioHandoffPayload,
  SubscriptionPlan,
  SupportTicket,
  User,
} from '../types';
import {
  DEFAULT_AVATARS,
  DEFAULT_TEMPLATES,
  DESIGN_TEMPLATES,
  INITIAL_ADMIN_SETTINGS,
  INITIAL_AI_TOOLS,
  INITIAL_PLANS,
  SAMPLE_MEDIA,
} from './constants';
import { getSupabaseAccessToken, getSupabaseClient } from './supabaseClient';
import {
  deleteMediaFileFromSupabase,
  deleteProjectFromSupabase,
  fetchSessionUserProfileAndRole,
  fetchUserWorkspaceFromSupabase,
  isUuid,
  markNotificationReadInSupabase,
  updateSupabaseProfile,
} from './supabaseData';

const STORAGE_KEYS = {
  USER: 'vizora_current_user',
  ALL_USERS: 'vizora_registered_users',
  PLANS: 'vizora_subscription_plans',
  ADMIN_SETTINGS: 'vizora_admin_settings',
  PROJECTS: 'vizora_user_projects',
  HISTORY: 'vizora_generation_history',
  TEMPLATES: 'vizora_saved_templates',
  DESIGN_TEMPLATES: 'vizora_design_templates',
  MEDIA_LIBRARY: 'vizora_shared_media_library',
  MEDIA_FILES: 'vizora_media_files',
  VOICE_CLONES: 'vizora_voice_clones',
  TICKETS: 'vizora_support_tickets',
  ENQUIRIES: 'vizora_enquiries',
  ORDERS: 'vizora_orders',
  NOTIFICATIONS: 'vizora_notifications',
  AI_TOOLS: 'vizora_ai_tool_settings',
  CREDIT_TXNS: 'vizora_credit_transactions',
  PAYMENTS: 'vizora_payments',
  EXPORTS: 'vizora_exports',
};

// Admin bearer token held strictly in memory (never written to localStorage)
let inMemoryAdminToken: string | null = null;
// Pending cross-studio handoff held cleanly in memory
let pendingStudioHandoff: StudioHandoffPayload | null = null;

export function getAdminAuthToken(): string | null {
  return inMemoryAdminToken;
}

export function setAdminAuthToken(token: string | null): void {
  inMemoryAdminToken = token;
  window.dispatchEvent(new Event('vizora_store_update'));
}

export function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function getRequestAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const adminToken = getAdminAuthToken();
  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
    return headers;
  }
  const supaToken = await getSupabaseAccessToken().catch(() => null);
  if (supaToken) {
    headers.Authorization = `Bearer ${supaToken}`;
  }
  return headers;
}

const DEFAULT_CUSTOMER: User = {
  id: 'usr_c71289',
  name: 'Raman Creator',
  email: 'ramanwhitebanger@gmail.com',
  role: 'customer',
  avatarUrl: DEFAULT_AVATARS.raman,
  createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
  subscriptionPlanId: 'free',
  subscriptionStatus: 'active',
  subscriptionExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  aiCreditsBalance: 20,
  storageUsedMB: 48,
  phone: '+91 7015090945',
  status: 'active',
  emailVerified: true,
  favouriteTools: ['ai_script_writer', 'ai_auto_captions', 'ai_image_gen', 'ai_voice_gen'],
  lastLoginAt: new Date().toISOString(),
};

const SEED_PROJECTS: Project[] = [
  {
    id: 'proj_design_01',
    userId: 'usr_c71289',
    title: 'Royal Jewellery Sale Poster',
    type: 'design',
    thumbnailUrl: SAMPLE_MEDIA.designPoster,
    createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
    sizeMB: 2.1,
    isDraft: false,
    data: {
      category: 'Instagram Posts',
      width: 1080,
      height: 1080,
      activePageIndex: 0,
      pages: [
        {
          id: 'page_1',
          name: 'Page 1',
          backgroundColor: '#0f172a',
          canvasJson: {},
        },
      ],
    },
  } as DesignProject,
  {
    id: 'proj_vid_01',
    userId: 'usr_c71289',
    title: 'Brand Launch Reel 2025',
    type: 'video',
    thumbnailUrl: SAMPLE_MEDIA.videoPoster,
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    sizeMB: 28.4,
    isDraft: false,
    data: {
      clips: [
        {
          id: 'clip_1',
          name: 'Main Brand Footage',
          sourceUrl: SAMPLE_MEDIA.sampleVideo,
          duration: 15,
          startTime: 0,
          endTime: 15,
          volume: 1,
          speed: 1,
          rotation: 0,
          reverse: false,
          fadeInSec: 0.5,
          fadeOutSec: 0.5,
          transitionIn: 'fade',
        },
      ],
      aspectRatio: '9:16',
      filter: 'vibrant',
      cinematicEffect: 'none',
      colorCorrection: { brightness: 5, contrast: 8, saturation: 12, blur: 0 },
      textOverlays: [
        {
          id: 'txt_1',
          text: 'VIZORA STUDIO',
          startTime: 1,
          endTime: 6,
          xPercent: 50,
          yPercent: 25,
          fontSize: 28,
          color: '#ffffff',
          bgColor: '#2563eb',
          animation: 'pop',
        },
      ],
      subtitles: [
        {
          id: 'sub_1',
          startTime: 1,
          endTime: 4,
          textEn: 'Create viral videos easily',
          textHi: 'आसानी से वायरल वीडियो बनाएं',
          position: 'bottom',
        },
      ],
      audioTracks: [],
      overlayTracks: [],
      audioEnhancement: { voiceBoost: true, noiseRemoval: true, normalize: true },
      musicVolume: 0.8,
      duration: 15,
    },
  },
  {
    id: 'proj_photo_01',
    userId: 'usr_c71289',
    title: 'Instagram Product Showcase',
    type: 'photo',
    thumbnailUrl: SAMPLE_MEDIA.samplePhoto,
    createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    sizeMB: 4.2,
    isDraft: false,
    data: {
      imageUrl: SAMPLE_MEDIA.samplePhoto,
      adjustments: {
        brightness: 12,
        contrast: 15,
        saturation: 20,
        blur: 0,
        sepia: 0,
        invert: 0,
        hueRotate: 0,
        rotation: 0,
        flipH: false,
        flipV: false,
      },
      filter: 'drama',
      layers: [
        {
          id: 'layer_1',
          type: 'text',
          content: 'NEW DROP 2025',
          x: 540,
          y: 120,
          size: 32,
          color: '#ffffff',
        },
      ],
      width: 1080,
      height: 720,
    },
  },
  {
    id: 'proj_audio_01',
    userId: 'usr_c71289',
    title: 'Podcast Intro Track & Voiceover',
    type: 'audio',
    thumbnailUrl: SAMPLE_MEDIA.audioPoster,
    createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString(),
    sizeMB: 8.5,
    isDraft: false,
    data: {
      audioUrl: SAMPLE_MEDIA.sampleAudio,
      duration: 25,
      cutStart: 2,
      cutEnd: 18,
      volume: 1.2,
      speed: 1,
      fadeInSec: 1.5,
      fadeOutSec: 2,
      noiseReduction: true,
      voiceEnhancement: true,
      normalizeAudio: true,
    },
  },
];

const SEED_MEDIA_LIBRARY: SharedMediaItem[] = [
  {
    id: 'med_seed_vid_1',
    userId: 'usr_c71289',
    title: 'Brand Launch Sample Footage',
    mediaType: 'video',
    sourceStudio: 'upload',
    fileFormat: 'mp4',
    url: SAMPLE_MEDIA.sampleVideo,
    thumbnailUrl: SAMPLE_MEDIA.videoPoster,
    sizeMB: 12.4,
    durationSec: 15,
    tags: ['sample', 'video', 'launch'],
    createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'med_seed_aud_1',
    userId: 'usr_c71289',
    title: 'Gentle Park Breeze Ambience',
    mediaType: 'audio',
    sourceStudio: 'upload',
    fileFormat: 'ogg',
    url: SAMPLE_MEDIA.sampleAudio,
    thumbnailUrl: SAMPLE_MEDIA.audioPoster,
    sizeMB: 2.2,
    durationSec: 25,
    tags: ['ambient', 'bgm'],
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'med_seed_img_1',
    userId: 'usr_c71289',
    title: 'Vizora Studio Poster Graphic',
    mediaType: 'design',
    sourceStudio: 'design',
    fileFormat: 'svg',
    url: SAMPLE_MEDIA.designPoster,
    thumbnailUrl: SAMPLE_MEDIA.designPoster,
    sizeMB: 0.4,
    width: 1080,
    height: 720,
    tags: ['poster', 'design'],
    createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

const SEED_HISTORY: GenerationHistoryItem[] = [
  {
    id: 'gen_seed_1',
    userId: 'usr_c71289',
    projectId: 'proj_vid_01',
    projectName: 'Brand Launch Reel 2025',
    projectType: 'video',
    toolId: 'ai_auto_captions',
    toolName: 'AI Auto Captions (EN/HI/Hinglish)',
    prompt: 'Bilingual subtitles for Brand Launch Reel',
    previewUrl: SAMPLE_MEDIA.videoPoster,
    outputText: '1\n00:00:01,000 --> 00:00:04,000\nCreate viral videos easily\nआसानी से वायरल वीडियो बनाएं',
    status: 'completed',
    usedCredits: 2,
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

function getLocalItem<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    console.error(`Error reading ${key} from storage:`, e);
    return fallback;
  }
}

function setLocalItem<T>(key: string, val: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    window.dispatchEvent(new Event('vizora_store_update'));
  } catch (e) {
    console.error(`Error writing ${key} to storage:`, e);
  }
}

async function syncProjectToSupabase(project: Project): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    await client.from('projects').upsert({
      id: project.id.match(/^[0-9a-f-]{36}$/i) ? project.id : undefined,
      user_id: sessionData.session.user.id,
      title: project.title,
      type: project.type,
      thumbnail_url: project.thumbnailUrl?.startsWith('data:')
        ? undefined
        : project.thumbnailUrl,
      storage_path: project.storagePath,
      size_mb: project.sizeMB,
      is_draft: project.isDraft,
      is_template: Boolean(project.isTemplate),
      data: project.data as any,
    });
  } catch (e) {
    console.warn('Supabase project sync note:', e);
  }
}

async function syncMediaItemToSupabase(item: SharedMediaItem): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    if (item.url.startsWith('blob:')) return;
    await client.from('media_library').insert({
      user_id: sessionData.session.user.id,
      title: item.title,
      media_type: item.mediaType,
      source_studio: item.sourceStudio,
      file_format: item.fileFormat,
      file_url: item.url.startsWith('data:') ? 'inline_asset' : item.url,
      size_mb: item.sizeMB,
      width: item.width,
      height: item.height,
      duration_sec: item.durationSec,
      tags: item.tags || [],
      metadata: item.metadata || {},
    });
  } catch (e) {
    console.warn('Supabase media sync note:', e);
  }
}

async function syncHistoryToSupabase(item: GenerationHistoryItem): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return;
    await client.from('generation_history').insert({
      user_id: sessionData.session.user.id,
      project_name: item.projectName,
      project_type: item.projectType === 'design' ? 'image' : item.projectType,
      tool_id: item.toolId,
      tool_name: item.toolName,
      prompt: item.prompt,
      preview_url: item.previewUrl?.startsWith('data:') ? undefined : item.previewUrl,
      output_text: item.outputText,
      status: item.status,
      error_message: item.errorMessage,
      used_credits: item.usedCredits,
    });
  } catch (e) {
    console.warn('Supabase history sync note:', e);
  }
}

export const VizoraStore = {
  getUser(): User {
    return getLocalItem<User>(STORAGE_KEYS.USER, DEFAULT_CUSTOMER);
  },

  setUser(user: User): void {
    setLocalItem(STORAGE_KEYS.USER, user);
    const all = this.getAllUsers();
    const idx = all.findIndex((u) => u.id === user.id);
    if (idx >= 0) {
      all[idx] = user;
    } else {
      all.push(user);
    }
    setLocalItem(STORAGE_KEYS.ALL_USERS, all);
  },

  getAllUsers(): User[] {
    return getLocalItem<User[]>(STORAGE_KEYS.ALL_USERS, [DEFAULT_CUSTOMER]);
  },

  // Favourite Tools
  toggleFavouriteTool(toolId: string): void {
    const user = this.getUser();
    const current = user.favouriteTools || [];
    const next = current.includes(toolId)
      ? current.filter((id) => id !== toolId)
      : [...current, toolId];
    this.setUser({ ...user, favouriteTools: next });
    if (isUuid(user.id)) {
      void updateSupabaseProfile(user.id, { favouriteTools: next });
    }
  },

  // Plans
  getPlans(): SubscriptionPlan[] {
    return getLocalItem<SubscriptionPlan[]>(STORAGE_KEYS.PLANS, INITIAL_PLANS);
  },

  savePlans(plans: SubscriptionPlan[]): void {
    setLocalItem(STORAGE_KEYS.PLANS, plans);
  },

  getPlanById(planId: PlanId): SubscriptionPlan {
    const plans = this.getPlans();
    return plans.find((p) => p.id === planId) || plans[0];
  },

  updatePlan(planId: PlanId, updates: Partial<SubscriptionPlan>): void {
    const plans = this.getPlans();
    const updated = plans.map((p) => (p.id === planId ? { ...p, ...updates } : p));
    this.savePlans(updated);
  },

  // AI Tools Config
  getAITools(): AIToolSetting[] {
    const stored = getLocalItem<AIToolSetting[]>(STORAGE_KEYS.AI_TOOLS, INITIAL_AI_TOOLS);
    const map = new Map<string, AIToolSetting>();
    INITIAL_AI_TOOLS.forEach((t) => map.set(t.toolId, t));
    stored.forEach((t) => {
      if (t?.toolId && !t.toolId.startsWith('elevenlabs_')) {
        map.set(t.toolId, t);
      }
    });
    return Array.from(map.values());
  },

  saveAITools(tools: AIToolSetting[]): void {
    setLocalItem(STORAGE_KEYS.AI_TOOLS, tools);
  },

  getToolCost(toolId: string): number {
    const tool = this.getAITools().find((t) => t.toolId === toolId);
    if (tool) return tool.creditCost;
    const settings = this.getAdminSettings();
    if (toolId === 'ai_image_gen' || toolId === 'ai_bg_generator') return settings.creditCosts.imageGenerator;
    if (toolId === 'ai_bg_remover') return settings.creditCosts.bgRemover;
    if (toolId === 'ai_voice_gen') return settings.creditCosts.voiceGenerator;
    if (toolId === 'ai_auto_captions') return settings.creditCosts.autoCaptions;
    return settings.creditCosts.contentWriter || 1;
  },

  isToolEnabled(toolId: string): boolean {
    const tool = this.getAITools().find((t) => t.toolId === toolId);
    return tool ? tool.enabled : true;
  },

  // Admin Settings
  getAdminSettings(): AdminSettings {
    const saved = getLocalItem<AdminSettings>(STORAGE_KEYS.ADMIN_SETTINGS, INITIAL_ADMIN_SETTINGS);
    return {
      ...INITIAL_ADMIN_SETTINGS,
      ...saved,
      creditCosts: {
        ...INITIAL_ADMIN_SETTINGS.creditCosts,
        ...(saved.creditCosts || {}),
      },
      enabledStudios: {
        ...INITIAL_ADMIN_SETTINGS.enabledStudios!,
        ...(saved.enabledStudios || {}),
      },
    };
  },

  updateAdminSettings(settings: Partial<AdminSettings>): void {
    const current = this.getAdminSettings();
    setLocalItem(STORAGE_KEYS.ADMIN_SETTINGS, { ...current, ...settings });
  },

  // Credit Wallet
  getCreditBalance(): number {
    return this.getUser().aiCreditsBalance;
  },

  syncCreditsFromServer(
    newBalance: number,
    txnType?: CreditTransaction['type'],
    toolName?: string,
    delta?: number,
    description?: string
  ): void {
    const user = this.getUser();
    this.setUser({ ...user, aiCreditsBalance: Math.max(0, newBalance) });
    if (txnType && typeof delta === 'number') {
      const txns = getLocalItem<CreditTransaction[]>(STORAGE_KEYS.CREDIT_TXNS, []);
      txns.unshift({
        id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: user.id,
        toolName: toolName || 'AI Tool',
        amount: delta,
        type: txnType,
        timestamp: new Date().toISOString(),
        balanceAfter: Math.max(0, newBalance),
        description: description || 'Synced credit transaction',
      });
      setLocalItem(STORAGE_KEYS.CREDIT_TXNS, txns);
    }
  },

  deductCredits(amount: number, toolName: string, description: string): boolean {
    const user = this.getUser();
    if (user.aiCreditsBalance < amount) {
      return false;
    }
    const newBalance = user.aiCreditsBalance - amount;
    this.setUser({ ...user, aiCreditsBalance: newBalance });

    const txns = getLocalItem<CreditTransaction[]>(STORAGE_KEYS.CREDIT_TXNS, []);
    txns.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      toolName,
      amount: -amount,
      type: 'deduction',
      timestamp: new Date().toISOString(),
      balanceAfter: newBalance,
      description,
    });
    setLocalItem(STORAGE_KEYS.CREDIT_TXNS, txns);
    return true;
  },

  addCredits(amount: number, type: CreditTransaction['type'], description: string): void {
    const user = this.getUser();
    const newBalance = user.aiCreditsBalance + amount;
    this.setUser({ ...user, aiCreditsBalance: newBalance });

    const txns = getLocalItem<CreditTransaction[]>(STORAGE_KEYS.CREDIT_TXNS, []);
    txns.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      toolName: type === 'refund' ? 'Credit Auto-Refund' : 'AI Wallet Refill',
      amount,
      type,
      timestamp: new Date().toISOString(),
      balanceAfter: newBalance,
      description,
    });
    setLocalItem(STORAGE_KEYS.CREDIT_TXNS, txns);
  },

  getCreditTransactions(allUsersMode = false): CreditTransaction[] {
    const user = this.getUser();
    const all = getLocalItem<CreditTransaction[]>(STORAGE_KEYS.CREDIT_TXNS, [
      {
        id: 'tx_seed_1',
        userId: user.id,
        toolName: 'Welcome Free Credits',
        amount: 20,
        type: 'monthly_refill',
        timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        balanceAfter: 20,
        description: '20 Free Credits granted upon signup for Vizora Studio',
      },
    ]);
    return allUsersMode ? all : all.filter((t) => t.userId === user.id);
  },

  // Projects
  getProjects(type?: ProjectType, allUsersMode = false): Project[] {
    const user = this.getUser();
    const all = getLocalItem<Project[]>(STORAGE_KEYS.PROJECTS, SEED_PROJECTS);
    const scoped = allUsersMode ? all : all.filter((p) => p.userId === user.id);
    if (!type) return scoped;
    return scoped.filter((p) => p.type === type);
  },

  saveProject(project: Project): void {
    const all = getLocalItem<Project[]>(STORAGE_KEYS.PROJECTS, SEED_PROJECTS);
    const idx = all.findIndex((p) => p.id === project.id);
    const updatedProject = { ...project, updatedAt: new Date().toISOString() };
    if (idx >= 0) {
      all[idx] = updatedProject;
    } else {
      all.unshift(updatedProject);
    }
    setLocalItem(STORAGE_KEYS.PROJECTS, all);
    void syncProjectToSupabase(updatedProject);
  },

  duplicateProject(projectId: string): Project | null {
    const all = getLocalItem<Project[]>(STORAGE_KEYS.PROJECTS, SEED_PROJECTS);
    const orig = all.find((p) => p.id === projectId);
    if (!orig) return null;
    const now = new Date().toISOString();
    const clone: Project = {
      ...JSON.parse(JSON.stringify(orig)),
      id: `proj_${orig.type}_${Date.now()}`,
      title: `${orig.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    all.unshift(clone);
    setLocalItem(STORAGE_KEYS.PROJECTS, all);
    return clone;
  },

  deleteProject(projectId: string): void {
    const all = getLocalItem<Project[]>(STORAGE_KEYS.PROJECTS, SEED_PROJECTS);
    setLocalItem(
      STORAGE_KEYS.PROJECTS,
      all.filter((p) => p.id !== projectId)
    );
    void deleteProjectFromSupabase(projectId);
  },

  renameProject(projectId: string, newTitle: string): void {
    const all = getLocalItem<Project[]>(STORAGE_KEYS.PROJECTS, SEED_PROJECTS);
    const updated = all.map((p) =>
      p.id === projectId
        ? { ...p, title: newTitle.trim() || p.title, updatedAt: new Date().toISOString() }
        : p
    );
    setLocalItem(STORAGE_KEYS.PROJECTS, updated);
    const renamed = updated.find((p) => p.id === projectId);
    if (renamed) {
      void syncProjectToSupabase(renamed);
    }
  },

  // Shared Media Library (Cross-Studio Hub)
  getMediaLibrary(mediaType?: SharedMediaType | 'all', allUsersMode = false): SharedMediaItem[] {
    const user = this.getUser();
    const all = getLocalItem<SharedMediaItem[]>(STORAGE_KEYS.MEDIA_LIBRARY, SEED_MEDIA_LIBRARY);
    const scoped = allUsersMode ? all : all.filter((m) => m.userId === user.id || m.userId === 'system');
    if (!mediaType || mediaType === 'all') return scoped;
    return scoped.filter((m) => m.mediaType === mediaType);
  },

  addMediaItem(item: Omit<SharedMediaItem, 'id' | 'userId' | 'createdAt'> & { id?: string; userId?: string }): SharedMediaItem {
    const user = this.getUser();
    const record: SharedMediaItem = {
      ...item,
      id: item.id || `med_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: item.userId || user.id,
      createdAt: new Date().toISOString(),
    };
    const all = getLocalItem<SharedMediaItem[]>(STORAGE_KEYS.MEDIA_LIBRARY, SEED_MEDIA_LIBRARY);
    all.unshift(record);
    setLocalItem(STORAGE_KEYS.MEDIA_LIBRARY, all.slice(0, 250));
    void syncMediaItemToSupabase(record);
    return record;
  },

  deleteMediaItem(id: string): void {
    const all = getLocalItem<SharedMediaItem[]>(STORAGE_KEYS.MEDIA_LIBRARY, SEED_MEDIA_LIBRARY);
    const target = all.find((m) => m.id === id);
    setLocalItem(
      STORAGE_KEYS.MEDIA_LIBRARY,
      all.filter((m) => m.id !== id)
    );
    if (target?.storagePath) {
      void deleteMediaFileFromSupabase(id, target.storagePath);
    }
  },

  // Cloud Media Files Registry (Supabase Storage `media_files`)
  getMediaFiles(allUsersMode = false): MediaFileRecord[] {
    const user = this.getUser();
    const all = getLocalItem<MediaFileRecord[]>(STORAGE_KEYS.MEDIA_FILES, []);
    return allUsersMode ? all : all.filter((f) => f.userId === user.id);
  },

  addMediaFile(record: MediaFileRecord): void {
    const all = getLocalItem<MediaFileRecord[]>(STORAGE_KEYS.MEDIA_FILES, []);
    const filtered = all.filter((f) => f.id !== record.id);
    filtered.unshift(record);
    setLocalItem(STORAGE_KEYS.MEDIA_FILES, filtered.slice(0, 300));
  },

  deleteMediaFile(id: string, storagePath?: string, storageBucket?: string): void {
    const all = getLocalItem<MediaFileRecord[]>(STORAGE_KEYS.MEDIA_FILES, []);
    setLocalItem(
      STORAGE_KEYS.MEDIA_FILES,
      all.filter((f) => f.id !== id)
    );
    void deleteMediaFileFromSupabase(id, storagePath, storageBucket);
  },

  // Cross-Studio Handoff Bridge
  setStudioHandoff(payload: StudioHandoffPayload): void {
    pendingStudioHandoff = payload;
    window.dispatchEvent(new Event('vizora_studio_handoff'));
  },

  peekStudioHandoff(targetStudio: StudioHandoffPayload['targetStudio']): StudioHandoffPayload | null {
    if (pendingStudioHandoff && pendingStudioHandoff.targetStudio === targetStudio) {
      return pendingStudioHandoff;
    }
    return null;
  },

  consumeStudioHandoff(targetStudio: StudioHandoffPayload['targetStudio']): StudioHandoffPayload | null {
    if (pendingStudioHandoff && pendingStudioHandoff.targetStudio === targetStudio) {
      const payload = pendingStudioHandoff;
      pendingStudioHandoff = null;
      return payload;
    }
    return null;
  },

  // Design Templates (System + Admin editable)
  getDesignTemplates(includeDisabled = false): DesignTemplate[] {
    const list = getLocalItem<DesignTemplate[]>(STORAGE_KEYS.DESIGN_TEMPLATES, DESIGN_TEMPLATES);
    return includeDisabled ? list : list.filter((t) => t.enabled);
  },

  saveDesignTemplate(tpl: DesignTemplate): void {
    const all = getLocalItem<DesignTemplate[]>(STORAGE_KEYS.DESIGN_TEMPLATES, DESIGN_TEMPLATES);
    const idx = all.findIndex((t) => t.id === tpl.id);
    if (idx >= 0) all[idx] = tpl;
    else all.unshift(tpl);
    setLocalItem(STORAGE_KEYS.DESIGN_TEMPLATES, all);
  },

  deleteDesignTemplate(id: string): void {
    const all = getLocalItem<DesignTemplate[]>(STORAGE_KEYS.DESIGN_TEMPLATES, DESIGN_TEMPLATES);
    setLocalItem(
      STORAGE_KEYS.DESIGN_TEMPLATES,
      all.filter((t) => t.id !== id)
    );
  },

  // Generation History
  getGenerationHistory(allUsersMode = false): GenerationHistoryItem[] {
    const user = this.getUser();
    const all = getLocalItem<GenerationHistoryItem[]>(STORAGE_KEYS.HISTORY, SEED_HISTORY);
    return allUsersMode ? all : all.filter((h) => h.userId === user.id);
  },

  addGenerationHistory(item: GenerationHistoryItem): void {
    const all = getLocalItem<GenerationHistoryItem[]>(STORAGE_KEYS.HISTORY, SEED_HISTORY);
    all.unshift(item);
    setLocalItem(STORAGE_KEYS.HISTORY, all.slice(0, 300));
    void syncHistoryToSupabase(item);
  },

  renameHistoryItem(id: string, newName: string): void {
    const all = getLocalItem<GenerationHistoryItem[]>(STORAGE_KEYS.HISTORY, SEED_HISTORY);
    setLocalItem(
      STORAGE_KEYS.HISTORY,
      all.map((h) => (h.id === id ? { ...h, projectName: newName.trim() || h.projectName } : h))
    );
  },

  deleteHistoryItem(id: string): void {
    const all = getLocalItem<GenerationHistoryItem[]>(STORAGE_KEYS.HISTORY, SEED_HISTORY);
    setLocalItem(
      STORAGE_KEYS.HISTORY,
      all.filter((h) => h.id !== id)
    );
  },

  // Templates
  getTemplates(): SavedTemplate[] {
    const user = this.getUser();
    const all = getLocalItem<SavedTemplate[]>(STORAGE_KEYS.TEMPLATES, DEFAULT_TEMPLATES);
    return all.filter((t) => t.userId === 'system' || t.userId === user.id);
  },

  saveTemplate(template: SavedTemplate): void {
    const all = getLocalItem<SavedTemplate[]>(STORAGE_KEYS.TEMPLATES, DEFAULT_TEMPLATES);
    all.unshift(template);
    setLocalItem(STORAGE_KEYS.TEMPLATES, all);
  },

  deleteTemplate(id: string): void {
    const all = getLocalItem<SavedTemplate[]>(STORAGE_KEYS.TEMPLATES, DEFAULT_TEMPLATES);
    setLocalItem(
      STORAGE_KEYS.TEMPLATES,
      all.filter((t) => t.id !== id)
    );
  },

  // Notifications
  getNotifications(): NotificationItem[] {
    const user = this.getUser();
    const all = getLocalItem<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, [
      {
        id: 'notif_1',
        userId: null,
        title: 'Design, Photoshop-Style Photo & AI Voice Studios Live',
        message:
          'New accounts receive 20 free credits. Create layered designs, retouch photos, synthesize Gemini voices/dialogue & Lyria music, and edit multi-clip videos.',
        kind: 'announcement',
        isRead: false,
        createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      },
    ]);
    return all.filter((n) => !n.userId || n.userId === user.id);
  },

  addNotification(notif: NotificationItem): void {
    const all = getLocalItem<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    all.unshift(notif);
    setLocalItem(STORAGE_KEYS.NOTIFICATIONS, all);
  },

  markNotificationRead(id: string): void {
    const all = getLocalItem<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    setLocalItem(
      STORAGE_KEYS.NOTIFICATIONS,
      all.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    void markNotificationReadInSupabase(id);
  },

  // Support Tickets
  getSupportTickets(allUsersMode = false): SupportTicket[] {
    const user = this.getUser();
    const all = getLocalItem<SupportTicket[]>(STORAGE_KEYS.TICKETS, []);
    return allUsersMode
      ? all
      : all.filter((t) => t.userId === user.id || t.customerEmail === user.email);
  },

  addSupportTicket(ticket: SupportTicket): void {
    const all = getLocalItem<SupportTicket[]>(STORAGE_KEYS.TICKETS, []);
    all.unshift(ticket);
    setLocalItem(STORAGE_KEYS.TICKETS, all);
  },

  updateSupportTicket(id: string, updates: Partial<SupportTicket>): void {
    const all = getLocalItem<SupportTicket[]>(STORAGE_KEYS.TICKETS, []);
    setLocalItem(
      STORAGE_KEYS.TICKETS,
      all.map((t) => (t.id === id ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t))
    );
  },

  // Contact Enquiries
  getEnquiries(allUsersMode = false): EnquiryRecord[] {
    const user = this.getUser();
    const all = getLocalItem<EnquiryRecord[]>(STORAGE_KEYS.ENQUIRIES, []);
    return allUsersMode
      ? all
      : all.filter((e) => e.userId === user.id || e.email.toLowerCase() === user.email.toLowerCase());
  },

  addEnquiry(enquiry: EnquiryRecord): void {
    const all = getLocalItem<EnquiryRecord[]>(STORAGE_KEYS.ENQUIRIES, []);
    const filtered = all.filter((e) => e.id !== enquiry.id);
    filtered.unshift(enquiry);
    setLocalItem(STORAGE_KEYS.ENQUIRIES, filtered.slice(0, 300));
  },

  updateEnquiryStatus(id: string, status: EnquiryStatus, adminNotes?: string): void {
    const all = getLocalItem<EnquiryRecord[]>(STORAGE_KEYS.ENQUIRIES, []);
    setLocalItem(
      STORAGE_KEYS.ENQUIRIES,
      all.map((e) =>
        e.id === id
          ? {
              ...e,
              status,
              ...(adminNotes !== undefined ? { adminNotes } : {}),
              updatedAt: new Date().toISOString(),
            }
          : e
      )
    );
  },

  deleteEnquiry(id: string): void {
    const all = getLocalItem<EnquiryRecord[]>(STORAGE_KEYS.ENQUIRIES, []);
    setLocalItem(
      STORAGE_KEYS.ENQUIRIES,
      all.filter((e) => e.id !== id)
    );
  },

  // Customer Orders
  getOrders(allUsersMode = false): OrderRecord[] {
    const user = this.getUser();
    const all = getLocalItem<OrderRecord[]>(STORAGE_KEYS.ORDERS, []);
    return allUsersMode
      ? all
      : all.filter(
          (o) =>
            o.userId === user.id ||
            (user.email !== 'guest@vizorastudio.com' &&
              o.customerEmail.toLowerCase() === user.email.toLowerCase())
        );
  },

  addOrder(order: OrderRecord): void {
    const all = getLocalItem<OrderRecord[]>(STORAGE_KEYS.ORDERS, []);
    const filtered = all.filter((o) => o.id !== order.id && o.orderNumber !== order.orderNumber);
    filtered.unshift(order);
    setLocalItem(STORAGE_KEYS.ORDERS, filtered.slice(0, 300));
  },

  updateOrderStatus(id: string, status: OrderStatus, notes?: string): void {
    const all = getLocalItem<OrderRecord[]>(STORAGE_KEYS.ORDERS, []);
    setLocalItem(
      STORAGE_KEYS.ORDERS,
      all.map((o) =>
        o.id === id
          ? {
              ...o,
              status,
              ...(notes !== undefined ? { notes } : {}),
              updatedAt: new Date().toISOString(),
            }
          : o
      )
    );
  },

  deleteOrder(id: string): void {
    const all = getLocalItem<OrderRecord[]>(STORAGE_KEYS.ORDERS, []);
    setLocalItem(
      STORAGE_KEYS.ORDERS,
      all.filter((o) => o.id !== id)
    );
  },

  // Exports
  getExports(): ExportItem[] {
    const user = this.getUser();
    const all = getLocalItem<ExportItem[]>(STORAGE_KEYS.EXPORTS, [
      {
        id: 'exp_01',
        userId: user.id,
        title: 'Brand Launch 1080p.mp4',
        fileFormat: 'MP4',
        fileSizeMB: 18.5,
        downloadUrl: SAMPLE_MEDIA.sampleVideo,
        projectType: 'video',
        exportedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
        resolution: '1080p',
        fps: 30,
      },
    ]);
    return all.filter((e) => e.userId === user.id);
  },

  addExport(item: ExportItem): void {
    const all = getLocalItem<ExportItem[]>(STORAGE_KEYS.EXPORTS, []);
    all.unshift(item);
    setLocalItem(STORAGE_KEYS.EXPORTS, all);

    const user = this.getUser();
    this.setUser({
      ...user,
      storageUsedMB: Math.round((user.storageUsedMB + item.fileSizeMB) * 10) / 10,
    });
  },

  deleteExport(exportId: string): void {
    const all = getLocalItem<ExportItem[]>(STORAGE_KEYS.EXPORTS, []);
    setLocalItem(
      STORAGE_KEYS.EXPORTS,
      all.filter((e) => e.id !== exportId)
    );
  },

  // Payments & Subscription Upgrade
  getPayments(): PaymentTransaction[] {
    const user = this.getUser();
    return getLocalItem<PaymentTransaction[]>(STORAGE_KEYS.PAYMENTS, []).filter(
      (p) => user.role === 'admin' || p.userId === user.id
    );
  },

  getAllPayments(): PaymentTransaction[] {
    return getLocalItem<PaymentTransaction[]>(STORAGE_KEYS.PAYMENTS, []);
  },

  recordPaymentAndUpgrade(
    plan: SubscriptionPlan,
    paymentMethod: 'razorpay' | 'upi',
    transactionRef: string,
    serverData?: {
      order?: OrderRecord;
      payment?: PaymentTransaction;
      newBalance?: number;
      creditsAdded?: number;
      receiptId?: string;
    }
  ): PaymentTransaction {
    const user = this.getUser();
    const receiptId = serverData?.receiptId || serverData?.payment?.receiptId || `VIZ-REC-${Date.now().toString().slice(-6)}`;
    const orderId = serverData?.order?.orderNumber || serverData?.payment?.orderId || `VIZ-ORD-${Date.now().toString().slice(-6)}`;
    const adminSettings = this.getAdminSettings();

    const payment: PaymentTransaction = serverData?.payment || {
      id: `pay_${Date.now()}`,
      orderId,
      receiptId,
      userId: user.id,
      userEmail: user.email,
      planId: plan.id,
      planName: plan.name,
      amountINR: plan.priceINR,
      paymentMethod,
      status: 'verified',
      transactionRef,
      timestamp: new Date().toISOString(),
      merchantUpiId: adminSettings.merchantUpiId,
      notes: `Subscription upgraded to ${plan.name} (${plan.durationLabel})`,
    };

    const allPayments = getLocalItem<PaymentTransaction[]>(STORAGE_KEYS.PAYMENTS, []);
    const filteredPayments = allPayments.filter((p) => p.id !== payment.id);
    filteredPayments.unshift(payment);
    setLocalItem(STORAGE_KEYS.PAYMENTS, filteredPayments);

    const order: OrderRecord = serverData?.order || {
      id: `ord_${Date.now()}`,
      orderNumber: orderId,
      userId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      serviceName: `${plan.name} (${plan.durationLabel})`,
      planId: plan.id,
      amountINR: plan.priceINR,
      paymentMethod,
      status: 'completed',
      transactionRef,
      notes: `Subscription activated • Receipt ${receiptId}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.addOrder(order);

    const durationDays = Math.max(1, plan.durationMonths) * 30;
    const newExpiry = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    const creditsAdded = serverData?.creditsAdded ?? plan.aiCreditsPerMonth;
    const nextBalance =
      typeof serverData?.newBalance === 'number'
        ? serverData.newBalance
        : user.aiCreditsBalance + creditsAdded;

    const updatedUser: User = {
      ...user,
      subscriptionPlanId: plan.id,
      subscriptionStatus: 'active',
      subscriptionExpiry: newExpiry,
      aiCreditsBalance: nextBalance,
    };
    this.setUser(updatedUser);

    const txns = getLocalItem<CreditTransaction[]>(STORAGE_KEYS.CREDIT_TXNS, []);
    txns.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      toolName: 'Subscription Upgrade',
      amount: creditsAdded,
      type: 'purchase',
      timestamp: new Date().toISOString(),
      balanceAfter: nextBalance,
      description: `Upgrade bonus: ${plan.name} (${plan.durationLabel})`,
    });
    setLocalItem(STORAGE_KEYS.CREDIT_TXNS, txns);

    return payment;
  },

  recordCreditPackPurchase(
    packId: string,
    packLabel: string,
    creditsAdded: number,
    amountINR: number,
    paymentMethod: 'razorpay' | 'upi',
    transactionRef: string,
    serverData?: {
      order?: OrderRecord;
      payment?: PaymentTransaction;
      newBalance?: number;
      receiptId?: string;
    }
  ): PaymentTransaction {
    const user = this.getUser();
    const receiptId = serverData?.receiptId || serverData?.payment?.receiptId || `VIZ-REC-${Date.now().toString().slice(-6)}`;
    const orderId = serverData?.order?.orderNumber || serverData?.payment?.orderId || `VIZ-ORD-${Date.now().toString().slice(-6)}`;
    const adminSettings = this.getAdminSettings();

    const payment: PaymentTransaction = serverData?.payment || {
      id: `pay_${Date.now()}`,
      orderId,
      receiptId,
      userId: user.id,
      userEmail: user.email,
      planId: packId,
      planName: `${packLabel} (${creditsAdded} AI Credits)`,
      amountINR,
      paymentMethod,
      status: 'verified',
      transactionRef,
      timestamp: new Date().toISOString(),
      merchantUpiId: adminSettings.merchantUpiId,
      notes: `Purchased ${creditsAdded} AI Credits`,
    };

    const allPayments = getLocalItem<PaymentTransaction[]>(STORAGE_KEYS.PAYMENTS, []);
    allPayments.unshift(payment);
    setLocalItem(STORAGE_KEYS.PAYMENTS, allPayments);

    const order: OrderRecord = serverData?.order || {
      id: `ord_${Date.now()}`,
      orderNumber: orderId,
      userId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      serviceName: `${packLabel} (${creditsAdded} AI Credits)`,
      planId: packId,
      amountINR,
      paymentMethod,
      status: 'completed',
      transactionRef,
      notes: `Credits top-up • Receipt ${receiptId}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.addOrder(order);

    const nextBalance =
      typeof serverData?.newBalance === 'number'
        ? serverData.newBalance
        : user.aiCreditsBalance + creditsAdded;

    this.setUser({ ...user, aiCreditsBalance: nextBalance });

    const txns = getLocalItem<CreditTransaction[]>(STORAGE_KEYS.CREDIT_TXNS, []);
    txns.unshift({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      toolName: 'AI Credit Top-Up',
      amount: creditsAdded,
      type: 'purchase',
      timestamp: new Date().toISOString(),
      balanceAfter: nextBalance,
      description: `Purchased ${packLabel} (+${creditsAdded} AI Credits)`,
    });
    setLocalItem(STORAGE_KEYS.CREDIT_TXNS, txns);

    return payment;
  },

  async hydrateFromSupabase(authUser: SupabaseAuthUser): Promise<User> {
    const { user } = await fetchSessionUserProfileAndRole(authUser);
    this.setUser(user);

    fetch('/api/auth/sync-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        aiCreditsBalance: user.aiCreditsBalance,
      }),
    }).catch(() => {});

    const workspace = await fetchUserWorkspaceFromSupabase(authUser.id);
    if (workspace) {
      setLocalItem(STORAGE_KEYS.PROJECTS, workspace.projects);
      setLocalItem(STORAGE_KEYS.ORDERS, workspace.orders);
      setLocalItem(STORAGE_KEYS.PAYMENTS, workspace.payments);
      setLocalItem(STORAGE_KEYS.ENQUIRIES, workspace.enquiries);
      setLocalItem(STORAGE_KEYS.MEDIA_FILES, workspace.mediaFiles);
      setLocalItem(STORAGE_KEYS.MEDIA_LIBRARY, workspace.mediaLibrary);
      setLocalItem(STORAGE_KEYS.HISTORY, workspace.history);
      setLocalItem(STORAGE_KEYS.CREDIT_TXNS, workspace.creditTransactions);
      setLocalItem(STORAGE_KEYS.NOTIFICATIONS, workspace.notifications);
      setLocalItem(STORAGE_KEYS.TICKETS, workspace.tickets);
    }

    return user;
  },

  // Auth Operations
  login(email: string, extra?: Partial<User>): User {
    const all = this.getAllUsers();
    let found = all.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (!found) {
      found = {
        id: extra?.id || `usr_${Date.now().toString(36)}`,
        name: extra?.name || email.split('@')[0],
        email,
        role: 'customer',
        avatarUrl: extra?.avatarUrl || DEFAULT_AVATARS.raman,
        createdAt: new Date().toISOString(),
        subscriptionPlanId: 'free',
        subscriptionStatus: 'active',
        subscriptionExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        aiCreditsBalance: 20,
        storageUsedMB: 0,
        status: 'active',
        emailVerified: extra?.emailVerified ?? true,
        favouriteTools: ['ai_script_writer', 'ai_auto_captions'],
        lastLoginAt: new Date().toISOString(),
      };
      all.push(found);
      setLocalItem(STORAGE_KEYS.ALL_USERS, all);
    } else {
      found = {
        ...found,
        ...extra,
        lastLoginAt: new Date().toISOString(),
      };
    }
    this.setUser(found);
    fetch('/api/auth/sync-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: found.id,
        email: found.email,
        name: found.name,
        avatarUrl: found.avatarUrl,
        aiCreditsBalance: found.aiCreditsBalance,
      }),
    }).catch(() => {});
    return found;
  },

  async logout(): Promise<void> {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    const visitor: User = {
      id: 'usr_guest',
      name: 'Guest User',
      email: 'guest@vizorastudio.com',
      role: 'customer',
      avatarUrl: DEFAULT_AVATARS.guest,
      createdAt: new Date().toISOString(),
      subscriptionPlanId: 'free',
      subscriptionStatus: 'active',
      subscriptionExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      aiCreditsBalance: 0,
      storageUsedMB: 0,
      status: 'active',
    };
    this.setUser(visitor);
  },
};

export function useVizoraStore() {
  const [storeTick, setStoreTick] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setStoreTick((t) => t + 1);
    window.addEventListener('vizora_store_update', handleUpdate);
    window.addEventListener('vizora_studio_handoff', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('vizora_store_update', handleUpdate);
      window.removeEventListener('vizora_studio_handoff', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const user = VizoraStore.getUser();
  const plans = VizoraStore.getPlans();
  const adminSettings = VizoraStore.getAdminSettings();
  const currentPlan = VizoraStore.getPlanById(user.subscriptionPlanId);
  const aiTools = VizoraStore.getAITools();

  return {
    storeTick,
    user,
    plans,
    adminSettings,
    currentPlan,
    aiTools,
    store: VizoraStore,
  };
}
