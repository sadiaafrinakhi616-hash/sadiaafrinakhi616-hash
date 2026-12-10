import fs from 'node:fs';
import path from 'node:path';
import {
  ASSETS,
  ASSET_MAP,
  OTC_SYMBOLS,
  REAL_MARKET_SYMBOLS,
  isOtcSymbol,
  type ActiveTrade,
  type AssetSymbol,
  type MarketRegimePhase,
  type OtcCandleSizeMode,
  type OtcLiveExposure,
  type OtcSymbol,
  type Timeframe,
} from '../shared/trading.ts';
import {
  SmoothOTCEngine,
  type SmoothSymbolState,
  clampCandleWicks,
  computeCandleBudgetMultiplier,
  computeRegimeStep,
  getCandleSizeConfig,
  getQuotexTickBounds,
  resolveActiveRegimePhase,
  roundToDecimals,
  summarizeOtcExposure,
} from '../shared/otcEngine.ts';
import { mergeLiveTickIntoOtcCandles, type Candle } from '../utils/candles.ts';
import { getOtcControl, getOtcControls } from './platformStore.ts';
import { getRealForexTickers } from './realForexEngine.ts';
import { getActiveExternalOtcPrice, isExternalOtcConfigured } from './otcExternalFeed.ts';
import { resolveServerDataDir } from './dataDir.ts';

function getOtcDataDir(): string {
  return resolveServerDataDir();
}

function getDefaultOtcMarketsFile(): string {
  return path.resolve(getOtcDataDir(), 'otc-markets.json');
}

const OTC_PERSIST_VERSION = 1;

export interface PersistedOtcSymbolState {
  latestPrice: number;
  anchorPrice: number;
  open24hPrice: number;
  change24h: number;
  updatedAt: number;
  candles: Record<Timeframe, Candle[]>;
  smoothState?: SmoothSymbolState;
}

export interface PersistedOtcMarketsFile {
  version: number;
  savedAtMs: number;
  symbols: Partial<Record<OtcSymbol, PersistedOtcSymbolState>>;
}

export interface LiveTickerEntry {
  price: number;
  change24h: number;
  updatedAt: number;
}

const STREAM_SYMBOLS: readonly AssetSymbol[] = [...OTC_SYMBOLS];

const anchorPrices: Record<AssetSymbol, number> = Object.fromEntries(
  ASSETS.map((a) => [a.symbol, a.basePrice])
) as Record<AssetSymbol, number>;

const open24hPrices: Record<AssetSymbol, number> = Object.fromEntries(
  ASSETS.map((a) => [
    a.symbol,
    a.basePrice / (1 + a.initialChange24h / 100),
  ])
) as Record<AssetSymbol, number>;

export const latestMarketPrices: Record<AssetSymbol, number> = Object.fromEntries(
  ASSETS.map((a) => [a.symbol, a.basePrice])
) as Record<AssetSymbol, number>;

export const latestTickers: Record<AssetSymbol, LiveTickerEntry> = Object.fromEntries(
  ASSETS.map((a) => [
    a.symbol,
    {
      price: a.basePrice,
      change24h: a.initialChange24h,
      updatedAt: Date.now(),
    },
  ])
) as Record<AssetSymbol, LiveTickerEntry>;

type CandleBook = Record<Timeframe, Candle[]>;
const candleStore: Partial<Record<AssetSymbol, CandleBook>> = {};
const phaseSeeds: Record<AssetSymbol, number> = Object.fromEntries(
  ASSETS.map((a, idx) => [a.symbol, (idx + 1) * 1.37])
) as Record<AssetSymbol, number>;

type StreamListener = (payload: {
  tickers: Partial<Record<AssetSymbol, LiveTickerEntry>>;
  bars: Partial<Record<AssetSymbol, Record<Timeframe, Candle>>>;
  serverTime: number;
}) => void;

const streamListeners = new Set<StreamListener>();

