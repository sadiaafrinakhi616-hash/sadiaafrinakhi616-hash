import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SmoothOTCEngine,
  clampCandleWicks,
  clampTickDelta,
  computeNextOtcPrice,
  getQuotexTickBounds,
  resolveActiveRegimePhase,
  resolveLedgerSettlementPrice,
  resolveOtcSettlementPrice,
  summarizeOtcExposure,
} from './otcEngine';
import { buildSmoothHistory } from '../server/marketEngine';
import { mergeCandleBar, mergeLiveTickIntoOtcCandles } from '../utils/candles';
import {
  ASSET_MAP,
  DEFAULT_ASSET_PAYOUTS,
  DEFAULT_OTC_CONTROLS,
  OTC_SYMBOLS,
  isValidOtcMarketPattern,
  type ActiveTrade,
} from './trading';

function makeOtcTrade(overrides: Partial<ActiveTrade>): ActiveTrade {
  const now = 1_700_000_000_000;
  return {
    id: 'tr-1',
    symbol: 'EURUSD_OTC',
    pair: 'EUR/USD (OTC)',
    direction: 'UP',
    amount: 100,
    payoutPercent: 92,
    entryPrice: 1.09135,
    openedAt: now,
    expiresAt: now + 30_000,
    durationSeconds: 30,
    ...overrides,
  };
}

test('all 9 user currency pairs default to Simple Mode (NEUTRAL) so Live trades never counter-steer by default', () => {
  const expected = [
    'EURUSD_OTC',
    'GBPUSD_OTC',
    'USDJPY_OTC',
    'EURJPY_OTC',
    'CADJPY_OTC',
    'USDCAD_OTC',
    'EURCAD_OTC',
    'USDBRL_OTC',
    'USDMXN_OTC',
  ] as const;
  assert.equal(OTC_SYMBOLS.length, expected.length);
  for (const sym of expected) {
    assert.ok(ASSET_MAP[sym], `Missing asset config for ${sym}`);
    assert.ok(ASSET_MAP[sym].pair.includes('(OTC)'), `Expected (OTC) label on ${sym}`);
    assert.ok(DEFAULT_OTC_CONTROLS[sym], `Missing OTC control default for ${sym}`);
    assert.equal(
      DEFAULT_OTC_CONTROLS[sym].controlMode,
      'NEUTRAL',
      `Expected ${sym} to default to Simple Mode (NEUTRAL)`
    );
    assert.ok(DEFAULT_ASSET_PAYOUTS[sym] >= 80);
  }
});

test('Simple Mode (NEUTRAL) stays completely fair regardless of Live UP or DOWN trade sizes', () => {
  const now = 1_700_000_000_000;
  const heavyUpTrades: ActiveTrade[] = [
    makeOtcTrade({ id: 't-up-500', direction: 'UP', amount: 500, entryPrice: 1.09135, expiresAt: now + 30_000 }),
    makeOtcTrade({ id: 't-down-200', direction: 'DOWN', amount: 200, entryPrice: 1.09135, expiresAt: now + 30_000 }),
  ];

  const summary = summarizeOtcExposure('EURUSD_OTC', heavyUpTrades, DEFAULT_OTC_CONTROLS.EURUSD_OTC, now);
  assert.equal(summary.effectiveBias, 'NEUTRAL');
  assert.equal(summary.targetBoundaryPrice, null);

  // Live settlement price must remain identical to natural market price in Simple Mode
  const winningLivePrice = 1.09155;
  const liveClose = resolveLedgerSettlementPrice({
    accountMode: 'LIVE',
    symbol: 'EURUSD_OTC',
    livePrice: winningLivePrice,
    expiringTrades: heavyUpTrades,
    allLiveActiveTrades: heavyUpTrades,
    control: DEFAULT_OTC_CONTROLS.EURUSD_OTC,
  });
  assert.equal(liveClose, winningLivePrice);
});

