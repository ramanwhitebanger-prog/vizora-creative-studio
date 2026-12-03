import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  SupabaseConnectionConfig,
  SupabaseConnectionTestResult,
} from '../types';

const CONFIG_STORAGE_KEY = 'vizora_supabase_client_config';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseConfig(): SupabaseConnectionConfig {
  const envUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
  const envAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';

  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        url: (parsed.url || envUrl || '').trim(),
        anonKey: (parsed.anonKey || envAnonKey || '').trim(),
        storageBucket: (parsed.storageBucket || 'vizora-media').trim(),
      };
    }
  } catch {
    // ignore storage read error
  }

  return {
    url: envUrl.trim(),
    anonKey: envAnonKey.trim(),
    storageBucket: 'vizora-media',
  };
}

export function saveSupabaseConfig(config: SupabaseConnectionConfig): void {
  const cleaned: SupabaseConnectionConfig = {
    url: config.url.trim().replace(/\/+$/, ''),
    anonKey: config.anonKey.trim(),
    storageBucket: (config.storageBucket || 'vizora-media').trim(),
  };
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cleaned));
  cachedClient = null;
  cachedSignature = '';
  window.dispatchEvent(new Event('vizora_supabase_config_change'));
}

export function clearSupabaseConfig(): void {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
  cachedClient = null;
  cachedSignature = '';
  window.dispatchEvent(new Event('vizora_supabase_config_change'));
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(
    cfg.url &&
      cfg.anonKey &&
      cfg.url.startsWith('https://') &&
      cfg.anonKey.length > 20
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;

  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedSignature = sig;
    return cachedClient;
  } catch (err) {
    console.error('Failed to construct Supabase client:', err);
    return null;
  }
}

export async function testSupabaseConnection(
  overrideConfig?: SupabaseConnectionConfig
): Promise<SupabaseConnectionTestResult> {
  const cfg = overrideConfig || getSupabaseConfig();
  const testedAt = new Date().toISOString();

  if (!cfg.url || !cfg.anonKey) {
    return {
      connected: false,
      authStatus: 'disconnected',
      databaseStatus: 'disconnected',
      storageStatus: 'disconnected',
      message: 'Supabase Project URL and Anon/Publishable Key are required.',
      testedAt,
    };
  }

  if (typeof window !== 'undefined' && cfg.url.startsWith(window.location.origin)) {
    return {
      connected: false,
      authStatus: 'error',
      databaseStatus: 'error',
      storageStatus: 'error',
      message: 'Supabase Project URL cannot be this app URL. Use your https://<project-ref>.supabase.co URL.',
      testedAt,
    };
  }

  let client: SupabaseClient;
  try {
    client = createClient(cfg.url.trim().replace(/\/+$/, ''), cfg.anonKey.trim(), {
      auth: { persistSession: false },
    });
  } catch (e: any) {
    return {
      connected: false,
      authStatus: 'error',
      databaseStatus: 'error',
      storageStatus: 'error',
      message: e.message || 'Invalid Supabase URL or Key format.',
      testedAt,
    };
  }

  let authStatus: SupabaseConnectionTestResult['authStatus'] = 'disconnected';
  let databaseStatus: SupabaseConnectionTestResult['databaseStatus'] = 'disconnected';
  let storageStatus: SupabaseConnectionTestResult['storageStatus'] = 'disconnected';
  const notes: string[] = [];

  try {
    const { error: authErr } = await client.auth.getSession();
    authStatus = authErr ? 'error' : 'connected';
    if (authErr) {
      const msg = String(authErr.message || '');
      notes.push(
        msg.includes('<!doctype') || msg.includes('Unexpected token')
          ? 'Auth: Endpoint returned HTML instead of Supabase Auth JSON. Verify your Supabase Project URL.'
          : `Auth: ${msg}`
      );
    }
  } catch (e: any) {
    authStatus = 'error';
    const msg = String(e?.message || '');
    notes.push(
      msg.includes('<!doctype') || msg.includes('Unexpected token')
        ? 'Auth: Endpoint returned HTML instead of JSON. Check your Supabase Project URL.'
        : `Auth: ${msg}`
    );
  }

  try {
    const { error: dbErr } = await client
      .from('ai_tool_settings')
      .select('tool_id')
      .limit(1);
    if (!dbErr) {
      databaseStatus = 'connected';
    } else if (
      dbErr.message.includes('relation') ||
      dbErr.code === '42P01' ||
      dbErr.message.includes('does not exist')
    ) {
      databaseStatus = 'missing_schema';
      notes.push('Database reachable, but Vizora tables are not migrated yet (run 001_vizora_schema.sql).');
    } else {
      databaseStatus = 'connected';
    }
  } catch (e: any) {
    databaseStatus = 'error';
    notes.push(`DB: ${e.message}`);
  }

  try {
    const { data: buckets, error: storageErr } = await client.storage.listBuckets();
    if (storageErr) {
      // Anon keys cannot always listBuckets even if bucket exists; try listing root of target bucket
      const { error: objErr } = await client.storage
        .from(cfg.storageBucket || 'vizora-media')
        .list('', { limit: 1 });
      if (!objErr) {
        storageStatus = 'connected';
      } else if (objErr.message.toLowerCase().includes('not found')) {
        storageStatus = 'missing_bucket';
        notes.push(`Storage bucket "${cfg.storageBucket || 'vizora-media'}" not found.`);
      } else {
        storageStatus = 'connected';
      }
    } else {
      const found = buckets?.some(
        (b) => b.name === (cfg.storageBucket || 'vizora-media')
      );
      storageStatus = found ? 'connected' : 'missing_bucket';
      if (!found) {
        notes.push(`Storage bucket "${cfg.storageBucket || 'vizora-media'}" has not been created yet.`);
      }
    }
  } catch (e: any) {
    storageStatus = 'error';
    notes.push(`Storage: ${e.message}`);
  }

  const connected = authStatus === 'connected' && databaseStatus === 'connected';
  return {
    connected,
    authStatus,
    databaseStatus,
    storageStatus,
    message:
      notes.length > 0
        ? notes.join(' ')
        : 'Supabase Auth, PostgreSQL schema, and Media Storage are all connected and ready.',
    testedAt,
  };
}