function seededNoise(index: number, seed: number): number {
  const x = Math.sin((index + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function buildSmoothHistory(
  symbol: AssetSymbol,
  intervalSeconds: number,
  count: number,
  endPrice: number,
  candleSizeMode: OtcCandleSizeMode = 'MEDIUM'
): Candle[] {
  const decimals = ASSET_MAP[symbol].decimals;
  const tickSize = Math.pow(10, -decimals);
  const sizeCfg = getCandleSizeConfig(candleSizeMode);
  const vol = Math.max(
    tickSize * 2,
    endPrice *
      (intervalSeconds >= 300 ? 0.00018 : intervalSeconds >= 60 ? 0.00009 : 0.000055) *
      sizeCfg.bodyScale
  );
  const nowSec = Math.floor(Date.now() / 1000);
  const currentBucket = Math.floor(nowSec / intervalSeconds) * intervalSeconds;
  const seed = phaseSeeds[symbol] ?? 1;

  // Generate multi-wave zig-zag candles alternating impulse & pullback bars cleanly
  const rawSeries: Array<{ open: number; close: number; high: number; low: number; phase: MarketRegimePhase }> = [];
  let cursor = endPrice;
  const phases: readonly MarketRegimePhase[] = [
    'DOWNTREND',
    'RANGING',
    'UPTREND',
    'UPTREND',
    'RANGING',
    'DOWNTREND',
    'SIDEWAYS',
    'UPTREND',
    'DOWNTREND',
    'RANGING',
  ];
  const segmentLength = Math.max(11, Math.min(17, Math.floor(count / phases.length)));
  let sameDirRun = 0;
  let prevSign = 0;

  for (let i = 0; i < count; i++) {
    const segIdx = Math.floor((i + Math.round(seed * 3)) / segmentLength);
    const phase = phases[segIdx % phases.length];
    const n1 = seededNoise(i, seed);
    const n2 = seededNoise(i + 503, seed * 1.4);

    const rawStep = computeRegimeStep({
      phase,
      currentPrice: cursor,
      anchorPrice: endPrice,
      baseVol: vol,
      tickSize,
      stepIndex: i,
      noiseSample: n1 * 0.62 + n2 * 0.38,
    });

    // Small & medium real bodies; rare (~4%) slightly larger bars; zero mega-candles
    const budgetMult = computeCandleBudgetMultiplier(i, seed, candleSizeMode);
    let bodyDelta = Math.sign(rawStep || (n1 >= 0 ? 1 : -1)) * Math.max(tickSize * 2, vol * budgetMult);

    // Prevent long unrealistic single-color candle runs: trigger natural counter-bar pullbacks
    const currentSign = bodyDelta >= 0 ? 1 : -1;
    if (currentSign === prevSign) {
      sameDirRun += 1;
    } else {
      sameDirRun = 1;
    }

    if (sameDirRun >= 4 || (sameDirRun === 3 && Math.abs(n2) > 0.22)) {
      const pullbackMag = Math.max(tickSize * 2, vol * (0.32 + Math.abs(n1) * 0.42));
      bodyDelta = -prevSign * pullbackMag;
      sameDirRun = 1;
      prevSign = -prevSign;
    } else {
      prevSign = currentSign;
    }

    // Strict upper ceiling so big mega-candles never spawn in OTC charts
    const maxBody = Math.max(tickSize * 4, vol * sizeCfg.maxBarMultiplier);
    if (Math.abs(bodyDelta) > maxBody) {
      bodyDelta = Math.sign(bodyDelta) * maxBody;
    }

    const open = cursor;
    const close = Math.max(tickSize * 20, open + bodyDelta);

    // Balanced proportional real upper & lower wicks without messy needle spikes
    const bodySpan = Math.abs(close - open);
    const wickBase = Math.max(bodySpan * 0.24, vol * 0.18);
    const rawWickUp = (0.22 + Math.abs(seededNoise(i + 313, seed)) * 0.48) * wickBase + tickSize;
    const rawWickDown = (0.22 + Math.abs(seededNoise(i + 719, seed)) * 0.48) * wickBase + tickSize;
    const clampedWicks = clampCandleWicks({
      open,
      close,
      rawHigh: Math.max(open, close) + rawWickUp,
      rawLow: Math.max(tickSize * 10, Math.min(open, close) - rawWickDown),
      vol,
      tickSize,
    });

    rawSeries.push({
      open,
      close,
      high: clampedWicks.high,
      low: clampedWicks.low,
      phase,
    });
    cursor = close;
  }

  const finalRawClose = rawSeries[rawSeries.length - 1]?.close ?? endPrice;
  const shift = endPrice - finalRawClose;

  const candles: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const bar = rawSeries[i];
    const time = currentBucket - (count - 1 - i) * intervalSeconds;
    const open =
      i === 0
        ? roundToDecimals(Math.max(tickSize * 10, bar.open + shift), decimals)
        : candles[i - 1].close;
    const close = roundToDecimals(Math.max(tickSize * 10, bar.close + shift), decimals);
    const shiftedWicks = clampCandleWicks({
      open,
      close,
      rawHigh: Math.max(open, close, bar.high + shift),
      rawLow: Math.max(tickSize * 10, Math.min(open, close, bar.low + shift)),
      vol,
      tickSize,
    });
    const high = Math.max(open, close, roundToDecimals(shiftedWicks.high, decimals));
    const low = Math.min(open, close, roundToDecimals(shiftedWicks.low, decimals));

    candles.push({
      time,
      open,
      high,
      low,
      close,
      volume: Math.round(45 + Math.abs(Math.sin(i + seed)) * 135),
    });
  }
  return candles;
}

function ensureSymbolBook(symbol: AssetSymbol): CandleBook {
  let book = candleStore[symbol];
  if (!book) {
    const decimals = ASSET_MAP[symbol].decimals;
    const anchor = roundToDecimals(
      latestMarketPrices[symbol] || ASSET_MAP[symbol].basePrice,
      decimals
    );
    const sizeMode = isOtcSymbol(symbol)
      ? getOtcControl(symbol).candleSizeMode
      : 'MEDIUM';
    book = {
      '15s': buildSmoothHistory(symbol, 15, 180, anchor, sizeMode),
      '1m': buildSmoothHistory(symbol, 60, 200, anchor, sizeMode),
      '5m': buildSmoothHistory(symbol, 300, 180, anchor, sizeMode),
    };
    const syncedClose = book['1m'][book['1m'].length - 1]?.close;
    if (typeof syncedClose === 'number' && Number.isFinite(syncedClose)) {
      latestMarketPrices[symbol] = syncedClose;
    }
    candleStore[symbol] = book;
  }
  return book;
}

export function regenerateOtcCandleBooks(symbols: readonly OtcSymbol[] = OTC_SYMBOLS): void {
  for (const sym of symbols) {
    delete candleStore[sym];
    ensureSymbolBook(sym);
  }
  saveOtcMarketsToDisk();
}

function sanitizeSavedCandles(raw: unknown, decimals: number): Candle[] {
  if (!Array.isArray(raw)) return [];
  const clean: Candle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<Candle>;
    if (
      typeof c.time === 'number' &&
      Number.isFinite(c.time) &&
      typeof c.open === 'number' &&
      Number.isFinite(c.open) &&
      c.open > 0 &&
      typeof c.high === 'number' &&
      Number.isFinite(c.high) &&
      c.high > 0 &&
      typeof c.low === 'number' &&
      Number.isFinite(c.low) &&
      c.low > 0 &&
      typeof c.close === 'number' &&
      Number.isFinite(c.close) &&
      c.close > 0
    ) {
      const open = roundToDecimals(c.open, decimals);
      const close = roundToDecimals(c.close, decimals);
      const high = Math.max(open, close, roundToDecimals(c.high, decimals));
      const low = Math.min(open, close, roundToDecimals(c.low, decimals));
      clean.push({
        time: Math.floor(c.time),
        open,
        high,
        low,
        close,
        volume: typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 80,
      });
    }
  }
  clean.sort((a, b) => a.time - b.time);
  const deduped: Candle[] = [];
  for (const bar of clean) {
    if (deduped.length > 0 && deduped[deduped.length - 1].time === bar.time) {
      deduped[deduped.length - 1] = bar;
    } else {
      deduped.push(bar);
    }
  }
  return deduped.slice(-260);
}

function bridgeGapBarsIfNeeded(params: {
  symbol: OtcSymbol;
  candles: Candle[];
  intervalSeconds: number;
  nowMs: number;
  targetEndPrice: number;
}): Candle[] {
  const { symbol, candles, intervalSeconds, nowMs, targetEndPrice } = params;
  if (candles.length === 0) return candles;
  const decimals = ASSET_MAP[symbol].decimals;
  const tickSize = Math.pow(10, -decimals);
  const currentBucket = Math.floor(nowMs / 1000 / intervalSeconds) * intervalSeconds;
  const last = candles[candles.length - 1];
  if (currentBucket <= last.time) {
    return candles;
  }

  const gapCount = Math.floor((currentBucket - last.time) / intervalSeconds);
  const maxBridge = 180;
  const stepsToGenerate = Math.min(gapCount, maxBridge);
  const startBucket =
    gapCount > maxBridge
      ? currentBucket - (maxBridge - 1) * intervalSeconds
      : last.time + intervalSeconds;

  const sizeMode = getOtcControl(symbol).candleSizeMode;
  const sizeCfg = getCandleSizeConfig(sizeMode);
  const { normalCandleBody } = getQuotexTickBounds(decimals, last.close);
  const maxWickExtension = normalCandleBody * sizeCfg.bodyScale * 0.26;
  const stepVol = Math.max(tickSize * 2, normalCandleBody * 0.35);
  const seed = phaseSeeds[symbol] ?? 1;

  const out = [...candles];
  let cursor = last.close;

  for (let i = 0; i < stepsToGenerate; i += 1) {
    const barTime = startBucket + i * intervalSeconds;
    const isFinal = i === stepsToGenerate - 1;
    const n = seededNoise(Math.floor(barTime / intervalSeconds) + i, seed);
    const wave = Math.sin((i + seed * 3) * 0.55) * 0.65 + n * 0.35;
    const nextClose = isFinal
      ? roundToDecimals(Math.max(tickSize * 10, targetEndPrice), decimals)
      : roundToDecimals(
          Math.max(tickSize * 10, cursor + wave * stepVol * sizeCfg.bodyScale),
          decimals
        );
    const open = roundToDecimals(cursor, decimals);
    const bodyTop = Math.max(open, nextClose);
    const bodyBottom = Math.min(open, nextClose);
    const wickPad = Math.min(maxWickExtension, Math.max(tickSize * 1.5, Math.abs(nextClose - open) * 0.25));
    out.push({
      time: barTime,
      open,
      high: roundToDecimals(bodyTop + wickPad * 0.5, decimals),
      low: roundToDecimals(Math.max(tickSize * 10, bodyBottom - wickPad * 0.5), decimals),
      close: nextClose,
      volume: Math.round(50 + Math.abs(n) * 90),
    });
    cursor = nextClose;
  }

  return out.slice(-260);
}

export function serializeOtcMarketsSnapshot(nowMs = Date.now()): PersistedOtcMarketsFile {
  const smoothStates = smoothOtcEngine.exportStates();
  const symbols: Partial<Record<OtcSymbol, PersistedOtcSymbolState>> = {};

  for (const sym of OTC_SYMBOLS) {
    const book = candleStore[sym];
    if (!book) continue;
    symbols[sym] = {
      latestPrice: latestMarketPrices[sym],
      anchorPrice: anchorPrices[sym],
      open24hPrice: open24hPrices[sym],
      change24h: latestTickers[sym]?.change24h ?? ASSET_MAP[sym].initialChange24h,
      updatedAt: latestTickers[sym]?.updatedAt ?? nowMs,
      candles: {
        '15s': book['15s'].slice(-260),
        '1m': book['1m'].slice(-260),
        '5m': book['5m'].slice(-260),
      },
      smoothState: smoothStates[sym],
    };
  }

  return {
    version: OTC_PERSIST_VERSION,
    savedAtMs: nowMs,
    symbols,
  };
}

export function restoreOtcMarketsSnapshot(
  snapshot: Partial<PersistedOtcMarketsFile> | null | undefined,
  nowMs = Date.now()
): number {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.symbols || typeof snapshot.symbols !== 'object') {
    return 0;
  }

  let restoredCount = 0;
  const smoothToRestore: Partial<Record<AssetSymbol, SmoothSymbolState>> = {};

  for (const sym of OTC_SYMBOLS) {
    const entry = snapshot.symbols[sym];
    if (!entry || typeof entry !== 'object' || !entry.candles) continue;
    const decimals = ASSET_MAP[sym].decimals;

    const c15 = sanitizeSavedCandles(entry.candles['15s'], decimals);
    const c1m = sanitizeSavedCandles(entry.candles['1m'], decimals);
    const c5m = sanitizeSavedCandles(entry.candles['5m'], decimals);
    if (c15.length === 0 || c1m.length === 0 || c5m.length === 0) continue;

    const tailPrice = c1m[c1m.length - 1].close;
    const validLatest =
      typeof entry.latestPrice === 'number' && Number.isFinite(entry.latestPrice) && entry.latestPrice > 0
        ? roundToDecimals(entry.latestPrice, decimals)
        : tailPrice;
    const validAnchor =
      typeof entry.anchorPrice === 'number' && Number.isFinite(entry.anchorPrice) && entry.anchorPrice > 0
        ? roundToDecimals(entry.anchorPrice, decimals)
        : validLatest;
    const validOpen24h =
      typeof entry.open24hPrice === 'number' && Number.isFinite(entry.open24hPrice) && entry.open24hPrice > 0
        ? entry.open24hPrice
        : validLatest / (1 + ASSET_MAP[sym].initialChange24h / 100);

    const bridged15 = bridgeGapBarsIfNeeded({
      symbol: sym,
      candles: c15,
      intervalSeconds: 15,
      nowMs,
      targetEndPrice: validLatest,
    });
    const bridged1m = bridgeGapBarsIfNeeded({
      symbol: sym,
      candles: c1m,
      intervalSeconds: 60,
      nowMs,
      targetEndPrice: validLatest,
    });
    const bridged5m = bridgeGapBarsIfNeeded({
      symbol: sym,
      candles: c5m,
      intervalSeconds: 300,
      nowMs,
      targetEndPrice: validLatest,
    });

    candleStore[sym] = {
      '15s': bridged15,
      '1m': bridged1m,
      '5m': bridged5m,
    };

    const syncedPrice = bridged1m[bridged1m.length - 1].close;
    latestMarketPrices[sym] = syncedPrice;
    anchorPrices[sym] = validAnchor;
    open24hPrices[sym] = validOpen24h;
    const change24h = ((syncedPrice - validOpen24h) / validOpen24h) * 100;
    latestTickers[sym] = {
      price: syncedPrice,
      change24h: Number.isFinite(change24h) ? Math.round(change24h * 100) / 100 : 0,
      updatedAt: nowMs,
    };

    if (entry.smoothState) {
      smoothToRestore[sym] = entry.smoothState;
    }
    restoredCount += 1;
  }

  smoothOtcEngine.importStates(smoothToRestore);
  return restoredCount;
}

