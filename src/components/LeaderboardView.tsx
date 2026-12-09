import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Clock, User, X } from 'lucide-react';
import type { UserProfile } from '../shared/auth';
import {
  formatLeaderboardResetCountdown,
  getLeaderboardWindowBounds,
} from '../shared/leaderboard';
import { formatCurrency, type LeaderboardEntry } from '../shared/trading';

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  user?: UserProfile | null;
  resetAtMs?: number;
  clockOffsetMs?: number;
  onAutoRefresh?: () => void;
  onClose?: () => void;
}

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  bangladesh: 'BD',
  bd: 'BD',
  'united arab emirates': 'AE',
  uae: 'AE',
  ae: 'AE',
  india: 'IN',
  in: 'IN',
  syria: 'SY',
  sy: 'SY',
  pakistan: 'PK',
  pk: 'PK',
  colombia: 'CO',
  co: 'CO',
  venezuela: 'VE',
  ve: 'VE',
  'united states': 'US',
  usa: 'US',
  us: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  gb: 'GB',
  brazil: 'BR',
  br: 'BR',
  indonesia: 'ID',
  id: 'ID',
};

function resolveCountryCode(country?: string | null): string {
  if (!country) return 'BD';
  const normalized = country.trim().toLowerCase();
  if (COUNTRY_NAME_TO_ISO[normalized]) {
    return COUNTRY_NAME_TO_ISO[normalized];
  }
  const upper = country.trim().toUpperCase();
  return upper.length === 2 ? upper : 'BD';
}

function toNumericUserCode(user?: UserProfile | null): string {
  if (!user?.id) return '#97112216';
  let hash = 0;
  for (let i = 0; i < user.id.length; i += 1) {
    hash = (hash * 31 + user.id.charCodeAt(i)) >>> 0;
  }
  const padded = String(10000000 + (hash % 89999999));
  return `#${padded}`;
}

function formatLeaderboardProfit(amount: number): string {
  return amount > 0 ? `+${formatCurrency(amount)}` : formatCurrency(amount);
}

