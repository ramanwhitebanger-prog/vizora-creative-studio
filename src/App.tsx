/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Navbar } from './components/common/Navbar';
import { Footer } from './components/common/Footer';
import { AuthModal } from './components/common/AuthModal';
import { HomePage } from './components/home/HomePage';
import { VideoEditor } from './components/video/VideoEditor';
import { PhotoEditor } from './components/photo/PhotoEditor';
import { AudioEditor } from './components/audio/AudioEditor';
import { AIToolsStudio } from './components/ai/AIToolsStudio';
import { PricingPage } from './components/pricing/PricingPage';
import { CustomerDashboard } from './components/dashboard/CustomerDashboard';
import { AdminPanel } from './components/admin/AdminPanel';
import { AdminLoginPage } from './components/admin/AdminLoginPage';
import { AboutPage } from './components/about/AboutPage';
import { ContactSupport } from './components/support/ContactSupport';
import { PaymentModal } from './components/payment/PaymentModal';
import { RechargeModal } from './components/payment/RechargeModal';
import { DesignStudio } from './components/design/DesignStudio';
import { VoiceStudio } from './components/voice/VoiceStudio';
import { VizoraAIAudioStudio } from './components/audio/VizoraAIAudioStudio';
import { SharedMediaLibrary } from './components/media/SharedMediaLibrary';
import { AICreativeAssistant } from './components/assistant/AICreativeAssistant';
import {
  AudioProject,
  DesignProject,
  PaymentTransaction,
  PhotoProject,
  Project,
  ProjectType,
  SubscriptionPlan,
  VideoProject,
} from './types';
import { VIZORA_LOGO_URL } from './lib/constants';
import { getAdminAuthToken, setAdminAuthToken, useVizoraStore } from './lib/store';
import { getSupabaseClient } from './lib/supabaseClient';
import { safeFetchJson } from './lib/http';

function resolveTabFromPathname(pathname: string): string {
  const clean = pathname.toLowerCase();
  if (clean.startsWith('/admin/dashboard')) {
    return getAdminAuthToken() ? 'admin' : 'admin-login';
  }
  if (clean === '/admin/login' || clean === '/admin' || clean === '/admin/') {
    return getAdminAuthToken() ? 'admin' : 'admin-login';
  }
  return 'home';
}

