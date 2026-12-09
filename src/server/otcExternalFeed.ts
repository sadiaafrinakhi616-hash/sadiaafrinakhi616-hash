import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import {
  ASSET_MAP,
  OTC_SYMBOLS,
  isOtcSymbol,
  type OtcExternalFeedStatus,
  type OtcFeedProvider,
  type OtcSymbol,
} from '../shared/trading.ts';
import { roundToDecimals } from '../shared/otcEngine.ts';
import { type Candle } from '../utils/candles.ts';

const EXTERNAL_TICK_TTL_MS = 15_000;
const SYMBOL_ALIAS_LOOKUP: Record<string, OtcSymbol> = Object.fromEntries(
  OTC_SYMBOLS.flatMap((sym) => {
    const asset = ASSET_MAP[sym];
    const compact = `${asset.base}${asset.quote}`.toUpperCase();
    const slash = `${asset.base}/${asset.quote}`.toUpperCase();
    return [
      [sym.toUpperCase(), sym],
      [compact, sym],
      [slash, sym],
      [`${compact}_OTC`, sym],
      [`${compact}-OTC`, sym],
      [`${compact}OTC`, sym],
      [`${compact} (OTC)`, sym],
      [`${slash}_OTC`, sym],
      [`${slash}-OTC`, sym],
      [`${slash} (OTC)`, sym],
      [`${slash} OTC`, sym],
      [asset.pair.toUpperCase(), sym],
    ];
  })
);

export function normalizeOtcSymbolAlias(raw: unknown): OtcSymbol | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (isOtcSymbol(cleaned)) return cleaned;
  if (SYMBOL_ALIAS_LOOKUP[cleaned]) return SYMBOL_ALIAS_LOOKUP[cleaned];
  const stripped = cleaned.replace(/[()\s_-]/g, '');
  for (const sym of OTC_SYMBOLS) {
    const asset = ASSET_MAP[sym];
    const compact = `${asset.base}${asset.quote}`;
    if (stripped === compact || stripped === `${compact}OTC`) {
      return sym;
    }
  }
  return null;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }

  const family = net.isIP(normalized);
  if (family === 4) {
    const parts = normalized.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (family === 6) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // Link-local fe80::/10
    }
    return false;
  }

  return false;
}

export function validateExternalFeedUrl(
  rawUrl: string
): { valid: true; url: URL } | { valid: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'External OTC API URL is empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'External OTC API URL is malformed.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'External OTC API URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs must not embed credentials.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { valid: false, error: 'Local or internal hostnames are not permitted.' };
  }

  if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
    return { valid: false, error: 'Private or loopback IP addresses are not permitted.' };
  }

  return { valid: true, url: parsed };
}

async function assertPublicExternalHost(hostname: string): Promise<void> {
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Blocked private IP target.');
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Unable to resolve external feed hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Blocked DNS resolution to private address.');
    }
  }
}

export function verifyIngestApiKey(
  providedKey: string | undefined,
  expectedKey: string | undefined
): boolean {
  if (!providedKey || !expectedKey) return false;
  const aClean = providedKey.trim();
  const bClean = expectedKey.trim();
  if (!aClean || !bClean) return false;

  const hashA = crypto.createHash('sha256').update(aClean, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(bClean, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function extractNumericPrice(entry: Record<string, unknown>): number | null {
  const candidates = [entry.price, entry.close, entry.last, entry.rate, entry.quote, entry.c];
  for (const c of candidates) {
    const n = typeof c === 'number' ? c : typeof c === 'string' ? Number(c) : Number.NaN;
    if (Number.isFinite(n) && n > 0) return n;
  }
  const bid = typeof entry.bid === 'number' ? entry.bid : Number(entry.bid);
  const ask = typeof entry.ask === 'number' ? entry.ask : Number(entry.ask);
  if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0) {
    return (bid + ask) / 2;
  }
  return null;
}

export function parseExternalQuotesPayload(
  payload: unknown,
  defaultSymbol?: OtcSymbol
): Partial<Record<OtcSymbol, number>> {
  const out: Partial<Record<OtcSymbol, number>> = {};
  if (!payload || typeof payload !== 'object') return out;

  const assignIfValid = (sym: OtcSymbol | null, rawPrice: unknown) => {
    if (!sym) return;
    const price =
      typeof rawPrice === 'number'
        ? rawPrice
        : typeof rawPrice === 'string'
          ? Number(rawPrice)
          : rawPrice && typeof rawPrice === 'object'
            ? extractNumericPrice(rawPrice as Record<string, unknown>)
            : Number.NaN;
    if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
      out[sym] = roundToDecimals(price, ASSET_MAP[sym].decimals);
    }
  };

  if (Array.isArray(payload)) {
    for (const row of payload) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const sym =
        normalizeOtcSymbolAlias(obj.symbol ?? obj.pair ?? obj.asset ?? obj.instrument) ??
        defaultSymbol ??
        null;
      const price = extractNumericPrice(obj);
      if (sym && price !== null) {
        out[sym] = roundToDecimals(price, ASSET_MAP[sym].decimals);
      }
    }
    return out;
  }

  const obj = payload as Record<string, unknown>;

  // Container arrays: { data: [...] }, { quotes: [...] }, { ticks: [...] }
  for (const arrayKey of ['data', 'quotes', 'ticks', 'rates', 'items', 'values'] as const) {
    const nested = obj[arrayKey];
    if (Array.isArray(nested)) {
      const nestedOut = parseExternalQuotesPayload(nested, defaultSymbol);
      Object.assign(out, nestedOut);
    } else if (nested && typeof nested === 'object') {
      const nestedOut = parseExternalQuotesPayload(nested, defaultSymbol);
      Object.assign(out, nestedOut);
    }
  }

  // Single quote object: { symbol: "EURUSD_otc", price: 1.0921 }
  const explicitSym = normalizeOtcSymbolAlias(
    obj.symbol ?? obj.pair ?? obj.asset ?? obj.instrument
  );
  const directPrice = extractNumericPrice(obj);
  if (directPrice !== null && (explicitSym || defaultSymbol)) {
    const sym = explicitSym ?? defaultSymbol!;
    out[sym] = roundToDecimals(directPrice, ASSET_MAP[sym].decimals);
  }

  // Key-value map: { EURUSD_otc: 1.0921, USDJPY_otc: { price: 159.621 } }
  for (const [k, v] of Object.entries(obj)) {
    const mapped = normalizeOtcSymbolAlias(k);
    if (mapped) {
      assignIfValid(mapped, v);
    }
  }

  return out;
}

