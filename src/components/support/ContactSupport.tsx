import React, { useState } from 'react';
import {
  Phone,
  MessageSquare,
  Mail,
  ShieldCheck,
  Send,
  HelpCircle,
  Check,
  AlertCircle,
  MapPin,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { BUSINESS_SUPPORT } from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';
import { SupportTicket } from '../../types';
import { safeFetchJson } from '../../lib/http';

export const ContactSupport: React.FC = () => {
  const { user, store } = useVizoraStore();
  const [name, setName] = useState(user.id !== 'usr_guest' ? user.name : '');
  const [email, setEmail] = useState(user.id !== 'usr_guest' ? user.email : '');
  const [subject, setSubject] = useState('Payment Support');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [faqOpenIndex, setFaqOpenIndex] = useState<number | null>(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      const { data } = await safeFetchJson('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          customerName: name.trim(),
          customerEmail: email.trim(),
          subject,
          message: message.trim(),
        }),
      });
      const ticket: SupportTicket = data?.ticket || {
        id: `tkt_${Date.now().toString().slice(-6)}`,
        userId: user.id,
        customerName: name.trim(),
        customerEmail: email.trim(),
        subject,
        message: message.trim(),
        status: 'open',
        priority: 'normal',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.addSupportTicket(ticket);
      setSubmitted(true);
      setTimeout(() => {
        setMessage('');
        setSubmitted(false);
      }, 4500);
    } catch {
      store.addSupportTicket({
        id: `tkt_${Date.now().toString().slice(-6)}`,
        userId: user.id,
        customerName: name.trim(),
        customerEmail: email.trim(),
        subject,
        message: message.trim(),
        status: 'open',
        priority: 'normal',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  const faqs = [
    {
      q: 'How does payment verification work with Merchant UPI?',
      a: 'When you select Merchant UPI at checkout, a dynamic QR code is generated with the exact amount and order reference linked to the verified merchant UPI account. Once you transfer the amount using Google Pay, PhonePe, or Paytm, enter the 12-digit UTR/Bank Reference number. Our backend gateway verifies the transaction and automatically activates your subscription immediately.',
    },
    {
      q: 'What happens to my AI credits if a generation fails?',
      a: 'Vizora Creative Studio features an automatic credit-protection guarantee. Credits are only deducted upon successful processing. If a model encounters a network timeout or error, zero credits are deducted, or an instant refund is returned to your AI wallet.',
    },
    {
      q: 'Can I export in 1080p without any watermark?',
      a: 'Yes! All Pro subscriptions (3 Months, 6 Months, and 12 Months) include zero watermark, high-bitrate 1080p Full HD exports for videos, photos, and studio WAV masters.',
    },
    {
      q: 'How can I contact dedicated payment support?',
      a: `Our official customer and payment support phone helpline is ${BUSINESS_SUPPORT.phone}. You can also tap the WhatsApp button below for instant chat assistance with a billing specialist.`,
    },
    {
      q: 'Can I cancel or upgrade my subscription anytime?',
      a: 'Yes, you can upgrade your plan at any time from your Customer Dashboard. Remaining days and credits will roll over seamlessly to your higher tier.',
    },
  ];

  return (
    <div className="bg-slate-50 min-h-screen py-16 px-4 sm:px-6 lg:px-8">
      {/* Title */}
      <div className="max-w-3xl mx-auto text-center space-y-3 mb-16">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
          We Are Here To Help
        </span>
        <h1 className="text-3xl sm:text-5xl font-black text-slate-900 tracking-tight font-['Space_Grotesk']">
          Customer & Payment Support
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Questions about your creative workspace, AI credits wallet, or payment verification? Reach
          out to our team anytime.
        </p>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 mb-20">
        {/* Left Column: Direct Contact Methods */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-slate-200 space-y-6">
            <h3 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
              Official Helpline Channels
            </h3>

            {/* Direct WhatsApp Call to Action */}
            <a
              href={BUSINESS_SUPPORT.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-4 p-4 rounded-2xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 transition-all group"
            >
              <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 group-hover:scale-105 transition-transform">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <span className="text-xs font-extrabold text-emerald-800 uppercase tracking-wider block">
                  Instant WhatsApp Support
                </span>
                <span className="text-base font-black text-emerald-950 font-['Space_Grotesk']">
                  {BUSINESS_SUPPORT.phone}
                </span>
                <p className="text-[11px] text-emerald-700">Chat with payment support agent</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-600" />
            </a>

            {/* Direct Phone Call Button */}
            <a
              href={BUSINESS_SUPPORT.callUrl}
              className="flex items-center gap-4 p-4 rounded-2xl bg-blue-50 hover:bg-blue-100/80 border border-blue-200 transition-all group"
            >
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 group-hover:scale-105 transition-transform">
                <Phone className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <span className="text-xs font-extrabold text-blue-800 uppercase tracking-wider block">
                  Direct Phone Call
                </span>
                <span className="text-base font-black text-blue-950 font-['Space_Grotesk']">
                  {BUSINESS_SUPPORT.phone}
                </span>
                <p className="text-[11px] text-blue-700">Mon - Sat (9:00 AM - 9:00 PM IST)</p>
              </div>
            </a>

            {/* Support Location & Security */}
            <div className="pt-4 border-t border-slate-100 space-y-3 text-xs text-slate-500">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                <span>{BUSINESS_SUPPORT.address}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Average response time: Under 15 minutes</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Authorized payment resolution desk</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Inquiry & Problem Form */}
        <div className="lg:col-span-7">
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-slate-200">
            <h3 className="text-lg font-black text-slate-900 font-['Space_Grotesk'] mb-2">
              Send an Inquiry or Report a Problem
            </h3>
            <p className="text-xs text-slate-500 mb-6">
              Our engineering & billing specialists will review your ticket promptly.
            </p>

            {submitted ? (
              <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <Check className="w-10 h-10 text-emerald-600 mx-auto" />
                <h4 className="text-base font-bold text-emerald-900">Message Received!</h4>
                <p className="text-xs text-emerald-700">
                  Thank you for contacting Vizora Creative Studio. A support representative will
                  reach out to your email shortly.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Your Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Alex Morgan"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. alex@example.com"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Subject / Category
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="Payment Support">Payment Support & UPI Verification</option>
                    <option value="Video Editor">Video Editing Studio Question</option>
                    <option value="Photo Editor">Photo Retouching & Filters</option>
                    <option value="AI Tools">AI Credits & Tool Generation</option>
                    <option value="Report Bug">Report a Bug / Technical Issue</option>
                    <option value="Other">General Inquiries</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Your Message
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your inquiry or order reference in detail..."
                    className="w-full p-3.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all"
                >
                  <Send className="w-4 h-4" />
                  Submit Ticket
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Frequently Asked Questions */}
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="text-center mb-8">
          <h3 className="text-2xl font-black text-slate-900 font-['Space_Grotesk']">
            Frequently Asked Questions
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Instant answers regarding plans, editors, and payment processing.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = faqOpenIndex === idx;
            return (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
              >
                <button
                  onClick={() => setFaqOpenIndex(isOpen ? null : idx)}
                  className="w-full p-4 text-left font-bold text-slate-900 text-sm flex items-center justify-between hover:bg-slate-50 transition-colors"
                >
                  <span>{faq.q}</span>
                  <span className="text-blue-600 text-lg font-mono ml-4">
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                {isOpen && (
                  <div className="p-4 pt-0 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-50 bg-slate-50/50">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
