import {
  ASSET_MAP,
  type AccountMode,
  type ActiveTrade,
  type AssetSymbol,
  type MarketRegimePhase,
  type OtcCandleSizeMode,
  type OtcMarketControl,
  type OtcMarketPattern,
  type OtcSmoothnessMode,
} from './trading.ts';

const MIXED_REGIME_SEQUENCE: readonly MarketRegimePhase[] = [
  'RANGING',
  'UPTREND',
  'SIDEWAYS',
  'DOWNTREND',
  'UPTREND',
  'RANGING',
  'DOWNTREND',
  'SIDEWAYS',
] as const;

export function resolveActiveRegimePhase(
  pattern: OtcMarketPattern | undefined,
  stepIndex: number,
  seed = 0
): MarketRegimePhase {
  if (pattern === 'UPTREND' || pattern === 'DOWNTREND' || pattern === 'RANGING' || pattern === 'SIDEWAYS') {
    return pattern;
  }
  const bucket = Math.floor((Math.max(0, stepIndex) + Math.abs(Math.round(seed * 7))) / 18);
  return MIXED_REGIME_SEQUENCE[bucket % MIXED_REGIME_SEQUENCE.length];
}

export function getSmoothnessParams(mode: OtcSmoothnessMode | undefined): {
  speedScale: number;
  emaKeep: number;
  emaBlend: number;
} {
  switch (mode) {
    case 'NORMAL':
      return { speedScale: 0.65, emaKeep: 0.75, emaBlend: 0.25 };
    case 'SMOOTH':
      return { speedScale: 0.34, emaKeep: 0.86, emaBlend: 0.14 };
    case 'ULTRA_SLOW':
    default:
      return { speedScale: 0.16, emaKeep: 0.935, emaBlend: 0.065 };
  }
}

export function getCandleSizeConfig(mode: OtcCandleSizeMode | undefined): {
  bodyScale: number;
  maxBarMultiplier: number;
  rareChance: number;
} {
  switch (mode) {
    case 'SMALL':
      return { bodyScale: 0.50, maxBarMultiplier: 0.68, rareChance: 0.01 };
    case 'REALISTIC':
      return { bodyScale: 0.80, maxBarMultiplier: 1.05, rareChance: 0.03 };
    case 'MEDIUM':
    default:
      return { bodyScale: 0.62, maxBarMultiplier: 0.84, rareChance: 0.015 };
  }
}

export function computeCandleBudgetMultiplier(
  candleIndex: number,
  seed: number,
  mode: OtcCandleSizeMode | undefined
): number {
  const cfg = getCandleSizeConfig(mode);
  const hash = Math.abs(Math.sin((candleIndex + 1) * 19.31 + seed * 47.17) * 43758.5453) % 1;
  const sub = Math.abs(Math.cos((candleIndex + 3) * 7.13 + seed * 13.71) * 9137.41) % 1;

  if (hash < cfg.rareChance) {
    // Rare slightly fuller candle (strictly capped to avoid mega-candles)
    return cfg.maxBarMultiplier * (0.90 + sub * 0.10);
  }
  if (hash < cfg.rareChance + 0.44) {
    // Medium balanced candle
    return cfg.bodyScale * (0.62 + sub * 0.28);
  }
  // Compact / relaxed candle
  return cfg.bodyScale * (0.30 + sub * 0.28);
}

export function clampCandleWicks(params: {
  open: number;
  close: number;
  rawHigh: number;
  rawLow: number;
  vol: number;
  tickSize: number;
}): { high: number; low: number } {
  const { open, close, rawHigh, rawLow, vol, tickSize } = params;
  const bodyTop = Math.max(open, close);
  const bodyBottom = Math.min(open, close);
  const bodySize = bodyTop - bodyBottom;

  // Crisp, clean wicks proportional to body & volatility (prevents needle spikes and boxy blocks)
  const refBody = Math.max(bodySize, vol * 0.38);
  const maxWick = Math.max(
    tickSize * 1.5,
    Math.min(vol * 0.25, refBody * 0.28 + tickSize * 1.2)
  );
  const upperWick = Math.max(0, Math.min(rawHigh - bodyTop, maxWick));
  const lowerWick = Math.max(0, Math.min(bodyBottom - rawLow, maxWick));

  return {
    high: bodyTop + upperWick,
    low: Math.max(tickSize * 10, bodyBottom - lowerWick),
  };
}

