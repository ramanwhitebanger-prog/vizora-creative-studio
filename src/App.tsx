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
import { AboutPage } from './components/about/AboutPage';
import { ContactSupport } from './components/support/ContactSupport';
import { PaymentModal } from './components/payment/PaymentModal';
import { RechargeModal } from './components/payment/RechargeModal';
import { DesignStudio } from './components/design/DesignStudio';
import { VoiceStudio } from './components/voice/VoiceStudio';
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
import { useVizoraStore } from './lib/store';
import { getSupabaseClient } from './lib/supabaseClient';
import { safeFetchJson } from './lib/http';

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

  const [currentTab, setCurrentTab] = useState<string>('home');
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

  // Sync admin tool configuration from server on startup
  useEffect(() => {
    safeFetchJson('/api/public/tools').then(({ ok, data }) => {
      if (ok && data?.success && Array.isArray(data.tools)) {
        store.saveAITools(data.tools);
      }
      if (ok && data?.announcementBanner) {
        store.updateAdminSettings({ announcementBanner: data.announcementBanner });
      }
    });
  }, [store]);

  // Listen to Supabase Auth state changes (including OAuth callback & PASSWORD_RECOVERY)
  useEffect(() => {
    const syncSupabaseListener = () => {
      const client = getSupabaseClient();
      if (!client) return undefined;

      const { data: sub } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setAuthInitialMode('reset');
          setAuthModalOpen(true);
          return;
        }
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user?.email) {
          store.login(session.user.email, {
            id: session.user.id,
            name:
              (session.user.user_metadata?.full_name as string) ||
              session.user.email.split('@')[0],
            avatarUrl: session.user.user_metadata?.avatar_url as string | undefined,
            emailVerified: Boolean(session.user.email_confirmed_at),
          });
          if (event === 'SIGNED_IN') {
            setCurrentTab((prev) => (prev === 'home' ? 'dashboard' : prev));
          }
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
      <Navbar
        currentTab={currentTab}
        onNavigate={(tab) => {
          setCurrentTab(tab);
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
          <CustomerDashboard
            onOpenEditor={handleOpenEditor}
            onOpenPricing={() => setCurrentTab('pricing')}
            onOpenRecharge={() => setRechargeModalOpen(true)}
            onNavigate={(tab) => setCurrentTab(tab)}
            onLogout={() => setCurrentTab('home')}
          />
        )}

        {currentTab === 'admin' && (
          <AdminPanel onNavigate={(tab) => setCurrentTab(tab)} />
        )}

        {currentTab === 'about' && (
          <AboutPage
            onNavigate={(tab) => {
              setCurrentTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {currentTab === 'contact' && <ContactSupport />}
      </main>

      <Footer
        onNavigate={(tab) => {
          setCurrentTab(tab);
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