let lastOtcDiskSaveMs = 0;

export function saveOtcMarketsToDisk(filePath = getDefaultOtcMarketsFile()): void {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const snapshot = serializeOtcMarketsSnapshot(Date.now());
    if (Object.keys(snapshot.symbols).length === 0) return;
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot), 'utf8');
    fs.renameSync(tmpPath, filePath);
    lastOtcDiskSaveMs = Date.now();
  } catch (err) {
    console.error('Failed to persist OTC market candles:', err);
  }
}

export function loadOtcMarketsFromDisk(filePath = getDefaultOtcMarketsFile()): number {
  try {
    if (!fs.existsSync(filePath)) return 0;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<PersistedOtcMarketsFile>;
    return restoreOtcMarketsSnapshot(raw, Date.now());
  } catch (err) {
    console.error('Failed to load persisted OTC market candles:', err);
    return 0;
  }
}

export function flushOtcMarketsToDisk(): void {
  saveOtcMarketsToDisk();
}

export function initializeMarketBooks(): void {
  const restored = loadOtcMarketsFromDisk();
  let createdMissing = false;
  for (const sym of STREAM_SYMBOLS) {
    if (!candleStore[sym]) {
      createdMissing = true;
    }
    ensureSymbolBook(sym);
  }
  if (createdMissing || restored === 0) {
    saveOtcMarketsToDisk();
  }
}