test('Up/Down Move (AUTO_MINOR_SIDE) moves market toward smaller entry side ($500 UP vs $200 DOWN -> DOWN)', () => {
  const upDownMoveControl = {
    ...DEFAULT_OTC_CONTROLS.EURUSD_OTC,
    controlMode: 'AUTO_MINOR_SIDE' as const,
  };

  const upHeavyTrades: ActiveTrade[] = [
    makeOtcTrade({ id: 't-up', direction: 'UP', amount: 500, entryPrice: 1.09135 }),
    makeOtcTrade({ id: 't-down', direction: 'DOWN', amount: 200, entryPrice: 1.09135 }),
  ];
  const downSummary = summarizeOtcExposure('EURUSD_OTC', upHeavyTrades, upDownMoveControl);
  assert.equal(downSummary.upVolume, 500);
  assert.equal(downSummary.downVolume, 200);
  assert.equal(downSummary.effectiveBias, 'DOWN');
  assert.ok(downSummary.targetBoundaryPrice !== null && downSummary.targetBoundaryPrice < 1.09135);

  const downHeavyTrades: ActiveTrade[] = [
    makeOtcTrade({ id: 't-up', direction: 'UP', amount: 100, entryPrice: 1.09135 }),
    makeOtcTrade({ id: 't-down', direction: 'DOWN', amount: 200, entryPrice: 1.09135 }),
  ];
  const upSummary = summarizeOtcExposure('EURUSD_OTC', downHeavyTrades, upDownMoveControl);
  assert.equal(upSummary.effectiveBias, 'UP');
  assert.ok(upSummary.targetBoundaryPrice !== null && upSummary.targetBoundaryPrice > 1.09135);
});

test('summarizeOtcExposure respects admin FORCE_UP, FORCE_DOWN, and NEUTRAL overrides', () => {
  const trades: ActiveTrade[] = [
    makeOtcTrade({ id: 't-up', direction: 'UP', amount: 100 }),
    makeOtcTrade({ id: 't-down', direction: 'DOWN', amount: 200 }),
  ];

  const forceDown = summarizeOtcExposure('EURUSD_OTC', trades, {
    ...DEFAULT_OTC_CONTROLS.EURUSD_OTC,
    controlMode: 'FORCE_DOWN',
  });
  assert.equal(forceDown.effectiveBias, 'DOWN');

  const forceUp = summarizeOtcExposure('EURUSD_OTC', trades, {
    ...DEFAULT_OTC_CONTROLS.EURUSD_OTC,
    controlMode: 'FORCE_UP',
  });
  assert.equal(forceUp.effectiveBias, 'UP');

  const neutral = summarizeOtcExposure('EURUSD_OTC', trades, {
    ...DEFAULT_OTC_CONTROLS.EURUSD_OTC,
    controlMode: 'NEUTRAL',
  });
  assert.equal(neutral.effectiveBias, 'NEUTRAL');
  assert.equal(neutral.targetBoundaryPrice, null);
});

test('market patterns produce uptrend, downtrend, ranging, sideways, and mixed regimes', () => {
  assert.equal(isValidOtcMarketPattern('AUTO_MIXED'), true);
  assert.equal(isValidOtcMarketPattern('UPTREND'), true);
  assert.equal(isValidOtcMarketPattern('DOWNTREND'), true);
  assert.equal(isValidOtcMarketPattern('RANGING'), true);
  assert.equal(isValidOtcMarketPattern('SIDEWAYS'), true);

  const mixedPhases = new Set(
    Array.from({ length: 8 }, (_, idx) => resolveActiveRegimePhase('AUTO_MIXED', idx * 36, 0))
  );
  assert.deepEqual([...mixedPhases].sort(), ['DOWNTREND', 'RANGING', 'SIDEWAYS', 'UPTREND']);

  const now = 1_700_000_000_000;
  const runPattern = (marketPattern: 'UPTREND' | 'DOWNTREND' | 'RANGING' | 'SIDEWAYS') => {
    const control = { ...DEFAULT_OTC_CONTROLS.USDJPY_OTC, marketPattern };
    const exposure = summarizeOtcExposure('USDJPY_OTC', [], control, now);
    let price = 159.732;
    for (let i = 0; i < 24; i += 1) {
      price = computeNextOtcPrice({
        symbol: 'USDJPY_OTC',
        currentPrice: price,
        anchorPrice: 159.732,
        control,
        exposure,
        nowMs: now + i * 500,
        stepIndex: i,
        noiseSample: (i % 3 === 0 ? 0.25 : -0.15),
      });
    }
    return price;
  };

  const upEnd = runPattern('UPTREND');
  const downEnd = runPattern('DOWNTREND');
  const sideEnd = runPattern('SIDEWAYS');
  assert.ok(upEnd > 159.732, `Expected UPTREND end ${upEnd} > 159.732`);
  assert.ok(downEnd < 159.732, `Expected DOWNTREND end ${downEnd} < 159.732`);
  assert.ok(Math.abs(sideEnd - 159.732) < 0.15, `Expected SIDEWAYS end ${sideEnd} tight near 159.732`);
});

