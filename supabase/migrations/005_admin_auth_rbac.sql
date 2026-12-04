-- ============================================================================
-- VIZORA CREATIVE STUDIO - ADMIN USERNAME AUTH & RBAC HARDENING MIGRATION
-- Target: Supabase PostgreSQL 15+
-- Run in Supabase Dashboard > SQL Editor (after 001 - 004 migrations)
-- ============================================================================

-- 1. Add unique case-insensitive username column to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

-- 2. Keep profile username synced from auth metadata on signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 3. Admin-only role promotion helper by username or email
CREATE OR REPLACE FUNCTION public.admin_assign_role(
  p_identifier TEXT,
  p_role TEXT DEFAULT 'admin'
)
RETURNS TABLE(user_id UUID, username TEXT, email TEXT, role TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: only existing admins may invoke admin_assign_role.';
  END IF;

  IF p_role NOT IN ('customer', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'Invalid role: %. Must be customer, admin, or super_admin.', p_role;
  END IF;

  SELECT p.id INTO v_uid
  FROM public.profiles p
  WHERE lower(p.email) = lower(trim(p_identifier))
     OR lower(COALESCE(p.username, '')) = lower(trim(p_identifier))
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No registered profile found for identifier: %', p_identifier;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, p_role)
  ON CONFLICT (user_id) DO UPDATE
  SET role = EXCLUDED.role,
      updated_at = NOW();

  RETURN QUERY
  SELECT p.id, p.username, p.email, ur.role
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE p.id = v_uid;
END;
$$;

-- 4. Explicit RLS safeguards ensuring customers cannot elevate roles or read admin-only settings
DROP POLICY IF EXISTS "user_roles_select" ON public.user_roles;
CREATE POLICY "user_roles_select" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "user_roles_admin_manage" ON public.user_roles;
CREATE POLICY "user_roles_admin_manage" ON public.user_roles
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "system_settings_admin_only" ON public.system_settings;
CREATE POLICY "system_settings_admin_only" ON public.system_settings
  FOR ALL USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- 5. Refresh safe public.users view to include username
DROP VIEW IF EXISTS public.users;
CREATE OR REPLACE VIEW public.users AS
SELECT
  p.id,
  p.name,
  p.username,
  p.email,
  COALESCE(ur.role, 'customer') AS role,
  p.status,
  p.avatar_url,
  p.phone,
  p.email_verified,
  COALESCE(cw.balance, 0) AS ai_credits_balance,
  p.storage_used_mb,
  COALESCE(sub.plan_id, 'free') AS subscription_plan_id,
  COALESCE(sub.status, 'active') AS subscription_status,
  sub.expires_at AS subscription_expiry,
  p.last_login_at,
  p.created_at,
  p.updated_at
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
LEFT JOIN public.credit_wallets cw ON cw.user_id = p.id
LEFT JOIN LATERAL (
  SELECT s.plan_id, s.status, s.expires_at
  FROM public.subscriptions s
  WHERE s.user_id = p.id
  ORDER BY s.created_at DESC
  LIMIT 1
) sub ON true;