export function getEngineCandles(symbol: AssetSymbol, interval: Timeframe): Candle[] {
  const book = ensureSymbolBook(symbol);
  return book[interval].slice(-240);
}

export async function refreshLiveFxAnchors(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!res.ok) return;
    const json = (await res.json()) as {
      result?: string;
      rates?: Record<string, number>;
    };
    const r = json.rates;
    if (!r || typeof r.EUR !== 'number' || typeof r.GBP !== 'number' || typeof r.JPY !== 'number') {
      return;
    }

    const eurusd = roundToDecimals(1 / r.EUR, 5);
    const gbpusd = roundToDecimals(1 / r.GBP, 5);
    const usdjpy = roundToDecimals(r.JPY, 3);
    const eurjpy = roundToDecimals(eurusd * usdjpy, 3);
    const usdcad = typeof r.CAD === 'number' ? roundToDecimals(r.CAD, 5) : anchorPrices.USDCAD_OTC;
    const cadjpy =
      typeof r.CAD === 'number' && r.CAD > 0 ? roundToDecimals(usdjpy / r.CAD, 3) : anchorPrices.CADJPY_OTC;
    const eurcad = roundToDecimals(eurusd * usdcad, 5);

    const updates: Partial<Record<AssetSymbol, number>> = {
      EURUSD_OTC: eurusd,
      GBPUSD_OTC: gbpusd,
      USDJPY_OTC: usdjpy,
      EURJPY_OTC: eurjpy,
      CADJPY_OTC: cadjpy,
      USDCAD_OTC: usdcad,
      EURCAD_OTC: eurcad,
    };
    if (typeof r.BRL === 'number' && Number.isFinite(r.BRL)) {
      updates.USDBRL_OTC = roundToDecimals(r.BRL, 4);
    }
    if (typeof r.MXN === 'number' && Number.isFinite(r.MXN)) {
      updates.USDMXN_OTC = roundToDecimals(r.MXN, 4);
    }

    for (const [symKey, val] of Object.entries(updates)) {
      const sym = symKey as AssetSymbol;
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        // Never overwrite persisted/initialized OTC market anchors or prices
        if (candleStore[sym]) {
          continue;
        }
        const hadPrev = Math.abs(anchorPrices[sym] - ASSET_MAP[sym].basePrice) > 1e-6;
        anchorPrices[sym] = val;
        if (!hadPrev) {
          latestMarketPrices[sym] = val;
          open24hPrices[sym] = val / (1 + ASSET_MAP[sym].initialChange24h / 100);
          latestTickers[sym] = {
            price: val,
            change24h: ASSET_MAP[sym].initialChange24h,
            updatedAt: Date.now(),
          };
        }
      }
    }
  } catch {
    clearTimeout(timer);
  }
}