test('computeNextOtcPrice and resolveOtcSettlementPrice ensure smaller side profits in Up/Down Move mode', () => {
  const now = 1_700_000_000_000;
  const trades: ActiveTrade[] = [
    makeOtcTrade({ id: 't-up', direction: 'UP', amount: 500, entryPrice: 1.09135, expiresAt: now + 4000 }),
    makeOtcTrade({ id: 't-down', direction: 'DOWN', amount: 200, entryPrice: 1.09135, expiresAt: now + 4000 }),
  ];
  const control = { ...DEFAULT_OTC_CONTROLS.EURUSD_OTC, controlMode: 'AUTO_MINOR_SIDE' as const };
  const exposure = summarizeOtcExposure('EURUSD_OTC', trades, control, now);

  let price = 1.09135;
  for (let i = 0; i < 12; i += 1) {
    price = computeNextOtcPrice({
      symbol: 'EURUSD_OTC',
      currentPrice: price,
      anchorPrice: 1.09135,
      control,
      exposure,
      nowMs: now + i * 300,
      noiseSample: (i % 2 === 0 ? 0.3 : -0.2),
    });
  }
  assert.ok(price < 1.09135, `Expected steered OTC price (${price}) below entry 1.09135`);

  const finalClose = resolveOtcSettlementPrice({
    symbol: 'EURUSD_OTC',
    livePrice: 1.09145,
    expiringTrades: trades,
    allActiveTrades: trades,
    control,
  });
  assert.ok(finalClose < 1.09135, `Expected settlement close (${finalClose}) below entry 1.09135 so $500 UP loses`);
});

test('resolveLedgerSettlementPrice ignores Demo trades and applies Up/Down Move strictly to Live trades when enabled', () => {
  const now = 1_700_000_000_000;
  const imbalancedTrades: ActiveTrade[] = [
    makeOtcTrade({ id: 't-up', direction: 'UP', amount: 500, entryPrice: 1.09135, expiresAt: now + 4000 }),
    makeOtcTrade({ id: 't-down', direction: 'DOWN', amount: 200, entryPrice: 1.09135, expiresAt: now + 4000 }),
  ];
  const control = { ...DEFAULT_OTC_CONTROLS.EURUSD_OTC, controlMode: 'AUTO_MINOR_SIDE' as const };
  const naturalLivePrice = 1.09148;

  // Demo ledger must settle strictly at the natural live price regardless of trade sizes
  const demoClose = resolveLedgerSettlementPrice({
    accountMode: 'DEMO',
    symbol: 'EURUSD_OTC',
    livePrice: naturalLivePrice,
    expiringTrades: imbalancedTrades,
    allLiveActiveTrades: [],
    control,
  });
  assert.equal(demoClose, naturalLivePrice);

  // Live ledger applies Up/Down Move pressure so $200 DOWN wins over $500 UP
  const liveClose = resolveLedgerSettlementPrice({
    accountMode: 'LIVE',
    symbol: 'EURUSD_OTC',
    livePrice: naturalLivePrice,
    expiringTrades: imbalancedTrades,
    allLiveActiveTrades: imbalancedTrades,
    control,
  });
  assert.ok(liveClose < 1.09135, `Expected LIVE close (${liveClose}) < entry 1.09135`);
});