export function clampTickDelta(delta: number, maxTickDelta: number): number {
  if (!Number.isFinite(delta) || !Number.isFinite(maxTickDelta) || maxTickDelta <= 0) {
    return 0;
  }
  return Math.max(-maxTickDelta, Math.min(maxTickDelta, delta));
}

export interface OtcExposureSummary {
  symbol: AssetSymbol;
  upVolume: number;
  downVolume: number;
  upCount: number;
  downCount: number;
  effectiveBias: 'UP' | 'DOWN' | 'NEUTRAL';
  reason: string;
  targetBoundaryPrice: number | null;
  soonestExpiryMs: number | null;
}

export function roundToDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function summarizeOtcExposure(
  symbol: AssetSymbol,
  allActiveTrades: readonly ActiveTrade[],
  control: OtcMarketControl,
  nowMs: number = Date.now()
): OtcExposureSummary {
  const trades = allActiveTrades.filter((t) => t.symbol === symbol);
  const decimals = ASSET_MAP[symbol].decimals;
  const tickSize = Math.pow(10, -decimals);
  const clearance = tickSize * (6 + Math.max(1, control.biasStrength) * 2);

  let upVolume = 0;
  let downVolume = 0;
  let upCount = 0;
  let downCount = 0;
  let maxEntry = Number.NEGATIVE_INFINITY;
  let minEntry = Number.POSITIVE_INFINITY;
  let soonestExpiryMs: number | null = null;

  for (const t of trades) {
    if (t.direction === 'UP') {
      upVolume += t.amount;
      upCount += 1;
    } else {
      downVolume += t.amount;
      downCount += 1;
    }
    if (t.entryPrice > maxEntry) maxEntry = t.entryPrice;
    if (t.entryPrice < minEntry) minEntry = t.entryPrice;
    if (soonestExpiryMs === null || t.expiresAt < soonestExpiryMs) {
      soonestExpiryMs = t.expiresAt;
    }
  }

  upVolume = Math.round(upVolume * 100) / 100;
  downVolume = Math.round(downVolume * 100) / 100;

  let effectiveBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  let reason = 'Natural OTC price feed';

  if (control.controlMode === 'FORCE_UP') {
    effectiveBias = 'UP';
    reason = 'Manual Force: Steering UP ↑';
  } else if (control.controlMode === 'FORCE_DOWN') {
    effectiveBias = 'DOWN';
    reason = 'Manual Force: Steering DOWN ↓';
  } else if (control.controlMode === 'NEUTRAL') {
    effectiveBias = 'NEUTRAL';
    reason = 'Simple Mode · Smooth natural market flow';
  } else {
    // AUTO_MINOR_SIDE (Up/Down Move)
    if (upVolume === 0 && downVolume === 0) {
      effectiveBias = 'NEUTRAL';
      reason = 'Up/Down Move · Waiting for Live trades';
    } else if (upVolume < downVolume) {
      effectiveBias = 'UP';
      reason = `Up/Down Move: Minor UP ($${upVolume.toFixed(0)} vs $${downVolume.toFixed(0)})`;
    } else if (downVolume < upVolume) {
      effectiveBias = 'DOWN';
      reason = `Up/Down Move: Minor DOWN ($${downVolume.toFixed(0)} vs $${upVolume.toFixed(0)})`;
    } else {
      effectiveBias = 'NEUTRAL';
      reason = `Up/Down Move: Balanced ($${upVolume.toFixed(0)} vs $${downVolume.toFixed(0)})`;
    }
  }

  let targetBoundaryPrice: number | null = null;
  if (trades.length > 0 && effectiveBias !== 'NEUTRAL') {
    if (effectiveBias === 'UP') {
      targetBoundaryPrice = roundToDecimals(maxEntry + clearance, decimals);
    } else {
      targetBoundaryPrice = roundToDecimals(Math.max(tickSize * 10, minEntry - clearance), decimals);
    }
  }

  void nowMs;

  return {
    symbol,
    upVolume,
    downVolume,
    upCount,
    downCount,
    effectiveBias,
    reason,
    targetBoundaryPrice,
    soonestExpiryMs,
  };
}