const CountryFlagCircle: React.FC<{ code: string }> = ({ code }) => {
  const c = resolveCountryCode(code);
  const uid = useId().replace(/:/g, '');
  const clipId = `flag-clip-${c}-${uid}`;

  return (
    <svg
      viewBox="0 0 24 24"
      className="w-7 h-7 rounded-full shrink-0 ring-2 ring-[#141923] bg-[#1e2636]"
      aria-label={`${c} flag`}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="12" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {c === 'BD' && (
          <>
            <rect width="24" height="24" fill="#006a4e" />
            <circle cx="11" cy="12" r="5.2" fill="#f42a41" />
          </>
        )}
        {c === 'AE' && (
          <>
            <rect x="0" y="0" width="24" height="8" fill="#00732f" />
            <rect x="0" y="8" width="24" height="8" fill="#ffffff" />
            <rect x="0" y="16" width="24" height="8" fill="#000000" />
            <rect x="0" y="0" width="7" height="24" fill="#ff0000" />
          </>
        )}
        {c === 'IN' && (
          <>
            <rect x="0" y="0" width="24" height="8" fill="#ff9933" />
            <rect x="0" y="8" width="24" height="8" fill="#ffffff" />
            <rect x="0" y="16" width="24" height="8" fill="#138808" />
            <circle cx="12" cy="12" r="2.7" fill="none" stroke="#000080" strokeWidth="1.1" />
            <circle cx="12" cy="12" r="0.8" fill="#000080" />
          </>
        )}
        {c === 'SY' && (
          <>
            <rect x="0" y="0" width="24" height="8" fill="#ce1126" />
            <rect x="0" y="8" width="24" height="8" fill="#ffffff" />
            <rect x="0" y="16" width="24" height="8" fill="#000000" />
            <circle cx="9" cy="12" r="1.4" fill="#007a3d" />
            <circle cx="15" cy="12" r="1.4" fill="#007a3d" />
          </>
        )}
        {c === 'PK' && (
          <>
            <rect x="0" y="0" width="24" height="24" fill="#01411c" />
            <rect x="0" y="0" width="6.5" height="24" fill="#ffffff" />
            <circle cx="14.8" cy="12" r="4.5" fill="#ffffff" />
            <circle cx="16.2" cy="11.2" r="3.8" fill="#01411c" />
          </>
        )}
        {c === 'CO' && (
          <>
            <rect x="0" y="0" width="24" height="12" fill="#fcd116" />
            <rect x="0" y="12" width="24" height="6" fill="#003893" />
            <rect x="0" y="18" width="24" height="6" fill="#ce1126" />
          </>
        )}
        {c === 'VE' && (
          <>
            <rect x="0" y="0" width="24" height="8" fill="#ffcc00" />
            <rect x="0" y="8" width="24" height="8" fill="#00247d" />
            <rect x="0" y="16" width="24" height="8" fill="#cf142b" />
            <circle cx="8.5" cy="12.5" r="0.7" fill="#ffffff" />
            <circle cx="10.8" cy="11.2" r="0.7" fill="#ffffff" />
            <circle cx="13.2" cy="11.2" r="0.7" fill="#ffffff" />
            <circle cx="15.5" cy="12.5" r="0.7" fill="#ffffff" />
          </>
        )}
        {c === 'BR' && (
          <>
            <rect width="24" height="24" fill="#009c3b" />
            <polygon points="12,3 21,12 12,21 3,12" fill="#ffdf00" />
            <circle cx="12" cy="12" r="4.2" fill="#002776" />
          </>
        )}
        {c === 'GB' && (
          <>
            <rect width="24" height="24" fill="#012169" />
            <path d="M0,0 L24,24 M24,0 L0,24" stroke="#ffffff" strokeWidth="4" />
            <path d="M0,0 L24,24 M24,0 L0,24" stroke="#c8102e" strokeWidth="2" />
            <path d="M12,0 V24 M0,12 H24" stroke="#ffffff" strokeWidth="6" />
            <path d="M12,0 V24 M0,12 H24" stroke="#c8102e" strokeWidth="3.5" />
          </>
        )}
        {c === 'US' && (
          <>
            <rect width="24" height="24" fill="#ffffff" />
            <rect y="0" width="24" height="3.5" fill="#b22234" />
            <rect y="7" width="24" height="3.5" fill="#b22234" />
            <rect y="14" width="24" height="3.5" fill="#b22234" />
            <rect y="20.5" width="24" height="3.5" fill="#b22234" />
            <rect width="12" height="12" fill="#3c3b6e" />
          </>
        )}
        {!['BD', 'AE', 'IN', 'SY', 'PK', 'CO', 'VE', 'BR', 'GB', 'US'].includes(c) && (
          <>
            <rect width="24" height="24" fill="#1e293b" />
            <text
              x="12"
              y="15"
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize="8.5"
              fontWeight="700"
              fontFamily="sans-serif"
            >
              {c}
            </text>
          </>
        )}
      </g>
    </svg>
  );
};

interface AvatarStyle {
  kind: 'silhouette' | 'monogram';
  bg: string;
  label?: string;
  accent?: string;
}

const AVATAR_STYLES: Record<string, AvatarStyle> = {
  '#93349294': { kind: 'monogram', bg: 'from-stone-600 to-amber-900', label: '94', accent: 'text-amber-100' },
  'Perfect Trader': { kind: 'silhouette', bg: 'from-sky-400 to-blue-600' },
  'Manirul Islam': { kind: 'silhouette', bg: 'from-sky-400 to-blue-600' },
  '#85239715': { kind: 'monogram', bg: 'from-red-600 to-rose-800', label: '▶', accent: 'text-white' },
  'Stone shooter': { kind: 'monogram', bg: 'from-zinc-700 to-emerald-950', label: 'SS', accent: 'text-emerald-200' },
  'Zafran Wazir': { kind: 'monogram', bg: 'from-amber-500 to-rose-700', label: 'ZW' },
  'Yuvraj Tech': { kind: 'monogram', bg: 'from-slate-800 to-zinc-950', label: 'YT', accent: 'text-sky-300' },
  MAHI: { kind: 'silhouette', bg: 'from-sky-400 to-blue-600' },
  'ZARA TRADER': { kind: 'monogram', bg: 'from-violet-700 to-slate-900', label: 'ZT', accent: 'text-pink-200' },
  '#87468904': { kind: 'silhouette', bg: 'from-sky-400 to-blue-600' },
  'AlveeFX VIP Sukkur': { kind: 'silhouette', bg: 'from-sky-400 to-blue-600' },
  'SSP TRADER': { kind: 'monogram', bg: 'from-lime-700 to-stone-900', label: 'SSP', accent: 'text-lime-200' },
};

