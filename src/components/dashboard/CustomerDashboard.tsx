import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Video,
  Image as ImageIcon,
  Mic,
  FileText,
  FolderOpen,
  History,
  Bookmark,
  Coins,
  Settings,
  HelpCircle,
  LogOut,
  Download,
  Trash2,
  Edit2,
  Check,
  Plus,
  Printer,
  ShieldCheck,
  Search,
  Star,
  ArrowRight,
  Upload,
  KeyRound,
  Bell,
  Phone,
  MessageSquare,
  Menu,
  X,
  CreditCard,
  AlertCircle,
  Sparkles,
  ExternalLink,
  Palette,
  AudioWaveform,
  Bot,
  Copy,
  Layers,
  Package,
} from 'lucide-react';
import {
  GenerationHistoryItem,
  MediaFileRecord,
  PaymentTransaction,
  Project,
  ProjectType,
  SavedTemplate,
  SupportTicket,
} from '../../types';
import { BUSINESS_SUPPORT, VIZORA_LOGO_URL } from '../../lib/constants';
import { getAdminAuthToken, useVizoraStore } from '../../lib/store';
import {
  getStorageDownloadUrl,
  getSupabaseClient,
  isSupabaseConfigured,
  uploadMediaToSupabaseStorage,
} from '../../lib/supabaseClient';
import {
  isUuid,
  updateSupabaseProfile,
  uploadAndRegisterMediaFile,
} from '../../lib/supabaseData';
import { safeFetchJson } from '../../lib/http';
import { AIToolsStudio } from '../ai/AIToolsStudio';
import { SharedMediaLibrary } from '../media/SharedMediaLibrary';
import { VizoraAIAudioStudio } from '../audio/VizoraAIAudioStudio';

type SidebarSection =
  | 'overview'
  | 'image-studio'
  | 'video-studio'
  | 'audio-studio'
  | 'content-studio'
  | 'projects'
  | 'orders'
  | 'media-library'
  | 'downloads'
  | 'history'
  | 'templates'
  | 'wallet'
  | 'settings'
  | 'support';