export function computeRegimeStep(params: {
  phase: MarketRegimePhase;
  currentPrice: number;
  anchorPrice: number;
  baseVol: number;
  tickSize: number;
  stepIndex: number;
  noiseSample: number;
}): number {
  const { phase, currentPrice, anchorPrice, baseVol, tickSize, stepIndex, noiseSample } = params;
  const clampedNoise = Math.max(-1, Math.min(1, noiseSample));
  const softAnchorPull = ((anchorPrice - currentPrice) / Math.max(anchorPrice, tickSize)) * baseVol * 0.16;

  // Multi-harmonic waves create regular 2-4 bar impulse legs punctuated by 1-2 bar counter-swings
  const counterSwing = Math.cos(stepIndex * 0.88);
  const microChop = Math.sin(stepIndex * 1.72);
  const offset = currentPrice - anchorPrice;
  const trendChannel = Math.max(tickSize * 28, baseVol * 16);

  switch (phase) {
    case 'UPTREND': {
      // Zig-zag ascending swing: impulses up + crisp red pullback candles every few bars
      const overextendedPull = offset > trendChannel ? -baseVol * 0.45 : 0;
      const isPullback = counterSwing < -0.38 || (stepIndex % 5 === 3 && counterSwing < 0.35);
      const baseImpulse = isPullback ? -baseVol * 0.46 : baseVol * 0.72;
      return baseImpulse + microChop * baseVol * 0.22 + clampedNoise * baseVol * 0.48 + overextendedPull;
    }
    case 'DOWNTREND': {
      // Zig-zag descending swing: impulses down + crisp green relief bounces every few bars
      const oversoldBounce = offset < -trendChannel ? baseVol * 0.45 : 0;
      const isBounce = counterSwing > 0.38 || (stepIndex % 5 === 3 && counterSwing > -0.35);
      const baseImpulse = isBounce ? baseVol * 0.46 : -baseVol * 0.72;
      return baseImpulse + microChop * baseVol * 0.22 + clampedNoise * baseVol * 0.48 + oversoldBounce;
    }
    case 'RANGING': {
      // Dynamic W / M channel swings between resistance & support with counter-bars inside each leg
      const maxBand = Math.max(tickSize * 18, baseVol * 10);
      const bouncePush =
        offset > maxBand
          ? -baseVol * 0.95
          : offset < -maxBand
            ? baseVol * 0.95
            : Math.sin(stepIndex * 0.28) * baseVol * 0.72 + counterSwing * baseVol * 0.34;
      return bouncePush + microChop * baseVol * 0.22 + clampedNoise * baseVol * 0.65 + softAnchorPull;
    }
    case 'SIDEWAYS':
    default: {
      // Balanced horizontal chop with alternating green/red candles around equilibrium
      const tightPull = ((anchorPrice - currentPrice) / Math.max(anchorPrice, tickSize)) * baseVol * 1.25;
      return tightPull + counterSwing * baseVol * 0.42 + microChop * baseVol * 0.26 + clampedNoise * baseVol * 0.45;
    }
  }
}

export function computeNextOtcPrice(params: {
  symbol: AssetSymbol;
  currentPrice: number;
  anchorPrice: number;
  control: OtcMarketControl;
  exposure: OtcExposureSummary;
  nowMs: number;
  noiseSample: number; // in [-1, 1]
  stepIndex?: number;
  activePhase?: MarketRegimePhase;
}): number {
  const {
    symbol,
    currentPrice,
    anchorPrice,
    control,
    exposure,
    nowMs,
    noiseSample,
    stepIndex = Math.floor(nowMs / 500),
    activePhase,
  } = params;
  const decimals = ASSET_MAP[symbol].decimals;
  const tickSize = Math.pow(10, -decimals);
  const strength = Math.max(1, Math.min(5, Math.round(control.biasStrength || 4)));

  // Smooth realistic volatility proportional to symbol price (prevents erratic intrabar spikes & giant wicks)
  const baseVol = Math.max(tickSize * 2, currentPrice * 0.000034);
  const clampedNoise = Math.max(-1, Math.min(1, noiseSample));
  const phase = activePhase ?? resolveActiveRegimePhase(control.marketPattern, stepIndex);

  let step = 0;

  if (exposure.effectiveBias === 'NEUTRAL') {
    step = computeRegimeStep({
      phase,
      currentPrice,
      anchorPrice,
      baseVol,
      tickSize,
      stepIndex,
      noiseSample: clampedNoise,
    });
  } else {
    const dirSign = exposure.effectiveBias === 'UP' ? 1 : -1;
    const target = exposure.targetBoundaryPrice;
    let drift = 0;

    if (target !== null) {
      const distanceNeeded = (target - currentPrice) * dirSign;
      const msLeft =
        exposure.soonestExpiryMs !== null ? Math.max(500, exposure.soonestExpiryMs - nowMs) : 15000;
      const urgency = msLeft <= 6000 ? 1.85 : msLeft <= 12000 ? 1.35 : 1.0;

      if (distanceNeeded > 0) {
        const stepTowardTarget = Math.min(
          baseVol * (1.35 + strength * 0.4) * urgency,
          Math.max(tickSize * 2, distanceNeeded * (msLeft <= 5000 ? 0.42 : 0.22))
        );
        drift = dirSign * stepTowardTarget;
      } else {
        drift = dirSign * baseVol * (0.25 + strength * 0.06);
      }
    } else {
      drift = dirSign * baseVol * (0.5 + strength * 0.24);
    }

    const organicOscillation = clampedNoise * baseVol * 0.42;
    step = drift + organicOscillation;
  }

  const rawNext = Math.max(tickSize * 10, currentPrice + step);
  return roundToDecimals(rawNext, decimals);
}

