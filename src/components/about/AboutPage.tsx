import React from 'react';
import { Sparkles, Shield, Cpu, Layers, CheckCircle2, Video, Image as ImageIcon, Mic } from 'lucide-react';
import { BUSINESS_SUPPORT } from '../../lib/constants';

interface AboutPageProps {
  onNavigate: (tab: string) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  return (
    <div className="bg-slate-50 min-h-screen py-16 px-4 sm:px-6 lg:px-8">
      {/* Hero */}
      <div className="max-w-4xl mx-auto text-center space-y-4 mb-16">
        <span className="text-xs font-bold uppercase tracking-wider text-purple-600 bg-purple-50 px-3 py-1 rounded-full border border-purple-200">
          The Creative Platform of the Future
        </span>
        <h1 className="text-3xl sm:text-5xl font-black text-slate-900 tracking-tight font-['Space_Grotesk']">
          Empowering Creators, Editors & Brands Worldwide
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Vizora Creative Studio was born out of a simple vision: why should digital creators have
          to switch between five different subscription tools to edit a video, polish a photo,
          clean up an audio track, and generate social captions?
        </p>
      </div>

      {/* Core Pillars */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8 mb-20">
        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Video className="w-6 h-6" />
          </div>
          <h3 className="font-extrabold text-lg text-slate-900 font-['Space_Grotesk']">
            Browser-First Multimedia Engine
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Engineered with high-performance Canvas, Web Audio API, and MediaRecorder hardware
            acceleration to render silky-smooth edits without crashing your computer.
          </p>
        </div>

        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <Cpu className="w-6 h-6" />
          </div>
          <h3 className="font-extrabold text-lg text-slate-900 font-['Space_Grotesk']">
            Intelligent Server-Side AI
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Connected to state-of-the-art Gemini generative models for bilingual English and Hindi
            auto-captions, studio TTS voiceover generation, and viral script outlining.
          </p>
        </div>

        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xs space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Shield className="w-6 h-6" />
          </div>
          <h3 className="font-extrabold text-lg text-slate-900 font-['Space_Grotesk']">
            Verified Merchant Settlement
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            All payments settle directly to verified business merchant accounts via UPI and
            Razorpay, ensuring transparent billing, zero duplicate charges, and instant receipts.
          </p>
        </div>
      </div>

      {/* Business Details Card */}
      <div className="max-w-3xl mx-auto bg-white rounded-3xl p-8 border border-slate-200 shadow-xs text-center space-y-4">
        <h4 className="text-base font-bold text-slate-900 font-['Space_Grotesk']">
          Official Headquarters & Business Details
        </h4>
        <div className="text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-900">{BUSINESS_SUPPORT.name}</p>
          <p>Helpline: {BUSINESS_SUPPORT.phone}</p>
          <p>Email: {BUSINESS_SUPPORT.email}</p>
          <p>Location: {BUSINESS_SUPPORT.address}</p>
        </div>

        <div className="pt-4 flex justify-center gap-3">
          <button
            onClick={() => onNavigate('pricing')}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/20"
          >
            Explore Plans
          </button>
          <button
            onClick={() => onNavigate('contact')}
            className="px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs"
          >
            Contact Team
          </button>
        </div>
      </div>
    </div>
  );
};
