import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  Users,
  Wand2,
  Video,
  Image as ImageIcon,
  Mic,
  FileText,
  FolderOpen,
  History,
  Coins,
  CreditCard,
  Tag,
  Cpu,
  Database,
  Globe,
  MessageSquare,
  BarChart3,
  LogOut,
  Check,
  AlertCircle,
  Lock,
  Copy,
  Download,
  RefreshCw,
  Edit,
  QrCode,
  Bell,
  Search,
  Send,
  Menu,
  X,
  KeyRound,
  LayoutTemplate,
  ToggleRight,
  Plus,
  Trash2,
  Activity,
} from 'lucide-react';
import {
  AIProviderConfig,
  AIToolSetting,
  CreditTransaction,
  DesignTemplate,
  DesignTemplateCategory,
  GenerationHistoryItem,
  PlanId,
  ProviderUsageLog,
  SupabaseConnectionTestResult,
  SupportTicket,
  User,
  VoiceCloneRecord,
} from '../../types';
import {
  BUSINESS_SUPPORT,
  INITIAL_AI_PROVIDERS,
  SUPABASE_SQL_SCHEMA,
  VIZORA_LOGO_URL,
} from '../../lib/constants';
import {
  getAdminAuthToken,
  setAdminAuthToken,
  useVizoraStore,
} from '../../lib/store';
import {
  clearSupabaseConfig,
  getSupabaseConfig,
  saveSupabaseConfig,
  testSupabaseConnection,
} from '../../lib/supabaseClient';
import { safeFetchJson } from '../../lib/http';

type AdminSection =
  | 'overview'
  | 'customers'
  | 'ai-tools'
  | 'video-tools'
  | 'image-tools'
  | 'audio-tools'
  | 'content-tools'
  | 'design-templates'
  | 'studios'
  | 'projects'
  | 'history'
  | 'credits'
  | 'payments'
  | 'subscriptions'
  | 'ai-providers'
  | 'supabase'
  | 'website'
  | 'tickets'
  | 'analytics';

