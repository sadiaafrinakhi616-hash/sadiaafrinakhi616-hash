import {
  ASSET_MAP,
  REAL_MARKET_SYMBOLS,
  isForexMarketOpenUtc,
  type AssetSymbol,
  type RealMarketSymbol,
  type Timeframe,
} from '../shared/trading.ts';
import { roundToDecimals } from '../shared/otcEngine.ts';
import { mergeLiveTickIntoCandles, type Candle } from '../utils/candles.ts';

export interface RealForexTicker {
  price: number;
  change24h: number;
  updatedAt: number;
  provider: 'twelvedata' | 'yahoo_fx' | 'binance_fx' | 'er_api';
}

const YAHOO_FX_TICKERS: Record<RealMarketSymbol, string> = {
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'USDJPY=X',
  EURJPY: 'EURJPY=X',
  CADJPY: 'CADJPY=X',
};

const TWELVE_DATA_SYMBOLS: Record<RealMarketSymbol, string> = {
  EURUSD: 'EUR/USD',
  GBPUSD: 'GBP/USD',
  USDJPY: 'USD/JPY',
  EURJPY: 'EUR/JPY',
  CADJPY: 'CAD/JPY',
};

const BINANCE_FX_SPOT: Partial<Record<RealMarketSymbol, string>> = {
  EURUSD: 'EURUSDT',
  GBPUSD: 'GBPUSDT',
};

interface SymbolFxState {
  price: number;
  prevClose: number;
  change24h: number;
  updatedAt: number;
  provider: RealForexTicker['provider'];
  candles: Record<Timeframe, Candle[]>;
  lastHistFetchAt: Record<'1m' | '5m', number>;
}

const fxStore = Object.fromEntries(
  REAL_MARKET_SYMBOLS.map((sym) => {
    const asset = ASSET_MAP[sym];
    const prevClose = asset.basePrice / (1 + asset.initialChange24h / 100);
    const entry: SymbolFxState = {
      price: asset.basePrice,
      prevClose,
      change24h: asset.initialChange24h,
      updatedAt: 0,
      provider: 'yahoo_fx',
      candles: {
        '15s': [],
        '1m': [],
        '5m': [],
      },
      lastHistFetchAt: {
        '1m': 0,
        '5m': 0,
      },
    };
    return [sym, entry] as const;
  })
) as unknown as Record<RealMarketSymbol, SymbolFxState>;

