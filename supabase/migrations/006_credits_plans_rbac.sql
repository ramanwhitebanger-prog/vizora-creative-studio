-- ============================================================================
-- VIZORA CREATIVE STUDIO - MIGRATION 006: 20 FREE CREDITS, ATOMIC RPCs & PLANS
-- Target: Supabase PostgreSQL 15+
-- Run in Supabase Dashboard > SQL Editor after 001 - 005 migrations
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Set exact 20-credit default on credit_wallets for every new signup
ALTER TABLE public.credit_wallets
  ALTER COLUMN balance SET DEFAULT 20,
  ALTER COLUMN monthly_allowance SET DEFAULT 20,
  ALTER COLUMN total_earned SET DEFAULT 20;

-- 2. Upgrade handle_new_auth_user() to allocate 20 free credits + initial audit row
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet_inserted BOOLEAN := false;
BEGIN
  INSERT INTO public.profiles (id, name, username, email, avatar_url, email_verified)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'username', '')), ''),
    NEW.email,
    NEW.raw_user_meta_data->>'avatar_url',
    COALESCE(NEW.email_confirmed_at IS NOT NULL, false)
  )
  ON CONFLICT (id) DO UPDATE
  SET username = COALESCE(EXCLUDED.username, public.profiles.username),
      email_verified = COALESCE(EXCLUDED.email_verified, public.profiles.email_verified);

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.credit_wallets (user_id, balance, monthly_allowance, total_earned)
  VALUES (NEW.id, 20, 20, 20)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING true INTO v_wallet_inserted;

  IF COALESCE(v_wallet_inserted, false) THEN
    INSERT INTO public.credit_transactions (
      user_id,
      tool_name,
      amount,
      type,
      balance_after,
      description,
      reference_id
    )
    VALUES (
      NEW.id,
      'Welcome Bonus',
      20,
      'monthly_refill',
      20,
      'Welcome 20 Free Credits upon signup',
      'signup:' || NEW.id::text
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Dynamic Subscription Plans Table (Public read, Admin manage)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_inr NUMERIC NOT NULL DEFAULT 0,
  duration_months INT NOT NULL DEFAULT 1,
  duration_label TEXT NOT NULL DEFAULT '1 Month',
  monthly_equivalent_inr NUMERIC NOT NULL DEFAULT 0,
  badge TEXT,
  ai_credits_per_month INT NOT NULL DEFAULT 20,
  storage_gb NUMERIC NOT NULL DEFAULT 1,
  export_quality TEXT NOT NULL DEFAULT '1080p',
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT true,
  button_label TEXT NOT NULL DEFAULT 'Upgrade Now',
  sort_order INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscription_plans_public_read" ON public.subscription_plans;
CREATE POLICY "subscription_plans_public_read" ON public.subscription_plans
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "subscription_plans_admin_manage" ON public.subscription_plans;
CREATE POLICY "subscription_plans_admin_manage" ON public.subscription_plans
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

INSERT INTO public.subscription_plans (
  id, name, price_inr, duration_months, duration_label, monthly_equivalent_inr, badge,
  ai_credits_per_month, storage_gb, export_quality, features, enabled, button_label, sort_order
) VALUES
(
  'free',
  'Free Starter',
  0,
  12,
  '20 Free Credits Included',
  0,
  NULL,
  20,
  0.5,
  '720p',
  '["20 Free AI Credits on first signup (no card needed)","Basic design, photo & video editing","Basic audio trim & volume","500 MB secure cloud storage","720p HD manual exports"]'::jsonb,
  true,
  'Get Started Free',
  1
),
(
  'pro_3m',
  '3 Months Pro',
  399,
  3,
  '3 Months',
  133,
  NULL,
  100,
  5,
  '1080p',
  '["Full Design Studio + Multi-track Video","Photoshop-style layered Photo Editor","AI Voice & Lyria Music Studio","100 AI Credits per month","5 GB secure cloud storage","1080p Full HD exports","Priority email customer support"]'::jsonb,
  true,
  'Upgrade Now',
  2
),
(
  'pro_plus_6m',
  '6 Months Pro Plus',
  699,
  6,
  '6 Months',
  116.5,
  'POPULAR CHOICE',
  150,
  10,
  '1080p',
  '["All creative studios unlocked","150 AI Credits per month","10 GB secure cloud storage","1080p Full HD exports with no watermark","AI Background Remover & Design Handoff","AI Auto Captions (Hindi & English)","Gemini AI Voice, Dialogue & Lyria Music","Priority WhatsApp & phone support"]'::jsonb,
  true,
  'Upgrade Now',
  3
),
(
  'pro_max_12m',
  '12 Months Pro Max',
  1199,
  12,
  '12 Months',
  99.9,
  'BEST VALUE',
  250,
  25,
  '4K',
  '["All premium features & future updates","250 AI Credits per month","25 GB secure cloud storage","4K Ultra HD & 1080p 60fps export","AI Creative Assistant Campaign Builder","Gemini Omni AI Video & Layered Retouching","Dedicated VIP payment & account manager","Direct WhatsApp helpline (+91 7015090945)"]'::jsonb,
  true,
  'Upgrade Now',
  4
)
ON CONFLICT (id) DO NOTHING;

-- 4. Remove ElevenLabs from generated_audio check constraint (Gemini + Lyria only)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'generated_audio_provider_check'
  ) THEN
    ALTER TABLE public.generated_audio DROP CONSTRAINT generated_audio_provider_check;
  END IF;
  ALTER TABLE public.generated_audio
    ADD CONSTRAINT generated_audio_provider_check
    CHECK (provider IN ('gemini', 'lyria'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 5. Uniqueness guards against duplicate credit allocation & payment replay
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_order_id_unique
  ON public.payments(order_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_tx_ref_verified_unique
  ON public.payments(transaction_ref)
  WHERE status = 'verified';

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_txns_reference_id_unique
  ON public.credit_transactions(user_id, reference_id)
  WHERE reference_id IS NOT NULL;

-- 6. Concurrency-safe, idempotent atomic credit deduction & refund RPCs
CREATE OR REPLACE FUNCTION public.deduct_credits_atomic(
  p_user_id UUID,
  p_amount INT,
  p_tool_name TEXT,
  p_description TEXT,
  p_request_id TEXT
)
RETURNS TABLE(ok BOOLEAN, bypassed BOOLEAN, balance_after INT, error_message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance INT;
  v_existing_bal INT;
  v_is_admin BOOLEAN;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN QUERY SELECT false, false, 0, 'Missing user id.'::TEXT;
    RETURN;
  END IF;

  v_is_admin := public.is_admin(p_user_id);

  IF v_is_admin THEN
    SELECT COALESCE(balance, 0) INTO v_balance FROM public.credit_wallets WHERE user_id = p_user_id;
    RETURN QUERY SELECT true, true, COALESCE(v_balance, 0), NULL::TEXT;
    RETURN;
  END IF;

  IF p_amount <= 0 THEN
    SELECT COALESCE(balance, 0) INTO v_balance FROM public.credit_wallets WHERE user_id = p_user_id;
    RETURN QUERY SELECT true, false, COALESCE(v_balance, 0), NULL::TEXT;
    RETURN;
  END IF;

  IF p_request_id IS NOT NULL AND length(trim(p_request_id)) > 0 THEN
    SELECT ct.balance_after INTO v_existing_bal
    FROM public.credit_transactions ct
    WHERE ct.user_id = p_user_id
      AND ct.reference_id = p_request_id
      AND ct.type = 'deduction'
    LIMIT 1;
    IF FOUND THEN
      RETURN QUERY SELECT true, false, v_existing_bal, NULL::TEXT;
      RETURN;
    END IF;
  END IF;

  -- Ensure wallet row exists before conditional atomic update
  INSERT INTO public.credit_wallets (user_id, balance, monthly_allowance, total_earned)
  VALUES (p_user_id, 20, 20, 20)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.credit_wallets
  SET balance = balance - p_amount,
      total_spent = total_spent + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND balance >= p_amount
  RETURNING balance INTO v_balance;

  IF NOT FOUND THEN
    SELECT COALESCE(balance, 0) INTO v_balance FROM public.credit_wallets WHERE user_id = p_user_id;
    RETURN QUERY SELECT
      false,
      false,
      COALESCE(v_balance, 0),
      format('Insufficient AI credits (%s remaining, %s required). Purchase a subscription or credit pack to continue.', COALESCE(v_balance, 0), p_amount);
    RETURN;
  END IF;

  INSERT INTO public.credit_transactions (
    user_id, tool_name, amount, type, balance_after, description, reference_id
  ) VALUES (
    p_user_id, p_tool_name, -p_amount, 'deduction', v_balance, p_description, NULLIF(trim(COALESCE(p_request_id, '')), '')
  );

  RETURN QUERY SELECT true, false, v_balance, NULL::TEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_credits_atomic(
  p_user_id UUID,
  p_amount INT,
  p_tool_name TEXT,
  p_description TEXT,
  p_request_id TEXT
)
RETURNS TABLE(ok BOOLEAN, balance_after INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance INT;
  v_refund_ref TEXT;
BEGIN
  IF p_user_id IS NULL OR p_amount <= 0 OR public.is_admin(p_user_id) THEN
    SELECT COALESCE(balance, 0) INTO v_balance FROM public.credit_wallets WHERE user_id = p_user_id;
    RETURN QUERY SELECT true, COALESCE(v_balance, 0);
    RETURN;
  END IF;

  v_refund_ref := CASE
    WHEN p_request_id IS NOT NULL AND length(trim(p_request_id)) > 0
      THEN 'refund:' || trim(p_request_id)
    ELSE NULL
  END;

  IF v_refund_ref IS NOT NULL THEN
    SELECT ct.balance_after INTO v_balance
    FROM public.credit_transactions ct
    WHERE ct.user_id = p_user_id AND ct.reference_id = v_refund_ref
    LIMIT 1;
    IF FOUND THEN
      RETURN QUERY SELECT true, v_balance;
      RETURN;
    END IF;
  END IF;

  UPDATE public.credit_wallets
  SET balance = balance + p_amount,
      total_spent = GREATEST(0, total_spent - p_amount),
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_transactions (
    user_id, tool_name, amount, type, balance_after, description, reference_id
  ) VALUES (
    p_user_id, p_tool_name, p_amount, 'refund', COALESCE(v_balance, 0), p_description, v_refund_ref
  );

  RETURN QUERY SELECT true, COALESCE(v_balance, 0);
END;
$$;
