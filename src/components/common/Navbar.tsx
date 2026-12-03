import React, { useState } from 'react';
import {
  Video,
  Image as ImageIcon,
  Mic,
  Wand2,
  Tag,
  LayoutDashboard,
  ShieldAlert,
  Menu,
  X,
  CreditCard,
  LogOut,
  User as UserIcon,
  HelpCircle,
  Coins,
  UserPlus,
  Palette,
  AudioWaveform,
  Bot,
  FolderOpen,
  ChevronDown,
} from 'lucide-react';
import { useVizoraStore } from '../../lib/store';
import { VIZORA_LOGO_URL } from '../../lib/constants';

interface NavbarProps {
  currentTab: string;
  onNavigate: (tab: string) => void;
  onOpenAuth: (mode?: 'login' | 'signup') => void;
  onOpenRecharge: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onNavigate,
  onOpenAuth,
  onOpenRecharge,
}) => {
  const { user, currentPlan, store } = useVizoraStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const navLinks = [
    { id: 'home', label: 'Home' },
    { id: 'design-studio', label: 'Design', icon: Palette },
    { id: 'video-editor', label: 'Video', icon: Video },
    { id: 'voice-studio', label: 'AI Voice', icon: AudioWaveform },
    { id: 'photo-editor', label: 'Photo', icon: ImageIcon },
    { id: 'ai-tools', label: 'AI Tools', icon: Wand2, highlight: true },
    { id: 'ai-assistant', label: 'Assistant', icon: Bot },
    { id: 'pricing', label: 'Pricing', icon: Tag },
  ];

  const extraLinks = [
    { id: 'media-library', label: 'Media Library', icon: FolderOpen },
    { id: 'audio-editor', label: 'Audio Waveform Editor', icon: Mic },
    { id: 'about', label: 'About Us', icon: ShieldAlert },
    { id: 'contact', label: 'Contact & Support', icon: HelpCircle },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Logo */}
          <div
            onClick={() => {
              onNavigate('home');
              setMobileMenuOpen(false);
            }}
            className="flex items-center cursor-pointer group shrink-0 bg-white rounded-xl py-0.5 pr-1"
            title="Vizora Creative Studio — Create • Edit • Transform"
          >
            <img
              src={VIZORA_LOGO_URL}
              alt="Vizora Creative Studio"
              className="h-10 sm:h-11 w-auto object-contain group-hover:scale-[1.02] transition-transform"
            />
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-0.5">
            {navLinks.map((item) => {
              const isActive = currentTab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setMoreOpen(false);
                    onNavigate(item.id);
                  }}
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  } ${item.highlight && !isActive ? 'text-purple-700 font-bold' : ''}`}
                >
                  {Icon && <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-blue-600' : ''}`} />}
                  {item.label}
                </button>
              );
            })}

            <div className="relative">
              <button
                onClick={() => setMoreOpen((v) => !v)}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${
                  extraLinks.some((e) => e.id === currentTab)
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                More <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {moreOpen && (
                <div className="absolute left-0 mt-2 w-52 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50">
                  {extraLinks.map((ex) => {
                    const ExIcon = ex.icon;
                    return (
                      <button
                        key={ex.id}
                        onClick={() => {
                          onNavigate(ex.id);
                          setMoreOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center gap-2 hover:bg-slate-50 ${
                          currentTab === ex.id ? 'text-blue-700 bg-blue-50/50' : 'text-slate-700'
                        }`}
                      >
                        <ExIcon className="w-3.5 h-3.5 text-slate-500" />
                        {ex.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Right Action Icons & Auth */}
          <div className="flex items-center gap-2 shrink-0">
            {/* AI Credits Badge */}
            <button
              onClick={onOpenRecharge}
              title="Click to view AI Credits Wallet or Top Up"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-purple-50 to-blue-50 border border-purple-200/80 text-purple-700 text-xs font-bold hover:border-purple-300 transition-all whitespace-nowrap shrink-0 tabular-nums"
            >
              <Coins className="w-4 h-4 text-amber-500" />
              <span>{user.aiCreditsBalance}</span>
              <span className="text-[10px] text-purple-600 uppercase tracking-wider hidden sm:inline">
                Credits
              </span>
            </button>

            {/* Dashboard shortcut */}
            <button
              onClick={() => onNavigate('dashboard')}
              className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                currentTab === 'dashboard'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
              title="Customer Dashboard"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span className="hidden md:inline">Dashboard</span>
            </button>

            {/* Admin Panel Button */}
            <button
              onClick={() => onNavigate('admin')}
              className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                currentTab === 'admin'
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'text-purple-700 hover:bg-purple-50 border border-purple-200'
              }`}
              title="Admin Portal"
            >
              <ShieldAlert className="w-4 h-4" />
              <span className="hidden xl:inline">Admin</span>
            </button>

            {/* User Dropdown / Login */}
            {user.id !== 'usr_guest' ? (
              <div className="relative">
                <button
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  className="flex items-center gap-2 p-1 rounded-full hover:ring-2 hover:ring-blue-400 transition-all"
                >
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-8 h-8 rounded-full object-cover border border-slate-300 shadow-xs"
                  />
                </button>

                {userDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50">
                    <div className="px-4 py-2 border-b border-slate-100">
                      <p className="text-xs font-bold text-slate-900 truncate">{user.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-100 text-blue-700">
                        {currentPlan.name}
                      </span>
                    </div>

                    <button
                      onClick={() => {
                        onNavigate('dashboard');
                        setUserDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <LayoutDashboard className="w-4 h-4 text-slate-500" />
                      Customer Dashboard & Projects
                    </button>

                    <button
                      onClick={() => {
                        onOpenRecharge();
                        setUserDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Coins className="w-4 h-4 text-amber-500" />
                      Credit Wallet ({user.aiCreditsBalance} Credits)
                    </button>

                    <button
                      onClick={() => {
                        onNavigate('pricing');
                        setUserDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <CreditCard className="w-4 h-4 text-emerald-600" />
                      Upgrade Subscription
                    </button>

                    <div className="border-t border-slate-100 my-1" />

                    <button
                      onClick={() => {
                        void store.logout();
                        setUserDropdownOpen(false);
                        onNavigate('home');
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" />
                      Secure Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 transition-all whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  Login
                </button>
                <button
                  onClick={() => onOpenAuth('signup')}
                  className="hidden sm:flex px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm items-center gap-1 transition-all whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Create Account
                </button>
              </div>
            )}

            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 pt-3 pb-4 space-y-1">
          <div className="pb-2.5 mb-2 border-b border-slate-100 flex items-center justify-between">
            <img
              src={VIZORA_LOGO_URL}
              alt="Vizora Creative Studio"
              className="h-9 w-auto object-contain"
            />
          </div>
          {[...navLinks, ...extraLinks].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2.5 ${
                  currentTab === item.id
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {Icon && <Icon className="w-4 h-4" />}
                {item.label}
              </button>
            );
          })}
          <div className="border-t border-slate-100 pt-2 flex flex-col gap-2">
            <button
              onClick={() => {
                onNavigate('dashboard');
                setMobileMenuOpen(false);
              }}
              className="w-full py-2 px-3 rounded-lg bg-slate-100 text-slate-800 text-sm font-semibold flex items-center gap-2"
            >
              <LayoutDashboard className="w-4 h-4 text-blue-600" />
              Customer Dashboard
            </button>
            <button
              onClick={() => {
                onNavigate('admin');
                setMobileMenuOpen(false);
              }}
              className="w-full py-2 px-3 rounded-lg bg-purple-50 text-purple-700 text-sm font-semibold flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4 text-purple-600" />
              Admin Management Portal
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
