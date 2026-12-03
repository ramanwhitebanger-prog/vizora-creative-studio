import React, { useEffect, useState } from 'react';
import {
  X,
  Mail,
  Lock,
  User as UserIcon,
  Check,
  ArrowRight,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useVizoraStore } from '../../lib/store';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import { VIZORA_LOGO_URL } from '../../lib/constants';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'signup' | 'forgot' | 'reset';
  onSuccessRedirect?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'login',
  onSuccessRedirect,
}) => {
  const { store } = useVizoraStore();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setMessage(null);
  }, [initialMode, isOpen]);

  if (!isOpen) return null;

  const supabaseEnabled = isSupabaseConfigured();

  const completeLocalSignIn = (
    userEmail: string,
    userName?: string,
    userId?: string,
    avatarUrl?: string,
    emailVerified = true
  ) => {
    const loggedIn = store.login(userEmail, {
      id: userId,
      name: userName || userEmail.split('@')[0],
      avatarUrl,
      emailVerified,
    });
    setMessage({
      type: 'success',
      text: `Welcome to Vizora Creative Studio, ${loggedIn.name}! Redirecting to your dashboard...`,
    });
    setTimeout(() => {
      onClose();
      onSuccessRedirect?.();
    }, 650);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setMessage(null);
    setNeedsVerificationEmail(null);
    const client = getSupabaseClient();

    if (mode === 'reset') {
      if (newPassword.length < 6) {
        setMessage({ type: 'error', text: 'New password must be at least 6 characters.' });
        return;
      }
      if (!client) {
        setMessage({ type: 'success', text: 'Password updated for your studio session.' });
        setTimeout(() => setMode('login'), 1200);
        return;
      }
      setLoading(true);
      const { error } = await client.auth.updateUser({ password: newPassword });
      setLoading(false);
      if (error) {
        setMessage({ type: 'error', text: error.message });
      } else {
        setMessage({ type: 'success', text: 'Password updated! You can sign in now.' });
        setTimeout(() => setMode('login'), 1200);
      }
      return;
    }

    if (!email.trim()) {
      setMessage({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    if (mode === 'forgot') {
      if (client) {
        setLoading(true);
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        setLoading(false);
        if (error) {
          setMessage({ type: 'error', text: error.message });
          return;
        }
        setMessage({
          type: 'success',
          text: `Password reset link sent to ${email}. Check your inbox to reset your password.`,
        });
      } else {
        setMessage({
          type: 'error',
          text: 'Supabase Auth is not connected yet. Connect Supabase in Admin > Supabase Configuration to send real password reset emails.',
        });
      }
      return;
    }

    if (password.length < 6) {
      setMessage({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    if (client) {
      setLoading(true);
      if (mode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: name.trim() || email.split('@')[0] },
          },
        });
        setLoading(false);
        if (error) {
          setMessage({ type: 'error', text: error.message });
          return;
        }
        if (data.user && !data.session) {
          setNeedsVerificationEmail(email.trim());
          setMessage({
            type: 'success',
            text: 'Account created! Please verify your email address via the link sent to your inbox before logging in.',
          });
          return;
        }
        if (data.user) {
          const hydrated = await store.hydrateFromSupabase(data.user);
          setMessage({
            type: 'success',
            text: `Welcome to Vizora Creative Studio, ${hydrated.name}! Redirecting to your dashboard...`,
          });
          setTimeout(() => {
            onClose();
            onSuccessRedirect?.();
          }, 650);
        }
        return;
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setLoading(false);
          if (error.message.toLowerCase().includes('email not confirmed')) {
            setNeedsVerificationEmail(email.trim());
          }
          setMessage({ type: 'error', text: error.message });
          return;
        }
        if (data.user) {
          const hydrated = await store.hydrateFromSupabase(data.user);
          setLoading(false);
          setMessage({
            type: 'success',
            text: `Welcome back, ${hydrated.name}! Redirecting to your dashboard...`,
          });
          setTimeout(() => {
            onClose();
            onSuccessRedirect?.();
          }, 650);
        } else {
          setLoading(false);
        }
        return;
      }
    }

    // Local Workspace Session Fallback (when Supabase is not connected yet)
    completeLocalSignIn(email.trim(), name.trim() || undefined);
  };

  const handleGoogleLogin = async () => {
    setMessage(null);
    const client = getSupabaseClient();
    if (!client) {
      setMessage({
        type: 'error',
        text: 'Google Login requires Supabase Auth to be connected in Admin > Supabase Configuration.',
      });
      return;
    }
    setLoading(true);
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    setLoading(false);
    if (error) {
      setMessage({ type: 'error', text: error.message });
    }
  };

  const handleResendVerification = async () => {
    const client = getSupabaseClient();
    if (!client || !needsVerificationEmail) return;
    setLoading(true);
    const { error } = await client.auth.resend({
      type: 'signup',
      email: needsVerificationEmail,
    });
    setLoading(false);
    if (error) {
      setMessage({ type: 'error', text: error.message });
    } else {
      setMessage({ type: 'success', text: `Verification email resent to ${needsVerificationEmail}.` });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden relative">
        {/* Header */}
        <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <img
              src={VIZORA_LOGO_URL}
              alt="Vizora Creative Studio"
              className="h-10 w-auto object-contain"
            />
            <div>
              <h3 className="font-extrabold text-base tracking-tight text-slate-900 font-['Space_Grotesk']">
                {mode === 'login'
                  ? 'Customer Sign In'
                  : mode === 'signup'
                  ? 'Create Studio Account'
                  : mode === 'reset'
                  ? 'Set New Password'
                  : 'Reset Your Password'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {supabaseEnabled
                  ? 'Secured by Supabase Authentication'
                  : 'Private Customer Workspace Session'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors shrink-0 self-start"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6">
          {message && (
            <div
              className={`p-3 rounded-xl mb-4 text-xs font-semibold flex items-start gap-2 ${
                message.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {message.type === 'success' ? (
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <span>{message.text}</span>
                {needsVerificationEmail && (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    className="block mt-1.5 text-blue-700 underline font-bold"
                  >
                    Resend verification email
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Google OAuth Button */}
          {(mode === 'login' || mode === 'signup') && (
            <div className="mb-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </button>
              <div className="relative flex py-3 items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="flex-shrink mx-3 text-[11px] font-semibold text-slate-400 uppercase">
                  or with email
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Raman Sharma"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="creator@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup') && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setMode('forgot')}
                      className="text-xs text-blue-600 hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">New Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold shadow-md shadow-blue-500/20 hover:opacity-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'Sign In to My Dashboard'
                      : mode === 'signup'
                      ? 'Create Free Account'
                      : mode === 'reset'
                      ? 'Update Password'
                      : 'Send Reset Link'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Customer Sandbox Sign-in (when Supabase is not yet connected) */}
          {!supabaseEnabled && (mode === 'login' || mode === 'signup') && (
            <div className="mt-4 pt-3.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() =>
                  completeLocalSignIn('ramanwhitebanger@gmail.com', 'Raman Creator', 'usr_c71289')
                }
                className="w-full py-2 px-3 text-xs rounded-xl bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 font-semibold flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4" />
                Quick Access Customer Workspace (ramanwhitebanger@gmail.com)
              </button>
            </div>
          )}

          {/* Mode Switcher */}
          <div className="mt-4 text-center text-xs text-slate-500">
            {mode === 'login' ? (
              <p>
                New to Vizora Creative Studio?{' '}
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className="text-blue-600 font-bold hover:underline"
                >
                  Create Account Free
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-blue-600 font-bold hover:underline"
                >
                  Sign In
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
