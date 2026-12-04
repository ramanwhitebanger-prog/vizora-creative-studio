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
  Terminal,
  Play,
  ExternalLink,
  Package,
  Mail,
} from 'lucide-react';
import {
  AIProviderConfig,
  AIToolSetting,
  CreditTransaction,
  DesignTemplate,
  DesignTemplateCategory,
  EnquiryRecord,
  EnquiryStatus,
  GenerationHistoryItem,
  MediaFileRecord,
  OrderRecord,
  OrderStatus,
  PaymentTransaction,
  PlanId,
  Project,
  ProviderUsageLog,
  SupabaseConnectionTestResult,
  SupportTicket,
  User,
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
  getSupabaseClient,
  getSupabaseConfig,
  saveSupabaseConfig,
  testSupabaseConnection,
} from '../../lib/supabaseClient';
import {
  deleteEnquiryInSupabase,
  deleteMediaFileFromSupabase,
  deleteOrderInSupabase,
  deleteProjectFromSupabase,
  fetchAdminDashboardFromSupabase,
  updateEnquiryInSupabase,
  updateOrderInSupabase,
} from '../../lib/supabaseData';
import { safeFetchJson } from '../../lib/http';
import { AdminLoginPage } from './AdminLoginPage';

type AdminSection =
  | 'overview'
  | 'customers'
  | 'orders'
  | 'enquiries'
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
  | 'sql-editor'
  | 'website'
  | 'tickets'
  | 'analytics';