export type VizoraStorageFolder =
  | 'uploads'
  | 'projects'
  | 'images'
  | 'videos'
  | 'audio'
  | 'avatars'
  | 'exports';

export async function uploadMediaToSupabaseStorage(
  userId: string,
  file: Blob,
  fileName: string,
  folder: VizoraStorageFolder
): Promise<{ url: string; path: string; bucket: string } | null> {
  const client = getSupabaseClient();
  const cfg = getSupabaseConfig();
  if (!client) return null;

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userId}/${folder}/${Date.now()}_${safeName}`;
  const bucket = cfg.storageBucket || 'vizora-media';

  const { error } = await client.storage.from(bucket).upload(storagePath, file, {
    upsert: true,
    contentType: file.type || 'application/octet-stream',
  });

  if (error) {
    console.warn('Supabase Storage upload error:', error.message);
    return null;
  }

  const { data } = client.storage.from(bucket).getPublicUrl(storagePath);
  return {
    url: data.publicUrl,
    path: storagePath,
    bucket,
  };
}

export async function getStorageDownloadUrl(
  storagePath: string,
  bucketName?: string
): Promise<string | null> {
  const client = getSupabaseClient();
  const cfg = getSupabaseConfig();
  if (!client || !storagePath) return null;
  const bucket = bucketName || cfg.storageBucket || 'vizora-media';

  const { data: signed, error } = await client.storage
    .from(bucket)
    .createSignedUrl(storagePath, 3600, { download: true });

  if (!error && signed?.signedUrl) {
    return signed.signedUrl;
  }
  const { data: pub } = client.storage.from(bucket).getPublicUrl(storagePath);
  return pub?.publicUrl || null;
}

export async function deleteMediaFromSupabaseStorage(
  storagePath: string,
  bucketName?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  const cfg = getSupabaseConfig();
  if (!client || !storagePath) {
    return { ok: false, error: 'Supabase Storage not configured or missing path.' };
  }
  const bucket = bucketName || cfg.storageBucket || 'vizora-media';
  const { error } = await client.storage.from(bucket).remove([storagePath]);
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token || null;
}

