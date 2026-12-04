import React from 'react';
import {
  Sparkles,
  Video,
  Image as ImageIcon,
  Mic,
  Wand2,
  Tag,
  ArrowRight,
  CheckCircle2,
  Scissors,
  Zap,
  Star,
  MessageSquare,
  Phone,
  HardDrive,
  Coins,
  Layers,
  AudioLines,
  Palette,
  AudioWaveform,
  Bot,
} from 'lucide-react';
import {
  BUSINESS_SUPPORT,
  DEFAULT_AVATARS,
  SAMPLE_MEDIA,
  VIZORA_LOGO_URL,
} from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';

interface HomePageProps {
  onNavigate: (tab: string) => void;
  onOpenAuth: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, onOpenAuth }) => {
  const { plans } = useVizoraStore();

  const testimonials = [
    {
      name: 'Rohan Sharma',
      role: 'YouTube Creator (450K Subs)',
      avatar: DEFAULT_AVATARS.rohan,
      text: 'Vizora completely replaced CapCut and Canva for my agency. The bilingual English, Hindi, and Hinglish auto-captions save me 3 hours on every single YouTube Shorts video!',
      stars: 5,
    },
    {
      name: 'Priya Iyer',
      role: 'D2C Brand Marketing Lead',
      avatar: DEFAULT_AVATARS.priya,
      text: 'Instant background removal and 1-click 1080p WebP export in the photo studio is breathtaking. And the merchant UPI payment was activated within seconds.',
      stars: 5,
    },
    {
      name: 'Marcus Chen',
      role: 'Podcast Producer & Editor',
      avatar: DEFAULT_AVATARS.marcus,
      text: 'The Web Audio visualizer and studio noise reduction are real gems. Rendering WAV masters right in Chrome without software installs is super smooth.',
      stars: 5,
    },
  ];

  return (
    <div className="bg-white">
      {/* 1. HERO SECTION */}
      <section className="relative pt-14 pb-20 sm:pt-20 sm:pb-28 overflow-hidden bg-gradient-to-b from-blue-50/40 via-white to-purple-50/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          {/* Official Brand Emblem */}
          <div className="flex justify-center mb-6">
            <div className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-white/90 backdrop-blur-xs border border-purple-200/70 shadow-xs hover:shadow-[0_0_20px_rgba(139,92,246,0.28)] transition-all duration-300 group">
              <img
                src={VIZORA_LOGO_URL}
                alt="Vizora Creativity Studio"
                loading="eager"
                decoding="async"
                className="h-11 sm:h-12 w-auto object-contain vizora-logo-hover-glow"
              />
              <span className="hidden sm:inline text-xs font-bold text-slate-600 border-l border-slate-200 pl-3">
                Multi-Track Video, Design, Voice, Photo & AI SaaS
              </span>
            </div>
          </div>

          {/* Heading */}
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black text-slate-900 tracking-tight font-['Space_Grotesk'] leading-[1.08] max-w-5xl mx-auto">
            Create. Edit. Transform.{' '}
            <span className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 bg-clip-text text-transparent">
              All in One Creative Studio.
            </span>
          </h1>

          {/* Subtitle */}
          <p className="mt-6 text-base sm:text-xl text-slate-600 max-w-3xl mx-auto font-normal leading-relaxed">
            Your complete online creative studio for video editing, photo editing, audio editing and
            powerful AI tools.
          </p>

          {/* Hero CTA Buttons */}
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-lg mx-auto">
            <button
              onClick={() => onNavigate('video-editor')}
              className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-bold text-sm shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all group"
            >
              <span>Start Editing Free</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </button>

            <button
              onClick={() => onNavigate('ai-tools')}
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm border border-slate-200 shadow-xs flex items-center justify-center gap-2 transition-all"
            >
              <Wand2 className="w-4 h-4 text-purple-600" />
              <span>Explore AI Tools</span>
            </button>

            <button
              onClick={() => onNavigate('pricing')}
              className="w-full sm:w-auto px-5 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <Tag className="w-4 h-4 text-blue-600" />
              <span>View Pricing</span>
            </button>
          </div>

          {/* Highlights bar */}
          <div className="mt-12 pt-8 border-t border-slate-200/80 flex flex-wrap items-center justify-center gap-6 sm:gap-12 text-xs font-semibold text-slate-500">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              CapCut-Style Multi-Track Timeline
            </span>
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              Real Browser MP4/WebM & WAV Export
            </span>
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              Hindi, English & Hinglish Auto-Captions
            </span>
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              Verified Razorpay & Merchant UPI
            </span>
          </div>

          {/* Interactive Feature Teaser Cards */}
          <div className="mt-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl mx-auto text-left">
            {/* Design Studio teaser */}
            <div
              onClick={() => onNavigate('design-studio')}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-xs hover:shadow-lg hover:border-blue-400 transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <Palette className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900 group-hover:text-indigo-600 transition-colors">
                Canva-Style Design Studio
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Multi-page drag-and-drop canvas, 14 template categories, custom fonts, PNG/JPG/PDF export & Video handoff.
              </p>
              <div className="mt-4 text-xs font-bold text-indigo-600 flex items-center gap-1">
                Open Design Studio <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Video teaser */}
            <div
              onClick={() => onNavigate('video-editor')}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-xs hover:shadow-lg hover:border-blue-400 transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <Video className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900 group-hover:text-blue-600 transition-colors">
                CapCut-Style Video Studio
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                5-track timeline, stickers, LUT grades, speed ramps, bilingual captions, and 720p/1080p/2K/4K MP4 export.
              </p>
              <div className="mt-4 text-xs font-bold text-blue-600 flex items-center gap-1">
                Open Video Timeline <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* AI Voice Studio teaser */}
            <div
              onClick={() => onNavigate('voice-studio')}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-xs hover:shadow-lg hover:border-purple-400 transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <AudioWaveform className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900 group-hover:text-purple-600 transition-colors">
                AI Voice & Music Studio
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Hindi & English Gemini TTS, multi-speaker dialogue, Lyria AI music tracks, and Speech-to-Text.
              </p>
              <div className="mt-4 text-xs font-bold text-purple-600 flex items-center gap-1">
                Open AI Voice Studio <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Photo teaser */}
            <div
              onClick={() => onNavigate('photo-editor')}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-xs hover:shadow-lg hover:border-purple-400 transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-fuchsia-50 text-fuchsia-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <ImageIcon className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900 group-hover:text-fuchsia-600 transition-colors">
                Photoshop-Style Photo Studio
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Layered blending, brush/eraser, crop & resize, AI BG removal, AI enhance, and PNG/JPG/WebP export.
              </p>
              <div className="mt-4 text-xs font-bold text-fuchsia-600 flex items-center gap-1">
                Open Photo Canvas <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Audio teaser */}
            <div
              onClick={() => onNavigate('audio-editor')}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-xs hover:shadow-lg hover:border-emerald-400 transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <Mic className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-900 group-hover:text-emerald-600 transition-colors">
                Audio & Waveform Editor
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Interactive waveform scrubbing, cut/trim markers, studio noise reduction, and 24-bit WAV mastering.
              </p>
              <div className="mt-4 text-xs font-bold text-emerald-600 flex items-center gap-1">
                Open Audio Studio <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Central AI Creative Assistant teaser */}
            <div
              onClick={() => onNavigate('ai-assistant')}
              className="p-6 rounded-3xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white border border-slate-800 shadow-xs hover:shadow-xl transition-all cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-white/10 text-amber-300 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-white">
                AI Creative Assistant
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                One prompt creates ad copy, product image, Design Studio poster, voiceover, and Video Studio reel.
              </p>
              <div className="mt-4 text-xs font-bold text-amber-300 flex items-center gap-1">
                Launch Campaign Assistant <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. VIDEO EDITING FEATURE SECTION */}
      <section className="py-20 bg-slate-50 border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <span className="text-xs font-extrabold uppercase tracking-widest text-blue-700 bg-blue-50 px-3 py-1 rounded-md border border-blue-200 inline-block">
                CapCut-Style Video Workspace
              </span>
              <h2 className="text-3xl sm:text-4xl font-black text-slate-900 font-['Space_Grotesk'] leading-tight">
                Cut, Trim, Animate & Sequence Directly in Your Browser
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Import multiple MP4, MOV, or WebM clips. Split clips on a 5-track timeline (Video,
                Audio, Text, Subtitles, Overlays), apply slow motion, zoom keyframes, transitions,
                Hindi/English/Hinglish AI captions, and render real MP4/WebM exports.
              </p>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                  <span className="font-bold text-slate-900 block mb-1">Multi-Track Timeline</span>
                  <p className="text-slate-500">Video, Audio, Text, Subtitle & Overlay tracks.</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                  <span className="font-bold text-slate-900 block mb-1">Keyframes & Effects</span>
                  <p className="text-slate-500">Zoom in/out, blur, speed curves, and reverse.</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                  <span className="font-bold text-slate-900 block mb-1">AI Bilingual Captions</span>
                  <p className="text-slate-500">Speech recognition + SRT subtitle export.</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                  <span className="font-bold text-slate-900 block mb-1">Real 720p / 1080p / 4K</span>
                  <p className="text-slate-500">Hardware-accelerated browser video rendering.</p>
                </div>
              </div>

              <button
                onClick={() => onNavigate('video-editor')}
                className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/20 inline-flex items-center gap-2"
              >
                Launch AI Video Studio <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Video Studio Preview Card */}
            <div className="bg-slate-950 rounded-3xl p-6 shadow-2xl border border-slate-800 text-white space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono text-emerald-400 font-bold">EXPORT READY • 1080p 60fps</span>
                <span className="font-bold text-blue-400">Ratio: 16:9 / 9:16</span>
              </div>
              <div className="aspect-video bg-slate-900 rounded-2xl relative overflow-hidden flex items-center justify-center border border-slate-800">
                <img
                  src={SAMPLE_MEDIA.videoPoster}
                  alt="Video Editing Workspace"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="space-y-1.5 text-[11px] font-mono">
                <div className="h-7 rounded-lg bg-blue-600/20 border border-blue-500/40 px-3 flex items-center justify-between text-blue-300">
                  <span className="flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" /> Video Track 1</span>
                  <span>00:00 — 00:15</span>
                </div>
                <div className="h-7 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 flex items-center justify-between text-emerald-300">
                  <span className="flex items-center gap-1.5"><AudioLines className="w-3.5 h-3.5" /> Audio + Voice Boost</span>
                  <span>Normalized</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. PHOTO EDITING FEATURE SECTION */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="order-2 lg:order-1 bg-slate-100 rounded-3xl p-6 border border-slate-200 shadow-lg relative">
              <img
                src={SAMPLE_MEDIA.samplePhoto}
                alt="Photo Retouching Studio"
                className="w-full h-80 object-cover rounded-2xl shadow-md"
              />
              <div className="mt-4 bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-slate-900 block">Smart Background Removal & Retouching</span>
                  <span className="text-emerald-600 font-semibold">PNG, WebP, JPG Ready</span>
                </div>
                <span className="font-mono text-slate-500">100% Client + AI</span>
              </div>
            </div>

            <div className="order-1 lg:order-2 space-y-6">
              <span className="text-xs font-extrabold uppercase tracking-widest text-purple-700 bg-purple-50 px-3 py-1 rounded-md border border-purple-200 inline-block">
                Canva-Inspired Photo Engine
              </span>
              <h2 className="text-3xl sm:text-4xl font-black text-slate-900 font-['Space_Grotesk'] leading-tight">
                Surgical Image Retouching, Color Grading & AI Generation
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Fine-tune brightness, contrast, saturation, blur, sepia, and hue rotation with
                instant canvas rendering. Add watermarks, shapes, remove backgrounds, or generate
                brand-new images and thumbnails with AI.
              </p>

              <div className="space-y-2.5 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-purple-600" />
                  <span>Interactive 90° rotation, horizontal & vertical flip, and color grades</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-purple-600" />
                  <span>Instant background removal & AI background replacement</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-purple-600" />
                  <span>Undo / Redo stack + instant save to Customer Dashboard</span>
                </div>
              </div>

              <button
                onClick={() => onNavigate('photo-editor')}
                className="px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md shadow-purple-500/20 inline-flex items-center gap-2"
              >
                Launch Photo Editor <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. AI TOOLS SHOWCASE */}
      <section className="py-20 bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center space-y-4 mb-16">
            <span className="text-xs font-extrabold uppercase tracking-widest text-amber-400 bg-amber-400/10 px-3.5 py-1 rounded-md border border-amber-400/20 inline-block">
              Generative AI Powerhouse
            </span>
            <h2 className="text-3xl sm:text-5xl font-black font-['Space_Grotesk']">
              20+ Real AI Tools with Automatic History & Credit Protection
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Every generation is automatically saved to your personal project history. If any AI
              provider fails or is unconfigured, Vizora automatically refunds your credits.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-3xl bg-slate-800/80 border border-slate-700 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center">
                <Scissors className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-white">AI Image Suite</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Text-to-Image, Image-to-Image, BG Removal, Upscaling, Object Removal, and Thumbnails.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-slate-800/80 border border-slate-700 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-white">Bilingual Subtitles</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Automatic speech recognition & SRT subtitles in English, Hindi, and Hinglish.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-slate-800/80 border border-slate-700 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-white">AI Voice & Audio</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Hindi, English & Hinglish Male/Female TTS voiceovers + studio noise removal.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-slate-800/80 border border-slate-700 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-base text-white">Content & Script Suite</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Reels scripts, YouTube SEO titles, Ad copy, Product descriptions, and Content calendars.
              </p>
            </div>
          </div>

          <div className="mt-12 text-center flex flex-wrap justify-center gap-3">
            <button
              onClick={() => onNavigate('ai-tools')}
              className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-600 hover:opacity-95 text-white font-bold text-xs sm:text-sm shadow-lg shadow-purple-500/20 inline-flex items-center gap-2"
            >
              Explore All AI Creative Tools <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={onOpenAuth}
              className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-2"
            >
              Create Free Account
            </button>
          </div>
        </div>
      </section>

      {/* 5. PRICING PREVIEW */}
      <section className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center space-y-3 mb-14">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-3 py-1 rounded-md border border-blue-200 inline-block">
              Subscription Plans
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 font-['Space_Grotesk']">
              Flexible Plans Built for Every Creative Ambition
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Prices, features, storage, and AI credits are dynamically managed from the Admin Portal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {plans.map((p) => (
              <div
                key={p.id}
                className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs flex flex-col justify-between hover:border-blue-400 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-black text-slate-900">{p.name}</h4>
                    {p.badge && (
                      <span className="text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md bg-purple-100 text-purple-700">
                        {p.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-black text-slate-900 mb-1 tabular-nums">₹{p.priceINR}</div>
                  <p className="text-[11px] text-slate-400 mb-4">{p.durationLabel}</p>

                  <div className="p-3 rounded-xl bg-slate-50 text-xs space-y-1 mb-4 text-slate-600">
                    <div className="flex items-center gap-1.5 font-semibold text-purple-700 tabular-nums">
                      <Coins className="w-3.5 h-3.5 text-amber-500" />
                      {p.aiCreditsPerMonth} Credits / month
                    </div>
                    <div className="flex items-center gap-1.5 font-semibold text-blue-700 tabular-nums">
                      <HardDrive className="w-3.5 h-3.5 text-blue-500" />
                      {p.storageGB} GB Cloud Storage
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => onNavigate('pricing')}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs"
                >
                  {p.buttonLabel}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. TESTIMONIALS */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 font-['Space_Grotesk']">
              Loved by Creators, Influencers & Editors
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Join creators who produce multimedia content on Vizora Creative Studio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {testimonials.map((t, idx) => (
              <div
                key={idx}
                className="p-8 rounded-3xl bg-slate-50 border border-slate-200/80 space-y-4 shadow-xs"
              >
                <div className="flex items-center gap-1 text-amber-400">
                  {[...Array(t.stars)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 fill-amber-400" />
                  ))}
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed italic">
                  "{t.text}"
                </p>
                <div className="flex items-center gap-3 pt-2">
                  <img
                    src={t.avatar}
                    alt={t.name}
                    className="w-10 h-10 rounded-full object-cover border border-slate-300"
                  />
                  <div>
                    <h5 className="font-bold text-xs text-slate-900">{t.name}</h5>
                    <p className="text-[10px] text-slate-500">{t.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. CONTACT & PAYMENT SUPPORT BANNER */}
      <section className="py-16 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-700 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-8 text-center md:text-left">
          <div className="space-y-2 max-w-xl">
            <span className="text-xs font-bold uppercase tracking-widest text-amber-300 bg-white/10 px-3 py-1 rounded-md inline-block">
              Verified Payment Support Desk
            </span>
            <h3 className="text-2xl sm:text-3xl font-black font-['Space_Grotesk']">
              Questions About Your Subscription or Merchant UPI?
            </h3>
            <p className="text-xs sm:text-sm text-blue-100">
              Speak directly with our billing support team via WhatsApp or phone helpline.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href={BUSINESS_SUPPORT.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs sm:text-sm shadow-lg shadow-emerald-500/25 flex items-center gap-2 transition-transform active:scale-95"
            >
              <MessageSquare className="w-4 h-4" />
              WhatsApp: {BUSINESS_SUPPORT.phone}
            </a>

            <a
              href={BUSINESS_SUPPORT.callUrl}
              className="px-6 py-3 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs sm:text-sm shadow-lg flex items-center gap-2 transition-transform active:scale-95"
            >
              <Phone className="w-4 h-4 text-blue-600" />
              Call Now
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