interface CustomerDashboardProps {
  onOpenEditor: (
    type: ProjectType,
    project?: Project,
    extra?: { imageUrl?: string; toolId?: string; prompt?: string }
  ) => void;
  onOpenPricing: () => void;
  onOpenRecharge: () => void;
  onNavigate?: (tab: string) => void;
  onLogout?: () => void;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  onOpenEditor,
  onOpenPricing,
  onOpenRecharge,
  onNavigate,
  onLogout,
}) => {
  const { user, currentPlan, adminSettings, aiTools, store } = useVizoraStore();

  const [section, setSection] = useState<SidebarSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Filters & search
  const [projectTypeFilter, setProjectTypeFilter] = useState<string>('all');
  const [projectSort, setProjectSort] = useState<'recent' | 'oldest'>('recent');
  const [projectSearch, setProjectSearch] = useState('');

  const [historyFilter, setHistoryFilter] = useState<string>('all');
  const [historySort, setHistorySort] = useState<'recent' | 'oldest'>('recent');
  const [historySearch, setHistorySearch] = useState('');

  // Inline rename states
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameProjectText, setRenameProjectText] = useState('');
  const [renamingHistoryId, setRenamingHistoryId] = useState<string | null>(null);
  const [renameHistoryText, setRenameHistoryText] = useState('');

  // Template creator modal
  const [newTplTitle, setNewTplTitle] = useState('');
  const [newTplCategory, setNewTplCategory] = useState<'video' | 'image' | 'audio' | 'content'>('video');
  const [newTplDesc, setNewTplDesc] = useState('');

  // Receipt modal
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentTransaction | null>(null);

  // Account settings state
  const [editName, setEditName] = useState(user.name);
  const [editPhone, setEditPhone] = useState(user.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [cloudUploading, setCloudUploading] = useState(false);
  const [confirmWipeAccount, setConfirmWipeAccount] = useState(false);

  // Sync edit fields when user profile hydrates
  React.useEffect(() => {
    setEditName(user.name);
    setEditPhone(user.phone || '');
  }, [user.id, user.name, user.phone]);

  // Support ticket form
  const [ticketSubject, setTicketSubject] = useState('AI Studio & Credits');
  const [ticketPriority, setTicketPriority] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketSubmitting, setTicketSubmitting] = useState(false);

  // Studio handoff state inside embedded studios
  const [studioOverridePrompt, setStudioOverridePrompt] = useState<string>('');
  const [studioOverrideToolId, setStudioOverrideToolId] = useState<string | undefined>(undefined);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  // Store collections
  const allProjects = store.getProjects();
  const orders = store.getOrders();
  const cloudMediaFiles = store.getMediaFiles();
  const exportedFiles = store.getExports();
  const generationHistory = store.getGenerationHistory();
  const creditTransactions = store.getCreditTransactions();
  const paymentHistory = store.getPayments();
  const templates = store.getTemplates();
  const notifications = store.getNotifications();
  const supportTickets = store.getSupportTickets();
  const enquiries = store.getEnquiries();

  // Stats
  const totalVideosCreated = useMemo(
    () =>
      allProjects.filter((p) => p.type === 'video').length +
      generationHistory.filter((h) => h.projectType === 'video' && h.status === 'completed').length,
    [allProjects, generationHistory]
  );
  const totalImagesGenerated = useMemo(
    () =>
      allProjects.filter((p) => p.type === 'photo').length +
      generationHistory.filter((h) => h.projectType === 'image' && h.status === 'completed').length,
    [allProjects, generationHistory]
  );
  const totalAudioCreated = useMemo(
    () =>
      allProjects.filter((p) => p.type === 'audio').length +
      generationHistory.filter((h) => h.projectType === 'audio' && h.status === 'completed').length,
    [allProjects, generationHistory]
  );
  const totalContentCreated = useMemo(
    () =>
      allProjects.filter((p) => p.type === 'ai' || p.type === 'content').length +
      generationHistory.filter((h) => h.projectType === 'content' && h.status === 'completed').length,
    [allProjects, generationHistory]
  );

  const storageLimitMB = (currentPlan.storageGB || 0.5) * 1024;
  const storagePercent = Math.min(100, Math.round((user.storageUsedMB / storageLimitMB) * 100));

  const favouriteToolItems = aiTools.filter((t) =>
    (user.favouriteTools || []).includes(t.toolId)
  );

  const filteredProjects = useMemo(() => {
    return allProjects
      .filter((p) => {
        if (projectTypeFilter === 'all') return true;
        if (projectTypeFilter === 'design') return p.type === 'design';
        if (projectTypeFilter === 'images') return p.type === 'photo';
        if (projectTypeFilter === 'videos') return p.type === 'video';
        if (projectTypeFilter === 'audio') return p.type === 'audio';
        if (projectTypeFilter === 'content') return p.type === 'ai' || p.type === 'content';
        return p.type === projectTypeFilter;
      })
      .filter((p) =>
        !projectSearch.trim()
          ? true
          : p.title.toLowerCase().includes(projectSearch.toLowerCase())
      )
      .sort((a, b) => {
        const diff = new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        return projectSort === 'recent' ? diff : -diff;
      });
  }, [allProjects, projectTypeFilter, projectSearch, projectSort]);

  const filteredHistory = useMemo(() => {
    return generationHistory
      .filter((h) => {
        if (historyFilter === 'all') return true;
        if (historyFilter === 'images') return h.projectType === 'image';
        if (historyFilter === 'videos') return h.projectType === 'video';
        if (historyFilter === 'audio') return h.projectType === 'audio';
        if (historyFilter === 'content') return h.projectType === 'content';
        return h.projectType === historyFilter;
      })
      .filter((h) =>
        !historySearch.trim()
          ? true
          : h.projectName.toLowerCase().includes(historySearch.toLowerCase()) ||
            h.toolName.toLowerCase().includes(historySearch.toLowerCase()) ||
            h.prompt.toLowerCase().includes(historySearch.toLowerCase())
      )
      .sort((a, b) => {
        const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return historySort === 'recent' ? diff : -diff;
      });
  }, [generationHistory, historyFilter, historySearch, historySort]);

  const sidebarItems: Array<{
    id: SidebarSection | 'logout';
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: string | number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'image-studio', label: 'AI Image Studio', icon: ImageIcon },
    { id: 'video-studio', label: 'AI Video Studio', icon: Video },
    { id: 'audio-studio', label: 'AI Audio Studio', icon: Mic },
    { id: 'content-studio', label: 'AI Content Studio', icon: FileText },
    { id: 'projects', label: 'My Projects', icon: FolderOpen, badge: allProjects.length },
    { id: 'orders', label: 'My Orders', icon: Package, badge: orders.length },
    { id: 'media-library', label: 'Media Library', icon: Layers },
    { id: 'downloads', label: 'My Downloads & Files', icon: Download, badge: exportedFiles.length + cloudMediaFiles.length },
    { id: 'history', label: 'Generation History', icon: History, badge: generationHistory.length },
    { id: 'templates', label: 'Saved Templates', icon: Bookmark },
    { id: 'wallet', label: 'Credit Wallet', icon: Coins, badge: user.aiCreditsBalance },
    { id: 'settings', label: 'Account Settings', icon: Settings },
    { id: 'support', label: 'Support & Help', icon: HelpCircle },
    { id: 'logout', label: 'Logout', icon: LogOut },
  ];

  const handleSidebarClick = async (id: SidebarSection | 'logout') => {
    setMobileNavOpen(false);
    if (id === 'logout') {
      await store.logout();
      if (onLogout) onLogout();
      else onNavigate?.('home');
      return;
    }
    setSection(id);
  };

  const handleRenameProjectSave = (id: string) => {
    if (renameProjectText.trim()) {
      store.renameProject(id, renameProjectText.trim());
      showToast('Project renamed.');
    }
    setRenamingProjectId(null);
  };

  const handleRenameHistorySave = (id: string) => {
    if (renameHistoryText.trim()) {
      store.renameHistoryItem(id, renameHistoryText.trim());
      showToast('History entry renamed.');
    }
    setRenamingHistoryId(null);
  };

  const handleDownloadHistoryItem = (item: GenerationHistoryItem) => {
    if (item.previewUrl && (item.previewUrl.startsWith('data:') || item.previewUrl.startsWith('http'))) {
      const a = document.createElement('a');
      a.href = item.previewUrl;
      const ext = item.projectType === 'audio' ? 'wav' : item.projectType === 'video' ? 'mp4' : 'png';
      a.download = `${item.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}.${ext}`;
      a.click();
      showToast('Download started.');
      return;
    }
    if (item.outputText) {
      const blob = new Blob([item.outputText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${item.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Text downloaded.');
    }
  };

  const handleEditHistoryItem = (item: GenerationHistoryItem) => {
    if (item.projectId) {
      const existing = allProjects.find((p) => p.id === item.projectId);
      if (existing) {
        onOpenEditor(existing.type, existing);
        return;
      }
    }

    if (item.projectType === 'image') {
      if (item.previewUrl && item.previewUrl.startsWith('data:image')) {
        onOpenEditor('photo', undefined, { imageUrl: item.previewUrl });
      } else {
        setStudioOverrideToolId(item.toolId);
        setStudioOverridePrompt(item.prompt);
        setSection('image-studio');
      }
      return;
    }

    if (item.projectType === 'video') {
      if (item.toolId === 'video_studio_export') {
        onOpenEditor('video');
      } else {
        setStudioOverrideToolId(item.toolId);
        setStudioOverridePrompt(item.prompt);
        setSection('video-studio');
      }
      return;
    }

    if (item.projectType === 'audio') {
      setStudioOverrideToolId(item.toolId);
      setStudioOverridePrompt(item.prompt);
      setSection('audio-studio');
      return;
    }

    setStudioOverrideToolId(item.toolId);
    setStudioOverridePrompt(item.prompt);
    setSection('content-studio');
  };

  const handleUseTemplate = (tpl: SavedTemplate) => {
    if (tpl.category === 'video') {
      onOpenEditor('video');
    } else if (tpl.category === 'image') {
      onOpenEditor('photo');
    } else if (tpl.category === 'audio') {
      setSection('audio-studio');
    } else {
      setStudioOverridePrompt(tpl.description);
      setSection('content-studio');
    }
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplTitle.trim()) return;
    const tpl: SavedTemplate = {
      id: `tpl_${Date.now()}`,
      userId: user.id,
      title: newTplTitle.trim(),
      category: newTplCategory,
      description: newTplDesc.trim() || 'Custom saved workspace preset.',
      aspectRatio: newTplCategory === 'video' ? '9:16' : '1:1',
      presetConfig: { note: newTplDesc.trim() },
      createdAt: new Date().toISOString(),
    };
    store.saveTemplate(tpl);
    setNewTplTitle('');
    setNewTplDesc('');
    showToast('Template saved to your personal library.');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    try {
      let finalUrl = '';
      if (isSupabaseConfigured() && isUuid(user.id)) {
        const uploaded = await uploadMediaToSupabaseStorage(user.id, file, file.name, 'avatars');
        if (!uploaded?.url) {
          showToast('Failed to upload avatar to Supabase Storage bucket (vizora-media).', 'error');
          return;
        }
        finalUrl = uploaded.url;
        const profRes = await updateSupabaseProfile(user.id, { avatarUrl: finalUrl });
        if (!profRes.ok) {
          showToast(profRes.error || 'Avatar uploaded but profile record update failed.', 'error');
          return;
        }
      } else {
        finalUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
      }
      store.setUser({ ...user, avatarUrl: finalUrl });
      showToast('Profile photo updated.');
    } catch (err: any) {
      showToast(err?.message || 'Could not update profile photo.', 'error');
    } finally {
      setAvatarUploading(false);
      e.target.value = '';
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextName = editName.trim() || user.name;
    const nextPhone = editPhone.trim();

    if (isSupabaseConfigured() && isUuid(user.id)) {
      const res = await updateSupabaseProfile(user.id, {
        name: nextName,
        phone: nextPhone,
      });
      if (!res.ok) {
        showToast(res.error || 'Failed to update profile in Supabase.', 'error');
        return;
      }
    }

    store.setUser({ ...user, name: nextName, phone: nextPhone });
    showToast('Profile details saved.');
  };

  const handleCloudFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || cloudUploading) return;
    if (!isSupabaseConfigured() || !isUuid(user.id)) {
      showToast('Sign in with a connected Supabase account to upload files to cloud Storage.', 'error');
      e.target.value = '';
      return;
    }

    setCloudUploading(true);
    try {
      const fileType: MediaFileRecord['fileType'] = file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
        ? 'audio'
        : file.type.startsWith('image/')
        ? 'image'
        : 'upload';
      const folder =
        fileType === 'video'
          ? 'videos'
          : fileType === 'audio'
          ? 'audio'
          : fileType === 'image'
          ? 'images'
          : 'uploads';

      const res = await uploadAndRegisterMediaFile({
        userId: user.id,
        file,
        fileName: file.name,
        folder,
        fileType,
      });

      if (res.error || !res.record) {
        showToast(res.error || 'Upload to Supabase Storage failed.', 'error');
        return;
      }

      store.addMediaFile(res.record);
      showToast(`${file.name} uploaded to Supabase Storage (${folder}/).`);
    } finally {
      setCloudUploading(false);
      e.target.value = '';
    }
  };

  const handleDownloadCloudFile = async (mf: MediaFileRecord) => {
    const url = (await getStorageDownloadUrl(mf.storagePath, mf.storageBucket)) || mf.publicUrl;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noreferrer';
    a.download = mf.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('Password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      showToast('Connect Supabase Auth to sync password changes across devices, or use Admin > Supabase Configuration.', 'error');
      return;
    }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    showToast('Password updated successfully.');
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketMessage.trim() || ticketSubmitting) return;
    setTicketSubmitting(true);
    try {
      const { ok, data, error } = await safeFetchJson('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          customerName: user.name,
          customerEmail: user.email,
          subject: ticketSubject,
          priority: ticketPriority,
          message: ticketMessage.trim(),
        }),
      });
      if (!ok || !data?.ticket) {
        showToast(data?.error || error || 'Failed to submit support ticket.', 'error');
        return;
      }
      const ticket: SupportTicket = data.ticket;
      store.addSupportTicket(ticket);
      setTicketMessage('');
      showToast(`Ticket #${ticket.id} submitted to Vizora Support.`);
    } catch {
      showToast('Failed to submit ticket. You can also reach us on +91 7015090945.', 'error');
    } finally {
      setTicketSubmitting(false);
    }
  };

  const usageMax = Math.max(1, totalVideosCreated, totalImagesGenerated, totalAudioCreated, totalContentCreated);

  return (
    <div className="bg-slate-50 min-h-screen">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-20 right-6 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 border ${
            toast.type === 'error'
              ? 'bg-rose-950 text-rose-100 border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400" />
          ) : (
            <Check className="w-4 h-4 text-emerald-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Announcement Banner */}
      {adminSettings.announcementBanner && (
        <div className="bg-slate-900 text-slate-100 text-xs py-2 px-4 border-b border-slate-800">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 truncate">
              <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">{adminSettings.announcementBanner}</span>
            </div>
            <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
              Helpline: {adminSettings.supportPhone || BUSINESS_SUPPORT.phone}
            </span>
          </div>
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Mobile Workspace Bar */}
        <div className="lg:hidden mb-4 flex items-center justify-between bg-white border border-slate-200 rounded-2xl p-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={VIZORA_LOGO_URL}
              alt="Vizora Creative Studio"
              className="h-8 w-auto object-contain shrink-0"
            />
            <div className="border-l border-slate-200 pl-2.5 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{user.name}</p>
              <p className="text-[11px] text-slate-500 tabular-nums truncate">
                {user.aiCreditsBalance} Credits • {currentPlan.name}
              </p>
            </div>
          </div>
          <button
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
            aria-label="Toggle workspace navigation"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* 12-ITEM CUSTOMER SIDEBAR */}
          <aside
            className={`${
              mobileNavOpen ? 'block' : 'hidden'
            } lg:block w-full lg:w-64 shrink-0 bg-white border border-slate-200 rounded-2xl p-3 lg:sticky lg:top-20`}
          >
            <div className="px-2 pt-1 pb-3 mb-2 border-b border-slate-100">
              <img
                src={VIZORA_LOGO_URL}
                alt="Vizora Creative Studio"
                className="h-9 w-auto object-contain"
              />
            </div>

            <div className="flex items-center gap-3 p-2.5 mb-2 border-b border-slate-100">
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="w-10 h-10 rounded-xl object-cover border border-slate-200"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{currentPlan.name}</p>
              </div>
            </div>

            <nav className="space-y-1">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                const isLogout = item.id === 'logout';
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSidebarClick(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : isLogout
                        ? 'text-rose-600 hover:bg-rose-50 mt-2 border-t border-slate-100 pt-3'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md ${
                          active ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-600'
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

          {/* MAIN WORKSPACE CONTENT */}
          <div className="flex-1 min-w-0 space-y-6 w-full">
            {/* ==================== 1. OVERVIEW ==================== */}
            {section === 'overview' && (
              <div className="space-y-6">
                {/* Welcome Header */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 font-['Space_Grotesk']">
                      Welcome back, {user.name}
                    </h1>
                    <p className="text-xs text-slate-500 mt-1">
                      {user.email} • Plan: <strong className="text-slate-800">{currentPlan.name}</strong> •
                      Status: <strong className="text-emerald-600 uppercase">{user.subscriptionStatus}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => onNavigate?.('design-studio')}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      Design Studio
                    </button>
                    <button
                      onClick={() => onOpenEditor('video')}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Video className="w-3.5 h-3.5" />
                      Video Studio
                    </button>
                    <button
                      onClick={() => onNavigate?.('voice-studio')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <AudioWaveform className="w-3.5 h-3.5" />
                      AI Voice Studio
                    </button>
                    <button
                      onClick={() => onOpenEditor('photo')}
                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Photo Studio
                    </button>
                    <button
                      onClick={() => onNavigate?.('ai-assistant')}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      AI Assistant
                    </button>
                  </div>
                </div>

                {/* Low / Exhausted Credits Banner for Customers */}
                {!(Boolean(getAdminAuthToken()) || user.role === 'admin') &&
                  user.aiCreditsBalance <= 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-900">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">All free credits have been used</p>
                          <p className="text-amber-800 mt-0.5">
                            Upgrade to a Vizora Pro plan or top up credits to continue using paid AI generation tools.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={onOpenPricing}
                          className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                        >
                          Upgrade Subscription
                        </button>
                        <button
                          onClick={onOpenRecharge}
                          className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-100"
                        >
                          Buy Credits
                        </button>
                      </div>
                    </div>
                  )}

                {/* 5 KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Credit Balance
                      </span>
                      <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                        {user.aiCreditsBalance}
                      </p>
                      <button
                        onClick={onOpenRecharge}
                        className="text-[11px] font-bold text-purple-600 hover:underline mt-1"
                      >
                        + Top up credits
                      </button>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Coins className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Total Projects
                      </span>
                      <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                        {allProjects.length}
                      </p>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {exportedFiles.length} exports saved
                      </span>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                      <FolderOpen className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Videos Created
                      </span>
                      <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                        {totalVideosCreated}
                      </p>
                      <span className="text-[11px] text-slate-500">MP4 / WebM & Captions</span>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <Video className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Images Generated
                      </span>
                      <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                        {totalImagesGenerated}
                      </p>
                      <span className="text-[11px] text-slate-500">AI & Retouched</span>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Audio Files Created
                      </span>
                      <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                        {totalAudioCreated}
                      </p>
                      <span className="text-[11px] text-slate-500">TTS & WAV Masters</span>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <Mic className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {/* Usage Statistics + Favourite Tools */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                        Usage Statistics & Storage Quota
                      </h3>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {user.storageUsedMB} MB / {storageLimitMB} MB ({storagePercent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${storagePercent}%` }}
                      />
                    </div>
                    <div className="space-y-3 pt-2 text-xs">
                      {[
                        { label: 'Video Productions', value: totalVideosCreated, color: 'bg-blue-600' },
                        { label: 'Image Creations', value: totalImagesGenerated, color: 'bg-purple-600' },
                        { label: 'Audio & Voiceovers', value: totalAudioCreated, color: 'bg-emerald-600' },
                        { label: 'Scripts & Content', value: totalContentCreated, color: 'bg-amber-500' },
                      ].map((row) => (
                        <div key={row.label} className="space-y-1">
                          <div className="flex justify-between font-medium text-slate-700">
                            <span>{row.label}</span>
                            <span className="tabular-nums font-bold">{row.value}</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${row.color} rounded-full`}
                              style={{ width: `${Math.round((row.value / usageMax) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Favourite Tools */}
                  <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk'] flex items-center gap-1.5">
                        <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                        Favourite Tools
                      </h3>
                      <button
                        onClick={() => setSection('image-studio')}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Browse All
                      </button>
                    </div>
                    {favouriteToolItems.length === 0 ? (
                      <p className="text-xs text-slate-400 py-6 text-center">
                        Star tools inside any AI Studio to pin them here.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {favouriteToolItems.slice(0, 5).map((tool) => (
                          <button
                            key={tool.toolId}
                            onClick={() => {
                              setStudioOverrideToolId(tool.toolId);
                              setSection(
                                tool.category === 'image'
                                  ? 'image-studio'
                                  : tool.category === 'video'
                                  ? 'video-studio'
                                  : tool.category === 'audio'
                                  ? 'audio-studio'
                                  : 'content-studio'
                              );
                            }}
                            className="w-full p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 text-left flex items-center justify-between transition-colors"
                          >
                            <div>
                              <p className="text-xs font-bold text-slate-900">{tool.toolName}</p>
                              <p className="text-[11px] text-slate-500 capitalize">
                                {tool.category} • {tool.creditCost} credits
                              </p>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Recent Projects + Recent Activity & Notifications */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                        Recent Projects
                      </h3>
                      <button
                        onClick={() => setSection('projects')}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        View all ({allProjects.length})
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {allProjects.slice(0, 4).map((proj) => (
                        <div
                          key={proj.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={proj.thumbnailUrl || ''}
                              alt={proj.title}
                              className="w-12 h-9 rounded-lg object-cover bg-slate-100 border border-slate-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{proj.title}</p>
                              <p className="text-[11px] text-slate-500 capitalize tabular-nums">
                                {proj.type} • {new Date(proj.updatedAt).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => onOpenEditor(proj.type, proj)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-blue-600 shrink-0"
                          >
                            Edit Again
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                        Recent Activities & Notices
                      </h3>
                      <button
                        onClick={() => setSection('history')}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Full History
                      </button>
                    </div>
                    <div className="space-y-2.5 max-h-72 overflow-y-auto">
                      {notifications.slice(0, 2).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => store.markNotificationRead(n.id)}
                          className="p-2.5 rounded-xl bg-blue-50/60 border border-blue-100 text-xs cursor-pointer"
                        >
                          <p className="font-bold text-slate-900">{n.title}</p>
                          <p className="text-[11px] text-slate-600 mt-0.5">{n.message}</p>
                        </div>
                      ))}
                      {generationHistory.slice(0, 4).map((h) => (
                        <div
                          key={h.id}
                          className="p-2.5 rounded-xl border border-slate-100 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">{h.projectName}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {h.toolName} • {new Date(h.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${
                              h.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {h.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 2-5. EMBEDDED AI STUDIOS ==================== */}
            {section === 'image-studio' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-black text-slate-900 font-['Space_Grotesk']">
                      AI Image Studio
                    </h2>
                    <p className="text-xs text-slate-500">
                      Text-to-Image, Image-to-Image, BG Removal, Upscaling, or launch the Canvas Photo Editor.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => onNavigate?.('design-studio')}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      Open Design Studio
                    </button>
                    <button
                      onClick={() => onOpenEditor('photo')}
                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Canvas Photo Editor
                    </button>
                  </div>
                </div>
                <AIToolsStudio
                  compactHeader
                  initialCategory="image"
                  initialToolId={studioOverrideToolId}
                  initialPrompt={studioOverridePrompt}
                  onOpenInEditor={(type, payload) =>
                    onOpenEditor(type, undefined, { imageUrl: payload?.imageUrl })
                  }
                  onNavigate={onNavigate}
                />
              </div>
            )}

            {section === 'video-studio' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-black text-slate-900 font-['Space_Grotesk']">
                      AI Video Studio & CapCut-Style Timeline
                    </h2>
                    <p className="text-xs text-slate-500">
                      Generate AI auto captions, silence cut lists, or launch the full 5-track timeline workspace.
                    </p>
                  </div>
                  <button
                    onClick={() => onOpenEditor('video')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" />
                    Launch Multi-Track Video Editor
                  </button>
                </div>
                <AIToolsStudio
                  compactHeader
                  initialCategory="video"
                  initialToolId={studioOverrideToolId}
                  initialPrompt={studioOverridePrompt}
                  onOpenInEditor={(type) => onOpenEditor(type)}
                  onNavigate={onNavigate}
                />
              </div>
            )}

            {section === 'audio-studio' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-black text-slate-900 font-['Space_Grotesk']">
                      AI Audio &amp; Voiceover Studio
                    </h2>
                    <p className="text-xs text-slate-500">
                      Generate Hindi/English/Hinglish studio voices, ad scripts, MP3 downloads, or edit waveforms.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => onNavigate?.('ai-audio-studio')}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Fullscreen AI Audio Studio
                    </button>
                    <button
                      onClick={() => onNavigate?.('voice-studio')}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <AudioWaveform className="w-3.5 h-3.5" />
                      Open AI Voice Studio
                    </button>
                    <button
                      onClick={() => onOpenEditor('audio')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Open Audio Waveform Editor
                    </button>
                  </div>
                </div>
                <VizoraAIAudioStudio onNavigate={onNavigate} />
                <AIToolsStudio
                  compactHeader
                  initialCategory="audio"
                  initialToolId={studioOverrideToolId}
                  initialPrompt={studioOverridePrompt}
                  onOpenInEditor={(type) => onOpenEditor(type)}
                  onNavigate={onNavigate}
                />
              </div>
            )}

            {section === 'content-studio' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4">
                  <h2 className="text-base font-black text-slate-900 font-['Space_Grotesk']">
                    AI Content & Copywriting Studio
                  </h2>
                  <p className="text-xs text-slate-500">
                    Every generated script, Instagram caption, YouTube SEO tag set, and ad campaign is saved to your Generation History automatically.
                  </p>
                </div>
                <AIToolsStudio
                  compactHeader
                  initialCategory="content"
                  initialToolId={studioOverrideToolId}
                  initialPrompt={studioOverridePrompt}
                  onOpenInEditor={(type) => onOpenEditor(type)}
                  onNavigate={onNavigate}
                />
              </div>
            )}

            {/* ==================== 6. MY PROJECTS ==================== */}
            {section === 'projects' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                        My Saved Projects ({filteredProjects.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Open any project to resume editing exactly where you left off.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={projectSearch}
                          onChange={(e) => setProjectSearch(e.target.value)}
                          placeholder="Search projects..."
                          className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <select
                        value={projectSort}
                        onChange={(e) => setProjectSort(e.target.value as 'recent' | 'oldest')}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                      >
                        <option value="recent">Recent First</option>
                        <option value="oldest">Oldest First</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: 'All Projects' },
                      { id: 'design', label: 'My Designs' },
                      { id: 'videos', label: 'My Videos' },
                      { id: 'images', label: 'My Photos' },
                      { id: 'audio', label: 'My Audio' },
                      { id: 'content', label: 'AI Content' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setProjectTypeFilter(f.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          projectTypeFilter === f.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredProjects.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
                    <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">No matching projects</p>
                    <p className="text-xs text-slate-400">
                      Create or save a project in Video, Photo, Audio, or AI Studios.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div
                            onClick={() => onOpenEditor(proj.type, proj)}
                            className="h-40 bg-slate-900 relative overflow-hidden flex items-center justify-center cursor-pointer"
                          >
                            {proj.thumbnailUrl ? (
                              <img
                                src={proj.thumbnailUrl}
                                alt={proj.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="text-slate-400 text-xs font-bold uppercase flex items-center gap-1.5">
                                <Sparkles className="w-4 h-4 text-blue-400" />
                                {proj.type} Project
                              </div>
                            )}
                            <span className="absolute top-2.5 left-2.5 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-900/85 text-white">
                              {proj.type}
                            </span>
                          </div>

                          <div className="p-4 space-y-1.5">
                            {renamingProjectId === proj.id ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={renameProjectText}
                                  onChange={(e) => setRenameProjectText(e.target.value)}
                                  className="flex-1 px-2 py-1 text-xs border border-blue-400 rounded-lg"
                                  autoFocus
                                />
                                <button
                                  onClick={() => handleRenameProjectSave(proj.id)}
                                  className="px-2 py-1 bg-blue-600 text-white rounded-lg text-xs font-bold"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <h4 className="font-bold text-sm text-slate-900 truncate">
                                {proj.title}
                              </h4>
                            )}
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Updated {new Date(proj.updatedAt).toLocaleDateString()} • {proj.sizeMB} MB
                            </p>
                          </div>
                        </div>

                        <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                          <button
                            onClick={() => onOpenEditor(proj.type, proj)}
                            className="font-bold text-blue-600 hover:underline flex items-center gap-1"
                          >
                            Edit Again <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                store.duplicateProject(proj.id);
                                showToast('Project duplicated.');
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
                              title="Duplicate project"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setRenamingProjectId(proj.id);
                                setRenameProjectText(proj.title);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
                              title="Rename project"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                store.deleteProject(proj.id);
                                showToast('Project deleted.');
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                              title="Delete project"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Exported Files Library */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                    Rendered Export Files ({exportedFiles.length})
                  </h3>
                  {exportedFiles.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Export designs, videos, photos, or audio tracks to download them anytime here.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {exportedFiles.map((item) => (
                        <div
                          key={item.id}
                          className="py-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 font-bold flex items-center justify-center shrink-0">
                              {item.fileFormat}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">{item.title}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {item.fileSizeMB} MB • {item.resolution || 'Studio'} •{' '}
                                {new Date(item.exportedAt).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <a
                              href={item.downloadUrl}
                              download={item.title}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </a>
                            <button
                              onClick={() => {
                                store.deleteExport(item.id);
                                showToast('Export removed.');
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                              title="Delete export"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== 6B. MY ORDERS ==================== */}
            {section === 'orders' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                        My Orders & Subscriptions ({orders.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Track status updates, order numbers, and verified billing records across your account.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={onOpenPricing}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                      >
                        Explore Plans
                      </button>
                      <button
                        onClick={onOpenRecharge}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                      >
                        Buy AI Credits
                      </button>
                    </div>
                  </div>

                  {orders.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <Package className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-sm font-bold text-slate-700">No orders placed yet</p>
                      <p className="text-xs text-slate-400">
                        Upgrade a subscription plan or purchase AI credit packs to view and track your orders here.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {orders.map((ord) => (
                        <div
                          key={ord.id}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                                {ord.orderNumber}
                              </span>
                              <span className="font-bold text-slate-900 text-sm truncate">
                                {ord.serviceName}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Method: {ord.paymentMethod.toUpperCase()}
                              {ord.transactionRef ? ` • Ref: ${ord.transactionRef}` : ''} •{' '}
                              {new Date(ord.createdAt).toLocaleString()}
                            </p>
                            {ord.notes && (
                              <p className="text-[11px] text-slate-600">{ord.notes}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-black text-sm text-slate-900 tabular-nums">
                              ₹{ord.amountINR}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-lg border ${
                                ord.status === 'completed'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : ord.status === 'processing'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : ord.status === 'cancelled' || ord.status === 'refunded'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {ord.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== 6C. SHARED MEDIA LIBRARY ==================== */}
            {section === 'media-library' && (
              <SharedMediaLibrary
                onNavigate={onNavigate}
                onOpenInPhotoEditor={(url) => onOpenEditor('photo', undefined, { imageUrl: url })}
              />
            )}

            {/* ==================== 6D. MY DOWNLOADS, EXPORTS & CLOUD STORAGE FILES ==================== */}
            {section === 'downloads' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                        My Downloads & Studio Exports ({exportedFiles.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        All exported PNG, JPG, PDF, MP4, WebM, and WAV files ready for instant download at 0 credits.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        {cloudUploading ? 'Uploading...' : 'Upload to Cloud Storage'}
                        <input
                          type="file"
                          disabled={cloudUploading}
                          accept="image/*,video/*,audio/*,.pdf,.svg"
                          className="hidden"
                          onChange={handleCloudFileUpload}
                        />
                      </label>
                      <button
                        onClick={() => setSection('media-library')}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        Open Media Library
                      </button>
                    </div>
                  </div>
                  {exportedFiles.length === 0 ? (
                    <p className="text-xs text-slate-400 py-8 text-center">
                      No exported files yet. Export from Design, Video, Photo, or AI Voice Studios to save files here.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {exportedFiles.map((item) => (
                        <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 font-black flex items-center justify-center shrink-0">
                              {item.fileFormat}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">{item.title}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {item.fileSizeMB} MB • {item.resolution || 'Studio'} • {new Date(item.exportedAt).toLocaleString()}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={item.downloadUrl}
                              download={item.title}
                              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </a>
                            <button
                              onClick={() => {
                                store.deleteExport(item.id);
                                showToast('Export removed.');
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                              title="Delete export"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Supabase Storage Cloud Media Files */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 font-['Space_Grotesk']">
                        Supabase Cloud Files ({cloudMediaFiles.length})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Files stored privately inside your Supabase Storage bucket ({adminSettings.merchantName ? 'vizora-media' : 'vizora-media'}).
                      </p>
                    </div>
                  </div>
                  {cloudMediaFiles.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center">
                      No cloud files uploaded yet. Use "Upload to Cloud Storage" above or upload in Shared Media Library.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {cloudMediaFiles.map((mf) => (
                        <div key={mf.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{mf.fileName}</p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {mf.fileType.toUpperCase()} • {(mf.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB •{' '}
                              {new Date(mf.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => void handleDownloadCloudFile(mf)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </button>
                            <button
                              onClick={() => {
                                store.deleteMediaFile(mf.id, mf.storagePath, mf.storageBucket);
                                showToast('Cloud media file deleted.');
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                              title="Delete cloud file"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== 7. GENERATION HISTORY ==================== */}
            {section === 'history' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                        Generation History ({filteredHistory.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Complete audit log of generated videos, images, voiceovers, scripts, captions, SEO tags, and subtitles.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={historySearch}
                          onChange={(e) => setHistorySearch(e.target.value)}
                          placeholder="Search history..."
                          className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <select
                        value={historySort}
                        onChange={(e) => setHistorySort(e.target.value as 'recent' | 'oldest')}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                      >
                        <option value="recent">Recent</option>
                        <option value="oldest">Oldest</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: 'All Projects' },
                      { id: 'images', label: 'Images' },
                      { id: 'videos', label: 'Videos' },
                      { id: 'audio', label: 'Audio' },
                      { id: 'content', label: 'Content' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setHistoryFilter(f.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          historyFilter === f.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
                    No generation history items match your filter.
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                    {filteredHistory.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          {item.previewUrl && item.projectType !== 'audio' ? (
                            <img
                              src={item.previewUrl}
                              alt={item.projectName}
                              className="w-16 h-12 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                            />
                          ) : (
                            <div className="w-16 h-12 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-500 shrink-0">
                              {item.projectType === 'audio' ? (
                                <Mic className="w-5 h-5 text-emerald-600" />
                              ) : item.projectType === 'video' ? (
                                <Video className="w-5 h-5 text-blue-600" />
                              ) : (
                                <FileText className="w-5 h-5 text-purple-600" />
                              )}
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1">
                            {renamingHistoryId === item.id ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={renameHistoryText}
                                  onChange={(e) => setRenameHistoryText(e.target.value)}
                                  className="px-2 py-1 text-xs border border-blue-400 rounded-lg"
                                  autoFocus
                                />
                                <button
                                  onClick={() => handleRenameHistorySave(item.id)}
                                  className="px-2 py-1 bg-blue-600 text-white rounded-lg text-xs font-bold"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {item.projectName}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                              <span className="font-semibold text-slate-700 capitalize">
                                {item.projectType}
                              </span>
                              <span>•</span>
                              <span>{item.toolName}</span>
                              <span>•</span>
                              <span>{new Date(item.createdAt).toLocaleString()}</span>
                              <span>•</span>
                              <span className="font-semibold text-slate-700">
                                {item.usedCredits} Credits
                              </span>
                            </div>

                            {item.outputText && (
                              <p className="text-xs text-slate-600 line-clamp-1 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">
                                {item.outputText}
                              </p>
                            )}
                            {item.errorMessage && (
                              <p className="text-[11px] text-amber-700">{item.errorMessage}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${
                              item.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : item.status === 'refunded'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {item.status}
                          </span>

                          {(item.previewUrl || item.outputText) && (
                            <button
                              onClick={() => handleDownloadHistoryItem(item)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </button>
                          )}

                          <button
                            onClick={() => handleEditHistoryItem(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                          >
                            Edit Again
                          </button>

                          <button
                            onClick={() => {
                              setRenamingHistoryId(item.id);
                              setRenameHistoryText(item.projectName);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                            title="Rename"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              store.deleteHistoryItem(item.id);
                              showToast('History entry deleted.');
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                            title="Delete"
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

            {/* ==================== 8. SAVED TEMPLATES ==================== */}
            {section === 'templates' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                    Saved Studio Templates
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between space-y-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-blue-600">
                            <span>{tpl.category} {tpl.aspectRatio ? `• ${tpl.aspectRatio}` : ''}</span>
                            {tpl.userId !== 'system' && (
                              <button
                                onClick={() => {
                                  store.deleteTemplate(tpl.id);
                                  showToast('Template deleted.');
                                }}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <h4 className="text-sm font-bold text-slate-900">{tpl.title}</h4>
                          <p className="text-xs text-slate-500 leading-relaxed">{tpl.description}</p>
                        </div>
                        <button
                          onClick={() => handleUseTemplate(tpl)}
                          className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                        >
                          Use Template
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Save New Custom Template */}
                <form
                  onSubmit={handleCreateTemplate}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 max-w-2xl"
                >
                  <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                    Create Personal Template Preset
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <input
                      type="text"
                      required
                      value={newTplTitle}
                      onChange={(e) => setNewTplTitle(e.target.value)}
                      placeholder="Template Name (e.g. Hindi Tech Review Hook)"
                      className="px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <select
                      value={newTplCategory}
                      onChange={(e) => setNewTplCategory(e.target.value as any)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="video">Video Preset</option>
                      <option value="image">Image Preset</option>
                      <option value="audio">Audio Preset</option>
                      <option value="content">Content Prompt Preset</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={newTplDesc}
                    onChange={(e) => setNewTplDesc(e.target.value)}
                    placeholder="Preset notes, aspect ratio, or prompt structure..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save Template
                  </button>
                </form>
              </div>
            )}

            {/* ==================== 9. CREDIT WALLET & INVOICES ==================== */}
            {section === 'wallet' && (
              <div className="space-y-6">
                <div className="bg-slate-900 rounded-2xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-800">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                      Available AI Credits Wallet
                    </span>
                    <div className="text-4xl font-black font-['Space_Grotesk'] tabular-nums flex items-center gap-2.5 mt-1">
                      <Coins className="w-8 h-8 text-amber-400" />
                      {user.aiCreditsBalance} Credits
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      Plan: {currentPlan.name} (
                      {currentPlan.id === 'free'
                        ? `${currentPlan.aiCreditsPerMonth} free signup credits`
                        : `${currentPlan.aiCreditsPerMonth} monthly credits`}
                      ) • Auto-refund protection enabled on all AI endpoints.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={onOpenRecharge}
                      className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Top Up Credits
                    </button>
                    <button
                      onClick={onOpenPricing}
                      className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5"
                    >
                      <CreditCard className="w-4 h-4" />
                      Upgrade Plan
                    </button>
                  </div>
                </div>

                {/* Credit Ledger */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                    Credit Ledger & Refunds
                  </h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {creditTransactions.map((tx) => (
                      <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-slate-900">{tx.toolName}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {tx.description} • {new Date(tx.timestamp).toLocaleString()}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <span
                            className={`font-black text-sm ${
                              tx.amount > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {tx.amount > 0 ? `+${tx.amount}` : tx.amount} Credits
                          </span>
                          <span className="block text-[10px] text-slate-400 font-mono">
                            Bal: {tx.balanceAfter}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Subscription Invoices */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                    Subscription & Payment Receipts
                  </h3>
                  {paymentHistory.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      No subscription payments recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {paymentHistory.map((pay) => (
                        <div key={pay.id} className="py-3 flex items-center justify-between gap-4">
                          <div>
                            <p className="font-bold text-slate-900">{pay.planName}</p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Receipt: {pay.receiptId} • Ref: {pay.transactionRef} •{' '}
                              {new Date(pay.timestamp).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-black text-sm text-slate-900 tabular-nums">
                              ₹{pay.amountINR}
                            </span>
                            <button
                              onClick={() => setSelectedReceipt(pay)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {selectedReceipt && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 space-y-4">
                      <div className="text-center pb-3 border-b border-slate-100">
                        <ShieldCheck className="w-9 h-9 text-emerald-600 mx-auto mb-1" />
                        <h3 className="text-base font-extrabold text-slate-900">
                          Vizora Creative Studio Invoice
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Payment Support: {BUSINESS_SUPPORT.phone}
                        </p>
                      </div>
                      <div className="text-xs space-y-2 bg-slate-50 p-4 rounded-xl border border-slate-200 tabular-nums">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Receipt ID:</span>
                          <span className="font-mono font-bold">{selectedReceipt.receiptId}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Transaction Ref:</span>
                          <span className="font-mono">{selectedReceipt.transactionRef}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Date:</span>
                          <span>{new Date(selectedReceipt.timestamp).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Plan:</span>
                          <span className="font-bold">{selectedReceipt.planName}</span>
                        </div>
                        <div className="border-t border-slate-200 pt-2 flex justify-between font-bold text-sm">
                          <span>Total Paid:</span>
                          <span className="text-blue-600">₹{selectedReceipt.amountINR}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => window.print()}
                          className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print
                        </button>
                        <button
                          onClick={() => setSelectedReceipt(null)}
                          className="flex-1 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== 10. ACCOUNT SETTINGS ==================== */}
            {section === 'settings' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
                  <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                    Profile & Account Management
                  </h2>

                  {/* Profile Photo Upload */}
                  <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="w-16 h-16 rounded-2xl object-cover border border-slate-200"
                    />
                    <div className="space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        {avatarUploading ? 'Uploading...' : 'Upload Profile Photo'}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarUpload}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-slate-500">
                        {isSupabaseConfigured()
                          ? 'Uploads directly to Supabase Storage (vizora-media).'
                          : 'Stored locally until Supabase Storage is connected.'}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleUpdateProfile} className="space-y-4 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Display Name</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Phone / WhatsApp</label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="+91 ..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Email Address</label>
                      <input
                        type="email"
                        disabled
                        value={user.email}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-500"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                    >
                      Save Profile Changes
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-5 space-y-6">
                  {/* Change Password */}
                  <form
                    onSubmit={handleChangePassword}
                    className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-xs"
                  >
                    <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk'] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-blue-600" />
                      Security & Change Password
                    </h3>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">New Password</label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Confirm Password</label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                    >
                      Update Password
                    </button>
                  </form>

                  {/* Session Management */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 text-xs">
                    <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                      Session & Workspace Controls
                    </h3>
                    <p className="text-slate-500">
                      Last active: <span className="tabular-nums">{new Date(user.lastLoginAt || user.createdAt).toLocaleString()}</span>
                    </p>
                    <button
                      onClick={() => handleSidebarClick('logout')}
                      className="w-full py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold"
                    >
                      Sign Out Active Session
                    </button>

                    <div className="pt-3 border-t border-slate-100">
                      {!confirmWipeAccount ? (
                        <button
                          onClick={() => setConfirmWipeAccount(true)}
                          className="text-rose-600 font-bold hover:underline"
                        >
                          Reset / Sign Out Workspace
                        </button>
                      ) : (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                          <p className="text-rose-800 font-semibold">
                            Sign out and switch back to guest workspace?
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSidebarClick('logout')}
                              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold"
                            >
                              Confirm
                            </button>
                            <button
                              onClick={() => setConfirmWipeAccount(false)}
                              className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 11. SUPPORT & HELP ==================== */}
            {section === 'support' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                  <h2 className="text-lg font-black text-slate-900 font-['Space_Grotesk']">
                    Submit a Support Ticket
                  </h2>
                  <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Topic</label>
                        <select
                          value={ticketSubject}
                          onChange={(e) => setTicketSubject(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        >
                          <option value="AI Studio & Credits">AI Studio & Credits</option>
                          <option value="Payment & UPI Verification">Payment & UPI Verification</option>
                          <option value="Video Export / Timeline">Video Export / Timeline</option>
                          <option value="Account & Login">Account & Login</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Priority</label>
                        <select
                          value={ticketPriority}
                          onChange={(e) => setTicketPriority(e.target.value as any)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        >
                          <option value="normal">Normal</option>
                          <option value="high">High</option>
                          <option value="urgent">Urgent Billing</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Describe your issue</label>
                      <textarea
                        rows={4}
                        required
                        value={ticketMessage}
                        onChange={(e) => setTicketMessage(e.target.value)}
                        placeholder="Share project name, tool used, or payment UTR..."
                        className="w-full p-3 rounded-xl border border-slate-200"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={ticketSubmitting}
                      className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                    >
                      {ticketSubmitting ? 'Submitting...' : 'Submit Ticket'}
                    </button>
                  </form>

                  <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <a
                      href={BUSINESS_SUPPORT.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 font-bold text-emerald-900"
                    >
                      <MessageSquare className="w-4 h-4 text-emerald-600" />
                      WhatsApp {BUSINESS_SUPPORT.phone}
                    </a>
                    <a
                      href={BUSINESS_SUPPORT.callUrl}
                      className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center gap-2.5 font-bold text-blue-900"
                    >
                      <Phone className="w-4 h-4 text-blue-600" />
                      Call {BUSINESS_SUPPORT.phone}
                    </a>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-6">
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                      My Support Tickets ({supportTickets.length})
                    </h3>
                    {supportTickets.length === 0 ? (
                      <p className="text-xs text-slate-400 py-6 text-center">
                        No tickets submitted yet.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-[300px] overflow-y-auto">
                        {supportTickets.map((t) => (
                          <div key={t.id} className="p-3.5 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">
                                #{t.id} • {t.subject}
                              </span>
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                {t.status}
                              </span>
                            </div>
                            <p className="text-slate-600">{t.message}</p>
                            {t.adminReply && (
                              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-100 text-blue-900">
                                <strong>Support Reply:</strong> {t.adminReply}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 font-['Space_Grotesk']">
                      My Contact Enquiries ({enquiries.length})
                    </h3>
                    {enquiries.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">
                        No contact enquiries submitted under your email yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-[260px] overflow-y-auto">
                        {enquiries.map((enq) => (
                          <div key={enq.id} className="p-3 rounded-xl border border-slate-200 space-y-1 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-blue-700">{enq.enquiryCode}</span>
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                {enq.status.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="font-semibold text-slate-900">{enq.service} • {enq.subject}</p>
                            <p className="text-slate-600">{enq.message}</p>
                            {enq.adminNotes && (
                              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-900">
                                <strong>Admin Response:</strong> {enq.adminNotes}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
