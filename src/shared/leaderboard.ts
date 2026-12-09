import type { ClosedTrade, LeaderboardEntry } from './trading.ts';

export const LEADERBOARD_PERIOD_MS = 24 * 60 * 60 * 1000;

interface BaseTraderTemplate {
  traderName: string;
  country: string;
  baseWinRate: number;
  baseTrades: number;
  baseProfit: number;
}

const DAILY_TRADER_TEMPLATES: readonly BaseTraderTemplate[] = [
  { traderName: '#93349294', country: 'PK', baseWinRate: 85.4, baseTrades: 422, baseProfit: 30000 },
  { traderName: 'Perfect Trader', country: 'PK', baseWinRate: 83.1, baseTrades: 374, baseProfit: 30000 },
  { traderName: 'Manirul Islam', country: 'BD', baseWinRate: 80.2, baseTrades: 318, baseProfit: 28351.94 },
  { traderName: '#85239715', country: 'IN', baseWinRate: 77.6, baseTrades: 294, baseProfit: 19560.0 },
  { traderName: 'Stone shooter', country: 'BD', baseWinRate: 76.8, baseTrades: 286, baseProfit: 19440.0 },
  { traderName: 'Zafran Wazir', country: 'PK', baseWinRate: 75.5, baseTrades: 268, baseProfit: 19040.0 },
  { traderName: 'Yuvraj Tech', country: 'IN', baseWinRate: 74.2, baseTrades: 245, baseProfit: 18002.0 },
  { traderName: 'MAHI', country: 'IN', baseWinRate: 72.1, baseTrades: 224, baseProfit: 15200.0 },
  { traderName: 'ZARA TRADER', country: 'IN', baseWinRate: 71.4, baseTrades: 214, baseProfit: 14960.0 },
  { traderName: '#87468904', country: 'CO', baseWinRate: 70.3, baseTrades: 198, baseProfit: 14330.0 },
  { traderName: 'AlveeFX VIP Sukkur', country: 'BD', baseWinRate: 69.6, baseTrades: 190, baseProfit: 14141.0 },
  { traderName: 'SSP TRADER', country: 'PK', baseWinRate: 68.4, baseTrades: 176, baseProfit: 12979.73 },
] as const;

export interface LeaderboardWindowBounds {
  dayIndex: number;
  periodStartMs: number;
  nextResetAtMs: number;
  remainingMs: number;
}

export interface LiveTraderParticipant {
  id: string;
  traderName: string;
  country: string;
  /** Strictly live real-account settled trades. Demo trades must never be passed here. */
  liveClosedTrades: readonly ClosedTrade[];
  isCurrentUser?: boolean;
}

export function getLeaderboardWindowBounds(nowMs: number = Date.now()): LeaderboardWindowBounds {
  const safeNow = Number.isFinite(nowMs) ? Math.max(0, nowMs) : Date.now();
  const dayIndex = Math.floor(safeNow / LEADERBOARD_PERIOD_MS);
  const periodStartMs = dayIndex * LEADERBOARD_PERIOD_MS;
  const nextResetAtMs = (dayIndex + 1) * LEADERBOARD_PERIOD_MS;
  return {
    dayIndex,
    periodStartMs,
    nextResetAtMs,
    remainingMs: Math.max(0, nextResetAtMs - safeNow),
  };
}

function deterministicDayFactor(dayIndex: number, rowIndex: number): number {
  const x = Math.sin((dayIndex + 1) * 19.371 + (rowIndex + 1) * 47.13) * 43758.5453;
  return x - Math.floor(x); // in [0, 1)
}

export function generateDailyBaseLeaderboard(
  dayIndex: number
): Omit<LeaderboardEntry, 'rank'>[] {
  return DAILY_TRADER_TEMPLATES.map((tpl, idx) => {
    const jitter = deterministicDayFactor(dayIndex, idx);
    // Keep top-2 elite tier above $30k with subtle daily variation; refresh lower ranks dynamically each 24h day
    const dailyProfit =
      tpl.baseProfit >= 30000
        ? Math.round((30000 + jitter * 4500) * 100) / 100
        : Math.round(tpl.baseProfit * (0.88 + jitter * 0.24) * 100) / 100;
    const tradesOffset = Math.round((jitter - 0.5) * 44);
    const winRateOffset = Math.round((jitter - 0.5) * 40) / 10;
    const winRate = Math.max(
      52,
      Math.min(92, Math.round((tpl.baseWinRate + winRateOffset) * 10) / 10)
    );
    const lossRatio = ((100 - winRate) / Math.max(25, winRate)) * 0.42;
    const grossLoss24h = Math.round(dailyProfit * lossRatio * 100) / 100;
    const grossProfit24h = Math.round((dailyProfit + grossLoss24h) * 100) / 100;
    return {
      traderName: tpl.traderName,
      country: tpl.country,
      winRate,
      tradesCount: Math.max(40, tpl.baseTrades + tradesOffset),
      netProfit: dailyProfit,
      grossProfit24h,
      grossLoss24h,
    };
  });
}

