import React from 'react';
import {
  Check,
  Sparkles,
  Zap,
  ShieldCheck,
  HelpCircle,
  ArrowRight,
  Flame,
  Award,
  Coins,
  HardDrive,
  Video,
} from 'lucide-react';
import { SubscriptionPlan } from '../../types';
import { useVizoraStore } from '../../lib/store';

interface PricingPageProps {
  onSelectPlan: (plan: SubscriptionPlan) => void;
  onOpenSupport: () => void;
}

export const PricingPage: React.FC<PricingPageProps> = ({ onSelectPlan, onOpenSupport }) => {
  const { plans, user } = useVizoraStore();

  const enabledPlans = plans.filter((p) => p.enabled);

  const comparisonRows = [
    { feature: 'Browser Video Timeline Editor', free: 'Basic Trimming', pro3m: 'Multi-Track (1080p)', pro6m: 'Full Pro Timeline', pro12m: 'VIP High-Bitrate' },
    { feature: 'Canvas Photo Editor & Filters', free: 'Standard Filters', pro3m: 'Curves & Retouch', pro6m: 'All Filter Presets', pro12m: 'Raw WebP/PNG Studio' },
    { feature: 'Audio Waveform Editor', free: 'Basic Volume', pro3m: 'Noise Filter + Fade', pro6m: 'Studio Noise Gate', pro12m: 'Master WAV Export' },
    { feature: 'Monthly AI Credits Wallet', free: '20 Free Credits', pro3m: '100 Credits', pro6m: '150 Credits', pro12m: '250 Credits' },
    { feature: 'Secure Cloud Storage', free: '500 MB', pro3m: '5 GB', pro6m: '10 GB', pro12m: '25 GB' },
    { feature: 'Export Quality Resolution', free: '720p HD', pro3m: '1080p Full HD', pro6m: '1080p Full HD', pro12m: '1080p 60fps HQ' },
    { feature: 'AI Background Removal', free: 'Limited', pro3m: 'Included', pro6m: 'Unlimited Fast', pro12m: 'Priority VIP Queue' },
    { feature: 'AI Auto Captions (EN & HI)', free: '—', pro3m: 'Included', pro6m: 'Included', pro12m: 'Bilingual SRT Export' },
    { feature: 'AI Voice Generator (TTS)', free: '—', pro3m: 'Standard', pro6m: 'All Personas', pro12m: '24kHz Studio WAV' },
    { feature: 'Customer Support SLA', free: 'Community', pro3m: 'Standard Email', pro6m: 'Priority Support', pro12m: 'Direct WhatsApp Line' },
  ];

  return (
    <div className="bg-slate-50 min-h-screen py-16 px-4 sm:px-6 lg:px-8">
      {/* Title Header */}
      <div className="max-w-4xl mx-auto text-center space-y-4 mb-16">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold uppercase tracking-wider">
          <Zap className="w-3.5 h-3.5 fill-blue-600" />
          Transparent Pricing • No Hidden Fees
        </span>
        <h1 className="text-3xl sm:text-5xl font-black text-slate-900 tracking-tight font-['Space_Grotesk']">
          Unlock Unlimited Creativity With <span className="text-blue-600">Vizora Pro</span>
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Choose the ideal subscription plan for your video, photo, and AI generation needs.
          All plans include verified merchant billing, zero-watermark exports, and cloud storage.
        </p>
      </div>

      {/* 4 Pricing Cards Grid */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-20">
        {enabledPlans.map((plan) => {
          const isCurrent = user.subscriptionPlanId === plan.id;
          const isPopular = plan.badge === 'POPULAR CHOICE';
          const isBestValue = plan.badge === 'BEST VALUE';

          return (
            <div
              key={plan.id}
              className={`rounded-3xl p-6 transition-all duration-300 relative flex flex-col justify-between ${
                isPopular
                  ? 'bg-white border-2 border-purple-600 shadow-xl shadow-purple-500/10 scale-105 z-10'
                  : isBestValue
                  ? 'bg-gradient-to-b from-blue-900 to-indigo-950 text-white border border-blue-700 shadow-xl'
                  : 'bg-white border border-slate-200 shadow-sm hover:border-slate-300'
              }`}
            >
              {/* Badge */}
              {plan.badge && (
                <div
                  className={`absolute -top-3.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-widest shadow-md flex items-center gap-1 ${
                    isPopular
                      ? 'bg-purple-600 text-white'
                      : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
                  }`}
                >
                  {isPopular ? <Flame className="w-3 h-3 fill-white" /> : <Award className="w-3 h-3 fill-slate-950" />}
                  {plan.badge}
                </div>
              )}

              <div>
                {/* Plan Name & Duration */}
                <div className="flex items-center justify-between mb-2">
                  <h3
                    className={`font-black text-lg font-['Space_Grotesk'] ${
                      isBestValue ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {plan.name}
                  </h3>
                  {isCurrent && (
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Active
                    </span>
                  )}
                </div>

                <p
                  className={`text-xs mb-4 ${
                    isBestValue ? 'text-blue-200' : 'text-slate-500'
                  }`}
                >
                  {plan.durationLabel}
                </p>

                {/* Price In INR */}
                <div className="mb-4">
                  <div className="flex items-baseline gap-1">
                    <span
                      className={`text-3xl sm:text-4xl font-black ${
                        isBestValue ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      ₹{plan.priceINR}
                    </span>
                    <span
                      className={`text-xs ${
                        isBestValue ? 'text-blue-200' : 'text-slate-500'
                      }`}
                    >
                      /{plan.durationLabel}
                    </span>
                  </div>

                  {plan.monthlyEquivalentINR > 0 && (
                    <p
                      className={`text-[11px] font-semibold mt-1 ${
                        isBestValue ? 'text-emerald-300' : 'text-purple-600'
                      }`}
                    >
                      ≈ ₹{plan.monthlyEquivalentINR.toFixed(1)} / month
                    </p>
                  )}
                </div>

                {/* Allowance Highlights */}
                <div
                  className={`p-3 rounded-2xl mb-6 text-xs space-y-1.5 ${
                    isBestValue
                      ? 'bg-white/10 text-white'
                      : 'bg-slate-50 border border-slate-100 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <Coins className="w-4 h-4 text-amber-500" />
                    <span>{plan.aiCreditsPerMonth} AI Credits / month</span>
                  </div>
                  <div className="flex items-center gap-2 font-semibold">
                    <HardDrive className="w-4 h-4 text-blue-500" />
                    <span>{plan.storageGB} GB Cloud Storage</span>
                  </div>
                  <div className="flex items-center gap-2 font-semibold">
                    <Video className="w-4 h-4 text-purple-500" />
                    <span>{plan.exportQuality} Full HD Export</span>
                  </div>
                </div>

                {/* Features List */}
                <ul className="space-y-2.5 mb-6 text-xs">
                  {plan.features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isBestValue ? 'text-emerald-400' : 'text-blue-600'
                        }`}
                      />
                      <span className={isBestValue ? 'text-blue-100' : 'text-slate-600'}>
                        {feat}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Action Button */}
              <button
                onClick={() => onSelectPlan(plan)}
                disabled={isCurrent}
                className={`w-full py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md ${
                  isCurrent
                    ? 'bg-slate-200 text-slate-500 cursor-default'
                    : isPopular
                    ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-purple-500/20'
                    : isBestValue
                    ? 'bg-blue-500 hover:bg-blue-400 text-white shadow-blue-500/30 font-extrabold'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                <span>{isCurrent ? 'Current Plan' : plan.buttonLabel}</span>
                {!isCurrent && <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          );
        })}
      </div>

      {/* Feature Comparison Table */}
      <div className="max-w-6xl mx-auto bg-white rounded-3xl p-6 sm:p-10 shadow-sm border border-slate-200 mb-20 overflow-x-auto">
        <div className="mb-6">
          <h3 className="text-xl font-black text-slate-900 font-['Space_Grotesk']">
            Comprehensive Plan Comparison
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Compare features side-by-side to find the perfect creative setup.
          </p>
        </div>

        <table className="w-full text-left text-xs min-w-[600px]">
          <thead>
            <tr className="border-b border-slate-200 text-slate-400 uppercase tracking-wider text-[11px]">
              <th className="pb-3 font-bold">Feature</th>
              <th className="pb-3 font-bold">Free Starter</th>
              <th className="pb-3 font-bold">3 Months Pro</th>
              <th className="pb-3 font-bold text-purple-700">6 Months Pro Plus</th>
              <th className="pb-3 font-bold text-blue-700">12 Months Pro Max</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {comparisonRows.map((row, idx) => (
              <tr key={idx} className="hover:bg-slate-50/50">
                <td className="py-3 font-semibold text-slate-900">{row.feature}</td>
                <td className="py-3 text-slate-500">{row.free}</td>
                <td className="py-3 font-medium">{row.pro3m}</td>
                <td className="py-3 font-bold text-purple-700">{row.pro6m}</td>
                <td className="py-3 font-extrabold text-blue-700">{row.pro12m}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Payment Security Assurance */}
      <div className="max-w-4xl mx-auto rounded-3xl bg-blue-50/50 border border-blue-200/80 p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-md shadow-blue-500/20">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h4 className="text-lg font-bold text-slate-900 font-['Space_Grotesk']">
          100% Secure Verified Payments via Razorpay & Merchant UPI
        </h4>
        <p className="text-xs text-slate-600 max-w-xl mx-auto leading-relaxed">
          All transactions are settled directly to the owner's verified business merchant account
          with bank-grade 256-bit SSL encryption. Instant automated subscription activation and
          downloadable GST-compliant payment receipts.
        </p>
        <button
          onClick={onOpenSupport}
          className="text-xs font-bold text-blue-700 hover:text-blue-800 underline inline-flex items-center gap-1"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          Need assistance? Speak with our dedicated payment support team (+91 7015090945)
        </button>
      </div>
    </div>
  );
};
