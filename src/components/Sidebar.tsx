import React from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CandlestickChart,
  Handshake,
  LogIn,
  Maximize2,
  Minimize2,
  ReceiptText,
  Settings,
  ShieldCheck,
  Trophy,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { UserProfile } from '../shared/auth';
import { isOwnerAdminEmail } from '../shared/auth';
import { getUiText, type PlatformLanguage } from '../utils/platformSettings';

export type NavTab =
  | 'trade'
  | 'deposit'
  | 'withdraw'
  | 'transactions'
  | 'leaderboard'
  | 'profile'
  | 'auth';

interface SidebarProps {
  activeTab: NavTab;
  leaderboardOpen?: boolean;
  settingsOpen?: boolean;
  onToggleSettings?: () => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  language?: PlatformLanguage;
  onSelectTab: (tab: NavTab) => void;
  onOpenAdmin: () => void;
  onOpenAffiliate?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activeTradesCount: number;
  user: UserProfile | null;
  onNavigateAuth: (mode: 'login' | 'signup') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  leaderboardOpen = false,
  settingsOpen = false,
  onToggleSettings,
  soundEnabled = true,
  onToggleSound,
  isFullscreen = false,
  onToggleFullscreen,
  language = 'en',
  onSelectTab,
  onOpenAdmin,
  onOpenAffiliate,
  mobileOpen,
  onCloseMobile,
  activeTradesCount,
  user,
  onNavigateAuth,
}) => {
  const labels = getUiText(language);
  const canAccessAdmin = isOwnerAdminEmail(user?.email);

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'trade', label: labels.trade, icon: CandlestickChart },
    { id: 'deposit', label: labels.deposit, icon: ArrowDownToLine },
    { id: 'withdraw', label: labels.withdraw, icon: ArrowUpFromLine },
    { id: 'transactions', label: labels.transactions, icon: ReceiptText },
    { id: 'leaderboard', label: labels.leaderboard, icon: Trophy },
    { id: 'profile', label: labels.profile, icon: UserCheck },
  ];

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const navContent = (
    <nav aria-label="Primary Navigation" className="flex flex-col gap-1 2xl:gap-1.5 p-1.5 2xl:p-2 flex-1 min-h-0">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.id === 'leaderboard'
            ? leaderboardOpen
            : (activeTab === item.id &&
                !(item.id === 'trade' && (leaderboardOpen || settingsOpen))) ||
              (item.id === 'profile' && activeTab === 'auth');
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelect(item.id)}
            aria-label={item.label}
            aria-current={isActive ? 'page' : undefined}
            className={`group relative flex lg:flex-col items-center lg:justify-center gap-3 lg:gap-1 px-3.5 py-2.5 lg:px-1 lg:py-1.5 2xl:py-2.5 rounded-xl text-left lg:text-center transition-colors cursor-pointer whitespace-nowrap lg:whitespace-normal shrink-0 ${
              isActive
                ? 'bg-[#00c853]/12 text-[#00c853] border border-[#00c853]/30'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
            }`}
          >
            <Icon className="w-[18px] h-[18px] 2xl:w-5 2xl:h-5 shrink-0" aria-hidden="true" />
            <span className="text-[13px] lg:text-[9px] 2xl:text-[10px] font-medium leading-none lg:leading-[1.12] whitespace-nowrap lg:whitespace-normal lg:text-center">
              {item.label}
            </span>
            {item.id === 'trade' && activeTradesCount > 0 && (
              <span className="ml-auto lg:ml-0 lg:absolute lg:top-1 lg:right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#00c853] text-[#04140a] text-[10px] font-bold font-mono tabular-nums flex items-center justify-center ring-2 ring-[#151a21]">
                {activeTradesCount}
              </span>
            )}
            {item.id === 'profile' && user && user.kycStatus !== 'VERIFIED' && (
              <span
                aria-hidden="true"
                className={`ml-auto lg:ml-0 lg:absolute lg:top-1.5 lg:right-1.5 w-2 h-2 rounded-full ${
                  user.kycStatus === 'PENDING_REVIEW' ? 'bg-amber-400' : 'bg-slate-400'
                }`}
              />
            )}
          </button>
        );
      })}

      {/* Bottom Utility Cluster matching Quotex Sidebar (Fullscreen, Sound, Settings + Owner Admin) */}
      <div className="mt-auto pt-2.5 border-t border-white/[0.06] flex flex-col gap-1.5">
        <div className="grid grid-cols-3 lg:grid-cols-2 gap-1.5 px-0.5">
          {onToggleFullscreen && (
            <button
              type="button"
              data-testid="sidebar-fullscreen-btn"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen}
              className="h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}

          {onToggleSound && (
            <button
              type="button"
              data-testid="sidebar-sound-btn"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              aria-label={soundEnabled ? 'Mute trade sounds' : 'Unmute trade sounds'}
              aria-pressed={!soundEnabled}
              className={`h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                soundEnabled
                  ? 'text-slate-300 hover:text-white hover:bg-white/[0.07]'
                  : 'text-slate-500 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}

          {onToggleSettings && (
            <button
              type="button"
              data-testid="sidebar-settings-btn"
              onClick={() => {
                onToggleSettings();
                onCloseMobile();
              }}
              title={labels.settings}
              aria-label="Open platform settings"
              aria-pressed={settingsOpen}
              className={`h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                settingsOpen
                  ? 'bg-[#0284c7]/20 text-white border border-[#0284c7]/50'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          {canAccessAdmin && (
            <button
              type="button"
              data-testid="sidebar-admin-btn"
              onClick={() => {
                onOpenAdmin();
                onCloseMobile();
              }}
              title={labels.admin}
              aria-label="Open owner admin panel"
              className="hidden lg:flex h-9 rounded-lg items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {onOpenAffiliate && (
          <button
            type="button"
            data-testid="sidebar-affiliate-btn"
            onClick={() => {
              onOpenAffiliate();
              onCloseMobile();
            }}
            title="Partner Program"
            aria-label="Open affiliate partner program"
            className="w-full flex lg:flex-col items-center lg:justify-center gap-3 lg:gap-1 px-3.5 py-2.5 lg:px-1 lg:py-1.5 rounded-xl text-left lg:text-center text-slate-400 hover:text-[#00c853] hover:bg-white/[0.05] border border-transparent transition-colors cursor-pointer"
          >
            <Handshake className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-[13px] lg:text-[9px] font-medium leading-none whitespace-nowrap">
              Partners
            </span>
          </button>
        )}

        {canAccessAdmin && (
          <button
            type="button"
            data-testid="mobile-drawer-admin-btn"
            onClick={() => {
              onOpenAdmin();
              onCloseMobile();
            }}
            className="lg:hidden w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left text-slate-400 hover:text-white hover:bg-white/[0.05] border border-transparent transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-[13px] font-medium leading-none whitespace-nowrap">
              {labels.admin}
            </span>
          </button>
        )}
      </div>
    </nav>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden lg:flex lg:flex-col w-[74px] 2xl:w-[84px] shrink-0 bg-[#151a21] border-r border-white/[0.07]">
        {navContent}
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#151a21] border-r border-white/[0.08] flex flex-col h-full z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.07]">
              <span
                className="text-base font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Navigation
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {navContent}
            {!user && (
              <div className="p-3 border-t border-white/[0.07] flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigateAuth('login');
                    onCloseMobile();
                  }}
                  className="h-10 rounded-xl bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.1] text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>Log In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigateAuth('signup');
                    onCloseMobile();
                  }}
                  className="h-10 rounded-xl bg-[#00c853] hover:bg-[#00e676] text-[#04140a] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Sign Up</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
};