test('clampCandleWicks enforces short, clean wicks relative to body and volatility', () => {
  const capped = clampCandleWicks({
    open: 1.0915,
    close: 1.0917,
    rawHigh: 1.0999,
    rawLow: 1.084,
    vol: 0.0003,
    tickSize: 0.00001,
  });
  const upperWick = capped.high - 1.0917;
  const lowerWick = 1.0915 - capped.low;
  assert.ok(upperWick <= 0.00016, `Expected short upperWick (${upperWick}) <= 0.00016`);
  assert.ok(lowerWick <= 0.00016, `Expected short lowerWick (${lowerWick}) <= 0.00016`);
  assert.equal(clampTickDelta(0.005, 0.0002), 0.0002);
  assert.equal(clampTickDelta(-0.005, 0.0002), -0.0002);
});

test('SmoothOTCEngine produces continuous bounded ticks with mean reversion and steering compatibility', () => {
  const engine = new SmoothOTCEngine();
  const anchor = 1.09135;
  const control = DEFAULT_OTC_CONTROLS.EURUSD_OTC;
  const neutralExposure = summarizeOtcExposure('EURUSD_OTC', [], control);

  let price = anchor;
  let seq = 0.25;
  const deterministicRng = () => {
    seq = (seq * 1.6180339 + 0.37) % 1;
    return Math.max(0.05, Math.min(0.95, seq));
  };

  for (let i = 0; i < 40; i += 1) {
    const next = engine.nextTick({
      symbol: 'EURUSD_OTC',
      currentPrice: price,
      anchorPrice: anchor,
      control,
      exposure: neutralExposure,
      nowMs: 1_700_000_000_000 + i * 400,
      seed: 1.37,
      rng: deterministicRng,
    });
    assert.ok(
      Math.abs(next - price) <= 0.0001,
      `Expected smooth bounded step on tick ${i}: prev=${price}, next=${next}`
    );
    price = next;
  }

  // Mean reversion keeps unbiased price within gentle channel around anchor
  assert.ok(Math.abs(price - anchor) < 0.0025, `Expected smooth mean-reverting price near ${anchor}, got ${price}`);
});

test('buildSmoothHistory produces alternating multi-wave 1m candles with no monotonic walls or giant wicks', () => {
  for (const sym of ['EURUSD_OTC', 'CADJPY_OTC', 'USDMXN_OTC'] as const) {
    const base = ASSET_MAP[sym].basePrice;
    const candles = buildSmoothHistory(sym, 60, 140, base);
    assert.equal(candles.length, 140);

    let greenCount = 0;
    let redCount = 0;
    let maxSameRun = 1;
    let run = 1;
    let prevUp: boolean | null = null;
    const ranges: number[] = [];

    for (const c of candles) {
      const isUp = c.close >= c.open;
      if (isUp) greenCount += 1;
      else redCount += 1;

      if (prevUp !== null && prevUp === isUp) {
        run += 1;
        if (run > maxSameRun) maxSameRun = run;
      } else {
        run = 1;
      }
      prevUp = isUp;
      ranges.push(c.high - c.low);
    }

    assert.ok(greenCount >= 40, `Expected healthy bullish wave count for ${sym}, got ${greenCount}`);
    assert.ok(redCount >= 40, `Expected healthy bearish pullback count for ${sym}, got ${redCount}`);
    assert.ok(maxSameRun <= 5, `Expected no long unidirectional run on ${sym}, got ${maxSameRun}`);

    const sortedRanges = [...ranges].sort((a, b) => a - b);
    const medianRange = sortedRanges[Math.floor(sortedRanges.length / 2)] || 1e-6;
    const maxRange = sortedRanges[sortedRanges.length - 1];
    assert.ok(
      maxRange <= medianRange * 4.5,
      `Expected no giant outlier wick/bar on ${sym}: max=${maxRange}, median=${medianRange}`
    );

    for (let i = 1; i < candles.length; i += 1) {
      assert.equal(
        candles[i].open,
        candles[i - 1].close,
        `Expected strict candle continuity on ${sym} bar ${i}: open=${candles[i].open}, prevClose=${candles[i - 1].close}`
      );
    }
  }
});

