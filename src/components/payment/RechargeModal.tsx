import React, { useState } from 'react';
import { X, Coins, Sparkles, Check, ArrowRight, ShieldCheck, QrCode } from 'lucide-react';
import { useVizoraStore } from '../../lib/store';

interface RechargeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RechargeModal: React.FC<RechargeModalProps> = ({ isOpen, onClose }) => {
  const { user, adminSettings, store } = useVizoraStore();
  const [selectedPack, setSelectedPack] = useState<{ credits: number; priceINR: number }>({
    credits: 120,
    priceINR: 199,
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const packs = [
    { credits: 50, priceINR: 99, label: 'Starter Pack' },
    { credits: 120, priceINR: 199, label: 'Creator Pack', popular: true },
    { credits: 300, priceINR: 399, label: 'Studio Pack', bestValue: true },
  ];

  const handleRecharge = () => {
    setIsProcessing(true);
    setTimeout(() => {
      store.addCredits(
        selectedPack.credits,
        'purchase',
        `Purchased ${selectedPack.credits} AI Credits pack (₹${selectedPack.priceINR})`
      );
      setIsProcessing(false);
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1500);
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden relative p-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-slate-900 font-['Space_Grotesk']">
                Top Up AI Credits
              </h3>
              <p className="text-[11px] text-slate-400">Current Balance: {user.aiCreditsBalance} Credits</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="py-8 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
              <Check className="w-6 h-6 stroke-[3]" />
            </div>
            <h4 className="text-base font-bold text-slate-900">Wallet Credited!</h4>
            <p className="text-xs text-slate-500">
              +{selectedPack.credits} AI Credits have been added to your account.
            </p>
          </div>
        ) : (
          <div className="space-y-4 pt-4">
            <p className="text-xs text-slate-600">
              Select an AI credit pack to generate scripts, auto-captions, voiceovers, and remove backgrounds:
            </p>

            <div className="space-y-2">
              {packs.map((p, idx) => {
                const isSelected =
                  selectedPack.credits === p.credits && selectedPack.priceINR === p.priceINR;
                return (
                  <div
                    key={idx}
                    onClick={() => setSelectedPack({ credits: p.credits, priceINR: p.priceINR })}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                      isSelected
                        ? 'border-purple-600 bg-purple-50/60 ring-2 ring-purple-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-slate-900">
                          {p.credits} AI Credits
                        </span>
                        {p.popular && (
                          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                            Most Popular
                          </span>
                        )}
                        {p.bestValue && (
                          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            Best Value
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">{p.label}</span>
                    </div>

                    <div className="text-right">
                      <span className="text-base font-black text-slate-900">₹{p.priceINR}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 text-[11px] text-slate-500 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Instant activation via Razorpay Checkout or Merchant UPI QR.</span>
            </div>

            <button
              onClick={handleRecharge}
              disabled={isProcessing}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:opacity-95 text-white font-bold text-xs sm:text-sm shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <span>Pay ₹{selectedPack.priceINR} & Add {selectedPack.credits} Credits</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
