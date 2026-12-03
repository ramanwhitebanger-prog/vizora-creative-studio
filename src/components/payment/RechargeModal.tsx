import React, { useState } from 'react';
import { X, Coins, Check, ArrowRight, ShieldCheck, AlertCircle, CreditCard, QrCode } from 'lucide-react';
import { useVizoraStore } from '../../lib/store';
import { safeFetchJson } from '../../lib/http';
import { getSupabaseAccessToken, isSupabaseConfigured } from '../../lib/supabaseClient';
import { isUuid, recordOrderAndPaymentInSupabase } from '../../lib/supabaseData';

interface RechargeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RechargeModal: React.FC<RechargeModalProps> = ({ isOpen, onClose }) => {
  const { user, adminSettings, store } = useVizoraStore();
  const [selectedPack, setSelectedPack] = useState<{
    id: string;
    credits: number;
    priceINR: number;
    label: string;
  }>({
    id: 'credits_120',
    credits: 120,
    priceINR: 199,
    label: 'Creator Pack',
  });
  const [method, setMethod] = useState<'razorpay' | 'upi'>('razorpay');
  const [upiUtr, setUpiUtr] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const packs = [
    { id: 'credits_50', credits: 50, priceINR: 99, label: 'Starter Pack' },
    { id: 'credits_120', credits: 120, priceINR: 199, label: 'Creator Pack', popular: true },
    { id: 'credits_300', credits: 300, priceINR: 399, label: 'Studio Pack', bestValue: true },
  ];

  const handleRecharge = async () => {
    if (isProcessing) return;
    setErrorMsg(null);

    if (user.id === 'usr_guest') {
      setErrorMsg('Please sign in to your account before purchasing AI credits.');
      return;
    }

    if (method === 'upi' && upiUtr.trim().length < 10) {
      setErrorMsg('Please enter a valid UPI UTR / Bank Reference number (min 10 characters).');
      return;
    }

    setIsProcessing(true);
    try {
      const orderRef = `VIZ-CR-${Date.now().toString().slice(-6)}`;
      const txRef = method === 'upi' ? upiUtr.trim() : `pay_cr_${Date.now()}`;
      const token = await getSupabaseAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const { ok, data, error } = await safeFetchJson('/api/payment/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          paymentMethod: method,
          orderId: orderRef,
          planId: selectedPack.id,
          planName: `${selectedPack.label} (${selectedPack.credits} AI Credits)`,
          amount: selectedPack.priceINR,
          transactionRef: txRef,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
        }),
      });

      if (!ok || !data?.success || !data?.verified) {
        setErrorMsg(data?.error || error || 'Credit purchase verification failed.');
        return;
      }

      let order = data.order;
      let payment = data.payment;
      if (!isUuid(payment?.id) && isSupabaseConfigured() && isUuid(user.id)) {
        const supaRes = await recordOrderAndPaymentInSupabase({
          orderNumber: order?.orderNumber || orderRef,
          receiptId: data.receiptId || `VIZ-REC-${Date.now().toString().slice(-6)}`,
          userId: user.id,
          customerName: user.name,
          customerEmail: user.email,
          serviceName: `${selectedPack.label} (${selectedPack.credits} AI Credits)`,
          planId: selectedPack.id,
          planName: `${selectedPack.label} (${selectedPack.credits} AI Credits)`,
          durationMonths: 1,
          creditsAdded: selectedPack.credits,
          amountINR: selectedPack.priceINR,
          paymentMethod: method,
          transactionRef: data.transactionRef || txRef,
          merchantUpiId: adminSettings.merchantUpiId,
        });
        if (supaRes.ok && supaRes.order && supaRes.payment) {
          order = supaRes.order;
          payment = supaRes.payment;
        }
      }

      store.recordCreditPackPurchase(
        selectedPack.id,
        selectedPack.label,
        selectedPack.credits,
        selectedPack.priceINR,
        method,
        data.transactionRef || txRef,
        { order, payment, receiptId: data.receiptId }
      );

      setSuccess(true);
      setUpiUtr('');
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error while verifying credit recharge.');
    } finally {
      setIsProcessing(false);
    }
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
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <p className="text-xs text-slate-600">
              Select an AI credit pack to generate scripts, auto-captions, voiceovers, and remove backgrounds:
            </p>

            <div className="space-y-2">
              {packs.map((p) => {
                const isSelected = selectedPack.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedPack({ id: p.id, credits: p.credits, priceINR: p.priceINR, label: p.label })}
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

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setMethod('razorpay')}
                className={`p-2.5 rounded-xl border font-bold flex items-center justify-center gap-1.5 ${
                  method === 'razorpay'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                Razorpay
              </button>
              <button
                type="button"
                onClick={() => setMethod('upi')}
                className={`p-2.5 rounded-xl border font-bold flex items-center justify-center gap-1.5 ${
                  method === 'upi'
                    ? 'border-purple-600 bg-purple-50 text-purple-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <QrCode className="w-4 h-4" />
                Merchant UPI
              </button>
            </div>

            {method === 'upi' && (
              <div className="p-3 rounded-xl bg-purple-50/50 border border-purple-100 space-y-2 text-xs">
                <p className="text-slate-700">
                  Pay <strong>₹{selectedPack.priceINR}</strong> to{' '}
                  <span className="font-mono font-bold text-purple-900">{adminSettings.merchantUpiId}</span>
                </p>
                <input
                  type="text"
                  value={upiUtr}
                  onChange={(e) => setUpiUtr(e.target.value)}
                  placeholder="Enter 12-digit UPI Ref / UTR number"
                  className="w-full px-3 py-2 rounded-lg border border-purple-200 bg-white font-mono text-xs"
                />
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 text-[11px] text-slate-500 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Instant activation via server-verified payment gateway.</span>
            </div>

            <button
              onClick={handleRecharge}
              disabled={isProcessing}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:opacity-95 text-white font-bold text-xs sm:text-sm shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <span>
                {isProcessing
                  ? 'Verifying Payment...'
                  : `Pay ₹${selectedPack.priceINR} & Add ${selectedPack.credits} Credits`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