test('Quotex OTC engine bounds EUR/JPY & EUR/USD ticks and enforces gapless candle continuity on live ticks', () => {
  const engine = new SmoothOTCEngine();
  const eurJpyControl = DEFAULT_OTC_CONTROLS.EURJPY_OTC;
  const eurJpyExposure = summarizeOtcExposure('EURJPY_OTC', [], eurJpyControl);
  const eurUsdControl = DEFAULT_OTC_CONTROLS.EURUSD_OTC;
  const eurUsdExposure = summarizeOtcExposure('EURUSD_OTC', [], eurUsdControl);

  let jpyPrice = 174.444;
  let usdPrice = 1.09221;
  let seq = 0.31;
  const deterministicRng = () => {
    seq = (seq * 1.6180339 + 0.29) % 1;
    return Math.max(0.05, Math.min(0.95, seq));
  };

  for (let i = 0; i < 60; i += 1) {
    const nextJpy = engine.nextTick({
      symbol: 'EURJPY_OTC',
      currentPrice: jpyPrice,
      anchorPrice: 174.444,
      control: eurJpyControl,
      exposure: eurJpyExposure,
      nowMs: 1_700_000_000_000 + i * 200,
      seed: 2.1,
      rng: deterministicRng,
    });
    assert.ok(
      Math.abs(nextJpy - jpyPrice) <= 0.004001,
      `Expected EURJPY_OTC smooth delta <= 0.004, got ${Math.abs(nextJpy - jpyPrice)}`
    );
    jpyPrice = nextJpy;

    const nextUsd = engine.nextTick({
      symbol: 'EURUSD_OTC',
      currentPrice: usdPrice,
      anchorPrice: 1.09221,
      control: eurUsdControl,
      exposure: eurUsdExposure,
      nowMs: 1_700_000_000_000 + i * 200,
      seed: 1.4,
      rng: deterministicRng,
    });
    assert.ok(
      Math.abs(nextUsd - usdPrice) <= 0.0000201,
      `Expected EURUSD_OTC smooth delta <= 0.00002, got ${Math.abs(nextUsd - usdPrice)}`
    );
    usdPrice = nextUsd;
  }

  // Live tick candle merging: strict open = prev.close, old bars immutable, tight wicks
  let history = buildSmoothHistory('EURJPY_OTC', 60, 40, 174.444);
  const historicalSnapshot = JSON.stringify(history.slice(0, -1));
  const { normalCandleBody } = getQuotexTickBounds(3, 174.444);
  const maxWickExtension = normalCandleBody * 0.25;

  const baseBucketMs = (history[history.length - 1].time + 60) * 1000;
  let tickPrice = history[history.length - 1].close;
  for (let i = 0; i < 25; i += 1) {
    tickPrice = engine.nextTick({
      symbol: 'EURJPY_OTC',
      currentPrice: tickPrice,
      anchorPrice: 174.444,
      candleOpen: history[history.length - 1].close,
      control: eurJpyControl,
      exposure: eurJpyExposure,
      nowMs: baseBucketMs + i * 3_000,
      seed: 2.1,
      rng: deterministicRng,
    });
    const merged = mergeLiveTickIntoOtcCandles({
      candles: history,
      price: tickPrice,
      timestampMs: baseBucketMs + i * 3_000,
      intervalSeconds: 60,
      decimals: 3,
      maxWickExtension,
    });
    history = merged.candles;
  }

  assert.equal(JSON.stringify(history.slice(0, 39)), historicalSnapshot);
  for (let i = 1; i < history.length; i += 1) {
    assert.equal(history[i].open, history[i - 1].close);
    const bodyTop = Math.max(history[i].open, history[i].close);
    const bodyBottom = Math.min(history[i].open, history[i].close);
    assert.ok(history[i].high - bodyTop <= maxWickExtension + 0.002);
    assert.ok(bodyBottom - history[i].low <= maxWickExtension + 0.002);
  }

  // Client-side continuous open enforcement prevents floating candles on discontinuous SSE bars
  const prevTail = history[history.length - 1];
  const mergedClient = mergeCandleBar(
    history,
    {
      time: prevTail.time + 60,
      open: prevTail.close + 0.5, // intentionally disconnected open
      high: prevTail.close + 0.51,
      low: prevTail.close + 0.01,
      close: prevTail.close + 0.02,
    },
    { enforceContinuousOpen: true }
  );
  const newest = mergedClient[mergedClient.length - 1];
  assert.equal(newest.open, prevTail.close);
});