function summarizeLiveParticipant(
  participant: LiveTraderParticipant,
  bounds: LeaderboardWindowBounds
): Omit<LeaderboardEntry, 'rank'> {
  const dailyLiveTrades = participant.liveClosedTrades.filter(
    (t) => t.settledAt >= bounds.periodStartMs && t.settledAt < bounds.nextResetAtMs
  );
  const tradesCount = dailyLiveTrades.length;
  const wins = dailyLiveTrades.filter((t) => t.outcome === 'WON').length;
  const winRate = tradesCount > 0 ? Math.round((wins / tradesCount) * 1000) / 10 : 0;
  let grossProfit24h = 0;
  let grossLoss24h = 0;
  for (const t of dailyLiveTrades) {
    if (t.profitLoss > 0) grossProfit24h += t.profitLoss;
    else if (t.profitLoss < 0) grossLoss24h += Math.abs(t.profitLoss);
  }
  grossProfit24h = Math.round(grossProfit24h * 100) / 100;
  grossLoss24h = Math.round(grossLoss24h * 100) / 100;
  const netProfit = Math.round((grossProfit24h - grossLoss24h) * 100) / 100;

  return {
    traderName: participant.traderName,
    country: participant.country || 'BD',
    winRate,
    tradesCount,
    netProfit,
    grossProfit24h,
    grossLoss24h,
    isCurrentUser: participant.isCurrentUser,
  };
}

/**
 * Builds the 24-hour UTC Daily Leaderboard exclusively from LIVE Real Account closed trades.
 * - Starts every 24h cycle from $0.00.
 * - Demo account wins/losses are strictly excluded.
 * - Real live accounts with highest positive net daily profit rank #1, #2, #3, ... descending.
 * - Real live accounts with net losses remain recorded with negative netProfit below profitable ranks.
 */
export function buildLiveDailyLeaderboard(
  participants: readonly LiveTraderParticipant[],
  nowMs: number = Date.now()
): { entries: LeaderboardEntry[]; resetAtMs: number; periodStartMs: number } {
  const bounds = getLeaderboardWindowBounds(nowMs);
  const realSummaries = participants.map((p) => summarizeLiveParticipant(p, bounds));

  // Include active live traders (those who closed >=1 live trade today) + keep current user card summary
  const activeRealWinners = realSummaries.filter((s) => s.tradesCount > 0 && s.netProfit > 0);
  const activeRealLosers = realSummaries.filter((s) => s.tradesCount > 0 && s.netProfit <= 0);
  const currentUserNoTrades = realSummaries.find((s) => s.isCurrentUser && s.tradesCount === 0);

  activeRealWinners.sort((a, b) => {
    if (b.netProfit !== a.netProfit) return b.netProfit - a.netProfit;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    return b.tradesCount - a.tradesCount;
  });

  // Sort losing real accounts descending (smallest loss above deepest loss)
  activeRealLosers.sort((a, b) => b.netProfit - a.netProfit);

  const combined: Omit<LeaderboardEntry, 'rank'>[] = [
    ...activeRealWinners,
    ...activeRealLosers,
    ...(currentUserNoTrades ? [currentUserNoTrades] : []),
  ];

  const entries: LeaderboardEntry[] = combined.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  return {
    entries,
    resetAtMs: bounds.nextResetAtMs,
    periodStartMs: bounds.periodStartMs,
  };
}

/** Convenience single-user live leaderboard wrapper preserving existing test ergonomics. */
export function buildDailyLeaderboard(
  liveClosedTrades: readonly ClosedTrade[],
  currentUserLabel = 'You (Active Trader)',
  nowMs: number = Date.now(),
  country = 'BD'
): { entries: LeaderboardEntry[]; resetAtMs: number; periodStartMs: number } {
  return buildLiveDailyLeaderboard(
    [
      {
        id: 'current-user',
        traderName: currentUserLabel,
        country,
        liveClosedTrades,
        isCurrentUser: true,
      },
    ],
    nowMs
  );
}

export function formatLeaderboardResetCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