export interface SmoothSymbolState {
  virtualPrice: number;
  velocity: number;
  movingBaseline: number;
  tickCount: number;
}

export function getQuotexTickBounds(decimals: number, currentPrice: number): {
  minStep: number;
  maxNeutralDelta: number;
  normalCandleBody: number;
} {
  const tickSize = Math.pow(10, -decimals);
  if (decimals === 3) {
    // JPY pairs (e.g. 174.xxx, 159.xxx, 111.xxx): smooth slow motion with compact/medium bars
    return {
      minStep: 0.001,
      maxNeutralDelta: 0.003,
      normalCandleBody: Math.max(0.018, currentPrice * 0.00013),
    };
  }
  if (decimals === 5) {
    // 5-decimal pairs (e.g. EUR/USD 1.09xxx, GBP/USD 1.30xxx): ultra-smooth 1-2 pip micro motion
    return {
      minStep: 0.00001,
      maxNeutralDelta: 0.00002,
      normalCandleBody: Math.max(0.00010, currentPrice * 0.00009),
    };
  }
  // 4-decimal pairs (e.g. USD/BRL, USD/MXN)
  return {
    minStep: tickSize * 1,
    maxNeutralDelta: tickSize * 2,
    normalCandleBody: Math.max(tickSize * 10, currentPrice * 0.00011),
  };
}

/**
 * SmoothOTCEngine generates slow, continuous OTC ticks using sub-pip floating-point
 * accumulation (virtualPrice), gentle wave harmonics, moving-baseline mean reversion,
 * small/medium candle body governance, and strict delta clamping.
 */
export class SmoothOTCEngine {
  private readonly states = new Map<AssetSymbol, SmoothSymbolState>();

  public exportStates(): Partial<Record<AssetSymbol, SmoothSymbolState>> {
    const out: Partial<Record<AssetSymbol, SmoothSymbolState>> = {};
    for (const [sym, st] of this.states.entries()) {
      out[sym] = { ...st };
    }
    return out;
  }

  public importStates(saved: Partial<Record<AssetSymbol, SmoothSymbolState>> | undefined): void {
    if (!saved || typeof saved !== 'object') return;
    for (const [symKey, st] of Object.entries(saved)) {
      if (
        st &&
        typeof st.virtualPrice === 'number' &&
        Number.isFinite(st.virtualPrice) &&
        typeof st.velocity === 'number' &&
        Number.isFinite(st.velocity) &&
        typeof st.movingBaseline === 'number' &&
        Number.isFinite(st.movingBaseline) &&
        typeof st.tickCount === 'number' &&
        Number.isFinite(st.tickCount)
      ) {
        this.states.set(symKey as AssetSymbol, {
          virtualPrice: st.virtualPrice,
          velocity: st.velocity,
          movingBaseline: st.movingBaseline,
          tickCount: Math.max(0, Math.floor(st.tickCount)),
        });
      }
    }
  }

  private gaussianSample(rng: () => number): number {
    const u1 = Math.max(1e-7, Math.min(0.999999, rng()));
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.max(-1.6, Math.min(1.6, z));
  }

