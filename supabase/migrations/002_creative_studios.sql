-- ============================================================================
-- VIZORA CREATIVE STUDIO - MIGRATION 002: CREATIVE STUDIOS & MEDIA LIBRARY
-- Builds incrementally on 001_vizora_schema.sql (profiles, projects, etc.)
-- Run in Supabase Dashboard > SQL Editor after 001_vizora_schema.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Compatibility view for user_credits (backed by public.credit_wallets)
CREATE OR REPLACE VIEW public.user_credits AS
SELECT
  user_id,
  balance,
  monthly_allowance,
  total_earned,
  total_spent,
  updated_at
FROM public.credit_wallets;

-- Expand public.projects type constraint to include 'design'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'projects_type_check'
  ) THEN
    ALTER TABLE public.projects DROP CONSTRAINT projects_type_check;
  END IF;
  ALTER TABLE public.projects
    ADD CONSTRAINT projects_type_check
    CHECK (type IN ('video', 'photo', 'audio', 'ai', 'content', 'design'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 1. DESIGN PROJECTS (Canva-inspired multi-page canvas projects)
CREATE TABLE IF NOT EXISTS public.design_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Custom Design',
  width INT NOT NULL DEFAULT 1080,
  height INT NOT NULL DEFAULT 1080,
  pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  thumbnail_url TEXT,
  is_autosave BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_design_projects_user ON public.design_projects(user_id, updated_at DESC);

CREATE TRIGGER trg_design_projects_updated_at
  BEFORE UPDATE ON public.design_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. VIDEO PROJECTS (CapCut-inspired multi-track projects)
CREATE TABLE IF NOT EXISTS public.video_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  aspect_ratio TEXT NOT NULL DEFAULT '16:9',
  duration_sec NUMERIC NOT NULL DEFAULT 15,
  timeline_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  thumbnail_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_projects_user ON public.video_projects(user_id, updated_at DESC);

CREATE TRIGGER trg_video_projects_updated_at
  BEFORE UPDATE ON public.video_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. AUDIO PROJECTS (Voiceover, SFX, Music & Waveform Masters)
CREATE TABLE IF NOT EXISTS public.audio_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  source_studio TEXT NOT NULL DEFAULT 'audio_editor' CHECK (source_studio IN ('audio_editor', 'voice_studio')),
  audio_url TEXT,
  duration_sec NUMERIC NOT NULL DEFAULT 0,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audio_projects_user ON public.audio_projects(user_id, updated_at DESC);

CREATE TRIGGER trg_audio_projects_updated_at
  BEFORE UPDATE ON public.audio_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. SHARED MEDIA LIBRARY (Unified cross-studio media assets)
CREATE TABLE IF NOT EXISTS public.media_library (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video', 'audio', 'design', 'template', 'export')),
  source_studio TEXT NOT NULL DEFAULT 'upload',
  file_format TEXT NOT NULL DEFAULT 'png',
  file_url TEXT NOT NULL,
  thumbnail_url TEXT,
  storage_path TEXT,
  size_mb NUMERIC NOT NULL DEFAULT 0.2,
  width INT,
  height INT,
  duration_sec NUMERIC,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_media_library_user ON public.media_library(user_id, media_type, created_at DESC);

-- 5. DESIGN TEMPLATES (Admin & system managed Canva templates)
CREATE TABLE IF NOT EXISTS public.design_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  width INT NOT NULL DEFAULT 1080,
  height INT NOT NULL DEFAULT 1080,
  preview_url TEXT,
  canvas_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT true,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_design_templates_cat ON public.design_templates(category, enabled);

-- 6. GENERATED AUDIO (ElevenLabs & Gemini Voice/SFX/Music history)
CREATE TABLE IF NOT EXISTS public.generated_audio (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('elevenlabs', 'gemini', 'lyria')),
  feature TEXT NOT NULL,
  title TEXT NOT NULL,
  prompt TEXT,
  voice_id TEXT,
  voice_name TEXT,
  language TEXT,
  audio_url TEXT,
  duration_sec NUMERIC,
  credits_used INT NOT NULL DEFAULT 0,
  provider_units INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_generated_audio_user ON public.generated_audio(user_id, created_at DESC);

-- 7. GENERATED VIDEOS (Video renders & AI video generations)
CREATE TABLE IF NOT EXISTS public.generated_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  source_studio TEXT NOT NULL DEFAULT 'video_studio',
  resolution TEXT NOT NULL DEFAULT '1080p',
  fps INT NOT NULL DEFAULT 30,
  format TEXT NOT NULL DEFAULT 'mp4',
  duration_sec NUMERIC NOT NULL DEFAULT 0,
  video_url TEXT,
  thumbnail_url TEXT,
  credits_used INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('processing', 'completed', 'failed', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_generated_videos_user ON public.generated_videos(user_id, created_at DESC);

-- 8. EXPORT HISTORY
CREATE TABLE IF NOT EXISTS public.export_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID,
  studio TEXT NOT NULL CHECK (studio IN ('design', 'video', 'photo', 'audio', 'voice')),
  title TEXT NOT NULL,
  file_format TEXT NOT NULL,
  resolution TEXT,
  file_size_mb NUMERIC NOT NULL DEFAULT 0,
  download_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_export_history_user ON public.export_history(user_id, created_at DESC);

-- 9. PROVIDER USAGE & COST TELEMETRY (Strictly Admin & Server visibility)
CREATE TABLE IF NOT EXISTS public.provider_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  units_used INT NOT NULL DEFAULT 0,
  unit_type TEXT NOT NULL DEFAULT 'requests',
  estimated_cost_usd NUMERIC NOT NULL DEFAULT 0,
  vizora_credits_charged INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'error', 'refunded')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_provider_usage_created ON public.provider_usage_logs(provider_id, created_at DESC);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.design_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.design_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_audio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_usage_logs ENABLE ROW LEVEL SECURITY;

-- Owner / Admin CRUD Policies
CREATE POLICY "design_projects_owner" ON public.design_projects
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "video_projects_owner" ON public.video_projects
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "audio_projects_owner" ON public.audio_projects
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "media_library_owner" ON public.media_library
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "design_templates_read_public" ON public.design_templates
  FOR SELECT USING (is_public = true OR auth.uid() = created_by OR public.is_admin(auth.uid()));

CREATE POLICY "design_templates_admin_manage" ON public.design_templates
  FOR ALL USING (public.is_admin(auth.uid()) OR auth.uid() = created_by)
  WITH CHECK (public.is_admin(auth.uid()) OR auth.uid() = created_by);

CREATE POLICY "generated_audio_owner" ON public.generated_audio
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "generated_videos_owner" ON public.generated_videos
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "export_history_owner" ON public.export_history
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "provider_usage_admin_only" ON public.provider_usage_logs
  FOR SELECT USING (public.is_admin(auth.uid()));
