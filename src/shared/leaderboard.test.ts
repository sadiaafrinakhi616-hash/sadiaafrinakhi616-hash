import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEADERBOARD_PERIOD_MS,
  buildDailyLeaderboard,
  buildLiveDailyLeaderboard,
  formatLeaderboardResetCountdown,
  generateDailyBaseLeaderboard,
  getLeaderboardWindowBounds,
} from './leaderboard';
import type { ClosedTrade } from './trading';

function makeClosedTrade(overrides: Partial<ClosedTrade>): ClosedTrade {
  return {
    id: 'tr-1',
    symbol: 'EURUSD_OTC',
    pair: 'EUR/USD (OTC)',
    direction: 'UP',
    amount: 100,
    payoutPercent: 92,
    entryPrice: 1.091,
    closePrice: 1.092,
    openedAt: 1_700_000_000_000,
    expiresAt: 1_700_000_030_000,
    settledAt: 1_700_000_030_000,
    durationSeconds: 30,
    outcome: 'WON',
    profitLoss: 92,
    totalReturn: 192,
    ...overrides,
  };
}

test('leaderboard 24-hour window bounds and countdown formatting', () => {
  const dayStart = Date.UTC(2026, 11, 1, 0, 0, 0);
  const midDay = dayStart + 10 * 3600 * 1000 + 15 * 60 * 1000 + 30 * 1000;
  const bounds = getLeaderboardWindowBounds(midDay);

  assert.equal(bounds.periodStartMs, dayStart);
  assert.equal(bounds.nextResetAtMs, dayStart + LEADERBOARD_PERIOD_MS);
  assert.equal(
    formatLeaderboardResetCountdown(bounds.remainingMs),
    '13:44:30'
  );
  assert.equal(formatLeaderboardResetCountdown(0), '00:00:00');
});

test('buildDailyLeaderboard scopes live profits to the current 24h period and refreshes daily standings', () => {
  const day1 = Date.UTC(2026, 11, 1, 14, 0, 0);
  const day2 = day1 + LEADERBOARD_PERIOD_MS;

  const liveTrades: ClosedTrade[] = [
    makeClosedTrade({ id: 'tr-day1', settledAt: day1 - 1000, profitLoss: 2500 }),
  ];

  const duringDay1 = buildDailyLeaderboard(liveTrades, 'Test Trader', day1);
  const userDay1 = duringDay1.entries.find((e) => e.isCurrentUser);
  assert.equal(userDay1?.tradesCount, 1);
  assert.equal(userDay1?.netProfit, 2500);
  assert.equal(duringDay1.resetAtMs, Date.UTC(2026, 11, 2, 0, 0, 0));

  // After 24h boundary passes, previous day's trades automatically reset for the new daily board
  const duringDay2 = buildDailyLeaderboard(liveTrades, 'Test Trader', day2);
  const userDay2 = duringDay2.entries.find((e) => e.isCurrentUser);
  assert.equal(userDay2?.tradesCount, 0);
  assert.equal(userDay2?.netProfit, 0);

  const day1Base = generateDailyBaseLeaderboard(Math.floor(day1 / LEADERBOARD_PERIOD_MS));
  const day2Base = generateDailyBaseLeaderboard(Math.floor(day2 / LEADERBOARD_PERIOD_MS));
  assert.notEqual(day1Base[2].netProfit, day2Base[2].netProfit);
});

import { validateAdminNotificationInput } from './trading';

test('buildLiveDailyLeaderboard tracks both 24h gross profit and 24h gross loss alongside net P/L', () => {
  const now = Date.UTC(2026, 11, 4, 15, 30, 0);
  const res = buildLiveDailyLeaderboard(
    [
      {
        id: 'u-mixed',
        traderName: 'Mixed Live',
        country: 'BD',
        liveClosedTrades: [
          makeClosedTrade({ id: 'm1', settledAt: now - 8000, outcome: 'WON', profitLoss: 300 }),
          makeClosedTrade({ id: 'm2', settledAt: now - 4000, outcome: 'LOST', profitLoss: -120 }),
        ],
        isCurrentUser: true,
      },
    ],
    now
  );

  const mixed = res.entries.find((e) => e.traderName === 'Mixed Live');
  assert.ok(mixed);
  assert.equal(mixed.grossProfit24h, 300);
  assert.equal(mixed.grossLoss24h, 120);
  assert.equal(mixed.netProfit, 180);

  const base = generateDailyBaseLeaderboard(Math.floor(now / LEADERBOARD_PERIOD_MS));
  assert.ok((base[0].grossProfit24h ?? 0) > base[0].netProfit);
  assert.ok((base[0].grossLoss24h ?? 0) > 0);
});