function parseTimestampSec(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw > 1e12 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum > 1e12 ? Math.floor(asNum / 1000) : Math.floor(asNum);
    }
    const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
    const parsedMs = Date.parse(iso);
    if (Number.isFinite(parsedMs) && parsedMs > 0) {
      return Math.floor(parsedMs / 1000);
    }
  }
  return null;
}

export function parseExternalCandlesPayload(payload: unknown, symbol: OtcSymbol): Candle[] {
  if (!payload || typeof payload !== 'object') return [];
  let rows: unknown[] | null = Array.isArray(payload) ? payload : null;

  if (!rows) {
    const obj = payload as Record<string, unknown>;
    for (const key of ['candles', 'values', 'data', 'bars', 'ohlc'] as const) {
      if (Array.isArray(obj[key])) {
        rows = obj[key] as unknown[];
        break;
      }
    }
  }

  if (!rows || rows.length === 0) return [];
  const decimals = ASSET_MAP[symbol].decimals;
  const parsed: Candle[] = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const time = parseTimestampSec(item.time ?? item.t ?? item.timestamp ?? item.datetime ?? item.date);
    const open = Number(item.open ?? item.o);
    const high = Number(item.high ?? item.h);
    const low = Number(item.low ?? item.l);
    const close = Number(item.close ?? item.c);
    if (
      time === null ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      close <= 0
    ) {
      continue;
    }

    const rOpen = roundToDecimals(open, decimals);
    const rClose = roundToDecimals(close, decimals);
    parsed.push({
      time,
      open: rOpen,
      high: roundToDecimals(Math.max(rOpen, rClose, high), decimals),
      low: roundToDecimals(Math.min(rOpen, rClose, low), decimals),
      close: rClose,
      volume: typeof item.volume === 'number' && Number.isFinite(item.volume) ? item.volume : 50,
    });
  }

  parsed.sort((a, b) => a.time - b.time);

  // Enforce strict candle-to-candle continuity
  for (let i = 1; i < parsed.length; i += 1) {
    parsed[i].open = parsed[i - 1].close;
    parsed[i].high = Math.max(parsed[i].high, parsed[i].open, parsed[i].close);
    parsed[i].low = Math.min(parsed[i].low, parsed[i].open, parsed[i].close);
  }

  return parsed.slice(-240);
}

interface CachedExternalTick {
  price: number;
  updatedAt: number;
  source: string;
}

const externalTickCache = new Map<OtcSymbol, CachedExternalTick>();
let lastSyncAt: number | null = null;
let lastTickSource: string | null = null;
let lastFeedError: string | null = null;
let externalPollInFlight = false;

export function resolveConfiguredProvider(): OtcFeedProvider {
  const raw = (process.env.QUOTEX_OTC_API_PROVIDER ?? '').trim().toLowerCase();
  if (raw === 'twelvedata' || raw === 'rapidapi' || raw === 'push_ingest') {
    return raw;
  }
  return 'custom_rest';
}

export function isExternalOtcConfigured(): boolean {
  return Boolean(process.env.QUOTEX_OTC_API_KEY?.trim());
}

