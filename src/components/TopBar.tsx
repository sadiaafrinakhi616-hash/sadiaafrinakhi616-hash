import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  Menu,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Logo } from './Logo';
import { NotificationsPopover } from './NotificationsPopover';
import {
  DEMO_REFILL_TARGET,
  formatCurrency,
  type AccountMode,
  type AdminBroadcastNotification,
} from '../shared/trading';
import type { UserProfile } from '../shared/auth';

interface TopBarProps {
  accountMode: AccountMode;
  balance: number;
  demoBalance: number;
  liveBalance: number;
  activeTradesCount: number;
  user: UserProfile | null;
  switchingAccount?: boolean;
  notifications: AdminBroadcastNotification[];
  readNotificationIds: string[];
  unreadNotificationsCount: number;
  notificationsOpen: boolean;
  onToggleNotifications: () => void;
  onCloseNotifications: () => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onOpenActiveTrades?: () => void;
  onSwitchAccountMode: (mode: AccountMode) => Promise<void>;
  onRefillDemo: () => Promise<void>;
  onNavigateDeposit: () => void;
  onNavigateAuth: (mode: 'login' | 'signup') => void;
  onNavigateProfile: () => void;
  onToggleMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  accountMode,
  balance,
  demoBalance,
  liveBalance,
  activeTradesCount,
  user,
  switchingAccount = false,
  notifications,
  readNotificationIds,
  unreadNotificationsCount,
  notificationsOpen,
  onToggleNotifications,
  onCloseNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onOpenActiveTrades,
  onSwitchAccountMode,
  onRefillDemo,
  onNavigateDeposit,
  onNavigateAuth,
  onNavigateProfile,
  onToggleMobileMenu,
}) => {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [refillingDemo, setRefillingDemo] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!switcherOpen && !notificationsOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        switcherOpen &&
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
      if (
        notificationsOpen &&
        notificationsRef.current &&
        !notificationsRef.current.contains(e.target as Node)
      ) {
        onCloseNotifications();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        onCloseNotifications();
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [switcherOpen, notificationsOpen, onCloseNotifications]);

  const firstName = user?.fullName.trim().split(/\s+/)[0] ?? '';
  const initials = user
    ? user.fullName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  const isLive = accountMode === 'LIVE';

  const handleSelectMode = async (mode: AccountMode) => {
    if (mode !== accountMode) {
      await onSwitchAccountMode(mode);
    }
    setSwitcherOpen(false);
  };

  const handleDemoRefillClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setRefillingDemo(true);
    try {
      await onRefillDemo();
    } finally {
      setRefillingDemo(false);
    }
  };

  return (
    <header className="h-[48px] md:h-[50px] 2xl:h-14 shrink-0 bg-[#151a21] border-b border-white/[0.07] px-2 sm:px-3.5 lg:px-4 2xl:px-5 flex items-center justify-between gap-1.5 sm:gap-2 z-30">
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-label="Toggle navigation menu"
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
        <Logo hideTextOnMobile />
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {activeTradesCount > 0 && (
          <span className="hidden md:inline-block text-xs font-medium text-slate-400 whitespace-nowrap">
            {activeTradesCount} Active {activeTradesCount === 1 ? 'Position' : 'Positions'}
          </span>
        )}

        {/* Demo / Live Account Switcher at Balance */}
        <div className="relative" ref={switcherRef}>
          <button
            type="button"
            onClick={() => setSwitcherOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={switcherOpen}
            aria-label={`Switch account, currently ${isLive ? 'Live' : 'Demo'} account with balance ${formatCurrency(balance)}`}
            data-testid="account-switcher-trigger"
            className={`flex items-center gap-1.5 sm:gap-2.5 bg-[#0b0e11] hover:bg-[#0f1419] border rounded-lg min-h-[34px] px-2 sm:px-3 py-1 sm:py-1.5 transition-colors cursor-pointer ${
              isLive ? 'border-[#00c853]/40' : 'border-[#38bdf8]/40'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2 text-left leading-none">
              <span
                data-testid="active-account-mode"
                className={`inline-flex items-center gap-1 text-[9px] sm:text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${
                  isLive ? 'text-[#00c853]' : 'text-[#38bdf8]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-[#00c853]' : 'bg-[#38bdf8]'}`}
                />
                <span className="sm:hidden">{isLive ? 'LIVE' : 'DEMO'}</span>
                <span className="hidden sm:inline">{isLive ? 'Live Account' : 'Demo Account'}</span>
              </span>
              <span
                data-testid="account-balance"
                className="text-[11px] sm:text-[15px] font-semibold text-white font-mono tabular-nums whitespace-nowrap mt-0.5 sm:mt-0"
              >
                {formatCurrency(balance)}
              </span>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                switcherOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {switcherOpen && (
            <>
              <div
                className="fixed inset-0 bg-black/55 backdrop-blur-[1px] z-40 sm:hidden"
                aria-hidden="true"
                onClick={() => setSwitcherOpen(false)}
              />
              <div
                role="menu"
                aria-label="Trading accounts"
                data-testid="account-switcher-menu"
                className="fixed inset-x-3 top-[54px] mx-auto w-auto max-w-sm sm:mx-0 sm:max-w-none sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-[#151a21] border border-white/[0.14] rounded-xl shadow-2xl shadow-black/80 p-3 sm:p-2.5 z-50 flex flex-col gap-2"
              >
                <div className="px-1.5 pt-0.5 pb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Switch Trading Account
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {switchingAccount ? 'Switching...' : 'Instant'}
                  </span>
                </div>

              {/* Live Account Option */}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={isLive}
                disabled={switchingAccount}
                data-testid="switch-live-account"
                onClick={() => void handleSelectMode('LIVE')}
                className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  isLive
                    ? 'bg-[#00c853]/12 border-[#00c853]/50'
                    : 'bg-[#0b0e11] border-white/[0.08] hover:border-white/[0.2]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#00c853] shrink-0" aria-hidden="true" />
                    <span className="text-xs font-bold text-white">Live Account</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 pl-4">
                    Real-money trading balance
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    data-testid="menu-live-balance"
                    className="text-sm font-mono tabular-nums font-bold text-white"
                  >
                    {formatCurrency(liveBalance)}
                  </span>
                  {isLive && <Check className="w-4 h-4 text-[#00c853]" aria-hidden="true" />}
                </div>
              </button>

              {/* Demo Account Option */}
              <div
                className={`rounded-xl border transition-colors ${
                  !isLive
                    ? 'bg-[#38bdf8]/10 border-[#38bdf8]/50'
                    : 'bg-[#0b0e11] border-white/[0.08] hover:border-white/[0.2]'
                }`}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!isLive}
                  disabled={switchingAccount}
                  data-testid="switch-demo-account"
                  onClick={() => void handleSelectMode('DEMO')}
                  className="w-full flex items-center justify-between gap-3 p-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#38bdf8] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-bold text-white">Demo Account</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 pl-4">
                      Virtual practice funds
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      data-testid="menu-demo-balance"
                      className="text-sm font-mono tabular-nums font-bold text-white"
                    >
                      {formatCurrency(demoBalance)}
                    </span>
                    {!isLive && <Check className="w-4 h-4 text-[#38bdf8]" aria-hidden="true" />}
                  </div>
                </button>

                {demoBalance < DEMO_REFILL_TARGET && (
                  <div className="px-3 pb-2.5 pt-0.5 flex items-center justify-between border-t border-white/[0.06]">
                    <span className="text-[11px] text-slate-400">Practice balance low?</span>
                    <button
                      type="button"
                      disabled={refillingDemo}
                      data-testid="refill-demo-btn"
                      onClick={(e) => void handleDemoRefillClick(e)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#38bdf8] hover:text-white cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${refillingDemo ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{refillingDemo ? 'Refilling...' : 'Refill to $10,000'}</span>
                    </button>
                  </div>
                )}
              </div>

              {isLive && liveBalance < 10 && (
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    onNavigateDeposit();
                  }}
                  className="w-full py-2.5 sm:py-2 rounded-lg bg-[#00c853] hover:bg-[#00e676] text-[#04140a] text-xs font-bold text-center transition-colors cursor-pointer"
                >
                  + Fund Live Account
                </button>
              )}
              </div>
            </>
          )}
        </div>

        {/* Notification Bell with Coral-Red Unread Pill Badge (Desktop & Phone) */}
        <div className="relative shrink-0" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setSwitcherOpen(false);
              onToggleNotifications();
            }}
            aria-label="Open notifications"
            aria-expanded={notificationsOpen}
            data-testid="topbar-notifications-btn"
            className="inline-flex items-center justify-center gap-1.5 h-[34px] sm:h-9 px-2 sm:px-2.5 rounded-lg bg-[#242b38] hover:bg-[#2d3646] border border-white/[0.08] text-white transition-colors cursor-pointer shrink-0"
          >
            <Bell className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
            {unreadNotificationsCount > 0 && (
              <span
                data-testid="topbar-notification-badge"
                className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff5238] text-white text-[10.5px] font-bold font-mono tabular-nums flex items-center justify-center leading-none shadow-sm"
              >
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          <NotificationsPopover
            open={notificationsOpen}
            notifications={notifications}
            readIds={readNotificationIds}
            activeTradesCount={activeTradesCount}
            onClose={onCloseNotifications}
            onMarkRead={onMarkNotificationRead}
            onMarkAllRead={onMarkAllNotificationsRead}
            onOpenActiveTrades={onOpenActiveTrades}
          />
        </div>

        <button
          type="button"
          onClick={onNavigateDeposit}
          data-testid="topbar-deposit-btn"
          className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 md:px-3.5 md:py-2 rounded-lg bg-[#00c853] hover:bg-[#00e676] active:scale-[0.98] text-[#04140a] text-[12px] sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer leading-none min-h-[34px]"
        >
          <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Deposit</span>
        </button>

        {user ? (
          <button
            type="button"
            onClick={onNavigateProfile}
            aria-label={`Open profile for ${user.fullName}`}
            data-testid="topbar-profile-btn"
            className="inline-flex items-center justify-center gap-2 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-lg bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.1] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span className="w-5 h-5 rounded-md bg-[#00c853]/15 text-[#00c853] text-[10px] font-bold flex items-center justify-center shrink-0">
              {initials || <User className="w-3.5 h-3.5" />}
            </span>
            <span className="hidden sm:inline max-w-[96px] truncate">{firstName}</span>
            <span className="hidden sm:inline-flex">
              {user.kycStatus === 'VERIFIED' ? (
                <ShieldCheck className="w-3.5 h-3.5 text-[#00c853] shrink-0" aria-label="Verified" />
              ) : user.kycStatus === 'PENDING_REVIEW' ? (
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-label="Under Review" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Unverified" />
              )}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              aria-label="Log in to account"
              data-testid="topbar-login-btn"
              className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-2 rounded-lg bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.1] text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <User className="w-3.5 h-3.5 sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">Log In</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('signup')}
              data-testid="topbar-signup-btn"
              className="hidden sm:inline-flex items-center px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign Up
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