test('validateAdminNotificationInput sanitizes valid alerts and rejects invalid payloads', () => {
  const badTitle = validateAdminNotificationInput({ title: 'A', message: 'Hello', category: 'INFO' });
  assert.equal(badTitle.valid, false);

  const badMsg = validateAdminNotificationInput({ title: 'Update', message: 'Hi', category: 'INFO' });
  assert.equal(badMsg.valid, false);

  const ok = validateAdminNotificationInput({
    title: '  Weekend   Bonus  ',
    message: 'Deposit $50 today for instant credit.',
    category: 'PROMO',
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.normalized.title, 'Weekend Bonus');
    assert.equal(ok.normalized.category, 'PROMO');
  }
});

test('buildLiveDailyLeaderboard starts from $0 each 24h day and ranks profitable live traders #1 descending', () => {
  const now = Date.UTC(2026, 11, 4, 12, 0, 0);
  const res = buildLiveDailyLeaderboard(
    [
      {
        id: 'u-top',
        traderName: 'Rahim Live',
        country: 'BD',
        liveClosedTrades: [
          makeClosedTrade({ id: 'l1', settledAt: now - 5000, profitLoss: 184.5 }),
        ],
        isCurrentUser: true,
      },
      {
        id: 'u-second',
        traderName: 'Karim Live',
        country: 'BD',
        liveClosedTrades: [
          makeClosedTrade({ id: 'l2', settledAt: now - 4000, profitLoss: 92 }),
        ],
      },
      {
        id: 'u-zero',
        traderName: 'Idle Trader',
        country: 'US',
        liveClosedTrades: [],
      },
      {
        id: 'u-loser',
        traderName: 'Loss Live Trader',
        country: 'IN',
        liveClosedTrades: [
          makeClosedTrade({ id: 'l3', settledAt: now - 3000, outcome: 'LOST', profitLoss: -350 }),
        ],
      },
    ],
    now
  );

  // Even a $184.50 daily profit starts from $0 and takes Rank #1 when highest today
  assert.equal(res.entries[0].traderName, 'Rahim Live');
  assert.equal(res.entries[0].rank, 1);
  assert.equal(res.entries[0].netProfit, 184.5);

  // Second live earner ranks #2 directly below #1
  assert.equal(res.entries[1].traderName, 'Karim Live');
  assert.equal(res.entries[1].rank, 2);
  assert.equal(res.entries[1].netProfit, 92);

  // Idle non-current trader with $0 profit is not listed on the board
  assert.equal(
    res.entries.find((e) => e.traderName === 'Idle Trader'),
    undefined
  );

  // Real account loss is recorded with negative netProfit strictly after profitable ranks
  const loser = res.entries.find((e) => e.traderName === 'Loss Live Trader');
  assert.ok(loser);
  assert.equal(loser.netProfit, -350);
  assert.equal(loser.rank, 3);

  // Next 24h cycle resets cleanly back to empty profitable rankings ($0 baseline)
  const nextCycle = buildLiveDailyLeaderboard(
    [
      {
        id: 'u-top',
        traderName: 'Rahim Live',
        country: 'BD',
        liveClosedTrades: [
          makeClosedTrade({ id: 'l1', settledAt: now - 5000, profitLoss: 184.5 }),
        ],
        isCurrentUser: true,
      },
    ],
    now + LEADERBOARD_PERIOD_MS
  );
  assert.equal(nextCycle.entries.length, 1);
  assert.equal(nextCycle.entries[0].netProfit, 0);
  assert.equal(nextCycle.entries[0].tradesCount, 0);
});
