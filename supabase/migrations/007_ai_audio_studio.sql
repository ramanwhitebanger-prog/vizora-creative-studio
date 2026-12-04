-- ============================================================================
-- VIZORA AI AUDIO STUDIO - MIGRATION 007: AUDIO HISTORY, STORAGE & RLS
-- Target: Supabase PostgreSQL 15+
-- Run in Supabase Dashboard > SQL Editor after 001 - 006 migrations
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. AI Audio Studio Generation History Table
CREATE TABLE IF NOT EXISTS public.ai_audio_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  original_text TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  voice_name TEXT NOT NULL,
  voice_gender TEXT NOT NULL DEFAULT 'female' CHECK (voice_gender IN ('female', 'male', 'neutral')),
  language TEXT NOT NULL DEFAULT 'English' CHECK (language IN ('Hindi', 'English', 'Hinglish')),
  model_id TEXT NOT NULL DEFAULT 'eleven_multilingual_v2',
  voice_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  audio_url TEXT NOT NULL,
  storage_path TEXT,
  bucket_name TEXT NOT NULL DEFAULT 'vizora-audio',
  duration_sec NUMERIC,
  credits_used INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_audio_history_user_created
  ON public.ai_audio_history(user_id, created_at DESC);

ALTER TABLE public.ai_audio_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_audio_history_select_own" ON public.ai_audio_history;
CREATE POLICY "ai_audio_history_select_own" ON public.ai_audio_history
  FOR SELECT USING (
    auth.uid() = user_id OR public.is_admin(auth.uid())
  );

DROP POLICY IF EXISTS "ai_audio_history_insert_own" ON public.ai_audio_history;
CREATE POLICY "ai_audio_history_insert_own" ON public.ai_audio_history
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
  );

DROP POLICY IF EXISTS "ai_audio_history_delete_own" ON public.ai_audio_history;
CREATE POLICY "ai_audio_history_delete_own" ON public.ai_audio_history
  FOR DELETE USING (
    auth.uid() = user_id OR public.is_admin(auth.uid())
  );

-- 2. Dedicated Storage Bucket for AI Audio Studio MP3 Files (vizora-audio)
INSERT INTO storage.buckets (id, name, public)
VALUES ('vizora-audio', 'vizora-audio', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "vizora_audio_user_insert" ON storage.objects;
CREATE POLICY "vizora_audio_user_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'vizora-audio' AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "vizora_audio_user_read" ON storage.objects;
CREATE POLICY "vizora_audio_user_read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'vizora-audio' AND (
      auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin(auth.uid())
    )
  );

DROP POLICY IF EXISTS "vizora_audio_user_delete" ON storage.objects;
CREATE POLICY "vizora_audio_user_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'vizora-audio' AND (
      auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin(auth.uid())
    )
  );