test('300-tick live 1m OTC candle stays compact without mega-bars in Simple Mode and Up/Down Move mode', () => {
  const simpleControl = DEFAULT_OTC_CONTROLS.USDJPY_OTC;
  const open = 159.700;
  const { normalCandleBody } = getQuotexTickBounds(3, open);
  const trades: ActiveTrade[] = [
    makeOtcTrade({
      id: 't-live-mega-check',
      symbol: 'USDJPY_OTC',
      pair: 'USD/JPY (OTC)',
      direction: 'UP',
      amount: 500,
      entryPrice: open,
      openedAt: 1_700_000_000_000,
      expiresAt: 1_700_000_060_000,
    }),
    makeOtcTrade({
      id: 't-live-mega-check-down',
      symbol: 'USDJPY_OTC',
      pair: 'USD/JPY (OTC)',
      direction: 'DOWN',
      amount: 200,
      entryPrice: open,
      openedAt: 1_700_000_000_000,
      expiresAt: 1_700_000_060_000,
    }),
  ];

  // In Simple Mode, open Live trades must NEVER alter tick path
  const simpleNoTradesEngine = new SmoothOTCEngine();
  const simpleWithTradesEngine = new SmoothOTCEngine();
  const noTradesExposure = summarizeOtcExposure('USDJPY_OTC', [], simpleControl, 1_700_000_000_000);
  const withTradesSimpleExposure = summarizeOtcExposure('USDJPY_OTC', trades, simpleControl, 1_700_000_000_000);

  let pNoTrades = open;
  let pWithTrades = open;
  const makeRng = () => {
    let s = 0.42;
    return () => {
      s = (s * 1.6180339 + 0.21) % 1;
      return Math.max(0.05, Math.min(0.95, s));
    };
  };
  const r1 = makeRng();
  const r2 = makeRng();
  for (let i = 0; i < 60; i += 1) {
    pNoTrades = simpleNoTradesEngine.nextTick({
      symbol: 'USDJPY_OTC',
      currentPrice: pNoTrades,
      anchorPrice: open,
      candleOpen: open,
      control: simpleControl,
      exposure: noTradesExposure,
      nowMs: 1_700_000_000_000 + i * 200,
      seed: 3.1,
      rng: r1,
    });
    pWithTrades = simpleWithTradesEngine.nextTick({
      symbol: 'USDJPY_OTC',
      currentPrice: pWithTrades,
      anchorPrice: open,
      candleOpen: open,
      control: simpleControl,
      exposure: withTradesSimpleExposure,
      nowMs: 1_700_000_000_000 + i * 200,
      seed: 3.1,
      rng: r2,
    });
    assert.equal(pWithTrades, pNoTrades, `Expected identical Simple Mode price on tick ${i}`);
  }

  // In Up/Down Move mode ($500 UP vs $200 DOWN), price steers smoothly DOWN without mega-bars
  const engine = new SmoothOTCEngine();
  const upDownMoveControl = { ...simpleControl, controlMode: 'AUTO_MINOR_SIDE' as const };
  const steeredExposure = summarizeOtcExposure('USDJPY_OTC', trades, upDownMoveControl, 1_700_000_000_000);

  let price = open;
  let minPrice = open;
  let maxPrice = open;
  const r3 = makeRng();

  for (let i = 0; i < 300; i += 1) {
    price = engine.nextTick({
      symbol: 'USDJPY_OTC',
      currentPrice: price,
      anchorPrice: open,
      candleOpen: open,
      control: upDownMoveControl,
      exposure: steeredExposure,
      nowMs: 1_700_000_000_000 + i * 200,
      seed: 3.1,
      rng: r3,
    });
    if (price < minPrice) minPrice = price;
    if (price > maxPrice) maxPrice = price;
  }

  const totalRange = maxPrice - minPrice;
  assert.ok(
    totalRange <= normalCandleBody * 2.5,
    `Expected compact steered 1m candle range <= ${(normalCandleBody * 2.5).toFixed(4)}, got ${totalRange.toFixed(4)}`
  );
  assert.ok(price < open, `Expected minor side DOWN settlement steering (${price}) < entry ${open}`);
});