let tickCounter = 0;
const smoothOtcEngine = new SmoothOTCEngine();

export function stepSimulatedMarkets(getAllActiveTrades: () => ActiveTrade[]): void {
  const nowMs = Date.now();
  tickCounter += 1;
  const allTrades = getAllActiveTrades();

  const updatedTickers: Partial<Record<AssetSymbol, LiveTickerEntry>> = {};
  const updatedBars: Partial<Record<AssetSymbol, Record<Timeframe, Candle>>> = {};

  for (const sym of STREAM_SYMBOLS) {
    if (!isOtcSymbol(sym)) continue;
    const seed = phaseSeeds[sym] ?? 1;
    const otcControl = getOtcControl(sym);
    if (!otcControl.enabled) {
      continue;
    }
    const book = ensureSymbolBook(sym);
    const currentBucket1m = Math.floor(nowMs / 60_000) * 60;
    const latest1m = book['1m'][book['1m'].length - 1];
    const active1mOpen =
      latest1m && latest1m.time === currentBucket1m
        ? latest1m.open
        : latestMarketPrices[sym];

    const exposure = summarizeOtcExposure(sym, allTrades, otcControl, nowMs);
    const externalPrice = isExternalOtcConfigured()
      ? getActiveExternalOtcPrice(sym, nowMs)
      : null;

    const nextPrice =
      externalPrice !== null
        ? externalPrice
        : smoothOtcEngine.nextTick({
            symbol: sym,
            currentPrice: latestMarketPrices[sym],
            anchorPrice: anchorPrices[sym],
            candleOpen: active1mOpen,
            control: otcControl,
            exposure,
            nowMs,
            seed,
          });

    latestMarketPrices[sym] = nextPrice;
    const open24h = open24hPrices[sym] || nextPrice;
    const change24h = ((nextPrice - open24h) / open24h) * 100;

    const tickerEntry: LiveTickerEntry = {
      price: nextPrice,
      change24h: Number.isFinite(change24h) ? Math.round(change24h * 100) / 100 : 0,
      updatedAt: nowMs,
    };
    latestTickers[sym] = tickerEntry;
    updatedTickers[sym] = tickerEntry;

    const decimals = ASSET_MAP[sym].decimals;
    const { normalCandleBody } = getQuotexTickBounds(decimals, nextPrice);
    const sizeScale = getCandleSizeConfig(otcControl.candleSizeMode).bodyScale;
    const maxWickExtension = normalCandleBody * sizeScale * 0.26;

    const m15 = mergeLiveTickIntoOtcCandles({
      candles: book['15s'],
      price: nextPrice,
      timestampMs: nowMs,
      intervalSeconds: 15,
      decimals,
      maxWickExtension: maxWickExtension * 0.65,
    });
    const m1 = mergeLiveTickIntoOtcCandles({
      candles: book['1m'],
      price: nextPrice,
      timestampMs: nowMs,
      intervalSeconds: 60,
      decimals,
      maxWickExtension,
    });
    const m5 = mergeLiveTickIntoOtcCandles({
      candles: book['5m'],
      price: nextPrice,
      timestampMs: nowMs,
      intervalSeconds: 300,
      decimals,
      maxWickExtension: maxWickExtension * 1.35,
    });
    book['15s'] = m15.candles.slice(-260);
    book['1m'] = m1.candles.slice(-260);
    book['5m'] = m5.candles.slice(-260);

    updatedBars[sym] = {
      '15s': m15.updatedBar,
      '1m': m1.updatedBar,
      '5m': m5.updatedBar,
    };
  }

  // Persist OTC markets regularly (~1.5s) so page refreshes & server restarts retain identical candles
  if (nowMs - lastOtcDiskSaveMs >= 1500) {
    saveOtcMarketsToDisk();
  }

  if (streamListeners.size > 0) {
    const payload = {
      tickers: updatedTickers,
      bars: updatedBars,
      serverTime: nowMs,
    };
    for (const listener of streamListeners) {
      try {
        listener(payload);
      } catch {
        // Ignore closed stream listener
      }
    }
  }
}