  public nextTick(params: {
    symbol: AssetSymbol;
    currentPrice: number;
    anchorPrice: number;
    candleOpen?: number;
    control: OtcMarketControl;
    exposure: OtcExposureSummary;
    nowMs: number;
    seed?: number;
    rng?: () => number;
  }): number {
    const {
      symbol,
      currentPrice,
      anchorPrice,
      candleOpen,
      control,
      exposure,
      nowMs,
      seed = 1,
      rng = Math.random,
    } = params;

    const decimals = ASSET_MAP[symbol].decimals;
    const tickSize = Math.pow(10, -decimals);
    const { minStep, maxNeutralDelta, normalCandleBody } = getQuotexTickBounds(
      decimals,
      currentPrice
    );
    const smoothCfg = getSmoothnessParams(control.smoothnessMode);
    const candleIndex = Math.floor(nowMs / 60_000) + Math.floor(seed);
    const candleBudgetMult = computeCandleBudgetMultiplier(
      candleIndex,
      seed,
      control.candleSizeMode
    );
    const activeCandleTargetBody = Math.max(tickSize * 4, normalCandleBody * candleBudgetMult);

    const existing = this.states.get(symbol);
    const needsResync =
      !existing || Math.abs(existing.virtualPrice - currentPrice) > tickSize * 4;
    const state: SmoothSymbolState = existing
      ? {
          ...existing,
          virtualPrice: needsResync ? currentPrice : existing.virtualPrice,
        }
      : {
          virtualPrice: currentPrice,
          velocity: 0,
          movingBaseline: currentPrice,
          tickCount: 0,
        };
    state.tickCount += 1;

    // Slowly drifting moving baseline for calm Quotex-style mean reversion
    state.movingBaseline =
      state.movingBaseline * 0.996 + state.virtualPrice * 0.0025 + anchorPrice * 0.0015;

    const gauss = this.gaussianSample(rng);
    // Ultra-calm low-frequency waves so price glides steadily with relaxing breathing motion
    const wave =
      Math.sin((state.tickCount + seed * 3) * 0.048) * 0.58 +
      Math.cos((state.tickCount + seed * 5) * 0.11) * 0.24;
    const blendedNoise = Math.max(-1, Math.min(1, gauss * 0.05 + wave * 0.72));

    const macroBucket = Math.floor(nowMs / 45_000);
    const activePhase = resolveActiveRegimePhase(control.marketPattern, macroBucket, seed);

    let targetStep: number;
    let maxTickDelta: number;

    const computeNaturalStep = () => {
      const regimeStep = computeRegimeStep({
        phase: activePhase,
        currentPrice: state.virtualPrice,
        anchorPrice: state.movingBaseline,
        baseVol: maxNeutralDelta * 0.28 * smoothCfg.speedScale,
        tickSize,
        stepIndex: candleIndex * 4 + (Math.floor(state.tickCount / 4) % 4),
        noiseSample: blendedNoise,
      });
      const baselinePull =
        ((state.movingBaseline - state.virtualPrice) / Math.max(state.movingBaseline, tickSize)) *
        maxNeutralDelta *
        4.2 *
        smoothCfg.speedScale;
      const anchorPull =
        ((anchorPrice - state.virtualPrice) / Math.max(anchorPrice, tickSize)) *
        maxNeutralDelta *
        2.0 *
        smoothCfg.speedScale;
      const microOsc =
        Math.sin(state.tickCount * 0.12 + seed) * maxNeutralDelta * 0.18 * smoothCfg.speedScale;
      let step = regimeStep * 0.62 + microOsc + baselinePull * 0.16 + anchorPull * 0.06;

      // Active 1m candle range governor shapes compact/medium bodies without oversized expansion
      if (typeof candleOpen === 'number' && Number.isFinite(candleOpen)) {
        const bodyExcursion = state.virtualPrice - candleOpen;
        if (Math.abs(bodyExcursion) > activeCandleTargetBody * 0.68) {
          step -= Math.sign(bodyExcursion) * maxNeutralDelta * 0.42 * smoothCfg.speedScale;
        }
      }

      // Gentle sub-pip forward flow without jerky hops
      if (Math.abs(step) < tickSize * 0.08) {
        const dir = wave >= 0 ? 1 : -1;
        step = dir * tickSize * 0.12 * (0.5 + smoothCfg.speedScale * 0.8);
      }
      return step;
    };

    if (exposure.effectiveBias === 'NEUTRAL') {
      targetStep = computeNaturalStep();
      maxTickDelta = Math.max(
        minStep * 0.85,
        maxNeutralDelta * Math.max(0.28, Math.min(0.85, smoothCfg.speedScale * 1.4))
      );
    } else {
      const dirSign = exposure.effectiveBias === 'UP' ? 1 : -1;
      const strength = Math.max(1, Math.min(5, Math.round(control.biasStrength || 4)));
      const target = exposure.targetBoundaryPrice;
      const distanceNeeded = target !== null ? (target - state.virtualPrice) * dirSign : 0;

      if (target !== null && distanceNeeded <= 0) {
        const organic = computeNaturalStep() * 0.68;
        const marginBuffer = Math.abs(distanceNeeded);
        targetStep =
          marginBuffer < tickSize * 3
            ? organic + dirSign * minStep * 0.24 * smoothCfg.speedScale
            : organic;
        maxTickDelta = Math.max(
          minStep * 0.9,
          maxNeutralDelta * Math.max(0.35, smoothCfg.speedScale * 1.5)
        );
      } else {
        const steeredPrice = computeNextOtcPrice({
          symbol,
          currentPrice: state.virtualPrice,
          anchorPrice,
          control,
          exposure,
          nowMs,
          stepIndex: candleIndex * 4 + (Math.floor(state.tickCount / 4) % 4),
          activePhase,
          noiseSample: blendedNoise * 0.2,
        });
        const steerScale = Math.max(0.55, smoothCfg.speedScale);
        targetStep = (steeredPrice - state.virtualPrice) * 0.36 * steerScale;
        maxTickDelta = maxNeutralDelta * (1.05 + strength * 0.1);
        if (Math.abs(targetStep) < minStep * 0.45) {
          targetStep = dirSign * minStep * 0.45;
        }
      }
    }

    // Velvety momentum EMA smooths directional turns cleanly
    const effectiveEmaKeep =
      exposure.effectiveBias === 'NEUTRAL' ? smoothCfg.emaKeep : Math.min(smoothCfg.emaKeep, 0.88);
    const effectiveEmaBlend = 1 - effectiveEmaKeep;
    let smoothedVelocity = clampTickDelta(
      state.velocity * effectiveEmaKeep + targetStep * effectiveEmaBlend,
      maxTickDelta
    );

    if (
      exposure.effectiveBias === 'NEUTRAL' &&
      typeof candleOpen === 'number' &&
      Number.isFinite(candleOpen)
    ) {
      const hardCap = Math.max(activeCandleTargetBody * 0.96, tickSize * 4);
      const projectedExcursion = state.virtualPrice + smoothedVelocity - candleOpen;
      if (Math.abs(projectedExcursion) > hardCap) {
        smoothedVelocity = -Math.sign(projectedExcursion) * tickSize * 0.28 * smoothCfg.speedScale;
      }
    }

    const nextVirtual = Math.max(tickSize * 10, state.virtualPrice + smoothedVelocity);
    state.velocity = smoothedVelocity;
    state.virtualPrice = nextVirtual;
    this.states.set(symbol, state);

    return roundToDecimals(nextVirtual, decimals);
  }
}