interface AdminPanelProps {
  onNavigate?: (tab: string) => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onNavigate }) => {
  const { plans, adminSettings, aiTools, store } = useVizoraStore();

  // Auth state
  const [adminToken, setLocalToken] = useState<string | null>(() => getAdminAuthToken());
  const [authStatusLoading, setAuthStatusLoading] = useState<boolean>(!getAdminAuthToken());
  const [adminInitialized, setAdminInitialized] = useState<boolean>(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Navigation & UI
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Server-synced overview datasets
  const [serverUsers, setServerUsers] = useState<User[]>([]);
  const [serverHistory, setServerHistory] = useState<GenerationHistoryItem[]>([]);
  const [serverTxns, setServerTxns] = useState<CreditTransaction[]>([]);
  const [serverTickets, setServerTickets] = useState<SupportTicket[]>([]);
  const [serverUsageLogs, setServerUsageLogs] = useState<ProviderUsageLog[]>([]);
  const [serverErrorLogs, setServerErrorLogs] = useState<ProviderUsageLog[]>([]);
  const [serverVoiceClones, setServerVoiceClones] = useState<VoiceCloneRecord[]>([]);
  const [providers, setProviders] = useState<AIProviderConfig[]>(INITIAL_AI_PROVIDERS);
  const [editableTools, setEditableTools] = useState<AIToolSetting[]>(aiTools);
  const [testingProviders, setTestingProviders] = useState(false);

  // Design Templates manager state
  const [designTemplates, setDesignTemplates] = useState<DesignTemplate[]>(() =>
    store.getDesignTemplates(true)
  );
  const [newTplTitle, setNewTplTitle] = useState('');
  const [newTplCategory, setNewTplCategory] = useState<DesignTemplateCategory>('Instagram Posts');
  const [newTplWidth, setNewTplWidth] = useState(1080);
  const [newTplHeight, setNewTplHeight] = useState(1080);
  const [newTplBg, setNewTplBg] = useState('#0f172a');
  const [newTplHeadline, setNewTplHeadline] = useState('New Vizora Campaign');

  // Customer management
  const [customerSearch, setCustomerSearch] = useState('');
  const [adjustModalUser, setAdjustModalUser] = useState<User | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<number>(25);
  const [adjustReason, setAdjustReason] = useState<string>('Admin goodwill bonus');

  // Quick Credit Grant (Credit Management tab)
  const [quickCreditUserId, setQuickCreditUserId] = useState('');
  const [quickCreditDelta, setQuickCreditDelta] = useState(50);
  const [quickCreditReason, setQuickCreditReason] = useState('Promotional credit allocation');

  // History filter
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('all');

  // Merchant / Payment / Website settings
  const [merchantUpi, setMerchantUpi] = useState(adminSettings.merchantUpiId);
  const [merchantName, setMerchantName] = useState(adminSettings.merchantName);
  const [razorpayKeyId, setRazorpayKeyId] = useState(adminSettings.razorpayKeyId);
  const [testMode, setTestMode] = useState(adminSettings.testMode);
  const [businessName, setBusinessName] = useState(adminSettings.businessName);
  const [supportPhone, setSupportPhone] = useState(adminSettings.supportPhone);
  const [announcementBanner, setAnnouncementBanner] = useState(
    adminSettings.announcementBanner || ''
  );
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');

  // Plan editor
  const [editingPlanId, setEditingPlanId] = useState<PlanId | null>(null);
  const [editPrice, setEditPrice] = useState(0);
  const [editCredits, setEditCredits] = useState(0);
  const [editStorage, setEditStorage] = useState(0);
  const [editBadge, setEditBadge] = useState('');

  // Supabase Configuration Center
  const initialSupa = getSupabaseConfig();
  const [supaUrl, setSupaUrl] = useState(initialSupa.url);
  const [supaAnonKey, setSupaAnonKey] = useState(initialSupa.anonKey);
  const [supaBucket, setSupaBucket] = useState(initialSupa.storageBucket || 'vizora-media');
  const [supaTestResult, setSupaTestResult] = useState<SupabaseConnectionTestResult | null>(null);
  const [supaTesting, setSupaTesting] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Ticket replies
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    setEditableTools(aiTools);
  }, [aiTools]);

  // Check Admin Auth status on mount
  useEffect(() => {
    if (adminToken) {
      setAuthStatusLoading(false);
      return;
    }
    safeFetchJson('/api/admin/auth/status')
      .then(({ ok, data }) => {
        setAdminInitialized(ok && data ? Boolean(data.initialized) : true);
      })
      .finally(() => setAuthStatusLoading(false));
  }, [adminToken]);

  const fetchAdminOverview = useCallback(async (token: string) => {
    const { ok, status, data } = await safeFetchJson('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (status === 401) {
      setAdminAuthToken(null);
      setLocalToken(null);
      return;
    }
    if (ok && data?.success) {
      if (Array.isArray(data.users)) setServerUsers(data.users);
      if (Array.isArray(data.generationHistory)) setServerHistory(data.generationHistory);
      if (Array.isArray(data.creditTransactions)) setServerTxns(data.creditTransactions);
      if (Array.isArray(data.supportTickets)) setServerTickets(data.supportTickets);
      if (Array.isArray(data.aiProviders)) setProviders(data.aiProviders);
      if (Array.isArray(data.providerUsageLogs)) setServerUsageLogs(data.providerUsageLogs);
      if (Array.isArray(data.errorLogs)) setServerErrorLogs(data.errorLogs);
      if (Array.isArray(data.voiceClones)) setServerVoiceClones(data.voiceClones);
      if (Array.isArray(data.aiTools)) {
        setEditableTools(data.aiTools);
        store.saveAITools(data.aiTools);
      }
    }
  }, [store]);

  useEffect(() => {
    if (adminToken) {
      void fetchAdminOverview(adminToken);
    }
  }, [adminToken, fetchAdminOverview]);

  // Merged datasets
  const mergedUsers = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of store.getAllUsers()) map.set(u.id, u);
    for (const u of serverUsers) {
      const existing = map.get(u.id);
      map.set(u.id, { ...(existing || ({} as User)), ...u });
    }
    return Array.from(map.values());
  }, [serverUsers, store]);

  const allProjects = store.getProjects(undefined, true);
  const allPayments = store.getAllPayments();

  const mergedHistory = useMemo(() => {
    const map = new Map<string, GenerationHistoryItem>();
    for (const h of store.getGenerationHistory(true)) map.set(h.id, h);
    for (const h of serverHistory) map.set(h.id, h);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverHistory, store]);

  const mergedTxns = useMemo(() => {
    const map = new Map<string, CreditTransaction>();
    for (const t of store.getCreditTransactions(true)) map.set(t.id, t);
    for (const t of serverTxns) map.set(t.id, t);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [serverTxns, store]);

  const mergedTickets = useMemo(() => {
    const map = new Map<string, SupportTicket>();
    for (const t of store.getSupportTickets(true)) map.set(t.id, t);
    for (const t of serverTickets) map.set(t.id, t);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverTickets, store]);

  useEffect(() => {
    if (!quickCreditUserId && mergedUsers.length > 0) {
      setQuickCreditUserId(mergedUsers[0].id);
    }
  }, [mergedUsers, quickCreditUserId]);

  // Auth handlers
  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!adminInitialized && passcodeInput !== passcodeConfirm) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = adminInitialized ? '/api/admin/auth/login' : '/api/admin/auth/setup';
      const { ok, data, error } = await safeFetchJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      if (!ok || !data?.success || !data?.token) {
        setAuthError(data?.error || error || 'Authentication failed.');
        return;
      }
      setAdminAuthToken(data.token);
      setLocalToken(data.token);
      setPasscodeInput('');
      setPasscodeConfirm('');
      setAdminInitialized(true);
    } catch {
      setAuthError('Unable to reach authentication server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminAuthToken(null);
    setLocalToken(null);
    onNavigate?.('home');
  };

  // Customer mutations
  const handleCustomerMutation = async (
    targetUser: User,
    payload: { status?: 'active' | 'suspended'; creditDelta?: number; creditReason?: string }
  ) => {
    if (!adminToken) return;
    const { ok, data, error } = await safeFetchJson(`/api/admin/customers/${targetUser.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload),
    });
    if (!ok || !data?.success) {
      showToast(data?.error || error || 'Customer update failed.', 'error');
      return;
    }
    if (targetUser.id === store.getUser().id) {
      store.setUser({
        ...store.getUser(),
        status: data.user.status,
        aiCreditsBalance: data.user.aiCreditsBalance,
      });
    }
    await fetchAdminOverview(adminToken);
    showToast(`Updated ${targetUser.name}.`);
  };

  // Tools save
  const handleSaveToolsConfig = async () => {
    if (!adminToken) return;
    store.saveAITools(editableTools);
    const { ok } = await safeFetchJson('/api/admin/tools', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ tools: editableTools }),
    });
    if (ok) {
      showToast('AI tool availability and credit costs synchronized.');
    } else {
      showToast('Saved locally; server sync returned an error.', 'error');
    }
  };

  // Providers test
  const handleTestProviders = async (providerId?: string) => {
    if (!adminToken) return;
    setTestingProviders(true);
    try {
      const { ok, data, error } = await safeFetchJson('/api/admin/providers/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(providerId ? { providerId } : {}),
      });
      if (Array.isArray(data?.providers)) {
        setProviders(data.providers);
      }
      showToast(
        ok ? data?.message || 'Provider diagnostics completed.' : error || 'Diagnostics failed.',
        ok ? 'success' : 'error'
      );
    } finally {
      setTestingProviders(false);
    }
  };

  // Save Settings (Merchant / Website)
  const handleSaveSystemSettings = async (updates: Partial<typeof adminSettings>) => {
    store.updateAdminSettings(updates);
    if (adminToken) {
      await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(updates),
      }).catch(() => {});
    }
    showToast('Settings saved.');
  };

  // Broadcast announcement
  const handleBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMsg.trim()) return;
    store.addNotification({
      id: `notif_${Date.now()}`,
      userId: null,
      title: broadcastTitle.trim(),
      message: broadcastMsg.trim(),
      kind: 'announcement',
      isRead: false,
      createdAt: new Date().toISOString(),
    });
    if (adminToken) {
      await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: broadcastTitle.trim(),
          message: broadcastMsg.trim(),
          kind: 'announcement',
        }),
      }).catch(() => {});
    }
    setBroadcastTitle('');
    setBroadcastMsg('');
    showToast('Announcement published to all customer dashboards.');
  };

  // Support ticket update
  const handleUpdateTicket = async (ticket: SupportTicket, newStatus: SupportTicket['status']) => {
    const replyText = ticketReplies[ticket.id] ?? ticket.adminReply ?? '';
    store.updateSupportTicket(ticket.id, { status: newStatus, adminReply: replyText });
    if (adminToken) {
      await fetch(`/api/admin/tickets/${ticket.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: newStatus, adminReply: replyText }),
      }).catch(() => {});
      await fetchAdminOverview(adminToken);
    }
    showToast(`Ticket #${ticket.id} updated to ${newStatus}.`);
  };

  // Supabase config handlers
  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    saveSupabaseConfig({
      url: supaUrl,
      anonKey: supaAnonKey,
      storageBucket: supaBucket || 'vizora-media',
    });
    showToast('Supabase URL & Anon Key saved to browser workspace.');
  };

  const handleTestSupabase = async () => {
    setSupaTesting(true);
    const result = await testSupabaseConnection({
      url: supaUrl,
      anonKey: supaAnonKey,
      storageBucket: supaBucket || 'vizora-media',
    });
    setSupaTestResult(result);
    setSupaTesting(false);
  };

  const copySqlSchema = () => {
    navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
    showToast('Copied schema summary. Full SQL is in supabase/migrations/001_vizora_schema.sql.');
  };

  // Computed KPIs
  const premiumUsers = mergedUsers.filter((u) => u.subscriptionPlanId !== 'free').length;
  const totalRevenueINR = allPayments.reduce((acc, p) => acc + (p.amountINR || 0), 0);
  const failedGenerations = mergedHistory.filter(
    (h) => h.status === 'failed' || h.status === 'refunded'
  ).length;
  const totalConsumedCredits = mergedTxns
    .filter((t) => t.amount < 0)
    .reduce((acc, t) => acc + Math.abs(t.amount), 0);
  const totalRefundedCredits = mergedTxns
    .filter((t) => t.type === 'refund')
    .reduce((acc, t) => acc + t.amount, 0);

  // ==================== ADMIN AUTH GATE ====================
  if (!adminToken) {
    return (
      <div className="bg-slate-950 min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 text-slate-100">
          <div className="bg-white rounded-xl px-4 py-2.5 flex items-center justify-center border border-[#4A6424]/30">
            <img
              src={VIZORA_LOGO_URL}
              alt="Vizora Creative Studio"
              className="h-11 w-auto object-contain"
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-purple-600 flex items-center justify-center text-white shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-black font-['Space_Grotesk'] text-white">
                {adminInitialized ? 'Admin Console Authentication' : 'Set Master Admin Password'}
              </h1>
              <p className="text-xs text-slate-400">
                Server-verified access for Vizora Creative Studio
              </p>
            </div>
          </div>

          {authStatusLoading ? (
            <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              Checking admin security status...
            </div>
          ) : (
            <form onSubmit={handleAdminAuthSubmit} className="space-y-4 text-xs">
              {authError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{authError}</span>
                </div>
              )}

              {!adminInitialized && (
                <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-800 text-blue-200">
                  First-run setup: Create a master administrator password (min. 6 characters) or set{' '}
                  <code className="font-mono">ADMIN_PASSCODE</code> in environment secrets.
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-300 mb-1.5">
                  {adminInitialized ? 'Admin Passcode' : 'New Master Admin Passcode'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder="Enter administrator passcode"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              {!adminInitialized && (
                <div>
                  <label className="block font-bold text-slate-300 mb-1.5">
                    Confirm Admin Passcode
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passcodeConfirm}
                    onChange={(e) => setPasscodeConfirm(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold transition-colors"
              >
                {authSubmitting
                  ? 'Verifying...'
                  : adminInitialized
                  ? 'Unlock Admin Console'
                  : 'Save Password & Enter Console'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ==================== 18-ITEM SIDEBAR DEFINITIONS ====================
  const sidebarItems: Array<{
    id: AdminSection | 'logout';
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: string | number;
  }> = [
    { id: 'overview', label: 'Dashboard Overview', icon: ShieldAlert },
    { id: 'customers', label: 'Manage Customers', icon: Users, badge: mergedUsers.length },
    { id: 'ai-tools', label: 'Manage AI Tools', icon: Wand2, badge: editableTools.length },
    { id: 'video-tools', label: 'Manage Video Tools', icon: Video },
    { id: 'image-tools', label: 'Manage Image Tools', icon: ImageIcon },
    { id: 'audio-tools', label: 'Manage Audio Tools', icon: Mic },
    { id: 'content-tools', label: 'Manage Content Tools', icon: FileText },
    { id: 'design-templates', label: 'Design Templates', icon: LayoutTemplate, badge: designTemplates.length },
    { id: 'studios', label: 'Studio Modules', icon: ToggleRight },
    { id: 'projects', label: 'Customer Projects', icon: FolderOpen, badge: allProjects.length },
    { id: 'history', label: 'Generation History', icon: History, badge: mergedHistory.length },
    { id: 'credits', label: 'Credit Management', icon: Coins },
    { id: 'payments', label: 'Payment Management', icon: CreditCard },
    { id: 'subscriptions', label: 'Subscription Management', icon: Tag },
    { id: 'ai-providers', label: 'AI API Configuration', icon: Cpu },
    { id: 'supabase', label: 'Supabase Configuration', icon: Database },
    { id: 'website', label: 'Website Settings', icon: Globe },
    { id: 'tickets', label: 'Support Tickets', icon: MessageSquare, badge: mergedTickets.length },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'logout', label: 'Logout', icon: LogOut },
  ];

  const renderToolManagerTable = (categoryFilter?: 'video' | 'image' | 'audio' | 'content') => {
    const list = categoryFilter
      ? editableTools.filter((t) => t.category === categoryFilter)
      : editableTools;
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white font-['Space_Grotesk'] capitalize">
              {categoryFilter ? `${categoryFilter} Tools Configuration` : 'All AI Tools Configuration'}
            </h2>
            <p className="text-xs text-slate-400">
              Enable/disable individual tools and adjust per-run credit pricing.
            </p>
          </div>
          <button
            onClick={handleSaveToolsConfig}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold"
          >
            Save Tool Changes
          </button>
        </div>

        <div className="divide-y divide-slate-800 text-xs">
          {list.map((tool) => (
            <div
              key={tool.toolId}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white">{tool.toolName}</span>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                    {tool.category}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">{tool.description}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">Credits:</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={tool.creditCost}
                    onChange={(e) => {
                      const nextCost = Math.max(1, parseInt(e.target.value, 10) || 1);
                      setEditableTools((prev) =>
                        prev.map((t) =>
                          t.toolId === tool.toolId ? { ...t, creditCost: nextCost } : t
                        )
                      );
                    }}
                    className="w-16 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white text-center font-bold tabular-nums"
                  />
                </div>
                <button
                  onClick={() =>
                    setEditableTools((prev) =>
                      prev.map((t) =>
                        t.toolId === tool.toolId ? { ...t, enabled: !t.enabled } : t
                      )
                    )
                  }
                  className={`px-3 py-1 rounded-lg font-bold ${
                    tool.enabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  {tool.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-slate-950 text-slate-100 min-h-screen">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-20 right-6 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 border ${
            toast.type === 'error'
              ? 'bg-rose-950 text-rose-100 border-rose-700'
              : 'bg-purple-600 text-white border-purple-400'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
          <span>{toast.text}</span>
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Mobile Header */}
        <div className="lg:hidden mb-4 flex items-center justify-between bg-slate-900 border border-slate-800 rounded-2xl p-3">
          <div className="flex items-center gap-2.5">
            <div className="bg-white rounded-lg px-2 py-1">
              <img
                src={VIZORA_LOGO_URL}
                alt="Vizora Creative Studio"
                className="h-7 w-auto object-contain"
              />
            </div>
            <span className="text-xs font-black uppercase tracking-wider text-purple-300">Admin</span>
          </div>
          <button
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="p-2 rounded-xl border border-slate-700 text-slate-200"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* 18-ITEM SIDEBAR */}
          <aside
            className={`${
              mobileNavOpen ? 'block' : 'hidden'
            } lg:block w-full lg:w-64 shrink-0 bg-slate-900 border border-slate-800 rounded-2xl p-3 lg:sticky lg:top-20`}
          >
            <div className="bg-white rounded-xl px-3 py-2 mb-2.5 border border-[#4A6424]/30 flex items-center justify-center">
              <img
                src={VIZORA_LOGO_URL}
                alt="Vizora Creative Studio"
                className="h-9 w-auto object-contain"
              />
            </div>
            <div className="px-2.5 py-2 mb-2 border-b border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-xs font-black text-white uppercase tracking-wider">
                  Master Console
                </p>
                <p className="text-[11px] text-slate-400">{BUSINESS_SUPPORT.phone}</p>
              </div>
              <button
                onClick={() => adminToken && fetchAdminOverview(adminToken)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Refresh server telemetry"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <nav className="space-y-0.5 max-h-[calc(100vh-12rem)] overflow-y-auto">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                const isLogout = item.id === 'logout';
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setMobileNavOpen(false);
                      if (item.id === 'logout') {
                        void handleAdminLogout();
                      } else {
                        setSection(item.id);
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-purple-600 text-white'
                        : isLogout
                        ? 'text-rose-400 hover:bg-rose-950/50 mt-2 border-t border-slate-800 pt-2.5'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                          active ? 'bg-purple-500 text-white' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* MAIN ADMIN CONTENT */}
          <div className="flex-1 min-w-0 w-full space-y-6">
            {/* 1. OVERVIEW */}
            {section === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Registered Customers
                    </span>
                    <p className="text-2xl font-black text-white tabular-nums mt-1">
                      {mergedUsers.length}
                    </p>
                    <p className="text-xs text-purple-400 mt-1 tabular-nums">
                      {mergedUsers.length - premiumUsers} Free • {premiumUsers} Pro
                    </p>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Verified Revenue
                    </span>
                    <p className="text-2xl font-black text-emerald-400 tabular-nums mt-1">
                      ₹{totalRevenueINR}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      {allPayments.length} verified orders
                    </p>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      AI Generations
                    </span>
                    <p className="text-2xl font-black text-white tabular-nums mt-1">
                      {mergedHistory.length}
                    </p>
                    <p className="text-xs text-amber-400 mt-1 tabular-nums">
                      {failedGenerations} failed/auto-refunded
                    </p>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Support Queue
                    </span>
                    <p className="text-2xl font-black text-white tabular-nums mt-1">
                      {mergedTickets.filter((t) => t.status === 'open').length} Open
                    </p>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      {mergedTickets.length} total tickets
                    </p>
                  </div>
                </div>

                {/* Provider quick health strip */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                      AI Provider & Infrastructure Health
                    </h3>
                    <button
                      onClick={() => setSection('ai-providers')}
                      className="text-xs font-semibold text-purple-400 hover:underline"
                    >
                      Open AI Diagnostics
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    {providers.slice(0, 4).map((p) => (
                      <div key={p.providerId} className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                        <p className="font-bold text-white truncate">{p.displayName}</p>
                        <p className="text-[11px] text-slate-400 font-mono mt-0.5">{p.modelName}</p>
                        <span
                          className={`inline-block mt-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            p.status === 'connected'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : p.status === 'configuration_required'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {p.status.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">API Telemetry Events</span>
                      <span className="font-black text-white tabular-nums">{serverUsageLogs.length}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">Custom Voice Clones</span>
                      <span className="font-black text-purple-300 tabular-nums">{serverVoiceClones.length}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">Design Templates</span>
                      <span className="font-black text-emerald-300 tabular-nums">{designTemplates.filter((t) => t.enabled).length} Active</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. MANAGE CUSTOMERS */}
            {section === 'customers' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Manage Customers ({mergedUsers.length})
                  </h2>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search by name or email..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="divide-y divide-slate-800 text-xs">
                  {mergedUsers
                    .filter(
                      (u) =>
                        !customerSearch.trim() ||
                        u.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
                        u.email.toLowerCase().includes(customerSearch.toLowerCase())
                    )
                    .map((c) => (
                      <div
                        key={c.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={c.avatarUrl}
                            alt={c.name}
                            className="w-10 h-10 rounded-full object-cover border border-slate-700"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white text-sm">{c.name}</span>
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                  c.status === 'suspended'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {c.status || 'active'}
                              </span>
                            </div>
                            <p className="text-slate-400">{c.email}</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-400 font-bold tabular-nums">
                            {c.aiCreditsBalance} Credits
                          </span>
                          <button
                            onClick={() => {
                              setAdjustModalUser(c);
                              setAdjustDelta(25);
                              setAdjustReason('Admin goodwill credit grant');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold"
                          >
                            Adjust Credits
                          </button>
                          <button
                            onClick={() =>
                              handleCustomerMutation(c, {
                                status: c.status === 'suspended' ? 'active' : 'suspended',
                              })
                            }
                            className={`px-3 py-1.5 rounded-lg font-bold ${
                              c.status === 'suspended'
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                : 'bg-slate-800 hover:bg-rose-900 text-rose-300'
                            }`}
                          >
                            {c.status === 'suspended' ? 'Activate' : 'Suspend'}
                          </button>
                        </div>
                      </div>
                    ))}
                </div>

                {/* Inline Credit Adjustment Modal */}
                {adjustModalUser && (
                  <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
                    <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
                      <h3 className="text-base font-black text-white">
                        Adjust Credits: {adjustModalUser.name}
                      </h3>
                      <p className="text-slate-400 tabular-nums">
                        Current Balance: {adjustModalUser.aiCreditsBalance} Credits
                      </p>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Delta (+ to add, - to deduct)
                        </label>
                        <input
                          type="number"
                          value={adjustDelta}
                          onChange={(e) => setAdjustDelta(parseInt(e.target.value, 10) || 0)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Audit Reason
                        </label>
                        <input
                          type="text"
                          required
                          value={adjustReason}
                          onChange={(e) => setAdjustReason(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            await handleCustomerMutation(adjustModalUser, {
                              creditDelta: adjustDelta,
                              creditReason: adjustReason,
                            });
                            setAdjustModalUser(null);
                          }}
                          className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                        >
                          Apply Adjustment
                        </button>
                        <button
                          onClick={() => setAdjustModalUser(null)}
                          className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3-7. MANAGE AI TOOLS BY CATEGORY */}
            {section === 'ai-tools' && renderToolManagerTable()}
            {section === 'video-tools' && renderToolManagerTable('video')}
            {section === 'image-tools' && renderToolManagerTable('image')}
            {section === 'audio-tools' && renderToolManagerTable('audio')}
            {section === 'content-tools' && renderToolManagerTable('content')}

            {/* 7B. DESIGN TEMPLATES MANAGER */}
            {section === 'design-templates' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTplTitle.trim()) return;
                    const newTpl: DesignTemplate = {
                      id: `dtpl_custom_${Date.now()}`,
                      title: newTplTitle.trim(),
                      category: newTplCategory,
                      width: newTplWidth,
                      height: newTplHeight,
                      backgroundColor: newTplBg,
                      accentColor: '#7c3aed',
                      badgeText: 'CUSTOM',
                      headline: newTplHeadline.trim() || newTplTitle.trim(),
                      subheadline: 'Double-click any layer to edit',
                      ctaText: 'Explore Now',
                      enabled: true,
                      createdAt: new Date().toISOString(),
                    };
                    store.saveDesignTemplate(newTpl);
                    setDesignTemplates(store.getDesignTemplates(true));
                    setNewTplTitle('');
                    showToast('Design template added to Design Studio.');
                  }}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs"
                >
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Create Design Studio Template
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <input
                      type="text"
                      required
                      value={newTplTitle}
                      onChange={(e) => setNewTplTitle(e.target.value)}
                      placeholder="Template Title (e.g. Festive Promo)"
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                    <select
                      value={newTplCategory}
                      onChange={(e) => setNewTplCategory(e.target.value as DesignTemplateCategory)}
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      {[
                        'Instagram Posts',
                        'Instagram Stories',
                        'Instagram Reel Covers',
                        'Facebook Posts',
                        'YouTube Thumbnails',
                        'YouTube Banners',
                        'Business Posters',
                        'Promotional Advertisements',
                        'Festival Posters',
                        'Wedding Invitations',
                        'Product Advertisements',
                        'Visiting Cards',
                        'Presentations',
                        'Custom Designs',
                      ].map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={200}
                        max={4096}
                        value={newTplWidth}
                        onChange={(e) => setNewTplWidth(parseInt(e.target.value, 10) || 1080)}
                        placeholder="W"
                        className="w-1/2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white tabular-nums"
                      />
                      <input
                        type="number"
                        min={200}
                        max={4096}
                        value={newTplHeight}
                        onChange={(e) => setNewTplHeight(parseInt(e.target.value, 10) || 1080)}
                        placeholder="H"
                        className="w-1/2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white tabular-nums"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={newTplBg}
                        onChange={(e) => setNewTplBg(e.target.value)}
                        className="w-10 h-9 rounded-lg border border-slate-700 bg-slate-950 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={newTplHeadline}
                        onChange={(e) => setNewTplHeadline(e.target.value)}
                        placeholder="Hero text"
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Template
                  </button>
                </form>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                    Active Design Studio Templates ({designTemplates.length})
                  </h3>
                  <div className="divide-y divide-slate-800 max-h-[520px] overflow-y-auto">
                    {designTemplates.map((tpl) => (
                      <div key={tpl.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-lg border border-slate-700 shrink-0"
                            style={{ backgroundColor: tpl.backgroundColor }}
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{tpl.title}</p>
                            <p className="text-slate-400">
                              {tpl.category} • {tpl.width}×{tpl.height}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              store.saveDesignTemplate({ ...tpl, enabled: !tpl.enabled });
                              setDesignTemplates(store.getDesignTemplates(true));
                              showToast(`Template ${!tpl.enabled ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`px-3 py-1 rounded-lg font-bold ${
                              tpl.enabled
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {tpl.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          {tpl.id.startsWith('dtpl_custom_') && (
                            <button
                              onClick={() => {
                                store.deleteDesignTemplate(tpl.id);
                                setDesignTemplates(store.getDesignTemplates(true));
                                showToast('Custom template deleted.');
                              }}
                              className="p-1.5 rounded-lg bg-slate-800 text-rose-400 hover:bg-rose-950"
                              title="Delete custom template"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 7C. STUDIO MODULES FEATURE TOGGLES */}
            {section === 'studios' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
                <div>
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Creative Studio Modules Availability
                  </h2>
                  <p className="text-slate-400 mt-1">
                    Enable or temporarily put individual studios into maintenance mode across the platform.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(
                    [
                      { key: 'designStudio', label: 'Canva-Style Design Studio', desc: 'Fabric.js multi-page editor & PDF/PNG exports' },
                      { key: 'videoStudio', label: 'CapCut-Style Video Studio', desc: '5-track timeline, stickers, LUTs & MP4/WebM export' },
                      { key: 'voiceStudio', label: 'ElevenLabs AI Voice Studio', desc: 'TTS, Voice Cloning, Voice Changer, SFX, Music & Dubbing' },
                      { key: 'photoEditor', label: 'Photo Studio', desc: 'Canvas filters, crop, text & retouching' },
                      { key: 'aiTools', label: 'AI Tools Hub', desc: 'Image, Video, Audio & Content generation tools' },
                      { key: 'aiAssistant', label: 'AI Creative Assistant', desc: 'Multi-step campaign planner & cross-studio pipeline' },
                    ] as const
                  ).map((mod) => {
                    const currentMap = adminSettings.enabledStudios || {
                      designStudio: true,
                      videoStudio: true,
                      voiceStudio: true,
                      photoEditor: true,
                      aiTools: true,
                      aiAssistant: true,
                    };
                    const isEnabled = currentMap[mod.key] !== false;
                    return (
                      <div
                        key={mod.key}
                        className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-white text-sm">{mod.label}</p>
                          <p className="text-slate-400 mt-0.5">{mod.desc}</p>
                        </div>
                        <button
                          onClick={() =>
                            void handleSaveSystemSettings({
                              enabledStudios: {
                                ...currentMap,
                                [mod.key]: !isEnabled,
                              },
                            })
                          }
                          className={`px-3.5 py-1.5 rounded-xl font-bold shrink-0 ${
                            isEnabled
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          }`}
                        >
                          {isEnabled ? 'Enabled' : 'Disabled'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 8. CUSTOMER PROJECTS */}
            {section === 'projects' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                  Customer Saved Projects ({allProjects.length})
                </h2>
                <div className="divide-y divide-slate-800 text-xs">
                  {allProjects.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={p.thumbnailUrl || ''}
                          alt={p.title}
                          className="w-12 h-9 rounded-lg object-cover bg-slate-800 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">{p.title}</p>
                          <p className="text-slate-400 capitalize tabular-nums">
                            {p.type} • User {p.userId} • {p.sizeMB} MB
                          </p>
                        </div>
                      </div>
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {new Date(p.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 9. GENERATION HISTORY */}
            {section === 'history' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Global AI Generation History ({mergedHistory.length})
                  </h2>
                  <div className="flex gap-1.5 text-xs">
                    {['all', 'completed', 'refunded', 'failed'].map((st) => (
                      <button
                        key={st}
                        onClick={() => setHistoryStatusFilter(st)}
                        className={`px-3 py-1 rounded-lg font-bold capitalize ${
                          historyStatusFilter === st
                            ? 'bg-purple-600 text-white'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="divide-y divide-slate-800 text-xs max-h-[540px] overflow-y-auto">
                  {mergedHistory
                    .filter((h) =>
                      historyStatusFilter === 'all' ? true : h.status === historyStatusFilter
                    )
                    .map((h) => (
                      <div key={h.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <p className="font-bold text-white truncate">{h.projectName}</p>
                          <p className="text-slate-400 tabular-nums">
                            {h.toolName} • User {h.userId} • {new Date(h.createdAt).toLocaleString()}
                          </p>
                          {h.errorMessage && (
                            <p className="text-amber-300">{h.errorMessage}</p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                              h.status === 'completed'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {h.status}
                          </span>
                          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                            {h.usedCredits} cr
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* 10. CREDIT MANAGEMENT */}
            {section === 'credits' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Grant or Adjust Customer Credits
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <select
                      value={quickCreditUserId}
                      onChange={(e) => setQuickCreditUserId(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      {mergedUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.aiCreditsBalance} cr)
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={quickCreditDelta}
                      onChange={(e) => setQuickCreditDelta(parseInt(e.target.value, 10) || 0)}
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white tabular-nums"
                    />
                    <input
                      type="text"
                      value={quickCreditReason}
                      onChange={(e) => setQuickCreditReason(e.target.value)}
                      placeholder="Audit reason"
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                    <button
                      onClick={() => {
                        const target = mergedUsers.find((u) => u.id === quickCreditUserId);
                        if (target) {
                          void handleCustomerMutation(target, {
                            creditDelta: quickCreditDelta,
                            creditReason: quickCreditReason,
                          });
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                    >
                      Apply Credits
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                    Global Credit Transactions ({mergedTxns.length})
                  </h3>
                  <div className="divide-y divide-slate-800 text-xs max-h-96 overflow-y-auto">
                    {mergedTxns.map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-white">{tx.toolName}</p>
                          <p className="text-slate-400 tabular-nums">
                            {tx.description} • {tx.userId} • {new Date(tx.timestamp).toLocaleString()}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <span className={tx.amount > 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                          </span>
                          <span className="block text-[10px] text-slate-500">Bal {tx.balanceAfter}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 11. PAYMENT MANAGEMENT */}
            {section === 'payments' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveSystemSettings({
                      merchantUpiId: merchantUpi.trim(),
                      merchantName: merchantName.trim(),
                      razorpayKeyId: razorpayKeyId.trim(),
                      testMode,
                    });
                  }}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs"
                >
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk'] flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-purple-400" />
                    Merchant UPI & Razorpay Gateway
                  </h2>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Merchant UPI ID</label>
                    <input
                      type="text"
                      required
                      value={merchantUpi}
                      onChange={(e) => setMerchantUpi(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Merchant Display Name</label>
                    <input
                      type="text"
                      required
                      value={merchantName}
                      onChange={(e) => setMerchantName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Razorpay Key ID</label>
                    <input
                      type="text"
                      value={razorpayKeyId}
                      onChange={(e) => setRazorpayKeyId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-slate-300 font-semibold">
                    <input
                      type="checkbox"
                      checked={testMode}
                      onChange={(e) => setTestMode(e.target.checked)}
                    />
                    Sandbox Test Mode Active
                  </label>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                  >
                    Save Payment Gateway Settings
                  </button>
                </form>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                    Verified Payments ({allPayments.length})
                  </h3>
                  {allPayments.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      No verified subscription payments yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-800 text-xs max-h-96 overflow-y-auto">
                      {allPayments.map((p) => (
                        <div key={p.id} className="py-3 flex items-center justify-between">
                          <div>
                            <p className="font-bold text-white">{p.planName}</p>
                            <p className="text-slate-400">
                              {p.userEmail} • {p.transactionRef}
                            </p>
                          </div>
                          <span className="font-black text-emerald-400 tabular-nums">₹{p.amountINR}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 12. SUBSCRIPTION MANAGEMENT */}
            {section === 'subscriptions' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
                <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                  Subscription Plans & Dynamic Pricing
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {plans.map((plan) => {
                    const isEditing = editingPlanId === plan.id;
                    return (
                      <div key={plan.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-bold text-white text-sm">{plan.name}</h4>
                            <span className="text-purple-400">{plan.durationLabel}</span>
                          </div>
                          <button
                            onClick={() => {
                              store.updatePlan(plan.id, { enabled: !plan.enabled });
                              showToast(`${plan.name} ${!plan.enabled ? 'enabled' : 'disabled'}.`);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-bold ${
                              plan.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {plan.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>

                        {isEditing ? (
                          <div className="space-y-2.5">
                            <input
                              type="number"
                              value={editPrice}
                              onChange={(e) => setEditPrice(parseFloat(e.target.value) || 0)}
                              placeholder="Price INR"
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white tabular-nums"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                value={editCredits}
                                onChange={(e) => setEditCredits(parseInt(e.target.value, 10) || 0)}
                                placeholder="Credits/mo"
                                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white tabular-nums"
                              />
                              <input
                                type="number"
                                value={editStorage}
                                onChange={(e) => setEditStorage(parseFloat(e.target.value) || 0)}
                                placeholder="Storage GB"
                                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white tabular-nums"
                              />
                            </div>
                            <select
                              value={editBadge}
                              onChange={(e) => setEditBadge(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                            >
                              <option value="">No Badge</option>
                              <option value="POPULAR CHOICE">POPULAR CHOICE</option>
                              <option value="BEST VALUE">BEST VALUE</option>
                            </select>
                            <div className="flex gap-2">
                              <button
                                onClick={() => {
                                  store.updatePlan(plan.id, {
                                    priceINR: editPrice,
                                    monthlyEquivalentINR:
                                      editPrice > 0 ? editPrice / (plan.durationMonths || 1) : 0,
                                    aiCreditsPerMonth: editCredits,
                                    storageGB: editStorage,
                                    badge: (editBadge as any) || undefined,
                                  });
                                  setEditingPlanId(null);
                                  showToast('Plan updated.');
                                }}
                                className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                              >
                                Save
                              </button>
                              <button
                                onClick={() => setEditingPlanId(null)}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5 tabular-nums">
                            <div className="flex justify-between">
                              <span className="text-slate-400">Price:</span>
                              <span className="font-black text-white">₹{plan.priceINR}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">AI Credits/mo:</span>
                              <span className="font-bold text-amber-400">{plan.aiCreditsPerMonth}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Storage:</span>
                              <span className="font-bold text-blue-400">{plan.storageGB} GB</span>
                            </div>
                            <button
                              onClick={() => {
                                setEditingPlanId(plan.id);
                                setEditPrice(plan.priceINR);
                                setEditCredits(plan.aiCreditsPerMonth);
                                setEditStorage(plan.storageGB);
                                setEditBadge(plan.badge || '');
                              }}
                              className="w-full mt-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center gap-1"
                            >
                              <Edit className="w-3.5 h-3.5" />
                              Edit Plan
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 13. AI API CONFIGURATION */}
            {section === 'ai-providers' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                        AI API Provider Status & Diagnostics
                      </h2>
                      <p className="text-xs text-slate-400 mt-1">
                        Server-side API keys are managed securely via environment Secrets (
                        <code className="font-mono text-purple-300">GEMINI_API_KEY</code> and{' '}
                        <code className="font-mono text-purple-300">ELEVENLABS_API_KEY</code>) and never exposed in browser code.
                      </p>
                    </div>
                    <button
                      onClick={() => handleTestProviders()}
                      disabled={testingProviders}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingProviders ? 'animate-spin' : ''}`} />
                      {testingProviders ? 'Testing...' : 'Test All AI Providers'}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-800 text-xs">
                    {providers.map((p) => (
                      <div
                        key={p.providerId}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-white text-sm">{p.displayName}</p>
                          <p className="text-slate-400 font-mono text-[11px]">
                            Model: {p.modelName} • {p.endpointNote}
                          </p>
                          {p.lastError && (
                            <p className="text-amber-300 text-[11px] mt-1">{p.lastError}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-lg border ${
                              p.status === 'connected'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : p.status === 'configuration_required'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            {p.status.replace('_', ' ')}
                          </span>
                          <button
                            onClick={() => handleTestProviders(p.providerId)}
                            className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                          >
                            Test
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Telemetry, Voice Clones & Error Logs */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white font-['Space_Grotesk'] flex items-center gap-1.5">
                        <Activity className="w-4 h-4 text-purple-400" />
                        Provider Cost & API Usage Logs ({serverUsageLogs.length})
                      </h3>
                      <span className="font-mono text-emerald-300 font-bold tabular-nums">
                        Est. ${serverUsageLogs.reduce((a, b) => a + (b.estimatedCostUSD || 0), 0).toFixed(4)}
                      </span>
                    </div>
                    {serverUsageLogs.length === 0 ? (
                      <p className="text-slate-500 py-6 text-center">No server API calls logged in this session yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto">
                        {serverUsageLogs.slice(0, 20).map((log) => (
                          <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate">{log.endpoint}</p>
                              <p className="text-slate-400 tabular-nums">
                                {log.providerId} • {log.unitsUsed} {log.unitType} • {log.vizoraCreditsCharged} cr
                              </p>
                            </div>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded shrink-0 ${
                                log.status === 'success'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {log.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                    <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                      Voice Clones ({serverVoiceClones.length}) & Error Logs ({serverErrorLogs.length})
                    </h3>
                    {serverErrorLogs.length > 0 && (
                      <div className="space-y-2 max-h-36 overflow-y-auto">
                        {serverErrorLogs.slice(0, 8).map((errLog) => (
                          <div key={errLog.id} className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-900 text-rose-200">
                            <p className="font-bold">{errLog.endpoint} ({errLog.providerId})</p>
                            <p className="text-[11px] text-rose-300">{errLog.errorMessage || 'Upstream provider error'}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {serverVoiceClones.length === 0 ? (
                      <p className="text-slate-500 py-4 text-center">No consent-verified custom voice clones created yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-800 max-h-40 overflow-y-auto">
                        {serverVoiceClones.map((vc) => (
                          <div key={vc.voiceId} className="py-2 flex items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-white">{vc.name}</p>
                              <p className="text-slate-400">{vc.language.toUpperCase()} • {vc.userId}</p>
                            </div>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                              {vc.consentConfirmed ? 'Verified' : 'Pending'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 14. SUPABASE CONFIGURATION CENTER */}
            {section === 'supabase' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-white font-['Space_Grotesk'] flex items-center gap-2">
                        <Database className="w-5 h-5 text-emerald-400" />
                        Supabase Connection Center
                      </h2>
                      <p className="text-xs text-slate-400 mt-1">
                        Enter your public Supabase Project URL and Anon/Publishable Key to activate cloud Auth, PostgreSQL persistence, and Media Storage.
                      </p>
                    </div>
                    <button
                      onClick={handleTestSupabase}
                      disabled={supaTesting}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${supaTesting ? 'animate-spin' : ''}`} />
                      {supaTesting ? 'Testing Connection...' : 'Test Connection'}
                    </button>
                  </div>

                  <form onSubmit={handleSaveSupabase} className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Supabase Project URL
                        </label>
                        <input
                          type="url"
                          required
                          value={supaUrl}
                          onChange={(e) => setSupaUrl(e.target.value)}
                          placeholder="https://your-project-ref.supabase.co"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">
                          Storage Bucket Name
                        </label>
                        <input
                          type="text"
                          value={supaBucket}
                          onChange={(e) => setSupaBucket(e.target.value)}
                          placeholder="vizora-media"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Supabase Anon / Publishable Key
                      </label>
                      <input
                        type="text"
                        required
                        value={supaAnonKey}
                        onChange={(e) => setSupaAnonKey(e.target.value)}
                        placeholder="eyJhbGciOi..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                      >
                        Save Supabase Config
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          clearSupabaseConfig();
                          setSupaUrl('');
                          setSupaAnonKey('');
                          setSupaTestResult(null);
                          showToast('Cleared browser Supabase configuration.');
                        }}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                      >
                        Clear Config
                      </button>
                    </div>
                  </form>

                  {supaTestResult && (
                    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-2.5 rounded-lg border border-slate-800">
                          <span className="text-slate-400 block">Supabase Auth</span>
                          <strong
                            className={
                              supaTestResult.authStatus === 'connected'
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }
                          >
                            {supaTestResult.authStatus.toUpperCase()}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-800">
                          <span className="text-slate-400 block">PostgreSQL Tables</span>
                          <strong
                            className={
                              supaTestResult.databaseStatus === 'connected'
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }
                          >
                            {supaTestResult.databaseStatus.replace('_', ' ').toUpperCase()}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-800">
                          <span className="text-slate-400 block">Media Storage Bucket</span>
                          <strong
                            className={
                              supaTestResult.storageStatus === 'connected'
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }
                          >
                            {supaTestResult.storageStatus.replace('_', ' ').toUpperCase()}
                          </strong>
                        </div>
                      </div>
                      <p className="text-slate-300">{supaTestResult.message}</p>
                    </div>
                  )}
                </div>

                {/* Schema guide */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                        PostgreSQL Schema & RLS Setup
                      </h3>
                      <p className="text-xs text-slate-400">
                        Run <code className="font-mono text-emerald-400">/supabase/migrations/001_vizora_schema.sql</code> in Supabase SQL Editor.
                      </p>
                    </div>
                    <button
                      onClick={copySqlSchema}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Schema Notes
                    </button>
                  </div>
                  <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-300 overflow-x-auto">
                    {SUPABASE_SQL_SCHEMA}
                  </pre>
                </div>
              </div>
            )}

            {/* 15. WEBSITE SETTINGS */}
            {section === 'website' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveSystemSettings({
                      businessName: businessName.trim(),
                      supportPhone: supportPhone.trim(),
                      announcementBanner: announcementBanner.trim(),
                    });
                  }}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs"
                >
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Website & Helpline Settings
                  </h2>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Platform Brand Name</label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Official Support Helpline</label>
                    <input
                      type="text"
                      value={supportPhone}
                      onChange={(e) => setSupportPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Top Dashboard Announcement Banner</label>
                    <textarea
                      rows={2}
                      value={announcementBanner}
                      onChange={(e) => setAnnouncementBanner(e.target.value)}
                      className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold"
                  >
                    Save Website Settings
                  </button>
                </form>

                <form
                  onSubmit={handleBroadcastNotification}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs"
                >
                  <h3 className="text-sm font-bold text-white font-['Space_Grotesk'] flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-amber-400" />
                    Broadcast Customer Notification
                  </h3>
                  <input
                    type="text"
                    required
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    placeholder="Notification headline..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                  <textarea
                    rows={3}
                    required
                    value={broadcastMsg}
                    onChange={(e) => setBroadcastMsg(e.target.value)}
                    placeholder="Message visible inside customer Overview..."
                    className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Publish Notification
                  </button>
                </form>
              </div>
            )}

            {/* 16. SUPPORT TICKETS */}
            {section === 'tickets' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                  Customer Support Tickets ({mergedTickets.length})
                </h2>
                {mergedTickets.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No customer support tickets submitted yet.
                  </p>
                ) : (
                  <div className="space-y-4 text-xs">
                    {mergedTickets.map((t) => (
                      <div key={t.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-white text-sm">
                              #{t.id} • {t.subject}
                            </span>
                            <p className="text-slate-400">
                              {t.customerName} ({t.customerEmail}) • {new Date(t.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                            {t.status}
                          </span>
                        </div>
                        <p className="text-slate-200">{t.message}</p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={ticketReplies[t.id] ?? t.adminReply ?? ''}
                            onChange={(e) =>
                              setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                            }
                            placeholder="Write official reply to customer..."
                            className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                          />
                          <button
                            onClick={() => handleUpdateTicket(t, 'in_progress')}
                            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold"
                          >
                            Mark In Progress
                          </button>
                          <button
                            onClick={() => handleUpdateTicket(t, 'resolved')}
                            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                          >
                            Reply & Resolve
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 17. ANALYTICS */}
            {section === 'analytics' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-slate-400 uppercase font-bold block">Credits Consumed</span>
                    <p className="text-2xl font-black text-amber-400 tabular-nums mt-1">
                      {totalConsumedCredits}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-slate-400 uppercase font-bold block">Credits Auto-Refunded</span>
                    <p className="text-2xl font-black text-emerald-400 tabular-nums mt-1">
                      {totalRefundedCredits}
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-slate-400 uppercase font-bold block">Pro Conversion</span>
                    <p className="text-2xl font-black text-purple-400 tabular-nums mt-1">
                      {mergedUsers.length > 0
                        ? Math.round((premiumUsers / mergedUsers.length) * 100)
                        : 0}
                      %
                    </p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <span className="text-slate-400 uppercase font-bold block">Storage Used</span>
                    <p className="text-2xl font-black text-blue-400 tabular-nums mt-1">
                      {Math.round(mergedUsers.reduce((a, u) => a + (u.storageUsedMB || 0), 0))} MB
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-bold text-white font-['Space_Grotesk']">
                    Generations by Studio Category
                  </h3>
                  {(['image', 'video', 'audio', 'content'] as const).map((cat) => {
                    const count = mergedHistory.filter((h) => h.projectType === cat).length;
                    const pct = mergedHistory.length > 0 ? Math.round((count / mergedHistory.length) * 100) : 0;
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="flex justify-between capitalize font-semibold">
                          <span>{cat} Studio</span>
                          <span className="tabular-nums">{count} ({pct}%)</span>
                        </div>
                        <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-purple-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
