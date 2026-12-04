-- ============================================================================
-- VIZORA CREATIVE AI STUDIO - PRODUCTION SUPABASE SCHEMA & RLS MIGRATION
-- Target: Supabase PostgreSQL 15+
-- Run in Supabase Dashboard > SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper: updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  avatar_url TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  email_verified BOOLEAN NOT NULL DEFAULT false,
  favourite_tools JSONB NOT NULL DEFAULT '[]'::jsonb,
  storage_used_mb NUMERIC NOT NULL DEFAULT 0,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. USER ROLES (Server-managed RBAC; customers cannot elevate themselves)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin', 'super_admin')),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.is_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = uid AND role IN ('admin', 'super_admin')
  );
$$;

-- 3. PROJECTS
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('video', 'photo', 'audio', 'ai', 'content')),
  thumbnail_url TEXT,
  storage_path TEXT,
  size_mb NUMERIC NOT NULL DEFAULT 0,
  is_draft BOOLEAN NOT NULL DEFAULT false,
  is_template BOOLEAN NOT NULL DEFAULT false,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_projects_user_created ON public.projects(user_id, created_at DESC);

CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. GENERATION HISTORY
CREATE TABLE IF NOT EXISTS public.generation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL,
  project_type TEXT NOT NULL CHECK (project_type IN ('video', 'photo', 'audio', 'content', 'image')),
  tool_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  prompt TEXT,
  preview_url TEXT,
  output_text TEXT,
  storage_path TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'refunded')),
  error_message TEXT,
  used_credits INT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gen_history_user_created ON public.generation_history(user_id, created_at DESC);

-- 5. UPLOADED FILES (Metadata only; binary files stored in Supabase Storage)
CREATE TABLE IF NOT EXISTS public.uploaded_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL DEFAULT 0,
  storage_bucket TEXT NOT NULL DEFAULT 'vizora-media',
  storage_path TEXT NOT NULL,
  public_url TEXT,
  media_kind TEXT NOT NULL CHECK (media_kind IN ('video', 'image', 'audio', 'avatar', 'subtitle', 'other')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_uploaded_files_user ON public.uploaded_files(user_id, created_at DESC);

-- 6. GENERATED MEDIA (Exported / Rendered assets in Storage)
CREATE TABLE IF NOT EXISTS public.generated_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  history_id UUID REFERENCES public.generation_history(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  file_format TEXT NOT NULL,
  resolution TEXT,
  fps INT,
  file_size_mb NUMERIC NOT NULL DEFAULT 0,
  storage_bucket TEXT NOT NULL DEFAULT 'vizora-media',
  storage_path TEXT,
  download_url TEXT NOT NULL,
  project_type TEXT NOT NULL CHECK (project_type IN ('video', 'photo', 'audio', 'ai', 'content')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_generated_media_user ON public.generated_media(user_id, created_at DESC);

-- 7. CREDIT WALLETS
CREATE TABLE IF NOT EXISTS public.credit_wallets (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance INT NOT NULL DEFAULT 20 CHECK (balance >= 0),
  monthly_allowance INT NOT NULL DEFAULT 20,
  total_earned INT NOT NULL DEFAULT 20,
  total_spent INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. CREDIT TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL,
  amount INT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('deduction', 'monthly_refill', 'purchase', 'refund', 'admin_adjustment')),
  balance_after INT NOT NULL CHECK (balance_after >= 0),
  description TEXT NOT NULL,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_credit_txns_user ON public.credit_transactions(user_id, created_at DESC);

-- 9. SUBSCRIPTIONS
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'trial', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON public.subscriptions(user_id, expires_at DESC);

-- 10. PAYMENTS
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  order_id TEXT NOT NULL,
  receipt_id TEXT UNIQUE NOT NULL,
  plan_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  amount_inr NUMERIC NOT NULL CHECK (amount_inr >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('razorpay', 'upi')),
  status TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('pending', 'verified', 'failed', 'refunded')),
  transaction_ref TEXT NOT NULL,
  merchant_upi_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments(user_id, created_at DESC);

-- 11. AI TOOL SETTINGS (Admin Managed)
CREATE TABLE IF NOT EXISTS public.ai_tool_settings (
  tool_id TEXT PRIMARY KEY,
  tool_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('video', 'image', 'audio', 'content')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  credit_cost INT NOT NULL DEFAULT 1 CHECK (credit_cost >= 0),
  provider_id TEXT NOT NULL DEFAULT 'gemini_text',
  description TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. AI PROVIDER SETTINGS (Public metadata only; never store secret keys in browser-readable columns)
CREATE TABLE IF NOT EXISTS public.ai_provider_settings (
  provider_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  capability TEXT NOT NULL,
  model_name TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'configuration_required' CHECK (status IN ('connected', 'disconnected', 'configuration_required', 'api_error')),
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. NOTIFICATIONS & ANNOUNCEMENTS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE, -- NULL = global announcement
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info' CHECK (kind IN ('info', 'success', 'warning', 'announcement')),
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, created_at DESC);

-- 14. SUPPORT TICKETS
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  admin_reply TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets(user_id, created_at DESC);

-- 15. SYSTEM SETTINGS
CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ATOMIC CREDIT WALLET FUNCTIONS (Concurrency-safe)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id UUID,
  p_amount INT,
  p_tool_name TEXT,
  p_description TEXT
)
RETURNS TABLE(success BOOLEAN, balance_after INT, error_message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance INT;
BEGIN
  UPDATE public.credit_wallets
  SET balance = balance - p_amount,
      total_spent = total_spent + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id AND balance >= p_amount
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    SELECT balance INTO v_new_balance FROM public.credit_wallets WHERE user_id = p_user_id;
    RETURN QUERY SELECT false, COALESCE(v_new_balance, 0), 'Insufficient AI credits balance';
    RETURN;
  END IF;

  INSERT INTO public.credit_transactions (user_id, tool_name, amount, type, balance_after, description)
  VALUES (p_user_id, p_tool_name, -p_amount, 'deduction', v_new_balance, p_description);

  RETURN QUERY SELECT true, v_new_balance, NULL::TEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_user_credits(
  p_user_id UUID,
  p_amount INT,
  p_tool_name TEXT,
  p_description TEXT
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance INT;
BEGIN
  UPDATE public.credit_wallets
  SET balance = balance + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.credit_transactions (user_id, tool_name, amount, type, balance_after, description)
  VALUES (p_user_id, p_tool_name, p_amount, 'refund', COALESCE(v_new_balance, p_amount), p_description);

  RETURN COALESCE(v_new_balance, p_amount);
END;
$$;

-- ============================================================================
-- AUTO-PROVISION PROFILE & WALLET ON AUTH SIGNUP
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, avatar_url, email_verified)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NEW.raw_user_meta_data->>'avatar_url',
    COALESCE(NEW.email_confirmed_at IS NOT NULL, false)
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.credit_wallets (user_id, balance, monthly_allowance, total_earned)
  VALUES (NEW.id, 20, 20, 20)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_tool_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- Profiles: own read/update or admin
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin(auth.uid()));
CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE USING (auth.uid() = id OR public.is_admin(auth.uid()));

-- User Roles: read own role, write admin only
CREATE POLICY "user_roles_select" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));
CREATE POLICY "user_roles_admin_manage" ON public.user_roles
  FOR ALL USING (public.is_admin(auth.uid()));

