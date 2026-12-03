import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  CreditCard,
  QrCode,
  Copy,
  Check,
  Phone,
  MessageSquare,
  AlertCircle,
  Sparkles,
  Download,
  Printer,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { PaymentTransaction, SubscriptionPlan } from '../../types';
import { BUSINESS_SUPPORT } from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';
import { safeFetchJson } from '../../lib/http';
import { getSupabaseAccessToken, isSupabaseConfigured } from '../../lib/supabaseClient';
import { isUuid, recordOrderAndPaymentInSupabase } from '../../lib/supabaseData';

interface PaymentModalProps {
  plan: SubscriptionPlan | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (transaction: PaymentTransaction) => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  plan,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { user, adminSettings, store } = useVizoraStore();
  const [method, setMethod] = useState<'razorpay' | 'upi'>('razorpay');
  const [upiUtr, setUpiUtr] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [verifiedTransaction, setVerifiedTransaction] = useState<PaymentTransaction | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen || !plan) return null;

  const merchantUpi = adminSettings.merchantUpiId || 'vizorastudio@icici';
  const merchantName = adminSettings.merchantName || 'Vizora Creative Studio';
  const orderRef = `VIZ-ORD-${Date.now().toString().slice(-6)}`;

  // Construct standard UPI deep-link URI
  const upiDeepLink = `upi://pay?pa=${encodeURIComponent(merchantUpi)}&pn=${encodeURIComponent(
    merchantName
  )}&am=${plan.priceINR}&cu=INR&tn=${encodeURIComponent(orderRef)}`;

  // Dynamic SVG QR code generator for UPI payments
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
    upiDeepLink
  )}&margin=10`;

  const copyUpiId = () => {
    navigator.clipboard.writeText(merchantUpi);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const finalizeVerifiedPurchase = async (
    paymentMethod: 'razorpay' | 'upi',
    txRef: string,
    serverResp: any
  ) => {
    let order = serverResp.order;
    let payment = serverResp.payment;

    if (!isUuid(payment?.id) && isSupabaseConfigured() && isUuid(user.id)) {
      const supaSave = await recordOrderAndPaymentInSupabase({
        orderNumber: order?.orderNumber || orderRef,
        receiptId: serverResp.receiptId || `VIZ-REC-${Date.now().toString().slice(-6)}`,
        userId: user.id,
        customerName: user.name,
        customerEmail: user.email,
        serviceName: `${plan.name} (${plan.durationLabel})`,
        planId: plan.id,
        planName: plan.name,
        durationMonths: plan.durationMonths,
        creditsAdded: plan.aiCreditsPerMonth,
        amountINR: plan.priceINR,
        paymentMethod,
        transactionRef: txRef,
        merchantUpiId: merchantUpi,
      });
      if (supaSave.ok && supaSave.order && supaSave.payment) {
        order = supaSave.order;
        payment = supaSave.payment;
      }
    }

    const txn = store.recordPaymentAndUpgrade(plan, paymentMethod, txRef, {
      order,
      payment,
      receiptId: serverResp.receiptId,
    });
    setVerifiedTransaction(txn);
    onSuccess(txn);
  };

  // Process Razorpay checkout verification
  const handleRazorpayPay = async () => {
    if (isVerifying) return;
    setIsVerifying(true);
    setErrorMsg(null);

    try {
      const token = await getSupabaseAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const generatedRef = `pay_rzp_${Date.now()}`;
      const { ok, data, error } = await safeFetchJson('/api/payment/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          paymentMethod: 'razorpay',
          orderId: orderRef,
          planId: plan.id,
          planName: plan.name,
          amount: plan.priceINR,
          transactionRef: generatedRef,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
        }),
      });

      if (!ok || !data?.success || !data?.verified) {
        setErrorMsg(data?.error || error || 'Payment verification failed on server. Please try again.');
        return;
      }

      await finalizeVerifiedPurchase('razorpay', data.transactionRef || generatedRef, data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to verify payment with server. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  // Process Merchant UPI verification
  const handleUpiVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying) return;
    if (!upiUtr || upiUtr.trim().length < 10) {
      setErrorMsg('Please enter a valid UPI UTR or Bank Reference Number (min 10 characters).');
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);

    try {
      const token = await getSupabaseAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const cleanUtr = upiUtr.trim();
      const { ok, data, error } = await safeFetchJson('/api/payment/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          paymentMethod: 'upi',
          orderId: orderRef,
          planId: plan.id,
          planName: plan.name,
          amount: plan.priceINR,
          transactionRef: cleanUtr,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
        }),
      });

      if (!ok || !data?.success || !data?.verified) {
        setErrorMsg(data?.error || error || 'Could not verify UTR with merchant account. Please check reference number.');
        return;
      }

      await finalizeVerifiedPurchase('upi', data.transactionRef || cleanUtr, data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error while verifying UTR. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden relative my-6">
        {/* Receipt View if verified */}
        {verifiedTransaction ? (
          <div className="p-6">
            <div className="text-center pb-4 border-b border-slate-100">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3 shadow-inner">
                <Check className="w-8 h-8 stroke-[3]" />
              </div>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                Payment Verified & Subscription Active
              </span>
              <h3 className="text-xl font-extrabold text-slate-900 mt-2 font-['Space_Grotesk']">
                Welcome to {verifiedTransaction.planName}!
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Your AI Credits and Storage limits have been automatically upgraded.
              </p>
            </div>

            {/* Official Invoice Receipt Card */}
            <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2.5">
              <div className="flex justify-between items-center text-slate-500">
                <span>Receipt Number:</span>
                <span className="font-mono font-bold text-slate-800">
                  {verifiedTransaction.receiptId}
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Order Reference:</span>
                <span className="font-mono text-slate-700">{verifiedTransaction.orderId}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Transaction Ref / UTR:</span>
                <span className="font-mono text-slate-700">{verifiedTransaction.transactionRef}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Customer Email:</span>
                <span className="font-semibold text-slate-800">{user.email}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Plan Duration:</span>
                <span className="font-semibold text-slate-800">{plan.durationLabel}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>AI Credits Allocated:</span>
                <span className="font-bold text-purple-700">+{plan.aiCreditsPerMonth} Credits</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex justify-between items-center text-sm font-bold text-slate-900">
                <span>Total Amount Paid:</span>
                <span className="text-blue-600 text-base">₹{verifiedTransaction.amountINR}</span>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Print / Save Receipt
              </button>
              <button
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-500/20"
              >
                Go to Dashboard
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
                  Secure Checkout
                </span>
                <h3 className="font-bold text-base text-white font-['Space_Grotesk']">
                  Upgrade to {plan.name}
                </h3>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Plan Breakdown Banner */}
            <div className="px-6 py-3.5 bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-600 font-medium">{plan.durationLabel} Access</p>
                <p className="text-xs font-semibold text-purple-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Includes {plan.aiCreditsPerMonth} AI Credits/mo • {plan.storageGB} GB Storage
                </p>
              </div>
              <div className="text-right">
                <span className="text-xl font-black text-slate-900">₹{plan.priceINR}</span>
                <span className="text-[10px] text-slate-500 block">All taxes incl.</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="p-6">
              {errorMsg && (
                <div className="p-3 mb-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 mb-5">
                <button
                  type="button"
                  onClick={() => setMethod('razorpay')}
                  className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                    method === 'razorpay'
                      ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <CreditCard className={`w-5 h-5 ${method === 'razorpay' ? 'text-blue-600' : 'text-slate-400'}`} />
                  <div>
                    <span className="block text-xs font-bold text-slate-800">Razorpay Gateway</span>
                    <span className="text-[10px] text-slate-500">Card, Netbanking, UPI</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMethod('upi')}
                  className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                    method === 'upi'
                      ? 'border-purple-600 bg-purple-50/60 ring-2 ring-purple-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <QrCode className={`w-5 h-5 ${method === 'upi' ? 'text-purple-600' : 'text-slate-400'}`} />
                  <div>
                    <span className="block text-xs font-bold text-slate-800">Merchant UPI QR</span>
                    <span className="text-[10px] text-slate-500">Instant UPI Direct</span>
                  </div>
                </button>
              </div>

              {/* Razorpay Flow */}
              {method === 'razorpay' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                    <div className="flex items-center gap-2 text-slate-800 font-bold">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Razorpay Verified Checkout
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      Supports all major Indian Cards (Visa, Mastercard, RuPay), UPI Apps (Google Pay, PhonePe, Paytm, CRED), and Netbanking across 50+ banks.
                    </p>
                  </div>

                  <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-slate-50/50 text-center">
                    <p className="text-xs text-slate-500 mb-1">Simulated Gateway Destination:</p>
                    <p className="font-mono font-bold text-xs text-slate-800">
                      Razorpay Merchant MID: {adminSettings.merchantName}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Order: {orderRef} • Total: ₹{plan.priceINR}
                    </p>
                  </div>

                  <button
                    onClick={handleRazorpayPay}
                    disabled={isVerifying}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-sm shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    {isVerifying ? (
                      <>
                        <Clock className="w-4 h-4 animate-spin" />
                        Verifying Payment Signature...
                      </>
                    ) : (
                      <>
                        <span>Pay ₹{plan.priceINR} via Razorpay</span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* UPI QR & Manual Verification Flow */}
              {method === 'upi' && (
                <div className="space-y-4">
                  <div className="flex flex-col items-center justify-center p-4 bg-purple-50/50 rounded-2xl border border-purple-100 text-center">
                    <div className="bg-white p-2 rounded-xl shadow-md border border-slate-200 mb-3">
                      <img
                        src={qrCodeUrl}
                        alt="Merchant UPI QR Code"
                        className="w-44 h-44 object-contain rounded-lg"
                      />
                    </div>
                    <p className="text-xs font-bold text-slate-800">
                      Scan with any UPI App (GPay, PhonePe, Paytm)
                    </p>
                    <p className="text-[11px] text-slate-500">Amount: ₹{plan.priceINR}</p>

                    {/* Copy UPI ID */}
                    <div className="mt-2.5 flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-purple-200 text-xs">
                      <span className="font-mono text-purple-900 font-bold">{merchantUpi}</span>
                      <button
                        type="button"
                        onClick={copyUpiId}
                        className="text-purple-600 hover:text-purple-800 p-1 rounded font-semibold text-[11px] flex items-center gap-1"
                      >
                        {copiedUpi ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* UTR Reference input */}
                  <form onSubmit={handleUpiVerify} className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Enter 12-Digit UPI Ref / UTR Number:
                      </label>
                      <input
                        type="text"
                        required
                        value={upiUtr}
                        onChange={(e) => setUpiUtr(e.target.value)}
                        placeholder="e.g. 512398471204"
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                      />
                      <span className="text-[10px] text-slate-400 block mt-1">
                        Shown in your UPI app receipt after sending ₹{plan.priceINR}.
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={isVerifying}
                      className="w-full py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-sm shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                    >
                      {isVerifying ? (
                        <>
                          <Clock className="w-4 h-4 animate-spin" />
                          Verifying with Merchant Account...
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          Verify & Activate Subscription
                        </>
                      )}
                    </button>
                  </form>
                </div>
              )}

              {/* Payment Support Hotline */}
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1 text-[11px]">
                  <Phone className="w-3 h-3 text-blue-600" />
                  Support: {BUSINESS_SUPPORT.phone}
                </span>
                <a
                  href={BUSINESS_SUPPORT.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-600 font-semibold text-[11px] hover:underline flex items-center gap-1"
                >
                  <MessageSquare className="w-3 h-3" />
                  WhatsApp Help
                </a>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