function build15sCandlesFrom1m(candles1m: Candle[], existing15s: Candle[]): Candle[] {
  if (candles1m.length === 0) return existing15s;

  // Keep existing live 15s ticks at the tail while seeding historical 15s bars smoothly from real 1m OHLC
  const seeded: Candle[] = [];
  const recent1m = candles1m.slice(-60);

  for (const bar of recent1m) {
    const bull = bar.close >= bar.open;
    const quarterRange = (bar.close - bar.open) / 4;
    for (let q = 0; q < 4; q++) {
      const subTime = bar.time + q * 15;
      const o = q === 0 ? bar.open : bar.open + quarterRange * q;
      const c = q === 3 ? bar.close : bar.open + quarterRange * (q + 1);
      const h = Math.max(o, c, q === 1 && !bull ? bar.high : q === 2 ? bar.high : Math.max(o, c));
      const l = Math.min(o, c, q === 1 && bull ? bar.low : q === 2 ? bar.low : Math.min(o, c));
      seeded.push({
        time: subTime,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: Math.max(1, Math.round((bar.volume ?? 40) / 4)),
      });
    }
  }

  if (existing15s.length === 0) {
    return seeded.slice(-240);
  }

  const byTime = new Map<number, Candle>();
  for (const c of seeded) {
    byTime.set(c.time, c);
  }
  for (const c of existing15s) {
    byTime.set(c.time, c);
  }
  return Array.from(byTime.values())
    .sort((a, b) => a.time - b.time)
    .slice(-240);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500, headers: Record<string, string> = {}): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; MarketSync/1.0)',
        ...headers,
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function fetchYahooChart(
  symbol: RealMarketSymbol,
  interval: '1m' | '5m'
): Promise<{
  candles: Candle[];
  price?: number;
  prevClose?: number;
} | null> {
  const yahooSym = YAHOO_FX_TICKERS[symbol];
  const range = interval === '1m' ? '1d' : '5d';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSym
  )}?interval=${interval}&range=${range}`;

  interface YahooResp {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  }

  const data = await fetchJsonWithTimeout<YahooResp>(url, 5000);
  const result = data?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp)) return null;

  const quote = result.indicators?.quote?.[0];
  if (!quote || !Array.isArray(quote.close)) return null;

  const decimals = ASSET_MAP[symbol].decimals;
  const candles: Candle[] = [];

  for (let i = 0; i < result.timestamp.length; i++) {
    const ts = result.timestamp[i];
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    if (
      typeof ts !== 'number' ||
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number' ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c)
    ) {
      continue;
    }
    candles.push({
      time: ts,
      open: roundToDecimals(o, decimals),
      high: roundToDecimals(Math.max(o, h, c), decimals),
      low: roundToDecimals(Math.min(o, l, c), decimals),
      close: roundToDecimals(c, decimals),
      volume: typeof quote.volume?.[i] === 'number' ? quote.volume[i]! : 10,
    });
  }

  const rawPrice = result.meta?.regularMarketPrice;
  const rawPrev = result.meta?.chartPreviousClose ?? result.meta?.previousClose;

  return {
    candles: candles.slice(-240),
    price: typeof rawPrice === 'number' && Number.isFinite(rawPrice) ? roundToDecimals(rawPrice, decimals) : undefined,
    prevClose: typeof rawPrev === 'number' && Number.isFinite(rawPrev) && rawPrev > 0 ? roundToDecimals(rawPrev, decimals) : undefined,
  };
}

async function fetchTwelveDataChart(
  symbol: RealMarketSymbol,
  interval: '1m' | '5m'
): Promise<{
  candles: Candle[];
  price?: number;
} | null> {
  const apiKey = process.env.TWELVE_DATA_API_KEY?.trim();
  if (!apiKey) return null;

  const tdSym = TWELVE_DATA_SYMBOLS[symbol];
  const tdInterval = interval === '1m' ? '1min' : '5min';
  const params = new URLSearchParams({
    symbol: tdSym,
    interval: tdInterval,
    outputsize: '160',
    timezone: 'UTC',
    apikey: apiKey,
  });

  interface TdResp {
    status?: string;
    values?: Array<{
      datetime?: string;
      open?: string;
      high?: string;
      low?: string;
      close?: string;
    }>;
  }

  const data = await fetchJsonWithTimeout<TdResp>(
    `https://api.twelvedata.com/time_series?${params.toString()}`,
    5000
  );
  if (!data || data.status !== 'ok' || !Array.isArray(data.values)) return null;

  const decimals = ASSET_MAP[symbol].decimals;
  const candles: Candle[] = [];

  for (const row of data.values) {
    if (!row.datetime) continue;
    const ms = Date.parse(row.datetime.replace(' ', 'T') + 'Z');
    const o = Number(row.open);
    const h = Number(row.high);
    const l = Number(row.low);
    const c = Number(row.close);
    if (!Number.isFinite(ms) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) {
      continue;
    }
    candles.push({
      time: Math.floor(ms / 1000),
      open: roundToDecimals(o, decimals),
      high: roundToDecimals(h, decimals),
      low: roundToDecimals(l, decimals),
      close: roundToDecimals(c, decimals),
      volume: 20,
    });
  }

  candles.sort((a, b) => a.time - b.time);
  const lastClose = candles[candles.length - 1]?.close;
  return { candles: candles.slice(-240), price: lastClose };
}

function recordPriceTick(
  symbol: RealMarketSymbol,
  rawPrice: number,
  provider: RealForexTicker['provider'],
  prevCloseHint?: number
): Record<Timeframe, Candle> | null {
  if (!Number.isFinite(rawPrice) || rawPrice <= 0) return null;
  const decimals = ASSET_MAP[symbol].decimals;
  const price = roundToDecimals(rawPrice, decimals);
  const state = fxStore[symbol];
  const nowMs = Date.now();

  if (typeof prevCloseHint === 'number' && Number.isFinite(prevCloseHint) && prevCloseHint > 0) {
    state.prevClose = prevCloseHint;
  }

  const prevClose = state.prevClose > 0 ? state.prevClose : price;
  const pct = ((price - prevClose) / prevClose) * 100;

  state.price = price;
  state.change24h = Number.isFinite(pct) ? Math.round(pct * 100) / 100 : 0;
  state.updatedAt = nowMs;
  state.provider = provider;

  const m15 = mergeLiveTickIntoCandles(state.candles['15s'], price, nowMs, 15);
  const m1 = mergeLiveTickIntoCandles(state.candles['1m'], price, nowMs, 60);
  const m5 = mergeLiveTickIntoCandles(state.candles['5m'], price, nowMs, 300);

  state.candles['15s'] = m15.candles.slice(-240);
  state.candles['1m'] = m1.candles.slice(-240);
  state.candles['5m'] = m5.candles.slice(-240);

  return {
    '15s': m15.updatedBar,
    '1m': m1.updatedBar,
    '5m': m5.updatedBar,
  };
}