export function resolveOtcSettlementPrice(params: {
  symbol: AssetSymbol;
  livePrice: number;
  expiringTrades: readonly ActiveTrade[];
  allActiveTrades: readonly ActiveTrade[];
  control: OtcMarketControl;
}): number {
  const { symbol, livePrice, expiringTrades, allActiveTrades, control } = params;
  if (!control.enabled || control.controlMode === 'NEUTRAL') {
    return livePrice;
  }

  const combined = allActiveTrades.some((t) => t.symbol === symbol)
    ? allActiveTrades
    : expiringTrades;
  const exposure = summarizeOtcExposure(symbol, combined, control);
  if (exposure.effectiveBias === 'NEUTRAL' || exposure.targetBoundaryPrice === null) {
    return livePrice;
  }

  if (exposure.effectiveBias === 'UP') {
    return livePrice > exposure.targetBoundaryPrice ? livePrice : exposure.targetBoundaryPrice;
  }
  return livePrice < exposure.targetBoundaryPrice ? livePrice : exposure.targetBoundaryPrice;
}

export function resolveLedgerSettlementPrice(params: {
  accountMode: AccountMode;
  symbol: AssetSymbol;
  livePrice: number;
  expiringTrades: readonly ActiveTrade[];
  allLiveActiveTrades: readonly ActiveTrade[];
  control: OtcMarketControl;
}): number {
  if (params.accountMode !== 'LIVE') {
    return params.livePrice;
  }
  return resolveOtcSettlementPrice({
    symbol: params.symbol,
    livePrice: params.livePrice,
    expiringTrades: params.expiringTrades,
    allActiveTrades: params.allLiveActiveTrades,
    control: params.control,
  });
}