export function applyExternalOtcTicks(
  ticks: Partial<Record<OtcSymbol, number>>,
  timestampMs = Date.now()
): void {
  const updatedTickers: Partial<Record<AssetSymbol, LiveTickerEntry>> = {};
  const updatedBars: Partial<Record<AssetSymbol, Record<Timeframe, Candle>>> = {};

  for (const [symKey, rawPrice] of Object.entries(ticks)) {
    const sym = symKey as OtcSymbol;
    if (!isOtcSymbol(sym) || typeof rawPrice !== 'number' || !Number.isFinite(rawPrice) || rawPrice <= 0) {
      continue;
    }
    const decimals = ASSET_MAP[sym].decimals;
    const price = roundToDecimals(rawPrice, decimals);
    latestMarketPrices[sym] = price;
    const open24h = open24hPrices[sym] || price;
    const change24h = ((price - open24h) / open24h) * 100;

    const tickerEntry: LiveTickerEntry = {
      price,
      change24h: Number.isFinite(change24h) ? Math.round(change24h * 100) / 100 : 0,
      updatedAt: timestampMs,
    };
    latestTickers[sym] = tickerEntry;
    updatedTickers[sym] = tickerEntry;

    const book = ensureSymbolBook(sym);
    const { normalCandleBody } = getQuotexTickBounds(decimals, price);
    const maxWickExtension = normalCandleBody * 0.25;

    const m15 = mergeLiveTickIntoOtcCandles({
      candles: book['15s'],
      price,
      timestampMs,
      intervalSeconds: 15,
      decimals,
      maxWickExtension: maxWickExtension * 0.65,
    });
    const m1 = mergeLiveTickIntoOtcCandles({
      candles: book['1m'],
      price,
      timestampMs,
      intervalSeconds: 60,
      decimals,
      maxWickExtension,
    });
    const m5 = mergeLiveTickIntoOtcCandles({
      candles: book['5m'],
      price,
      timestampMs,
      intervalSeconds: 300,
      decimals,
      maxWickExtension: maxWickExtension * 1.35,
    });
    book['15s'] = m15.candles.slice(-260);
    book['1m'] = m1.candles.slice(-260);
    book['5m'] = m5.candles.slice(-260);

    updatedBars[sym] = {
      '15s': m15.updatedBar,
      '1m': m1.updatedBar,
      '5m': m5.updatedBar,
    };
  }

  if (Object.keys(updatedTickers).length > 0 && Date.now() - lastOtcDiskSaveMs >= 1500) {
    saveOtcMarketsToDisk();
  }

  if (streamListeners.size > 0 && Object.keys(updatedTickers).length > 0) {
    const payload = {
      tickers: updatedTickers,
      bars: updatedBars,
      serverTime: timestampMs,
    };
    for (const listener of streamListeners) {
      try {
        listener(payload);
      } catch {
        // Ignore closed stream listener
      }
    }
  }
}

