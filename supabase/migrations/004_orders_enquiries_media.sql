-- ============================================================================
-- VIZORA CREATIVE STUDIO - MIGRATION 004: ORDERS, ENQUIRIES, MEDIA FILES & RLS
-- Builds incrementally on 001_vizora_schema.sql, 002_creative_studios.sql, 003_admin_sql.sql
-- Run in Supabase Dashboard > SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. SAFE PUBLIC USERS VIEW (Combines profiles + user_roles + credit_wallets + latest subscription)
CREATE OR REPLACE VIEW public.users AS
SELECT
  p.id,
  p.name,
  p.email,
  COALESCE(ur.role, 'customer') AS role,
  p.status,
  p.email_verified,
  p.avatar_url,
  p.phone,
  COALESCE(cw.balance, 15) AS ai_credits_balance,
  p.storage_used_mb,
  p.last_login_at,
  p.created_at,
  p.updated_at
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
LEFT JOIN public.credit_wallets cw ON cw.user_id = p.id;

-- 2. ORDERS TABLE
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  service_name TEXT NOT NULL,
  plan_id TEXT,
  amount_inr NUMERIC NOT NULL DEFAULT 0 CHECK (amount_inr >= 0),
  payment_method TEXT NOT NULL DEFAULT 'razorpay' CHECK (payment_method IN ('razorpay', 'upi', 'wallet', 'manual')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'cancelled', 'refunded')),
  transaction_ref TEXT,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created ON public.orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. ENQUIRIES TABLE (Contact Form & Service Inquiries)
CREATE TABLE IF NOT EXISTS public.enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_code TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  email TEXT NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone TEXT NOT NULL DEFAULT '',
  service TEXT NOT NULL DEFAULT 'General Inquiry',
  subject TEXT NOT NULL DEFAULT 'General Inquiry',
  message TEXT NOT NULL CHECK (char_length(trim(message)) >= 5),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'replied', 'resolved', 'closed')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enquiries_created ON public.enquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON public.enquiries(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_enquiries_updated_at ON public.enquiries;
CREATE TRIGGER trg_enquiries_updated_at
  BEFORE UPDATE ON public.enquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. UNIFIED MEDIA FILES TABLE (Uploads, Projects, Images, Videos, Exports, Avatars)
CREATE TABLE IF NOT EXISTS public.media_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('upload', 'project', 'image', 'video', 'export', 'audio', 'avatar')),
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0),
  storage_bucket TEXT NOT NULL DEFAULT 'vizora-media',
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_files_user_created ON public.media_files(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_files_type ON public.media_files(file_type, created_at DESC);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) FOR NEW TABLES & ENHANCED OWNER/ADMIN PERMISSIONS
-- ============================================================================
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_files ENABLE ROW LEVEL SECURITY;

-- Orders: owners see and create their own orders; admins manage all orders
DROP POLICY IF EXISTS "orders_select_own_or_admin" ON public.orders;
CREATE POLICY "orders_select_own_or_admin" ON public.orders
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "orders_insert_own" ON public.orders;
CREATE POLICY "orders_insert_own" ON public.orders
  FOR INSERT WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "orders_admin_manage" ON public.orders;
CREATE POLICY "orders_admin_manage" ON public.orders
  FOR UPDATE USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "orders_admin_delete" ON public.orders;
CREATE POLICY "orders_admin_delete" ON public.orders
  FOR DELETE USING (public.is_admin(auth.uid()));

-- Enquiries: visitors & authenticated customers can submit validated enquiries;
-- customers can view their own submitted enquiries; admins can view/update/delete all
DROP POLICY IF EXISTS "enquiries_insert_validated" ON public.enquiries;
CREATE POLICY "enquiries_insert_validated" ON public.enquiries
  FOR INSERT WITH CHECK (
    (user_id IS NULL OR auth.uid() = user_id)
    AND char_length(trim(name)) >= 2
    AND char_length(trim(message)) >= 5
  );

DROP POLICY IF EXISTS "enquiries_select_own_or_admin" ON public.enquiries;
CREATE POLICY "enquiries_select_own_or_admin" ON public.enquiries
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "enquiries_admin_update" ON public.enquiries;
CREATE POLICY "enquiries_admin_update" ON public.enquiries
  FOR UPDATE USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "enquiries_admin_delete" ON public.enquiries;
CREATE POLICY "enquiries_admin_delete" ON public.enquiries
  FOR DELETE USING (public.is_admin(auth.uid()));

-- Media Files: owner full CRUD, admin full read/delete
DROP POLICY IF EXISTS "media_files_owner_or_admin" ON public.media_files;
CREATE POLICY "media_files_owner_or_admin" ON public.media_files
  FOR ALL USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

-- Ensure payments, subscriptions, credit_transactions & profiles allow safe self-service + admin management
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "payments_insert_own" ON public.payments;
CREATE POLICY "payments_insert_own" ON public.payments
  FOR INSERT WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "payments_admin_manage" ON public.payments;
CREATE POLICY "payments_admin_manage" ON public.payments
  FOR ALL USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "subscriptions_insert_own" ON public.subscriptions;
CREATE POLICY "subscriptions_insert_own" ON public.subscriptions
  FOR INSERT WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "subscriptions_admin_manage" ON public.subscriptions;
CREATE POLICY "subscriptions_admin_manage" ON public.subscriptions
  FOR ALL USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "notifications_admin_delete" ON public.notifications;
CREATE POLICY "notifications_admin_delete" ON public.notifications
  FOR DELETE USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "support_tickets_admin_delete" ON public.support_tickets;
CREATE POLICY "support_tickets_admin_delete" ON public.support_tickets
  FOR DELETE USING (public.is_admin(auth.uid()));

-- Storage update policy for vizora-media bucket (folders: uploads/, projects/, images/, videos/, exports/, avatars/, audio/)
DROP POLICY IF EXISTS "vizora_media_user_update" ON storage.objects;
CREATE POLICY "vizora_media_user_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'vizora-media' AND (
      auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin(auth.uid())
    )
  );
