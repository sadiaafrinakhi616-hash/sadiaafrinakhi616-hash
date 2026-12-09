import React from 'react';
import {
  CandlestickChart,
  HelpCircle,
  MoreHorizontal,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type { NavTab } from './Sidebar';

export type MobileNavAction = 'chart' | 'help' | 'profile' | 'leaderboard' | 'more';

interface MobileBottomNavProps {
  activeTab: NavTab;
  leaderboardOpen: boolean;
  helpOpen: boolean;
  moreOpen: boolean;
  activeTradesCount: number;
  onAction: (action: MobileNavAction) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  leaderboardOpen,
  helpOpen,
  moreOpen,
  activeTradesCount,
  onAction,
}) => {
  const items: {
    id: MobileNavAction;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    active: boolean;
    badge?: number;
  }[] = [
    {
      id: 'chart',
      label: 'Chart',
      icon: CandlestickChart,
      active: activeTab === 'trade' && !leaderboardOpen && !helpOpen && !moreOpen,
      badge: activeTradesCount > 0 ? activeTradesCount : undefined,
    },
    {
      id: 'help',
      label: 'Help',
      icon: HelpCircle,
      active: helpOpen,
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: UserCheck,
      active: activeTab === 'profile' || activeTab === 'auth',
    },
    {
      id: 'leaderboard',
      label: 'Top Trader Leaderboard',
      icon: Trophy,
      active: leaderboardOpen,
    },
    {
      id: 'more',
      label: 'More',
      icon: MoreHorizontal,
      active: moreOpen || activeTab === 'transactions',
    },
  ];

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      data-testid="mobile-bottom-nav"
      className="lg:hidden h-[56px] shrink-0 bg-[#0f131b] border-t border-white/[0.08] grid grid-cols-5 items-center px-1 z-30"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isLeaderboard = item.id === 'leaderboard';
        return (
          <button
            key={item.id}
            type="button"
            data-testid={`mobile-nav-${item.id}`}
            aria-label={item.label}
            aria-current={item.active ? 'page' : undefined}
            onClick={() => onAction(item.id)}
            className={`relative h-full flex flex-col items-center justify-center gap-0.5 px-0.5 transition-colors cursor-pointer ${
              item.active ? 'text-[#00c853]' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="relative inline-flex">
              <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              {typeof item.badge === 'number' && (
                <span className="absolute -top-1 -right-2 min-w-[14px] h-3.5 px-1 rounded-full bg-[#00c853] text-[#04140a] text-[9px] font-bold font-mono tabular-nums flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </span>
            {isLeaderboard ? (
              <span className="text-[8.5px] font-semibold leading-[1.08] text-center tracking-tight">
                Top Trader
                <br />
                Leaderboard
              </span>
            ) : (
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
};