export function broadcastExternalMarketUpdate(payload: {
  tickers: Partial<Record<AssetSymbol, LiveTickerEntry>>;
  bars: Partial<Record<AssetSymbol, Record<Timeframe, Candle>>>;
  serverTime: number;
}): void {
  for (const [symKey, ticker] of Object.entries(payload.tickers)) {
    const sym = symKey as AssetSymbol;
    if (ticker && typeof ticker.price === 'number' && ticker.price > 0) {
      latestMarketPrices[sym] = ticker.price;
      latestTickers[sym] = ticker;
    }
  }
  if (streamListeners.size > 0) {
    for (const listener of streamListeners) {
      try {
        listener(payload);
      } catch {
        // Ignore closed stream listener
      }
    }
  }
}

export function getCombinedMarketTickers(): Record<AssetSymbol, LiveTickerEntry> {
  const realTickers = getRealForexTickers();
  const merged = { ...latestTickers };
  for (const sym of REAL_MARKET_SYMBOLS) {
    const fx = realTickers[sym];
    if (fx) {
      latestMarketPrices[sym] = fx.price;
      merged[sym] = {
        price: fx.price,
        change24h: fx.change24h,
        updatedAt: fx.updatedAt,
      };
    }
  }
  return merged;
}

export function subscribeMarketStream(listener: StreamListener): () => void {
  streamListeners.add(listener);
  return () => {
    streamListeners.delete(listener);
  };
}

export function getAdminOtcExposures(allTrades: ActiveTrade[]): OtcLiveExposure[] {
  const controls = getOtcControls();
  const nowMs = Date.now();
  return OTC_SYMBOLS.map((sym) => {
    const ctrl = controls[sym];
    const summary = summarizeOtcExposure(sym, allTrades, ctrl, nowMs);
    const activePattern = resolveActiveRegimePhase(
      ctrl.marketPattern,
      tickCounter,
      phaseSeeds[sym] ?? 1
    );
    return {
      symbol: sym,
      pair: ASSET_MAP[sym].pair,
      price: latestMarketPrices[sym],
      upVolume: summary.upVolume,
      downVolume: summary.downVolume,
      upCount: summary.upCount,
      downCount: summary.downCount,
      effectiveBias: summary.effectiveBias,
      activePattern,
      reason: summary.reason,
    };
  });
}