const TraderAvatar: React.FC<{ name: string; isCurrentUser?: boolean }> = ({
  name,
  isCurrentUser,
}) => {
  const style = AVATAR_STYLES[name];
  if (isCurrentUser && !style) {
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    return (
      <div className="w-7 h-7 rounded-full ring-2 ring-[#141923] bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shrink-0 text-[10px] font-bold text-white">
        {initials || <User className="w-4 h-4 text-white fill-white/90" aria-hidden="true" />}
      </div>
    );
  }
  if (!style || style.kind === 'silhouette') {
    return (
      <div className="w-7 h-7 rounded-full ring-2 ring-[#141923] bg-gradient-to-b from-sky-400 to-blue-600 flex items-center justify-center shrink-0">
        <User className="w-4 h-4 text-white fill-white/90" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      className={`w-7 h-7 rounded-full ring-2 ring-[#141923] bg-gradient-to-br ${style.bg} flex items-center justify-center shrink-0 text-[9.5px] font-bold tracking-tight ${
        style.accent ?? 'text-white'
      }`}
    >
      {style.label}
    </div>
  );
};

const RankBadge: React.FC<{ rank: number | null }> = ({ rank }) => {
  if (rank === null) {
    return <span className="text-[13px] font-semibold text-rose-400 tabular-nums">-</span>;
  }
  if (rank === 1) {
    return (
      <span
        aria-label="Rank 1"
        className="w-6 h-6 rounded-full bg-gradient-to-b from-[#fde047] to-[#d97706] border border-[#fef08a]/80 shadow-sm flex items-center justify-center text-xs font-extrabold text-[#422006] tabular-nums"
      >
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        aria-label="Rank 2"
        className="w-6 h-6 rounded-full bg-gradient-to-b from-[#f1f5f9] to-[#64748b] border border-white/80 shadow-sm flex items-center justify-center text-xs font-extrabold text-[#0f172a] tabular-nums"
      >
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        aria-label="Rank 3"
        className="w-6 h-6 rounded-full bg-gradient-to-b from-[#fb923c] to-[#9a3412] border border-[#fed7aa]/70 shadow-sm flex items-center justify-center text-xs font-extrabold text-[#431407] tabular-nums"
      >
        3
      </span>
    );
  }
  return (
    <span className="text-[13px] font-semibold text-slate-400 tabular-nums">{rank}</span>
  );
};

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  entries,
  user,
  resetAtMs,
  clockOffsetMs = 0,
  onAutoRefresh,
  onClose,
}) => {
  const [showRatingInfo, setShowRatingInfo] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refreshedForBoundaryRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const adjustedNowMs = nowMs + clockOffsetMs;
  const effectiveResetAtMs =
    typeof resetAtMs === 'number' && Number.isFinite(resetAtMs)
      ? resetAtMs
      : getLeaderboardWindowBounds(adjustedNowMs).nextResetAtMs;
  const remainingResetMs = Math.max(0, effectiveResetAtMs - adjustedNowMs);
  const resetCountdownText = formatLeaderboardResetCountdown(remainingResetMs);

  useEffect(() => {
    if (!onAutoRefresh || typeof resetAtMs !== 'number' || !Number.isFinite(resetAtMs)) {
      return;
    }
    if (adjustedNowMs >= resetAtMs && refreshedForBoundaryRef.current !== resetAtMs) {
      refreshedForBoundaryRef.current = resetAtMs;
      onAutoRefresh();
    }
  }, [adjustedNowMs, resetAtMs, onAutoRefresh]);

  const userEntry = useMemo(
    () => entries.find((entry) => entry.isCurrentUser),
    [entries]
  );

  const topProfitEntries = useMemo(() => {
    const profitable = entries.filter((entry) => entry.netProfit > 0);
    return profitable.slice(0, 50).map((entry, idx) => ({
      ...entry,
      displayRank: idx + 1,
    }));
  }, [entries]);

  const realLiveLossEntries = useMemo(
    () => entries.filter((entry) => entry.tradesCount > 0 && entry.netProfit < 0),
    [entries]
  );

  const userCode = user?.fullName?.trim() ? user.fullName : toNumericUserCode(user);
  const userCountry = resolveCountryCode(user?.country ?? 'BD');
  const userHasActivity = Boolean(userEntry && userEntry.tradesCount > 0);
  const userProfit = userHasActivity ? (userEntry?.netProfit ?? 0) : 0;
  const userPositionText =
    userEntry && userEntry.tradesCount > 0 && userEntry.netProfit > 0
      ? `#${userEntry.rank}`
      : '-';

  return (
    <section
      aria-label="Top Trader Leaderboard"
      data-testid="leaderboard-panel"
      className="h-full w-full bg-gradient-to-b from-[#141925] via-[#111622] to-[#0d111b] flex flex-col overflow-hidden select-none"
    >
      {/* Header Bar matching Quotex Reference Screenshot */}
      <div className="px-4 sm:px-5 pt-4 pb-3 flex items-start justify-between gap-2 shrink-0 border-b border-white/[0.05] bg-gradient-to-b from-[#181f2e]/90 to-transparent">
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to chart"
            className="mt-0.5 w-7 h-7 rounded-full bg-[#1e2636] border border-white/[0.08] text-slate-200 hover:text-white hover:bg-[#273145] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2
              className="text-[18px] sm:text-[20px] font-bold text-white leading-tight tracking-tight truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Top Trader Leaderboard
            </h2>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <p className="text-[12px] sm:text-[13px] font-medium text-slate-400 leading-tight">
                of the Day ($0 start)
              </p>
              <span
                data-testid="leaderboard-reset-timer"
                title="Resets & refreshes to $0.00 automatically every 24 hours (00:00 UTC) for Live Real Accounts"
                className="inline-flex items-center gap-1 text-[10.5px] font-mono tabular-nums text-[#00e676] bg-[#00e676]/12 border border-[#00e676]/25 px-2 py-0.5 rounded-md"
              >
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                {resetCountdownText}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close leaderboard"
          className="w-7 h-7 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4.5 h-4.5" aria-hidden="true" />
        </button>
      </div>

      {/* Top User Live Real Account Position Card & Rating Rule Toggle */}
      <div className="px-4 sm:px-5 pt-3 pb-2.5 space-y-2.5 shrink-0">
        <div
          data-testid="leaderboard-user-card"
          className="bg-gradient-to-br from-[#1d2433] via-[#19202e] to-[#151b28] border border-white/[0.09] shadow-lg shadow-black/25 rounded-xl px-4 py-3.5"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <CountryFlagCircle code={userCountry} />
              <span className="text-[14px] sm:text-[15px] font-semibold text-white truncate">
                {userCode}
              </span>
            </div>
            <span
              data-testid="leaderboard-user-live-pnl"
              className={`text-[15px] font-bold font-mono tabular-nums shrink-0 ${
                userProfit >= 0 ? 'text-[#00e676]' : 'text-[#ff4d6d]'
              }`}
            >
              {userProfit > 0 ? `+${formatCurrency(userProfit)}` : formatCurrency(userProfit)}
            </span>
          </div>

          <div className="border-t border-white/[0.08] my-3" />

          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-slate-400">Your position:</span>
            <span
              data-testid="leaderboard-user-position"
              className="font-bold text-white font-mono tabular-nums"
            >
              {userPositionText}
            </span>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowRatingInfo((prev) => !prev)}
            aria-expanded={showRatingInfo}
            data-testid="leaderboard-rating-toggle"
            className="w-full bg-gradient-to-r from-[#182338] via-[#1c2a44] to-[#182338] hover:from-[#1f2d48] hover:to-[#1f2d48] border border-[#3b82f6]/20 rounded-xl px-4 py-2.5 flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 20" className="w-5 h-4 shrink-0" aria-hidden="true">
              <rect x="2" y="9" width="5" height="9" rx="1" fill="#cbd5e1" />
              <rect x="9.5" y="3" width="5" height="15" rx="1" fill="#fbbf24" />
              <rect x="17" y="11" width="5" height="7" rx="1" fill="#f97316" />
            </svg>
            <span className="text-[13px] font-semibold text-[#4da6ff]">
              How does this rating work?
            </span>
          </button>

          {showRatingInfo && (
            <div
              data-testid="leaderboard-rating-info"
              className="mt-2 bg-[#161e2d] border border-white/[0.08] rounded-xl px-4 py-3 text-xs text-slate-300 leading-relaxed"
            >
              Every 24-hour cycle starts from <strong className="text-white">$0.00</strong>. Live
              Real Account traders who earn the highest net daily profit appear from{' '}
              <strong className="text-white">#1</strong> downward. Demo trades are excluded.
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Clean Single-Line Ranked Rows (24h Net Engine Active Underneath) */}
      <div
        data-testid="leaderboard-rows"
        className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-4 divide-y divide-white/[0.06]"
      >
        {topProfitEntries.length === 0 && realLiveLossEntries.length === 0 && (
          <div
            data-testid="leaderboard-empty-state"
            className="py-8 px-4 text-center rounded-xl border border-dashed border-white/[0.08] bg-white/[0.02] mt-2"
          >
            <p className="text-sm font-semibold text-white">Fresh 24h cycle ($0.00 start)</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              No profitable Live Real Account trades yet in this 24-hour window. Close a winning
              Live trade to rank #1 with your trader name.
            </p>
          </div>
        )}

        {topProfitEntries.map((entry) => {
          const podiumBg =
            entry.displayRank === 1
              ? 'bg-gradient-to-r from-amber-400/[0.09] via-transparent to-transparent'
              : entry.displayRank === 2
                ? 'bg-gradient-to-r from-slate-200/[0.06] via-transparent to-transparent'
                : entry.displayRank === 3
                  ? 'bg-gradient-to-r from-orange-400/[0.06] via-transparent to-transparent'
                  : '';

          return (
            <div
              key={`${entry.displayRank}-${entry.traderName}`}
              data-testid={`leaderboard-row-${entry.displayRank}`}
              className={`py-3 px-1.5 -mx-1 rounded-lg flex items-center justify-between gap-2.5 ${
                entry.isCurrentUser
                  ? 'bg-[#00e676]/12 ring-1 ring-[#00e676]/30'
                  : podiumBg
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-6 flex items-center justify-center shrink-0">
                  <RankBadge rank={entry.displayRank} />
                </div>

                <div className="flex items-center -space-x-2 shrink-0">
                  <CountryFlagCircle code={entry.country} />
                  <TraderAvatar name={entry.traderName} isCurrentUser={entry.isCurrentUser} />
                </div>

                <div className="text-[13.5px] font-semibold text-white truncate flex items-center gap-1 min-w-0">
                  <span className="truncate">{entry.traderName}</span>
                  {entry.displayRank === 1 && (
                    <span className="text-amber-400 text-xs shrink-0" aria-hidden="true">
                      ⚡
                    </span>
                  )}
                </div>
              </div>

              <span className="text-[13.5px] sm:text-[14px] font-bold font-mono tabular-nums text-[#00e676] shrink-0">
                {formatLeaderboardProfit(entry.netProfit)}
              </span>
            </div>
          );
        })}

        {realLiveLossEntries.map((entry, idx) => (
          <div
            key={`loss-${idx}-${entry.traderName}`}
            data-testid={`leaderboard-loss-row-${idx + 1}`}
            className={`py-3 px-1.5 -mx-1 flex items-center justify-between gap-2.5 rounded-lg ${
              entry.isCurrentUser ? 'bg-[#ff4d6d]/12 ring-1 ring-[#ff4d6d]/25' : ''
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-6 flex items-center justify-center shrink-0">
                <RankBadge rank={null} />
              </div>
              <div className="flex items-center -space-x-2 shrink-0">
                <CountryFlagCircle code={entry.country} />
                <TraderAvatar name={entry.traderName} isCurrentUser={entry.isCurrentUser} />
              </div>
              <span className="text-[13.5px] font-medium text-slate-200 truncate">
                {entry.traderName}
              </span>
            </div>
            <span className="text-[13.5px] sm:text-[14px] font-bold font-mono tabular-nums text-[#ff4d6d] shrink-0">
              {formatCurrency(entry.netProfit)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};
