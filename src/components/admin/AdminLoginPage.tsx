import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { VIZORA_LOGO_URL } from '../../lib/constants';
import { safeFetchJson } from '../../lib/http';
import { setAdminAuthToken, useVizoraStore } from '../../lib/store';
import { getSupabaseAccessToken, getSupabaseClient } from '../../lib/supabaseClient';

interface AdminLoginPageProps {
  onLoginSuccess: () => void;
  onBackHome: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  onLoginSuccess,
  onBackHome,
}) => {
  const { user, store } = useVizoraStore();
  const [statusLoading, setStatusLoading] = useState(true);
  const [adminInitialized, setAdminInitialized] = useState(true);
  const [supabaseConnected, setSupabaseConnected] = useState(false);

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    safeFetchJson('/api/admin/auth/status')
      .then(({ ok, data }) => {
        if (!active) return;
        setAdminInitialized(ok && data ? Boolean(data.initialized) : true);
        setSupabaseConnected(Boolean(ok && data?.supabaseConnected));
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const syncSupabaseSessionFromServer = async (
    supabaseSession?: { access_token: string; refresh_token: string }
  ) => {
    const client = getSupabaseClient();
    if (client && supabaseSession?.access_token && supabaseSession?.refresh_token) {
      try {
        const { data } = await client.auth.setSession({
          access_token: supabaseSession.access_token,
          refresh_token: supabaseSession.refresh_token,
        });
        if (data?.user) {
          await store.hydrateFromSupabase(data.user);
        }
      } catch {
        // server bearer token still protects admin endpoints
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    const cleanUsername = usernameInput.trim();
    const cleanPassword = passwordInput.trim();

    if (cleanUsername.length < 3) {
      setErrorMsg('Please enter your administrator username or email.');
      return;
    }
    if (cleanPassword.length < 6) {
      setErrorMsg('Administrator password must be at least 6 characters.');
      return;
    }
    if (!adminInitialized && cleanPassword !== confirmPassword.trim()) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = adminInitialized ? '/api/admin/auth/login' : '/api/admin/auth/setup';
      const { ok, data, error } = await safeFetchJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUsername,
          password: cleanPassword,
        }),
      });

      if (!ok || !data?.success || !data?.token) {
        setErrorMsg(data?.error || error || 'Invalid admin username or password.');
        return;
      }

      await syncSupabaseSessionFromServer(data.supabaseSession);
      setAdminAuthToken(data.token);
      setPasswordInput('');
      setConfirmPassword('');
      setAdminInitialized(true);
      onLoginSuccess();
    } catch {
      setErrorMsg('Unable to reach authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupabaseAdminExchange = async () => {
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const supaToken = await getSupabaseAccessToken();
      if (!supaToken) {
        setErrorMsg(
          'No active Supabase session found. Sign in with your Admin username & password above.'
        );
        return;
      }
      const { ok, data, error } = await safeFetchJson('/api/admin/auth/supabase-exchange', {
        method: 'POST',
        headers: { Authorization: `Bearer ${supaToken}` },
      });
      if (!ok || !data?.success || !data?.token) {
        setErrorMsg(
          data?.error ||
            error ||
            'Access denied: your account does not have administrator privileges.'
        );
        return;
      }
      setAdminAuthToken(data.token);
      onLoginSuccess();
    } catch {
      setErrorMsg('Unable to verify Supabase administrator session.');
    } finally {
      setSubmitting(false);
    }
  };

  const isCustomerSignedIn = user.id !== 'usr_guest' && user.role !== 'admin';

  return (
    <div className="bg-slate-950 min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 text-slate-100 shadow-2xl">
        {/* Official Logo Header */}
        <div className="bg-white rounded-xl px-4 py-2.5 flex items-center justify-center border border-[#4A6424]/30">
          <img
            src={VIZORA_LOGO_URL}
            alt="Vizora Creative Studio"
            className="h-11 w-auto object-contain"
          />
        </div>

        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-purple-600 flex items-center justify-center text-white shrink-0 shadow-lg shadow-purple-600/25">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-black font-['Space_Grotesk'] text-white">
              {adminInitialized ? 'Admin Portal Login' : 'Initialize Admin Account'}
            </h1>
            <p className="text-xs text-slate-400">
              Protected administrator access for Vizora Creative Studio
            </p>
          </div>
        </div>

        {isCustomerSignedIn && (
          <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-700/70 text-amber-200 text-xs flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Customer accounts (<strong>{user.email}</strong>) cannot access the Admin Dashboard.
              Sign in with authorized administrator credentials below.
            </span>
          </div>
        )}

        {statusLoading ? (
          <div className="py-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            Verifying administrator authentication status...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!adminInitialized && (
              <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-800 text-blue-200 leading-relaxed">
                First-run setup: enter your initial administrator username and password to create the
                protected admin account{supabaseConnected ? ' in Supabase Auth' : ''}.
              </div>
            )}

            <div>
              <label
                htmlFor="admin-username"
                className="block font-bold text-slate-300 mb-1.5"
              >
                Admin Username
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-username"
                  type="text"
                  required
                  minLength={3}
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Enter admin username or email"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block font-bold text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={adminInitialized ? 'current-password' : 'new-password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!adminInitialized && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block font-bold text-slate-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter admin password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white font-bold transition-colors"
            >
              {submitting
                ? 'Authenticating...'
                : adminInitialized
                ? 'Sign In to Admin Dashboard'
                : 'Create Admin Account & Enter Dashboard'}
            </button>

            {supabaseConnected && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSupabaseAdminExchange}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 transition-colors"
              >
                Continue with Active Supabase Admin Session
              </button>
            )}
          </form>
        )}

        <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Website
          </button>
          <span className="text-[11px] text-slate-500 font-mono">/admin/login</span>
        </div>
      </div>
    </div>
  );
};
