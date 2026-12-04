import React from 'react';
import {
  Phone,
  MessageSquare,
  ShieldCheck,
  CreditCard,
  Lock,
  ArrowUpRight,
  Heart,
} from 'lucide-react';
import { BUSINESS_SUPPORT, VIZORA_LOGO_URL } from '../../lib/constants';

interface FooterProps {
  onNavigate: (tab: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  return (
    <footer className="bg-slate-900 text-slate-300 pt-16 pb-12 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 mb-12">
          {/* Brand Col */}
          <div className="lg:col-span-2 space-y-4">
            <div
              onClick={() => onNavigate('home')}
              className="inline-flex items-center justify-center rounded-full bg-white/95 p-2 shadow-[0_0_24px_rgba(139,92,246,0.35)] hover:shadow-[0_0_32px_rgba(236,72,153,0.45)] ring-1 ring-purple-400/40 cursor-pointer group transition-all duration-300"
            >
              <img
                src={VIZORA_LOGO_URL}
                alt="Vizora Creativity Studio"
                loading="lazy"
                decoding="async"
                className="h-14 sm:h-16 w-auto object-contain vizora-logo-hover-glow"
              />
            </div>
            <p className="text-sm text-slate-400 max-w-sm leading-relaxed">
              Complete AI-powered multimedia editing SaaS platform. Create, edit, and transform
              videos, photos, audio, and generative AI content with professional studio fidelity.
            </p>

            {/* Direct Contact Cards */}
            <div className="pt-2 flex flex-wrap gap-2.5">
              <a
                href={BUSINESS_SUPPORT.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold hover:bg-emerald-600 hover:text-white transition-all"
              >
                <MessageSquare className="w-4 h-4" />
                WhatsApp: {BUSINESS_SUPPORT.phone}
              </a>
              <a
                href={BUSINESS_SUPPORT.callUrl}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600/10 border border-blue-500/30 text-blue-400 text-xs font-bold hover:bg-blue-600 hover:text-white transition-all"
              >
                <Phone className="w-4 h-4" />
                Call Helpline
              </a>
            </div>
          </div>

          {/* Creative Studios */}
          <div>
            <h4 className="text-white text-xs font-bold uppercase tracking-widest mb-4">
              Creative Studios
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  onClick={() => onNavigate('design-studio')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Canva Design Studio
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('video-editor')}
                  className="hover:text-blue-400 transition-colors"
                >
                  CapCut Video Studio
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('voice-studio')}
                  className="hover:text-purple-400 transition-colors"
                >
                  AI Voice & Music Studio
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('photo-editor')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Photoshop-Style Photo Studio
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('media-library')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Shared Media Library
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('ai-assistant')}
                  className="hover:text-purple-400 transition-colors flex items-center gap-1.5 font-semibold text-purple-300"
                >
                  AI Creative Assistant
                </button>
              </li>
            </ul>
          </div>

          {/* AI Tools */}
          <div>
            <h4 className="text-white text-xs font-bold uppercase tracking-widest mb-4">
              AI Tools
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  onClick={() => onNavigate('ai-tools')}
                  className="hover:text-blue-400 transition-colors"
                >
                  AI Background Remover
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('ai-tools')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Auto Captions (EN/HI/Hinglish)
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('ai-tools')}
                  className="hover:text-blue-400 transition-colors"
                >
                  AI Voice Generator
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('ai-tools')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Script & Ad Copy Studio
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('ai-tools')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Photo Enhancer & Upscaler
                </button>
              </li>
            </ul>
          </div>

          {/* Account & Support */}
          <div>
            <h4 className="text-white text-xs font-bold uppercase tracking-widest mb-4">
              Plans & Support
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  onClick={() => onNavigate('pricing')}
                  className="hover:text-blue-400 transition-colors flex items-center gap-1"
                >
                  Subscription Plans <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('dashboard')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Customer Dashboard
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('contact')}
                  className="hover:text-blue-400 transition-colors"
                >
                  Payment Customer Support
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('admin-login')}
                  className="hover:text-purple-300 text-purple-400 font-semibold transition-colors inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Admin Login
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Security & Verification Badges */}
        <div className="py-6 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5 text-slate-300 font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Verified Merchant UPI & Razorpay Gateway
            </span>
            <span className="flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-blue-400" />
              Supabase Auth & Row Level Security
            </span>
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-purple-400" />
              Instant Automated Plan Activation
            </span>
          </div>
          <p className="text-slate-400">
            Helpline: <span className="text-white font-bold">{BUSINESS_SUPPORT.phone}</span>
          </p>
        </div>

        {/* Copyright */}
        <div className="border-t border-slate-800/80 pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
          <p>© {new Date().getFullYear()} Vizora Creative Studio. All rights reserved.</p>
          <p className="flex items-center gap-1">
            Built for creators, filmmakers, and digital marketers with{' '}
            <Heart className="w-3.5 h-3.5 text-rose-500 inline fill-rose-500" />
          </p>
        </div>
      </div>
    </footer>
  );
};