export function recordExternalOtcTick(
  symbol: OtcSymbol,
  price: number,
  sourceLabel = 'quotex_api',
  timestampMs = Date.now()
): number | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  const rounded = roundToDecimals(price, ASSET_MAP[symbol].decimals);
  externalTickCache.set(symbol, {
    price: rounded,
    updatedAt: timestampMs,
    source: sourceLabel,
  });
  lastSyncAt = timestampMs;
  lastTickSource = sourceLabel;
  lastFeedError = null;
  return rounded;
}

export function getActiveExternalOtcPrice(
  symbol: OtcSymbol,
  nowMs = Date.now()
): number | null {
  const entry = externalTickCache.get(symbol);
  if (!entry) return null;
  if (nowMs - entry.updatedAt > EXTERNAL_TICK_TTL_MS) {
    return null;
  }
  return entry.price;
}

export function getOtcExternalFeedStatus(nowMs = Date.now()): OtcExternalFeedStatus {
  const configured = isExternalOtcConfigured();
  const hasPollingUrl = Boolean(process.env.QUOTEX_OTC_API_URL?.trim());
  const connectedSymbols: OtcSymbol[] = [];

  for (const sym of OTC_SYMBOLS) {
    if (getActiveExternalOtcPrice(sym, nowMs) !== null) {
      connectedSymbols.push(sym);
    }
  }

  return {
    configured,
    hasPollingUrl,
    provider: resolveConfiguredProvider(),
    mode:
      configured && connectedSymbols.length > 0
        ? 'EXTERNAL_API_LIVE'
        : 'SMOOTH_INTERNAL_ENGINE',
    connectedSymbols,
    lastSyncAt,
    lastTickSource,
    lastError: lastFeedError,
    ingestEndpoint: '/api/otc/external-tick',
  };
}

function sanitizeFeedError(message: string): string {
  // Never echo keys or full query strings in status messages
  return message.replace(/https?:\/\/\S+/gi, '[external-url]').slice(0, 140);
}

async function fetchExternalJson(url: URL, apiKey: string, provider: OtcFeedProvider): Promise<unknown> {
  await assertPublicExternalHost(url.hostname);

  const requestUrl = new URL(url.toString());
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'OptionTrading-OTC-Bridge/1.0',
  };

  if (provider === 'twelvedata') {
    requestUrl.searchParams.set('apikey', apiKey);
  } else {
    headers.Authorization = `Bearer ${apiKey}`;
    headers['X-API-Key'] = apiKey;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(requestUrl.toString(), {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`Feed HTTP ${res.status}`);
    }
    return (await res.json()) as unknown;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function pollExternalOtcFeed(
  onTicks?: (ticks: Partial<Record<OtcSymbol, number>>, timestampMs: number) => void
): Promise<void> {
  const apiKey = process.env.QUOTEX_OTC_API_KEY?.trim();
  const rawUrl = process.env.QUOTEX_OTC_API_URL?.trim();
  if (!apiKey || !rawUrl || externalPollInFlight) return;

  const provider = resolveConfiguredProvider();
  externalPollInFlight = true;

  try {
    const nowMs = Date.now();
    const collected: Partial<Record<OtcSymbol, number>> = {};

    if (rawUrl.includes('{symbol}')) {
      await Promise.all(
        OTC_SYMBOLS.map(async (sym) => {
          const formatted = rawUrl.replace(/\{symbol\}/g, encodeURIComponent(sym));
          const check = validateExternalFeedUrl(formatted);
          if (!check.valid) {
            lastFeedError = check.error;
            return;
          }
          try {
            const payload = await fetchExternalJson(check.url, apiKey, provider);
            const quotes = parseExternalQuotesPayload(payload, sym);
            for (const [k, price] of Object.entries(quotes)) {
              const otcSym = k as OtcSymbol;
              if (typeof price === 'number') {
                const saved = recordExternalOtcTick(otcSym, price, provider, nowMs);
                if (saved !== null) collected[otcSym] = saved;
              }
            }
          } catch (err) {
            lastFeedError = sanitizeFeedError(
              err instanceof Error ? err.message : 'External OTC request failed'
            );
          }
        })
      );
    } else {
      const check = validateExternalFeedUrl(rawUrl);
      if (!check.valid) {
        lastFeedError = check.error;
        return;
      }
      const payload = await fetchExternalJson(check.url, apiKey, provider);
      const quotes = parseExternalQuotesPayload(payload);
      for (const [k, price] of Object.entries(quotes)) {
        const otcSym = k as OtcSymbol;
        if (typeof price === 'number') {
          const saved = recordExternalOtcTick(otcSym, price, provider, nowMs);
          if (saved !== null) collected[otcSym] = saved;
        }
      }
    }

    if (onTicks && Object.keys(collected).length > 0) {
      onTicks(collected, nowMs);
    }
  } catch (err) {
    lastFeedError = sanitizeFeedError(
      err instanceof Error ? err.message : 'Unable to sync external OTC feed'
    );
  } finally {
    externalPollInFlight = false;
  }
}