interface AdminPanelProps {
  onNavigate?: (tab: string) => void;
  onRequireLogin?: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onNavigate, onRequireLogin }) => {
  const { storeTick, plans, adminSettings, aiTools, store } = useVizoraStore();

  // Auth state (verified in-memory Bearer token synced with App route guard)
  const [adminToken, setLocalToken] = useState<string | null>(() => getAdminAuthToken());

  // Navigation & UI
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Server-synced overview datasets
  const [serverUsers, setServerUsers] = useState<User[]>([]);
  const [serverOrders, setServerOrders] = useState<OrderRecord[]>([]);
  const [serverEnquiries, setServerEnquiries] = useState<EnquiryRecord[]>([]);
  const [serverPayments, setServerPayments] = useState<PaymentTransaction[]>([]);
  const [serverProjects, setServerProjects] = useState<Project[]>([]);
  const [serverMediaFiles, setServerMediaFiles] = useState<MediaFileRecord[]>([]);
  const [serverHistory, setServerHistory] = useState<GenerationHistoryItem[]>([]);
  const [serverTxns, setServerTxns] = useState<CreditTransaction[]>([]);
  const [serverTickets, setServerTickets] = useState<SupportTicket[]>([]);
  const [serverUsageLogs, setServerUsageLogs] = useState<ProviderUsageLog[]>([]);
  const [serverErrorLogs, setServerErrorLogs] = useState<ProviderUsageLog[]>([]);
  const [providers, setProviders] = useState<AIProviderConfig[]>(INITIAL_AI_PROVIDERS);
  const [editableTools, setEditableTools] = useState<AIToolSetting[]>(aiTools);
  const [testingProviders, setTestingProviders] = useState(false);

  // Orders & Enquiries filters/notes
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [enquirySearch, setEnquirySearch] = useState('');
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState<string>('all');
  const [enquiryNotesDraft, setEnquiryNotesDraft] = useState<Record<string, string>>({});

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

  // SQL Editor & Admin SQL Toolkit
  const [sqlScripts, setSqlScripts] = useState<{
    schema001: string;
    schema002: string;
    admin003: string;
    schema004?: string;
    schema005?: string;
    schema006?: string;
  } | null>(null);
  const [sqlEditorTab, setSqlEditorTab] = useState<
    'admin_promote' | 'admin_credits' | 'admin_audit' | 'schema001' | 'schema002' | 'admin003' | 'schema004' | 'schema005' | 'schema006'
  >('admin_promote');
  const [sqlTargetEmail, setSqlTargetEmail] = useState('ramanwhitebanger@gmail.com');
  const [sqlTargetRole, setSqlTargetRole] = useState<'super_admin' | 'admin' | 'customer'>('super_admin');
  const [sqlCreditDelta, setSqlCreditDelta] = useState(100);
  const [sqlEditorText, setSqlEditorText] = useState(() => `-- Promote an existing registered Supabase user to super_admin
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'super_admin'
FROM public.profiles
WHERE lower(email) = lower('ramanwhitebanger@gmail.com')
ON CONFLICT (user_id) DO UPDATE
SET role = EXCLUDED.role,
    updated_at = NOW();

-- Verify assigned role
SELECT p.id, p.name, p.email, ur.role, ur.updated_at
FROM public.profiles p
JOIN public.user_roles ur ON ur.user_id = p.id
WHERE lower(p.email) = lower('ramanwhitebanger@gmail.com');`);
  const [sqlPreviewRows, setSqlPreviewRows] = useState<Array<Record<string, unknown>> | null>(null);
  const [sqlPreviewNote, setSqlPreviewNote] = useState<string | null>(null);

  // Ticket replies
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    setEditableTools(aiTools);
  }, [aiTools]);

  // Keep local adminToken synced if cleared by App / Supabase sign-out
  useEffect(() => {
    const syncToken = () => {
      setLocalToken(getAdminAuthToken());
    };
    window.addEventListener('vizora_store_update', syncToken);
    return () => window.removeEventListener('vizora_store_update', syncToken);
  }, []);

  const fetchAdminOverview = useCallback(async (token: string) => {
    const { ok, status, data } = await safeFetchJson('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (status === 401 || status === 403) {
      setAdminAuthToken(null);
      setLocalToken(null);
      onRequireLogin?.();
      return;
    }
    if (ok && data?.success) {
      if (Array.isArray(data.users)) setServerUsers(data.users);
      if (Array.isArray(data.orders)) setServerOrders(data.orders);
      if (Array.isArray(data.enquiries)) setServerEnquiries(data.enquiries);
      if (Array.isArray(data.payments)) setServerPayments(data.payments);
      if (Array.isArray(data.projects)) setServerProjects(data.projects);
      if (Array.isArray(data.mediaFiles)) setServerMediaFiles(data.mediaFiles);
      if (Array.isArray(data.generationHistory)) setServerHistory(data.generationHistory);
      if (Array.isArray(data.creditTransactions)) setServerTxns(data.creditTransactions);
      if (Array.isArray(data.supportTickets)) setServerTickets(data.supportTickets);
      if (Array.isArray(data.aiProviders)) setProviders(data.aiProviders);
      if (Array.isArray(data.providerUsageLogs)) setServerUsageLogs(data.providerUsageLogs);
      if (Array.isArray(data.errorLogs)) setServerErrorLogs(data.errorLogs);
      if (Array.isArray(data.aiTools)) {
        setEditableTools(data.aiTools);
        store.saveAITools(data.aiTools);
      }

      if (data.source !== 'supabase') {
        const supaDirect = await fetchAdminDashboardFromSupabase();
        if (supaDirect) {
          if (supaDirect.users.length > 0) setServerUsers(supaDirect.users);
          setServerOrders(supaDirect.orders);
          setServerEnquiries(supaDirect.enquiries);
          setServerPayments(supaDirect.payments);
          setServerProjects(supaDirect.projects);
          setServerMediaFiles(supaDirect.mediaFiles);
          if (supaDirect.history.length > 0) setServerHistory(supaDirect.history);
          if (supaDirect.tickets.length > 0) setServerTickets(supaDirect.tickets);
        }
      }
    }
    const sqlRes = await safeFetchJson('/api/admin/sql-scripts', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (sqlRes.ok && sqlRes.data?.scripts) {
      setSqlScripts(sqlRes.data.scripts);
    }
  }, [onRequireLogin, store]);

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
  }, [serverUsers, store, storeTick]);

  const allProjects = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of store.getProjects(undefined, true)) map.set(p.id, p);
    for (const p of serverProjects) map.set(p.id, p);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [serverProjects, store, storeTick]);

  const allPayments = useMemo(() => {
    const map = new Map<string, PaymentTransaction>();
    for (const p of store.getAllPayments()) map.set(p.id, p);
    for (const p of serverPayments) map.set(p.id, p);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [serverPayments, store, storeTick]);

  const mergedOrders = useMemo(() => {
    const map = new Map<string, OrderRecord>();
    for (const o of store.getOrders(true)) map.set(o.id, o);
    for (const o of serverOrders) map.set(o.id, o);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverOrders, store, storeTick]);

  const mergedEnquiries = useMemo(() => {
    const map = new Map<string, EnquiryRecord>();
    for (const e of store.getEnquiries(true)) map.set(e.id, e);
    for (const e of serverEnquiries) map.set(e.id, e);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverEnquiries, store, storeTick]);

  const mergedMediaFiles = useMemo(() => {
    const map = new Map<string, MediaFileRecord>();
    for (const m of store.getMediaFiles(true)) map.set(m.id, m);
    for (const m of serverMediaFiles) map.set(m.id, m);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverMediaFiles, store, storeTick]);

  const mergedHistory = useMemo(() => {
    const map = new Map<string, GenerationHistoryItem>();
    for (const h of store.getGenerationHistory(true)) map.set(h.id, h);
    for (const h of serverHistory) map.set(h.id, h);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverHistory, store, storeTick]);

  const mergedTxns = useMemo(() => {
    const map = new Map<string, CreditTransaction>();
    for (const t of store.getCreditTransactions(true)) map.set(t.id, t);
    for (const t of serverTxns) map.set(t.id, t);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [serverTxns, store, storeTick]);

  const mergedTickets = useMemo(() => {
    const map = new Map<string, SupportTicket>();
    for (const t of store.getSupportTickets(true)) map.set(t.id, t);
    for (const t of serverTickets) map.set(t.id, t);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [serverTickets, store, storeTick]);

  useEffect(() => {
    if (!quickCreditUserId && mergedUsers.length > 0) {
      setQuickCreditUserId(mergedUsers[0].id);
    }
  }, [mergedUsers, quickCreditUserId]);

  const handleAdminLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    const supa = getSupabaseClient();
    if (supa) {
      await supa.auth.signOut().catch(() => {});
    }
    setAdminAuthToken(null);
    setLocalToken(null);
    if (onRequireLogin) {
      onRequireLogin();
    } else {
      onNavigate?.('admin-login');
    }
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

  // Order / Enquiry / Project / Media management handlers
  const handleUpdateOrderStatus = async (order: OrderRecord, status: OrderStatus) => {
    store.updateOrderStatus(order.id, status);
    await updateOrderInSupabase(order.id, status).catch(() => {});
    if (adminToken) {
      const { ok, data, error } = await safeFetchJson(`/api/admin/orders/${order.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status }),
      });
      if (!ok && data?.error) {
        showToast(data.error || error || 'Order update warning.', 'error');
      } else {
        await fetchAdminOverview(adminToken);
      }
    }
    showToast(`Order ${order.orderNumber} updated to ${status}.`);
  };

  const handleDeleteOrder = async (order: OrderRecord) => {
    store.deleteOrder(order.id);
    await deleteOrderInSupabase(order.id).catch(() => {});
    if (adminToken) {
      await fetch(`/api/admin/orders/${order.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
      await fetchAdminOverview(adminToken);
    }
    showToast(`Order ${order.orderNumber} deleted.`);
  };

  const handleUpdateEnquiry = async (enq: EnquiryRecord, status: EnquiryStatus) => {
    const notes = enquiryNotesDraft[enq.id] ?? enq.adminNotes ?? '';
    store.updateEnquiryStatus(enq.id, status, notes);
    await updateEnquiryInSupabase(enq.id, status, notes).catch(() => {});
    if (adminToken) {
      await fetch(`/api/admin/enquiries/${enq.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status, adminNotes: notes }),
      }).catch(() => {});
      await fetchAdminOverview(adminToken);
    }
    showToast(`Enquiry ${enq.enquiryCode} marked ${status.replace('_', ' ')}.`);
  };

  const handleDeleteEnquiry = async (enq: EnquiryRecord) => {
    store.deleteEnquiry(enq.id);
    await deleteEnquiryInSupabase(enq.id).catch(() => {});
    if (adminToken) {
      await fetch(`/api/admin/enquiries/${enq.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
      await fetchAdminOverview(adminToken);
    }
    showToast(`Enquiry ${enq.enquiryCode} deleted.`);
  };

  const handleAdminDeleteProject = async (project: Project) => {
    store.deleteProject(project.id);
    await deleteProjectFromSupabase(project.id).catch(() => {});
    if (adminToken) {
      await fetch(`/api/admin/projects/${project.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
      await fetchAdminOverview(adminToken);
    }
    showToast(`Project "${project.title}" deleted.`);
  };

  const handleAdminDeleteMedia = async (mf: MediaFileRecord) => {
    store.deleteMediaFile(mf.id, mf.storagePath, mf.storageBucket);
    await deleteMediaFileFromSupabase(mf.id, mf.storagePath, mf.storageBucket).catch(() => {});
    if (adminToken) {
      await fetch(`/api/admin/media/${mf.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
      await fetchAdminOverview(adminToken);
    }
    showToast(`Media file "${mf.fileName}" deleted.`);
  };

  // ==================== ADMIN AUTH GATE ====================
  if (!adminToken) {
    return (
      <AdminLoginPage
        onLoginSuccess={() => {
          setLocalToken(getAdminAuthToken());
          window.history.replaceState({}, '', '/admin/dashboard');
        }}
        onBackHome={() => onNavigate?.('home')}
      />
    );
  }

  // ==================== SIDEBAR DEFINITIONS ====================
  const sidebarItems: Array<{
    id: AdminSection | 'logout';
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: string | number;
  }> = [
    { id: 'overview', label: 'Dashboard Overview', icon: ShieldAlert },
    { id: 'customers', label: 'Manage Customers', icon: Users, badge: mergedUsers.length },
    { id: 'orders', label: 'Manage Orders', icon: Package, badge: mergedOrders.length },
    { id: 'enquiries', label: 'Customer Enquiries', icon: Mail, badge: mergedEnquiries.length },
    { id: 'ai-tools', label: 'Manage AI Tools', icon: Wand2, badge: editableTools.length },
    { id: 'video-tools', label: 'Manage Video Tools', icon: Video },
    { id: 'image-tools', label: 'Manage Image Tools', icon: ImageIcon },
    { id: 'audio-tools', label: 'Manage Audio Tools', icon: Mic },
    { id: 'content-tools', label: 'Manage Content Tools', icon: FileText },
    { id: 'design-templates', label: 'Design Templates', icon: LayoutTemplate, badge: designTemplates.length },
    { id: 'studios', label: 'Studio Modules', icon: ToggleRight },
    { id: 'projects', label: 'Projects & Media', icon: FolderOpen, badge: allProjects.length },
    { id: 'history', label: 'Generation History', icon: History, badge: mergedHistory.length },
    { id: 'credits', label: 'Credit Management', icon: Coins },
    { id: 'payments', label: 'Payment Management', icon: CreditCard },
    { id: 'subscriptions', label: 'Subscription Management', icon: Tag },
    { id: 'ai-providers', label: 'AI API Configuration', icon: Cpu },
    { id: 'supabase', label: 'Supabase Configuration', icon: Database },
    { id: 'sql-editor', label: 'SQL Editor & Admin SQL', icon: Terminal },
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
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  <button
                    type="button"
                    onClick={() => setSection('customers')}
                    className="text-left bg-slate-900 hover:border-purple-500/60 border border-slate-800 rounded-2xl p-5 transition-colors"
                  >
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Total Registered Users
                    </span>
                    <p className="text-2xl font-black text-white tabular-nums mt-1">
                      {mergedUsers.length}
                    </p>
                    <p className="text-xs text-purple-400 mt-1 tabular-nums">
                      {mergedUsers.length - premiumUsers} Free • {premiumUsers} Pro
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSection('orders')}
                    className="text-left bg-slate-900 hover:border-purple-500/60 border border-slate-800 rounded-2xl p-5 transition-colors"
                  >
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Total Orders
                    </span>
                    <p className="text-2xl font-black text-blue-400 tabular-nums mt-1">
                      {mergedOrders.length}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      {mergedOrders.filter((o) => o.status === 'completed').length} completed •{' '}
                      {mergedOrders.filter((o) => o.status === 'pending' || o.status === 'processing').length} active
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSection('enquiries')}
                    className="text-left bg-slate-900 hover:border-purple-500/60 border border-slate-800 rounded-2xl p-5 transition-colors"
                  >
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Total Enquiries
                    </span>
                    <p className="text-2xl font-black text-amber-400 tabular-nums mt-1">
                      {mergedEnquiries.length}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      {mergedEnquiries.filter((e) => e.status === 'new').length} new •{' '}
                      {mergedEnquiries.filter((e) => e.status === 'replied' || e.status === 'resolved').length} handled
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSection('payments')}
                    className="text-left bg-slate-900 hover:border-purple-500/60 border border-slate-800 rounded-2xl p-5 transition-colors"
                  >
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Verified Revenue
                    </span>
                    <p className="text-2xl font-black text-emerald-400 tabular-nums mt-1">
                      ₹{totalRevenueINR}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      {allPayments.length} verified payments
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSection('projects')}
                    className="text-left bg-slate-900 hover:border-purple-500/60 border border-slate-800 rounded-2xl p-5 transition-colors"
                  >
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Projects & AI Generations
                    </span>
                    <p className="text-2xl font-black text-white tabular-nums mt-1">
                      {allProjects.length} Projects
                    </p>
                    <p className="text-xs text-amber-400 mt-1 tabular-nums">
                      {mergedHistory.length} AI runs • {failedGenerations} refunded
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSection('tickets')}
                    className="text-left bg-slate-900 hover:border-purple-500/60 border border-slate-800 rounded-2xl p-5 transition-colors"
                  >
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Support Queue
                    </span>
                    <p className="text-2xl font-black text-white tabular-nums mt-1">
                      {mergedTickets.filter((t) => t.status === 'open').length} Open
                    </p>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      {mergedTickets.length} total tickets
                    </p>
                  </button>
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
                      <span className="text-slate-400">Provider Error Logs</span>
                      <span className="font-black text-purple-300 tabular-nums">{serverErrorLogs.length}</span>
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
                          Confirm Credit Update
                        </button>
                        <button
                          onClick={() => setAdjustModalUser(null)}
                          className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2B. MANAGE ORDERS */}
            {section === 'orders' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                      Manage Customer Orders ({mergedOrders.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Review subscription upgrades, credit purchases, and update live order statuses.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order # or email..."
                      className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => setOrderStatusFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="processing">Processing</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="refunded">Refunded</option>
                    </select>
                  </div>
                </div>

                {mergedOrders.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No customer orders recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-800 text-xs">
                    {mergedOrders
                      .filter((o) => (orderStatusFilter === 'all' ? true : o.status === orderStatusFilter))
                      .filter(
                        (o) =>
                          !orderSearch.trim() ||
                          o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) ||
                          o.customerEmail.toLowerCase().includes(orderSearch.toLowerCase()) ||
                          o.serviceName.toLowerCase().includes(orderSearch.toLowerCase())
                      )
                      .map((ord) => (
                        <div
                          key={ord.id}
                          className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-purple-300 bg-purple-950/60 px-2 py-0.5 rounded border border-purple-800">
                                {ord.orderNumber}
                              </span>
                              <span className="font-bold text-white">{ord.serviceName}</span>
                              <span className="text-emerald-400 font-black tabular-nums">₹{ord.amountINR}</span>
                            </div>
                            <p className="text-slate-400">
                              {ord.customerName} ({ord.customerEmail}) • {ord.paymentMethod.toUpperCase()} •{' '}
                              {new Date(ord.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={ord.status}
                              onChange={(e) => void handleUpdateOrderStatus(ord, e.target.value as OrderStatus)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-semibold"
                            >
                              <option value="pending">pending</option>
                              <option value="processing">processing</option>
                              <option value="completed">completed</option>
                              <option value="cancelled">cancelled</option>
                              <option value="refunded">refunded</option>
                            </select>
                            <button
                              onClick={() => void handleDeleteOrder(ord)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-rose-400"
                              title="Delete order"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* 2C. CUSTOMER ENQUIRIES */}
            {section === 'enquiries' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                      Contact & Service Enquiries ({mergedEnquiries.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Review website contact form enquiries, reply notes, and manage lead status.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="text"
                      value={enquirySearch}
                      onChange={(e) => setEnquirySearch(e.target.value)}
                      placeholder="Search code, name, email..."
                      className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                    <select
                      value={enquiryStatusFilter}
                      onChange={(e) => setEnquiryStatusFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="new">New</option>
                      <option value="in_review">In Review</option>
                      <option value="replied">Replied</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                {mergedEnquiries.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No customer enquiries submitted yet.</p>
                ) : (
                  <div className="space-y-3 text-xs">
                    {mergedEnquiries
                      .filter((e) => (enquiryStatusFilter === 'all' ? true : e.status === enquiryStatusFilter))
                      .filter(
                        (e) =>
                          !enquirySearch.trim() ||
                          e.enquiryCode.toLowerCase().includes(enquirySearch.toLowerCase()) ||
                          e.name.toLowerCase().includes(enquirySearch.toLowerCase()) ||
                          e.email.toLowerCase().includes(enquirySearch.toLowerCase())
                      )
                      .map((enq) => (
                        <div key={enq.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-blue-300">{enq.enquiryCode}</span>
                              <span className="font-bold text-white text-sm">{enq.name}</span>
                              <span className="text-slate-400">
                                ({enq.email}{enq.phone ? ` • ${enq.phone}` : ''})
                              </span>
                            </div>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                              {enq.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-slate-300 font-semibold">
                            {enq.service} — {enq.subject}
                          </p>
                          <p className="text-slate-300">{enq.message}</p>
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={enquiryNotesDraft[enq.id] ?? enq.adminNotes ?? ''}
                              onChange={(e) =>
                                setEnquiryNotesDraft((prev) => ({ ...prev, [enq.id]: e.target.value }))
                              }
                              placeholder="Admin notes / response summary..."
                              className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                            />
                            <select
                              value={enq.status}
                              onChange={(e) => void handleUpdateEnquiry(enq, e.target.value as EnquiryStatus)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                            >
                              <option value="new">new</option>
                              <option value="in_review">in_review</option>
                              <option value="replied">replied</option>
                              <option value="resolved">resolved</option>
                              <option value="closed">closed</option>
                            </select>
                            <button
                              onClick={() => void handleUpdateEnquiry(enq, 'replied')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                            >
                              Save Note
                            </button>
                            <button
                              onClick={() => void handleDeleteEnquiry(enq)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-rose-400"
                              title="Delete enquiry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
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
                      { key: 'voiceStudio', label: 'AI Voice & Music Studio', desc: 'Gemini Speech TTS, Multi-Speaker Dialogue, Lyria Music & Transcription' },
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

            {/* 8. CUSTOMER PROJECTS & CLOUD MEDIA FILES */}
            {section === 'projects' && (
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <h2 className="text-lg font-black text-white font-['Space_Grotesk']">
                    Customer Saved Projects ({allProjects.length})
                  </h2>
                  {allProjects.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">No customer projects found.</p>
                  ) : (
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
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-slate-400 tabular-nums">
                              {new Date(p.updatedAt).toLocaleDateString()}
                            </span>
                            <button
                              onClick={() => void handleAdminDeleteProject(p)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-rose-400"
                              title="Delete project"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <h3 className="text-sm font-black text-white font-['Space_Grotesk']">
                    Uploaded Customer Media Files ({mergedMediaFiles.length})
                  </h3>
                  {mergedMediaFiles.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">No cloud media files registered yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-800 text-xs">
                      {mergedMediaFiles.map((mf) => (
                        <div key={mf.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{mf.fileName}</p>
                            <p className="text-slate-400 tabular-nums">
                              {mf.fileType.toUpperCase()} • {(mf.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB • User {mf.userId}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={mf.publicUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                            >
                              Open
                            </a>
                            <button
                              onClick={() => void handleAdminDeleteMedia(mf)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-rose-400"
                              title="Delete media file"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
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
                            onClick={async () => {
                              const nextEnabled = !plan.enabled;
                              store.updatePlan(plan.id, { enabled: nextEnabled });
                              const token = getAdminAuthToken();
                              if (token) {
                                const { ok, data, error } = await safeFetchJson(`/api/admin/plans/${plan.id}`, {
                                  method: 'PUT',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    Authorization: `Bearer ${token}`,
                                  },
                                  body: JSON.stringify({ enabled: nextEnabled }),
                                });
                                if (ok && data?.plan) {
                                  store.updatePlan(plan.id, data.plan);
                                } else if (!ok) {
                                  store.updatePlan(plan.id, { enabled: plan.enabled });
                                  showToast(data?.error || error || 'Failed to persist plan toggle.', 'error');
                                  return;
                                }
                              }
                              showToast(`${plan.name} ${nextEnabled ? 'enabled' : 'disabled'}.`);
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
                                onClick={async () => {
                                  const updates = {
                                    priceINR: editPrice,
                                    monthlyEquivalentINR:
                                      editPrice > 0 ? editPrice / (plan.durationMonths || 1) : 0,
                                    aiCreditsPerMonth: editCredits,
                                    storageGB: editStorage,
                                    badge: (editBadge as any) || undefined,
                                  };
                                  const token = getAdminAuthToken();
                                  if (token) {
                                    const { ok, data, error } = await safeFetchJson(`/api/admin/plans/${plan.id}`, {
                                      method: 'PUT',
                                      headers: {
                                        'Content-Type': 'application/json',
                                        Authorization: `Bearer ${token}`,
                                      },
                                      body: JSON.stringify(updates),
                                    });
                                    if (!ok) {
                                      showToast(data?.error || error || 'Failed to save plan changes.', 'error');
                                      return;
                                    }
                                    store.updatePlan(plan.id, data?.plan || updates);
                                  } else {
                                    store.updatePlan(plan.id, updates);
                                  }
                                  setEditingPlanId(null);
                                  showToast('Plan updated & synced.');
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
                        <code className="font-mono text-purple-300">GEMINI_API_KEY</code>) and never exposed in browser code.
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

                {/* Telemetry & Error Logs */}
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
                      Provider Error Logs ({serverErrorLogs.length})
                    </h3>
                    {serverErrorLogs.length === 0 ? (
                      <p className="text-slate-500 py-6 text-center">No provider errors recorded. Failed calls auto-refund customer credits.</p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto">
                        {serverErrorLogs.slice(0, 12).map((errLog) => (
                          <div key={errLog.id} className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-900 text-rose-200">
                            <p className="font-bold">{errLog.endpoint} ({errLog.providerId})</p>
                            <p className="text-[11px] text-rose-300">{errLog.errorMessage || 'Upstream provider error'}</p>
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
                        Run <code className="font-mono text-emerald-400">001_vizora_schema.sql</code>,{' '}
                        <code className="font-mono text-emerald-400">002_creative_studios.sql</code>, and{' '}
                        <code className="font-mono text-emerald-400">003_admin_sql.sql</code> in Supabase SQL Editor.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setSection('sql-editor')}
                        className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        Open SQL Editor & Admin SQL
                      </button>
                      <button
                        onClick={copySqlSchema}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        Copy Summary
                      </button>
                    </div>
                  </div>
                  <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-300 overflow-x-auto">
                    {SUPABASE_SQL_SCHEMA}
                  </pre>
                </div>
              </div>
            )}

            {/* 14B. SQL EDITOR & ADMIN SQL TOOLKIT */}
            {section === 'sql-editor' && (() => {
              const cleanEmail = (sqlTargetEmail || 'ramanwhitebanger@gmail.com').replace(/'/g, "''").trim();
              const buildSqlPreset = (
                tab: typeof sqlEditorTab,
                emailVal = cleanEmail,
                roleVal = sqlTargetRole,
                deltaVal = sqlCreditDelta
              ) => {
                if (tab === 'admin_promote') {
                  return `-- Promote an existing registered Supabase user to ${roleVal}
INSERT INTO public.user_roles (user_id, role)
SELECT id, '${roleVal}'
FROM public.profiles
WHERE lower(email) = lower('${emailVal}')
ON CONFLICT (user_id) DO UPDATE
SET role = EXCLUDED.role,
    updated_at = NOW();

-- Verify assigned role
SELECT p.id, p.name, p.email, ur.role, ur.updated_at
FROM public.profiles p
JOIN public.user_roles ur ON ur.user_id = p.id
WHERE lower(p.email) = lower('${emailVal}');`;
                }
                if (tab === 'admin_credits') {
                  return `-- Grant or deduct AI Credits cleanly with audit ledger entry
DO $$
DECLARE
  v_uid UUID;
  v_bal INT;
BEGIN
  SELECT id INTO v_uid FROM public.profiles WHERE lower(email) = lower('${emailVal}') LIMIT 1;
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No user profile found for %', '${emailVal}';
  END IF;

  UPDATE public.credit_wallets
  SET balance = GREATEST(0, balance + ${deltaVal}),
      total_earned = CASE WHEN ${deltaVal} > 0 THEN total_earned + ${deltaVal} ELSE total_earned END,
      updated_at = NOW()
  WHERE user_id = v_uid
  RETURNING balance INTO v_bal;

  INSERT INTO public.credit_transactions (user_id, tool_name, amount, type, balance_after, description)
  VALUES (v_uid, 'Admin SQL Grant', ${deltaVal}, 'admin_adjustment', COALESCE(v_bal, 0), 'Direct Admin SQL wallet update');
END $$;

SELECT p.email, cw.balance, cw.total_earned, cw.total_spent
FROM public.profiles p
JOIN public.credit_wallets cw ON cw.user_id = p.id
WHERE lower(p.email) = lower('${emailVal}');`;
                }
                if (tab === 'admin_audit') {
                  return `-- Admin Audit: Customers, Roles & Credit Wallets
SELECT
  p.id,
  p.name,
  p.email,
  COALESCE(ur.role, 'customer') AS role,
  p.status,
  COALESCE(cw.balance, 0) AS ai_credits_balance,
  p.storage_used_mb,
  p.created_at
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
LEFT JOIN public.credit_wallets cw ON cw.user_id = p.id
ORDER BY p.created_at DESC;

-- Verified Revenue Summary
SELECT plan_id, plan_name, COUNT(*) AS orders, SUM(amount_inr) AS revenue_inr
FROM public.payments
WHERE status = 'verified'
GROUP BY plan_id, plan_name;`;
                }
                if (tab === 'schema001') {
                  return sqlScripts?.schema001 || '-- Loading 001_vizora_schema.sql from server...';
                }
                if (tab === 'schema002') {
                  return sqlScripts?.schema002 || '-- Loading 002_creative_studios.sql from server...';
                }
                if (tab === 'schema004') {
                  return sqlScripts?.schema004 || '-- Loading 004_orders_enquiries_media.sql from server...';
                }
                if (tab === 'schema005') {
                  return sqlScripts?.schema005 || '-- Loading 005_admin_auth_rbac.sql from server...';
                }
                if (tab === 'schema006') {
                  return sqlScripts?.schema006 || '-- Loading 006_credits_plans_rbac.sql from server...';
                }
                return sqlScripts?.admin003 || '-- Loading 003_admin_sql.sql from server...';
              };

              const selectSqlPreset = (tab: typeof sqlEditorTab) => {
                setSqlEditorTab(tab);
                setSqlEditorText(buildSqlPreset(tab));
                setSqlPreviewRows(null);
                setSqlPreviewNote(null);
              };

              const handleDownloadSql = () => {
                const filenameMap: Record<typeof sqlEditorTab, string> = {
                  admin_promote: 'vizora_promote_admin.sql',
                  admin_credits: 'vizora_admin_credits.sql',
                  admin_audit: 'vizora_admin_audit.sql',
                  schema001: '001_vizora_schema.sql',
                  schema002: '002_creative_studios.sql',
                  admin003: '003_admin_sql.sql',
                  schema004: '004_orders_enquiries_media.sql',
                  schema005: '005_admin_auth_rbac.sql',
                  schema006: '006_credits_plans_rbac.sql',
                };
                const blob = new Blob([sqlEditorText], { type: 'text/sql;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filenameMap[sqlEditorTab];
                a.click();
                URL.revokeObjectURL(url);
                showToast(`Downloaded ${filenameMap[sqlEditorTab]}`);
              };

              const handleRunSqlPreview = () => {
                const q = sqlEditorText.toLowerCase();
                if (q.includes('user_roles') || q.includes('insert into') || q.includes('create table') || q.includes('create or replace')) {
                  setSqlPreviewRows(null);
                  setSqlPreviewNote(
                    'DDL / Privilege SQL (CREATE TABLE, INSERT INTO user_roles, RPCs) must run with owner permissions in Supabase Dashboard > SQL Editor. Click "Copy SQL" or "Open Supabase SQL Editor" above.'
                  );
                  return;
                }
                if (q.includes('orders')) {
                  setSqlPreviewNote(`Live In-App Preview: ${mergedOrders.length} customer order rows`);
                  setSqlPreviewRows(
                    mergedOrders.slice(0, 25).map((o) => ({
                      order_number: o.orderNumber,
                      customer_email: o.customerEmail,
                      service_name: o.serviceName,
                      amount_inr: o.amountINR,
                      status: o.status,
                      created_at: o.createdAt,
                    }))
                  );
                  return;
                }
                if (q.includes('enquiries')) {
                  setSqlPreviewNote(`Live In-App Preview: ${mergedEnquiries.length} enquiry rows`);
                  setSqlPreviewRows(
                    mergedEnquiries.slice(0, 25).map((e) => ({
                      enquiry_code: e.enquiryCode,
                      name: e.name,
                      email: e.email,
                      phone: e.phone,
                      service: e.service,
                      status: e.status,
                    }))
                  );
                  return;
                }
                if (q.includes('media_files')) {
                  setSqlPreviewNote(`Live In-App Preview: ${mergedMediaFiles.length} cloud media files`);
                  setSqlPreviewRows(
                    mergedMediaFiles.slice(0, 25).map((m) => ({
                      file_name: m.fileName,
                      file_type: m.fileType,
                      storage_path: m.storagePath,
                      size_bytes: m.fileSizeBytes,
                      created_at: m.createdAt,
                    }))
                  );
                  return;
                }
                if (q.includes('payments')) {
                  setSqlPreviewNote(`Live In-App Preview: ${allPayments.length} verified payment rows`);
                  setSqlPreviewRows(
                    allPayments.slice(0, 25).map((p) => ({
                      receipt_id: p.receiptId,
                      user_email: p.userEmail,
                      plan: p.planName,
                      amount_inr: p.amountINR,
                      method: p.paymentMethod,
                      status: p.status,
                      created_at: p.timestamp,
                    }))
                  );
                  return;
                }
                if (q.includes('provider_usage')) {
                  setSqlPreviewNote(`Live In-App Preview: ${serverUsageLogs.length} provider telemetry rows`);
                  setSqlPreviewRows(
                    serverUsageLogs.slice(0, 25).map((l) => ({
                      provider_id: l.providerId,
                      endpoint: l.endpoint,
                      units_used: l.unitsUsed,
                      credits: l.vizoraCreditsCharged,
                      est_usd: l.estimatedCostUSD,
                      status: l.status,
                    }))
                  );
                  return;
                }
                if (q.includes('support_tickets')) {
                  setSqlPreviewNote(`Live In-App Preview: ${mergedTickets.length} support tickets`);
                  setSqlPreviewRows(
                    mergedTickets.slice(0, 25).map((t) => ({
                      id: t.id,
                      customer: t.customerEmail,
                      subject: t.subject,
                      priority: t.priority,
                      status: t.status,
                    }))
                  );
                  return;
                }
                setSqlPreviewNote(`Live In-App Preview: ${mergedUsers.length} customer & wallet rows`);
                setSqlPreviewRows(
                  mergedUsers.slice(0, 25).map((u) => ({
                    id: u.id,
                    name: u.name,
                    email: u.email,
                    role: u.role,
                    plan: u.subscriptionPlanId,
                    ai_credits_balance: u.aiCreditsBalance,
                    status: u.status || 'active',
                  }))
                );
              };

              const projectRefMatch = supaUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
              const supabaseSqlDashboardUrl = projectRefMatch
                ? `https://supabase.com/dashboard/project/${projectRefMatch[1]}/sql/new`
                : 'https://supabase.com/dashboard/project/_/sql/new';

              return (
                <div className="space-y-6">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-black text-white font-['Space_Grotesk'] flex items-center gap-2">
                          <Terminal className="w-5 h-5 text-emerald-400" />
                          SQL Editor & Admin SQL Toolkit
                        </h2>
                        <p className="text-xs text-slate-400 mt-1">
                          Edit, copy, download, or inspect full Vizora PostgreSQL migrations and Admin SQL scripts (role elevation, credit RPCs, audit queries).
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <a
                          href={supabaseSqlDashboardUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open Supabase SQL Editor
                        </a>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(sqlEditorText);
                            showToast('SQL copied to clipboard.');
                          }}
                          className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy SQL
                        </button>
                        <button
                          onClick={handleDownloadSql}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download .sql
                        </button>
                      </div>
                    </div>

                    {/* Script & Preset Selector */}
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {(
                        [
                          { id: 'admin_promote', label: 'Admin SQL: Promote Admin' },
                          { id: 'admin_credits', label: 'Admin SQL: Grant Credits' },
                          { id: 'admin_audit', label: 'Admin SQL: Audit & Revenue' },
                          { id: 'schema001', label: '001 Core Schema & RLS' },
                          { id: 'schema002', label: '002 Studios Schema' },
                          { id: 'admin003', label: '003 Full Admin SQL Toolkit' },
                          { id: 'schema004', label: '004 Orders, Enquiries & Media' },
                          { id: 'schema005', label: '005 Admin Auth & RBAC' },
                          { id: 'schema006', label: '006 Credits (20 Free) & Plans' },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          onClick={() => selectSqlPreset(preset.id)}
                          className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                            sqlEditorTab === preset.id
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {/* Dynamic Admin SQL Parameters */}
                    {(sqlEditorTab === 'admin_promote' || sqlEditorTab === 'admin_credits') && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                        <div>
                          <label className="block font-bold text-slate-400 mb-1">Target User Email</label>
                          <input
                            type="email"
                            value={sqlTargetEmail}
                            onChange={(e) => {
                              const nextEmail = e.target.value;
                              setSqlTargetEmail(nextEmail);
                              setSqlEditorText(
                                buildSqlPreset(sqlEditorTab, nextEmail.replace(/'/g, "''").trim(), sqlTargetRole, sqlCreditDelta)
                              );
                            }}
                            className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                          />
                        </div>
                        {sqlEditorTab === 'admin_promote' ? (
                          <div>
                            <label className="block font-bold text-slate-400 mb-1">Role</label>
                            <select
                              value={sqlTargetRole}
                              onChange={(e) => {
                                const nextRole = e.target.value as 'super_admin' | 'admin' | 'customer';
                                setSqlTargetRole(nextRole);
                                setSqlEditorText(buildSqlPreset('admin_promote', cleanEmail, nextRole, sqlCreditDelta));
                              }}
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                            >
                              <option value="super_admin">super_admin</option>
                              <option value="admin">admin</option>
                              <option value="customer">customer</option>
                            </select>
                          </div>
                        ) : (
                          <div>
                            <label className="block font-bold text-slate-400 mb-1">Credit Delta (+/-)</label>
                            <input
                              type="number"
                              value={sqlCreditDelta}
                              onChange={(e) => {
                                const nextDelta = parseInt(e.target.value, 10) || 0;
                                setSqlCreditDelta(nextDelta);
                                setSqlEditorText(buildSqlPreset('admin_credits', cleanEmail, sqlTargetRole, nextDelta));
                              }}
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono tabular-nums"
                            />
                          </div>
                        )}
                        <div className="flex items-end">
                          <button
                            type="button"
                            onClick={() => setSqlEditorText(buildSqlPreset(sqlEditorTab))}
                            className="w-full py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                          >
                            Reset SQL Template
                          </button>
                        </div>
                      </div>
                    )}

                    {/* SQL Code Textarea */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                        <span>PostgreSQL / Supabase SQL Editor</span>
                        <span>{sqlEditorText.split('\n').length} lines • {sqlEditorText.length} chars</span>
                      </div>
                      <textarea
                        rows={16}
                        spellCheck={false}
                        value={sqlEditorText}
                        onChange={(e) => setSqlEditorText(e.target.value)}
                        className="w-full p-4 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleRunSqlPreview}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Run In-App Data Preview
                        </button>
                        <span className="text-[11px] text-slate-400">
                          Read-only SELECT queries preview live app tables here; DDL & Admin RPCs execute inside Supabase SQL Editor.
                        </span>
                      </div>
                    </div>

                    {/* Preview Output */}
                    {sqlPreviewNote && (
                      <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                        <p className="font-bold text-emerald-300">{sqlPreviewNote}</p>
                        {sqlPreviewRows && sqlPreviewRows.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse font-mono text-[11px]">
                              <thead>
                                <tr className="border-b border-slate-800 text-slate-400">
                                  {Object.keys(sqlPreviewRows[0]).map((col) => (
                                    <th key={col} className="py-2 pr-4 font-bold uppercase">
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/70">
                                {sqlPreviewRows.map((row, idx) => (
                                  <tr key={idx}>
                                    {Object.keys(sqlPreviewRows[0]).map((col) => (
                                      <td key={col} className="py-2 pr-4 text-slate-200 whitespace-nowrap">
                                        {String(row[col] ?? '')}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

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