export default function App() {
  const { user, adminSettings, store } = useVizoraStore();
  const studioFlags = adminSettings.enabledStudios || {
    designStudio: true,
    videoStudio: true,
    voiceStudio: true,
    photoEditor: true,
    aiTools: true,
    aiAssistant: true,
  };

  const [currentTab, setCurrentTab] = useState<string>(() =>
    resolveTabFromPathname(window.location.pathname)
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>('login');
  const [selectedPlanForPayment, setSelectedPlanForPayment] = useState<SubscriptionPlan | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [rechargeModalOpen, setRechargeModalOpen] = useState(false);

  // Active project or image handoff state
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [pendingPhotoImageUrl, setPendingPhotoImageUrl] = useState<string | null>(null);
  const [pendingToolId, setPendingToolId] = useState<string | undefined>(undefined);
  const [pendingToolPrompt, setPendingToolPrompt] = useState<string | undefined>(undefined);
  const [splashStage, setSplashStage] = useState<'visible' | 'fading' | 'hidden'>('visible');

  useEffect(() => {
    const fadeTimer = setTimeout(() => setSplashStage('fading'), 650);
    const hideTimer = setTimeout(() => setSplashStage('hidden'), 1050);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  // Sync admin tool and plan configuration from server on startup
  useEffect(() => {
    safeFetchJson('/api/public/tools').then(({ ok, data }) => {
      if (ok && data?.success && Array.isArray(data.tools)) {
        store.saveAITools(data.tools);
      }
      if (ok && data?.announcementBanner) {
        store.updateAdminSettings({ announcementBanner: data.announcementBanner });
      }
    });
    safeFetchJson('/api/public/plans').then(({ ok, data }) => {
      if (ok && data?.success && Array.isArray(data.plans)) {
        store.savePlans(data.plans);
      }
    });
  }, [store]);

  // Listen to Supabase Auth state changes (including initial session, OAuth callback & PASSWORD_RECOVERY)
  useEffect(() => {
    const syncSupabaseListener = () => {
      const client = getSupabaseClient();
      if (!client) return undefined;

      client.auth.getSession().then(async ({ data }) => {
        if (data.session?.user) {
          await store.hydrateFromSupabase(data.session.user);
          if (
            window.location.pathname.toLowerCase().startsWith('/admin') &&
            !getAdminAuthToken()
          ) {
            const { ok, data: ex } = await safeFetchJson('/api/admin/auth/supabase-exchange', {
              method: 'POST',
              headers: { Authorization: `Bearer ${data.session.access_token}` },
            });
            if (ok && ex?.success && ex?.token) {
              setAdminAuthToken(ex.token);
              window.history.replaceState({}, '', '/admin/dashboard');
              setCurrentTab('admin');
            }
          }
        }
      });

      const { data: sub } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setAuthInitialMode('reset');
          setAuthModalOpen(true);
          return;
        }
        if (
          (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') &&
          session?.user
        ) {
          void store.hydrateFromSupabase(session.user);
          if (event === 'SIGNED_IN') {
            setCurrentTab((prev) => (prev === 'home' ? 'dashboard' : prev));
          }
        } else if (event === 'SIGNED_OUT') {
          setAdminAuthToken(null);
          void store.logout();
        }
      });

      return () => sub.subscription.unsubscribe();
    };

    let cleanup = syncSupabaseListener();
    const handleConfigChange = () => {
      if (cleanup) cleanup();
      cleanup = syncSupabaseListener();
    };
    window.addEventListener('vizora_supabase_config_change', handleConfigChange);

    return () => {
      if (cleanup) cleanup();
      window.removeEventListener('vizora_supabase_config_change', handleConfigChange);
    };
  }, [store]);

  const navigateTo = React.useCallback((tab: string) => {
    if (tab === 'admin' || tab === 'admin-dashboard') {
      if (!getAdminAuthToken()) {
        if (window.location.pathname !== '/admin/login') {
          window.history.pushState({}, '', '/admin/login');
        }
        setCurrentTab('admin-login');
        return;
      }
      if (window.location.pathname !== '/admin/dashboard') {
        window.history.pushState({}, '', '/admin/dashboard');
      }
      setCurrentTab('admin');
      return;
    }

    if (tab === 'admin-login') {
      if (getAdminAuthToken()) {
        window.history.replaceState({}, '', '/admin/dashboard');
        setCurrentTab('admin');
        return;
      }
      if (window.location.pathname !== '/admin/login') {
        window.history.pushState({}, '', '/admin/login');
      }
      setCurrentTab('admin-login');
      return;
    }

    if (window.location.pathname.toLowerCase().startsWith('/admin')) {
      window.history.pushState({}, '', '/');
    }
    setCurrentTab(tab);
  }, []);

  // Enforce route guard if URL is /admin/dashboard without an active admin token, and handle back/forward
  useEffect(() => {
    const syncFromPath = () => {
      const nextTab = resolveTabFromPathname(window.location.pathname);
      if (
        window.location.pathname.toLowerCase().startsWith('/admin/dashboard') &&
        !getAdminAuthToken()
      ) {
        window.history.replaceState({}, '', '/admin/login');
      }
      setCurrentTab(nextTab);
    };
    if (
      window.location.pathname.toLowerCase().startsWith('/admin/dashboard') &&
      !getAdminAuthToken()
    ) {
      window.history.replaceState({}, '', '/admin/login');
      setCurrentTab('admin-login');
    }
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, []);

  const handleOpenAuth = (mode: 'login' | 'signup' = 'login') => {
    setAuthInitialMode(mode);
    setAuthModalOpen(true);
  };

  const handleSelectPlan = (plan: SubscriptionPlan) => {
    if (plan.id === 'free') {
      setCurrentTab('dashboard');
      return;
    }
    if (user.id === 'usr_guest') {
      handleOpenAuth('signup');
      return;
    }
    setSelectedPlanForPayment(plan);
    setPaymentModalOpen(true);
  };

  const handleOpenEditor = (
    type: ProjectType,
    project?: Project,
    extra?: { imageUrl?: string; toolId?: string; prompt?: string }
  ) => {
    setActiveProject(project || null);
    setPendingPhotoImageUrl(extra?.imageUrl || null);
    setPendingToolId(extra?.toolId);
    setPendingToolPrompt(extra?.prompt);

    if (type === 'video') setCurrentTab('video-editor');
    else if (type === 'design') setCurrentTab('design-studio');
    else if (type === 'photo') setCurrentTab('photo-editor');
    else if (type === 'audio') setCurrentTab('audio-editor');
    else if (type === 'ai' || type === 'content') setCurrentTab('ai-tools');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePaymentSuccess = (_transaction: PaymentTransaction) => {
    // Keep payment modal open so customer can view/download receipt
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 font-sans selection:bg-blue-600 selection:text-white">
      {splashStage !== 'hidden' && (
        <div
          aria-hidden={splashStage === 'fading'}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-white/95 backdrop-blur-md transition-opacity duration-400 ${
            splashStage === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="relative flex items-center justify-center">
            <div className="absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full bg-gradient-to-tr from-blue-500/20 via-purple-500/20 to-pink-500/20 blur-2xl animate-pulse" />
            <img
              src={VIZORA_LOGO_URL}
              alt="Vizora Creativity Studio"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="relative w-32 h-32 sm:w-40 sm:h-40 object-contain vizora-logo-fade-in"
            />
          </div>
        </div>
      )}
      <Navbar
        currentTab={currentTab}
        onNavigate={(tab) => {
          navigateTo(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={handleOpenAuth}
        onOpenRecharge={() => setRechargeModalOpen(true)}
      />

      <main className="flex-1">
        {currentTab === 'home' && (
          <HomePage
            onNavigate={(tab) => {
              setCurrentTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenAuth={() => handleOpenAuth('signup')}
          />
        )}

        {currentTab === 'design-studio' && (
          studioFlags.designStudio ? (
            <DesignStudio
              initialProject={activeProject?.type === 'design' ? (activeProject as DesignProject) : null}
              onNavigate={(tab) => setCurrentTab(tab)}
            />
          ) : (
            <div className="py-24 text-center text-sm text-slate-600">
              Design Studio is currently disabled by administrator.
            </div>
          )
        )}

        {currentTab === 'video-editor' && (
          studioFlags.videoStudio ? (
            <VideoEditor
              initialProject={activeProject?.type === 'video' ? (activeProject as VideoProject) : null}
              onNavigate={(tab) => setCurrentTab(tab)}
            />
          ) : (
            <div className="py-24 text-center text-sm text-slate-600">
              Video Studio is currently disabled by administrator.
            </div>
          )
        )}

        {currentTab === 'voice-studio' && (
          studioFlags.voiceStudio ? (
            <VoiceStudio onNavigate={(tab) => setCurrentTab(tab)} />
          ) : (
            <div className="py-24 text-center text-sm text-slate-600">
              AI Voice Studio is currently disabled by administrator.
            </div>
          )
        )}

        {currentTab === 'photo-editor' && (
          studioFlags.photoEditor ? (
            <PhotoEditor
              initialProject={activeProject?.type === 'photo' ? (activeProject as PhotoProject) : null}
              initialImageUrl={pendingPhotoImageUrl}
            />
          ) : (
            <div className="py-24 text-center text-sm text-slate-600">
              Photo Studio is currently disabled by administrator.
            </div>
          )
        )}

        {currentTab === 'audio-editor' && (
          <AudioEditor
            initialProject={activeProject?.type === 'audio' ? (activeProject as AudioProject) : null}
          />
        )}

        {currentTab === 'ai-audio-studio' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            <VizoraAIAudioStudio onNavigate={(tab) => setCurrentTab(tab)} />
          </div>
        )}

        {currentTab === 'ai-tools' && (
          studioFlags.aiTools ? (
            <AIToolsStudio
              initialToolId={pendingToolId}
              initialPrompt={pendingToolPrompt}
              onNavigate={(tab) => setCurrentTab(tab)}
              onOpenInEditor={(type, payload) =>
                handleOpenEditor(type, undefined, { imageUrl: payload?.imageUrl })
              }
            />
          ) : (
            <div className="py-24 text-center text-sm text-slate-600">
              AI Tools Suite is currently disabled by administrator.
            </div>
          )
        )}

        {currentTab === 'ai-assistant' && (
          studioFlags.aiAssistant ? (
            <AICreativeAssistant onNavigate={(tab) => setCurrentTab(tab)} />
          ) : (
            <div className="py-24 text-center text-sm text-slate-600">
              AI Creative Assistant is currently disabled by administrator.
            </div>
          )
        )}

        {currentTab === 'media-library' && (
          <SharedMediaLibrary
            onNavigate={(tab) => setCurrentTab(tab)}
            onOpenInPhotoEditor={(imageUrl) =>
              handleOpenEditor('photo', undefined, { imageUrl })
            }
          />
        )}

        {currentTab === 'pricing' && (
          <PricingPage
            onSelectPlan={handleSelectPlan}
            onOpenSupport={() => setCurrentTab('contact')}
          />
        )}

        {currentTab === 'dashboard' && (
          user.id === 'usr_guest' ? (
            <div className="bg-slate-50 min-h-[70vh] flex items-center justify-center p-6">
              <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
                <h2 className="text-xl font-black text-slate-900 font-['Space_Grotesk']">
                  Sign In to Access Your Studio Dashboard
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Your projects, AI credits wallet, media files, and order history are private to your account.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    onClick={() => handleOpenAuth('login')}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                  >
                    Sign In
                  </button>
                  <button
                    onClick={() => handleOpenAuth('signup')}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold"
                  >
                    Create Free Account
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <CustomerDashboard
              onOpenEditor={handleOpenEditor}
              onOpenPricing={() => setCurrentTab('pricing')}
              onOpenRecharge={() => setRechargeModalOpen(true)}
              onNavigate={(tab) => setCurrentTab(tab)}
              onLogout={() => setCurrentTab('home')}
            />
          )
        )}

        {currentTab === 'admin-login' && (
          <AdminLoginPage
            onLoginSuccess={() => {
              window.history.pushState({}, '', '/admin/dashboard');
              setCurrentTab('admin');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onBackHome={() => {
              navigateTo('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {currentTab === 'admin' && (
          getAdminAuthToken() ? (
            <AdminPanel
              onNavigate={(tab) => {
                navigateTo(tab);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onRequireLogin={() => {
                window.history.replaceState({}, '', '/admin/login');
                setCurrentTab('admin-login');
              }}
            />
          ) : (
            <AdminLoginPage
              onLoginSuccess={() => {
                window.history.pushState({}, '', '/admin/dashboard');
                setCurrentTab('admin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onBackHome={() => {
                navigateTo('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )
        )}

        {currentTab === 'about' && (
          <AboutPage
            onNavigate={(tab) => {
              navigateTo(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {currentTab === 'contact' && <ContactSupport />}
      </main>

      <Footer
        onNavigate={(tab) => {
          navigateTo(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authInitialMode}
        onSuccessRedirect={() => setCurrentTab('dashboard')}
      />

      <PaymentModal
        plan={selectedPlanForPayment}
        isOpen={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          setSelectedPlanForPayment(null);
        }}
        onSuccess={handlePaymentSuccess}
      />

      <RechargeModal
        isOpen={rechargeModalOpen}
        onClose={() => setRechargeModalOpen(false)}
      />
    </div>
  );
}