export async function refreshRealForexHistory(
  symbol: RealMarketSymbol,
  interval: '1m' | '5m' = '1m'
): Promise<Candle[]> {
  const state = fxStore[symbol];
  const nowMs = Date.now();
  const minCooldown = interval === '1m' ? 12_000 : 25_000;

  if (state.candles[interval].length > 0 && nowMs - state.lastHistFetchAt[interval] < minCooldown) {
    return state.candles[interval];
  }

  // Prefer Twelve Data if API key is configured; otherwise authentic Yahoo Finance FX OHLC
  const td = await fetchTwelveDataChart(symbol, interval);
  if (td && td.candles.length > 0) {
    state.candles[interval] = td.candles;
    state.lastHistFetchAt[interval] = nowMs;
    if (interval === '1m') {
      state.candles['15s'] = build15sCandlesFrom1m(td.candles, state.candles['15s']);
    }
    if (typeof td.price === 'number') {
      recordPriceTick(symbol, td.price, 'twelvedata');
    }
    return state.candles[interval];
  }

  const yahoo = await fetchYahooChart(symbol, interval);
  if (yahoo && yahoo.candles.length > 0) {
    state.candles[interval] = yahoo.candles;
    state.lastHistFetchAt[interval] = nowMs;
    if (interval === '1m') {
      state.candles['15s'] = build15sCandlesFrom1m(yahoo.candles, state.candles['15s']);
    }
    const spotPrice = yahoo.price ?? yahoo.candles[yahoo.candles.length - 1]?.close;
    if (typeof spotPrice === 'number') {
      recordPriceTick(symbol, spotPrice, 'yahoo_fx', yahoo.prevClose);
    }
    return state.candles[interval];
  }

  return state.candles[interval];
}

export async function getRealForexCandles(
  symbol: RealMarketSymbol,
  interval: Timeframe
): Promise<Candle[]> {
  if (interval === '15s') {
    await refreshRealForexHistory(symbol, '1m');
    if (fxStore[symbol].candles['15s'].length === 0 && fxStore[symbol].candles['1m'].length > 0) {
      fxStore[symbol].candles['15s'] = build15sCandlesFrom1m(
        fxStore[symbol].candles['1m'],
        fxStore[symbol].candles['15s']
      );
    }
    return fxStore[symbol].candles['15s'].slice(-240);
  }
  await refreshRealForexHistory(symbol, interval);
  return fxStore[symbol].candles[interval].slice(-240);
}

async function fetchBinanceBookSpot(symbol: RealMarketSymbol): Promise<number | null> {
  const binanceSym = BINANCE_FX_SPOT[symbol];
  if (!binanceSym) return null;
  const data = await fetchJsonWithTimeout<{ bidPrice?: string; askPrice?: string }>(
    `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${binanceSym}`,
    2500
  );
  if (!data?.bidPrice || !data?.askPrice) return null;
  const bid = Number(data.bidPrice);
  const ask = Number(data.askPrice);
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) return null;
  return (bid + ask) / 2;
}