-- Customer-owned tables
CREATE POLICY "projects_owner_or_admin" ON public.projects
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "history_owner_or_admin" ON public.generation_history
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "uploaded_files_owner_or_admin" ON public.uploaded_files
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "generated_media_owner_or_admin" ON public.generated_media
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "wallets_select_own_or_admin" ON public.credit_wallets
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));
CREATE POLICY "wallets_admin_manage" ON public.credit_wallets
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "credit_txns_select_own_or_admin" ON public.credit_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "subscriptions_select_own_or_admin" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "payments_select_own_or_admin" ON public.payments
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

-- Public catalog / read-only config for customers, admin write
CREATE POLICY "tool_settings_public_read" ON public.ai_tool_settings
  FOR SELECT USING (true);
CREATE POLICY "tool_settings_admin_write" ON public.ai_tool_settings
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "provider_settings_admin_only" ON public.ai_provider_settings
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "notifications_own_or_global" ON public.notifications
  FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id OR public.is_admin(auth.uid()));
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (auth.uid() = user_id OR public.is_admin(auth.uid()));
CREATE POLICY "notifications_admin_insert" ON public.notifications
  FOR INSERT WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "tickets_own_or_admin" ON public.support_tickets
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));
CREATE POLICY "tickets_insert_own" ON public.support_tickets
  FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id IS NULL);
CREATE POLICY "tickets_admin_update" ON public.support_tickets
  FOR UPDATE USING (public.is_admin(auth.uid()));

CREATE POLICY "system_settings_public_read" ON public.system_settings
  FOR SELECT USING (key IN ('public_branding', 'announcements', 'pricing_plans'));
CREATE POLICY "system_settings_admin_all" ON public.system_settings
  FOR ALL USING (public.is_admin(auth.uid()));

-- ============================================================================
-- STORAGE BUCKET & POLICIES (vizora-media)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('vizora-media', 'vizora-media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "vizora_media_user_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'vizora-media' AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "vizora_media_user_read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'vizora-media' AND (
      auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin(auth.uid())
    )
  );

CREATE POLICY "vizora_media_user_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'vizora-media' AND (
      auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin(auth.uid())
    )
  );
