-- ============================================================================
-- VIZORA CREATIVE STUDIO - ADMIN SQL TOOLKIT & OPERATIONS
-- Run in Supabase Dashboard > SQL Editor (after 001 and 002 migrations)
-- ============================================================================

-- 1. PROMOTE AN EXISTING REGISTERED USER TO ADMIN / SUPER_ADMIN BY EMAIL
-- Replace the email below with your own Supabase Auth email before running.
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'super_admin'
FROM public.profiles
WHERE lower(email) = lower('ramanwhitebanger@gmail.com')
ON CONFLICT (user_id) DO UPDATE
SET role = EXCLUDED.role,
    updated_at = NOW();

-- 2. REUSABLE ADMIN SQL FUNCTIONS (Run once to install)
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_email TEXT,
  p_role TEXT DEFAULT 'admin'
)
RETURNS TABLE(user_id UUID, email TEXT, role TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  IF p_role NOT IN ('customer', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'Invalid role: %. Must be customer, admin, or super_admin', p_role;
  END IF;

  SELECT p.id INTO v_uid
  FROM public.profiles p
  WHERE lower(p.email) = lower(trim(p_email))
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No user profile found for email: %', p_email;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, p_role)
  ON CONFLICT (user_id) DO UPDATE
  SET role = EXCLUDED.role,
      updated_at = NOW();

  RETURN QUERY
  SELECT p.id, p.email, ur.role
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE p.id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_credits(
  p_email TEXT,
  p_delta INT,
  p_reason TEXT DEFAULT 'Admin credit adjustment'
)
RETURNS TABLE(user_id UUID, email TEXT, balance_after INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_new_balance INT;
BEGIN
  SELECT p.id INTO v_uid
  FROM public.profiles p
  WHERE lower(p.email) = lower(trim(p_email))
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No user profile found for email: %', p_email;
  END IF;

  UPDATE public.credit_wallets
  SET balance = GREATEST(0, balance + p_delta),
      total_earned = CASE WHEN p_delta > 0 THEN total_earned + p_delta ELSE total_earned END,
      updated_at = NOW()
  WHERE public.credit_wallets.user_id = v_uid
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.credit_transactions (user_id, tool_name, amount, type, balance_after, description)
  VALUES (v_uid, 'Admin Console', p_delta, 'admin_adjustment', COALESCE(v_new_balance, 0), p_reason);

  RETURN QUERY
  SELECT p.id, p.email, COALESCE(v_new_balance, 0)
  FROM public.profiles p
  WHERE p.id = v_uid;
END;
$$;

-- 3. ADMIN AUDIT & ANALYTICS QUERIES
-- View all customers, roles, credit balances, and active plans
SELECT
  p.id,
  p.name,
  p.email,
  COALESCE(ur.role, 'customer') AS role,
  p.status,
  COALESCE(cw.balance, 0) AS ai_credits_balance,
  p.storage_used_mb,
  p.created_at
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
LEFT JOIN public.credit_wallets cw ON cw.user_id = p.id
ORDER BY p.created_at DESC;

-- View verified revenue by subscription plan
SELECT
  plan_id,
  plan_name,
  COUNT(*) AS verified_orders,
  SUM(amount_inr) AS total_revenue_inr
FROM public.payments
WHERE status = 'verified'
GROUP BY plan_id, plan_name
ORDER BY total_revenue_inr DESC;

-- View AI provider usage, credits charged, and estimated USD costs
SELECT
  provider_id,
  endpoint,
  COUNT(*) AS total_calls,
  SUM(units_used) AS total_units,
  SUM(vizora_credits_charged) AS total_credits_charged,
  ROUND(SUM(estimated_cost_usd), 4) AS total_estimated_usd
FROM public.provider_usage_logs
GROUP BY provider_id, endpoint
ORDER BY total_calls DESC;

-- View open & in-progress support tickets
SELECT
  id,
  customer_name,
  customer_email,
  subject,
  priority,
  status,
  created_at
FROM public.support_tickets
WHERE status IN ('open', 'in_progress')
ORDER BY created_at DESC;
