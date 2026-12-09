import {
  ASSET_MAP,
  DEFAULT_OTC_CONTROLS,
  TIMEFRAME_OPTIONS,
  isOtcSymbol,
  type AssetSymbol,
  type Timeframe,
} from '../shared/trading.ts';
import {
  SmoothOTCEngine,
  clampCandleWicks,
  type OtcExposureSummary,
} from '../shared/otcEngine.ts';
import type { Candle } from './candles.ts';

export const BACKEND_UNAVAILABLE_AUTH_MESSAGE =
  'Login server is not connected on this static host. Deploy with the full-stack server (Cloud Run / npm start), set VITE_API_BASE_URL, or use Google Sign-In / Demo account.';

export interface ParsedApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isBackendUnavailable: boolean;
}

export function getTimeframeSeconds(timeframe: Timeframe): number {
  return TIMEFRAME_OPTIONS.find((opt) => opt.value === timeframe)?.seconds ?? 60;
}

function readConfiguredApiBase(explicitBase?: string): string {
  if (typeof explicitBase === 'string') {
    return explicitBase.trim().replace(/\/+$/, '');
  }
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    const raw = typeof metaEnv?.VITE_API_BASE_URL === 'string' ? metaEnv.VITE_API_BASE_URL : '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function hasExternalApiBase(explicitBase?: string): boolean {
  return Boolean(readConfiguredApiBase(explicitBase));
}

export function resolveApiUrl(path: string, explicitBase?: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = readConfiguredApiBase(explicitBase);
  if (!base) {
    return normalizedPath;
  }
  return `${base}${normalizedPath}`;
}

function isHtmlPayload(text: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    return true;
  }
  const head = text.trimStart().slice(0, 64).toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<head') || head.startsWith('<body');
}

export async function parseApiResponse<T>(
  res: Response,
  fallbackError: string
): Promise<ParsedApiResult<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status || 0,
      data: null,
      error: `${fallbackError} (Unable to read server response.)`,
      isBackendUnavailable: res.status === 404 || res.status === 405 || res.status === 0,
    };
  }

  const trimmed = rawText.trim();
  const contentType = res.headers?.get('content-type') ?? '';
  const looksHtml = isHtmlPayload(trimmed, contentType);
  const missingStatus = res.status === 404 || res.status === 405 || res.status === 501;

  if (!trimmed) {
    if (res.ok) {
      return {
        ok: true,
        status: res.status,
        data: {} as T,
        error: null,
        isBackendUnavailable: false,
      };
    }
    return {
      ok: false,
      status: res.status,
      data: null,
      error: missingStatus
        ? BACKEND_UNAVAILABLE_AUTH_MESSAGE
        : `${fallbackError} (HTTP ${res.status})`,
      isBackendUnavailable: missingStatus,
    };
  }

  if (looksHtml) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: BACKEND_UNAVAILABLE_AUTH_MESSAGE,
      isBackendUnavailable: true,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T & { error?: unknown };
    const serverError =
      parsed && typeof parsed === 'object' && typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : null;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: serverError ?? fallbackError,
        isBackendUnavailable: false,
      };
    }
    return {
      ok: true,
      status: res.status,
      data: parsed,
      error: null,
      isBackendUnavailable: false,
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: missingStatus
        ? BACKEND_UNAVAILABLE_AUTH_MESSAGE
        : `${fallbackError} (Invalid JSON response from server.)`,
      isBackendUnavailable: missingStatus,
    };
  }
}

function buildFallbackControlAndExposure(symbol: AssetSymbol): {
  control: (typeof DEFAULT_OTC_CONTROLS)['EURUSD_OTC'];
  exposure: OtcExposureSummary;
} {
  const otcSymbol = isOtcSymbol(symbol) ? symbol : 'EURUSD_OTC';
  return {
    control: {
      ...DEFAULT_OTC_CONTROLS[otcSymbol],
      symbol: otcSymbol,
      candleSizeMode: 'SMALL',
    },
    exposure: {
      symbol,
      upVolume: 0,
      downVolume: 0,
      upCount: 0,
      downCount: 0,
      effectiveBias: 'NEUTRAL',
      reason: 'Client fallback stream',
      targetBoundaryPrice: null,
      soonestExpiryMs: null,
    },
  };
}

export function stepClientFallbackCandle(params: {
  engine: SmoothOTCEngine;
  symbol: AssetSymbol;
  timeframe: Timeframe;
  prevBar: Candle;
  nowMs?: number;
}): Candle {
  const { engine, symbol, timeframe, prevBar, nowMs = Date.now() } = params;
  const asset = ASSET_MAP[symbol];
  const stepSec = getTimeframeSeconds(timeframe);
  const tickSize = Math.pow(10, -asset.decimals);
  const vol = tickSize * 12;
  const { control, exposure } = buildFallbackControlAndExposure(symbol);

  const bucket = Math.floor(Math.floor(nowMs / 1000) / stepSec) * stepSec;
  const isSameBucket = prevBar.time === bucket;
  const open = isSameBucket ? prevBar.open : prevBar.close;

  const close = engine.nextTick({
    symbol,
    currentPrice: prevBar.close,
    anchorPrice: asset.basePrice,
    candleOpen: open,
    control,
    exposure,
    nowMs,
  });

  const rawHigh = isSameBucket ? Math.max(prevBar.high, close) : Math.max(open, close);
  const rawLow = isSameBucket ? Math.min(prevBar.low, close) : Math.min(open, close);
  const clamped = clampCandleWicks({
    open,
    close,
    rawHigh,
    rawLow,
    vol,
    tickSize,
  });

  return {
    time: bucket,
    open,
    high: clamped.high,
    low: clamped.low,
    close,
  };
}

export function buildClientFallbackCandles(
  symbol: AssetSymbol,
  timeframe: Timeframe,
  count = 140,
  nowMs = Date.now()
): Candle[] {
  const asset = ASSET_MAP[symbol];
  const stepSec = getTimeframeSeconds(timeframe);
  const tickSize = Math.pow(10, -asset.decimals);
  const vol = tickSize * 12;
  const nowSec = Math.floor(nowMs / 1000);
  const currentBucket = Math.floor(nowSec / stepSec) * stepSec;
  const startBucket = currentBucket - (Math.max(20, count) - 1) * stepSec;

  const engine = new SmoothOTCEngine();
  const { control, exposure } = buildFallbackControlAndExposure(symbol);

  let prevClose = asset.basePrice;
  const candles: Candle[] = [];
  const total = Math.max(20, count);

  for (let i = 0; i < total; i += 1) {
    const bucket = startBucket + i * stepSec;
    const open = prevClose;
    let rawHigh = open;
    let rawLow = open;
    let close = open;
    const subSteps = 4;

    for (let s = 0; s < subSteps; s += 1) {
      close = engine.nextTick({
        symbol,
        currentPrice: close,
        anchorPrice: asset.basePrice,
        candleOpen: open,
        control,
        exposure,
        nowMs: bucket * 1000 + s * 15000,
      });
      if (close > rawHigh) rawHigh = close;
      if (close < rawLow) rawLow = close;
    }

    const clamped = clampCandleWicks({
      open,
      close,
      rawHigh,
      rawLow,
      vol,
      tickSize,
    });
    candles.push({
      time: bucket,
      open,
      high: clamped.high,
      low: clamped.low,
      close,
    });
    prevClose = close;
  }

  return candles;
}