async function fetchYahooQuickSpot(symbol: RealMarketSymbol): Promise<{ price: number; prevClose?: number } | null> {
  const yahooSym = YAHOO_FX_TICKERS[symbol];
  interface QuickResp {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
        };
      }>;
    };
  }
  const data = await fetchJsonWithTimeout<QuickResp>(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1m&range=1d`,
    3200
  );
  const meta = data?.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  const prevClose = meta?.chartPreviousClose ?? meta?.previousClose;
  return {
    price,
    prevClose: typeof prevClose === 'number' && prevClose > 0 ? prevClose : undefined,
  };
}

let erApiLastFetchAt = 0;
async function pollOpenErApiRates(): Promise<Partial<Record<RealMarketSymbol, number>>> {
  const now = Date.now();
  if (now - erApiLastFetchAt < 45_000) return {};
  erApiLastFetchAt = now;

  const data = await fetchJsonWithTimeout<{ rates?: Record<string, number> }>(
    'https://open.er-api.com/v6/latest/USD',
    4000
  );
  const r = data?.rates;
  if (!r || typeof r.EUR !== 'number' || typeof r.GBP !== 'number' || typeof r.JPY !== 'number') {
    return {};
  }
  const eurusd = 1 / r.EUR;
  const gbpusd = 1 / r.GBP;
  const usdjpy = r.JPY;
  const eurjpy = eurusd * usdjpy;
  const cadjpy = typeof r.CAD === 'number' && r.CAD > 0 ? usdjpy / r.CAD : fxStore.CADJPY.price;
  return {
    EURUSD: roundToDecimals(eurusd, 5),
    GBPUSD: roundToDecimals(gbpusd, 5),
    USDJPY: roundToDecimals(usdjpy, 3),
    EURJPY: roundToDecimals(eurjpy, 3),
    CADJPY: roundToDecimals(cadjpy, 3),
  };
}

let pollInFlight = false;

export async function pollRealForexMarkets(
  onUpdate?: (payload: {
    tickers: Partial<Record<AssetSymbol, RealForexTicker>>;
    bars: Partial<Record<AssetSymbol, Record<Timeframe, Candle>>>;
    serverTime: number;
  }) => void
): Promise<void> {
  if (pollInFlight) return;
  if (!isForexMarketOpenUtc().open) return;

  pollInFlight = true;
  try {
    const tickersOut: Partial<Record<AssetSymbol, RealForexTicker>> = {};
    const barsOut: Partial<Record<AssetSymbol, Record<Timeframe, Candle>>> = {};

    const results = await Promise.all(
      REAL_MARKET_SYMBOLS.map(async (sym) => {
        // Yahoo Finance FX spot gives authoritative interbank FX pricing matching TradingView FX:* feeds
        const yahooSpot = await fetchYahooQuickSpot(sym);
        if (yahooSpot) {
          const bars = recordPriceTick(sym, yahooSpot.price, 'yahoo_fx', yahooSpot.prevClose);
          return { sym, bars };
        }

        // Fast fallback for EURUSD / GBPUSD via Binance spot if Yahoo is temporarily rate-limited
        const binanceSpot = await fetchBinanceBookSpot(sym);
        if (binanceSpot !== null) {
          const bars = recordPriceTick(sym, binanceSpot, 'binance_fx');
          return { sym, bars };
        }
        return { sym, bars: null };
      })
    );

    const anyMissed = results.some((r) => !r.bars);
    if (anyMissed) {
      const erFallback = await pollOpenErApiRates();
      for (const r of results) {
        if (!r.bars && typeof erFallback[r.sym] === 'number') {
          r.bars = recordPriceTick(r.sym, erFallback[r.sym]!, 'er_api');
        }
      }
    }

    for (const r of results) {
      const state = fxStore[r.sym];
      tickersOut[r.sym] = {
        price: state.price,
        change24h: state.change24h,
        updatedAt: state.updatedAt || Date.now(),
        provider: state.provider,
      };
      if (r.bars) {
        barsOut[r.sym] = r.bars;
      }
    }

    if (onUpdate && Object.keys(tickersOut).length > 0) {
      onUpdate({
        tickers: tickersOut,
        bars: barsOut,
        serverTime: Date.now(),
      });
    }
  } finally {
    pollInFlight = false;
  }
}

export async function initializeRealForexEngine(): Promise<void> {
  await Promise.all(
    REAL_MARKET_SYMBOLS.map(async (sym) => {
      await refreshRealForexHistory(sym, '1m');
      await refreshRealForexHistory(sym, '5m');
    })
  );
}

export async function getRealForexLivePrice(
  symbol: RealMarketSymbol,
  forceFresh = false
): Promise<number> {
  const state = fxStore[symbol];
  const ageMs = Date.now() - state.updatedAt;
  if (forceFresh || ageMs > 2500 || state.updatedAt === 0) {
    const yahooSpot = await fetchYahooQuickSpot(symbol);
    if (yahooSpot) {
      recordPriceTick(symbol, yahooSpot.price, 'yahoo_fx', yahooSpot.prevClose);
    } else {
      const binanceSpot = await fetchBinanceBookSpot(symbol);
      if (binanceSpot !== null) {
        recordPriceTick(symbol, binanceSpot, 'binance_fx');
      }
    }
  }
  return roundToDecimals(state.price, ASSET_MAP[symbol].decimals);
}

export function getRealForexTickers(): Record<RealMarketSymbol, RealForexTicker> {
  return Object.fromEntries(
    REAL_MARKET_SYMBOLS.map((sym) => {
      const st = fxStore[sym];
      return [
        sym,
        {
          price: st.price,
          change24h: st.change24h,
          updatedAt: st.updatedAt || Date.now(),
          provider: st.provider,
        },
      ];
    })
  ) as Record<RealMarketSymbol, RealForexTicker>;
}
