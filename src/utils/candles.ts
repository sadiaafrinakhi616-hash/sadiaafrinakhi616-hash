export type ChartStyle = 'area' | 'candles' | 'bars' | 'heiken_ashi';

export interface Candle {
  time: number; // UTC seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export function computeNextHeikenAshiBar(
  rawBar: Candle,
  prevHaBar: Candle | null
): Candle {
  const haClose = (rawBar.open + rawBar.high + rawBar.low + rawBar.close) / 4;
  const haOpen = prevHaBar
    ? (prevHaBar.open + prevHaBar.close) / 2
    : (rawBar.open + rawBar.close) / 2;
  const haHigh = Math.max(rawBar.high, haOpen, haClose);
  const haLow = Math.min(rawBar.low, haOpen, haClose);
  return {
    time: rawBar.time,
    open: haOpen,
    high: haHigh,
    low: haLow,
    close: haClose,
    volume: rawBar.volume,
  };
}

export function computeHeikenAshiCandles(candles: readonly Candle[]): Candle[] {
  if (candles.length === 0) return [];
  const result: Candle[] = [];
  let prevHa: Candle | null = null;
  for (const bar of candles) {
    const haBar = computeNextHeikenAshiBar(bar, prevHa);
    result.push(haBar);
    prevHa = haBar;
  }
  return result;
}


export function parseBinanceKlines(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return [];
  const candles: Candle[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const openTimeMs = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (
      !Number.isFinite(openTimeMs) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      continue;
    }
    candles.push({
      time: Math.floor(openTimeMs / 1000),
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
    });
  }
  return candles.sort((a, b) => a.time - b.time);
}

export function aggregateCandlesToInterval(candles: Candle[], intervalSeconds: number): Candle[] {
  if (candles.length === 0 || intervalSeconds <= 1) {
    return [...candles].sort((a, b) => a.time - b.time);
  }
  const sorted = [...candles].sort((a, b) => a.time - b.time);
  const buckets = new Map<number, Candle>();

  for (const c of sorted) {
    const bucketTime = Math.floor(c.time / intervalSeconds) * intervalSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume ?? 0,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume = (existing.volume ?? 0) + (c.volume ?? 0);
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

export interface MergeCandleOptions {
  enforceContinuousOpen?: boolean;
}

export function mergeCandleBar(
  candles: Candle[],
  bar: Candle,
  options?: MergeCandleOptions
): Candle[] {
  if (candles.length === 0) return [bar];
  const last = candles[candles.length - 1];
  const continuous = Boolean(options?.enforceContinuousOpen);

  if (bar.time === last.time) {
    const next = candles.slice();
    const open = last.open;
    const close = bar.close;
    next[next.length - 1] = {
      time: bar.time,
      open,
      high: continuous ? Math.max(open, close, bar.high) : Math.max(last.high, bar.high),
      low: continuous ? Math.min(open, close, bar.low) : Math.min(last.low, bar.low),
      close,
      volume: bar.volume ?? last.volume,
    };
    return next;
  }

  if (bar.time > last.time) {
    if (continuous) {
      const open = last.close;
      const close = bar.close;
      return [
        ...candles,
        {
          time: bar.time,
          open,
          high: Math.max(open, close, bar.high),
          low: Math.min(open, close, bar.low),
          close,
          volume: bar.volume ?? 0,
        },
      ];
    }
    return [...candles, bar];
  }

  return candles;
}

export function mergeLiveTickIntoCandles(
  candles: Candle[],
  price: number,
  timestampMs: number,
  intervalSeconds: number
): { candles: Candle[]; updatedBar: Candle } {
  const bucketTime = Math.floor(timestampMs / 1000 / intervalSeconds) * intervalSeconds;
  if (candles.length === 0) {
    const firstBar: Candle = {
      time: bucketTime,
      open: price,
      high: price,
      low: price,
      close: price,
      volume: 0,
    };
    return { candles: [firstBar], updatedBar: firstBar };
  }

  const last = candles[candles.length - 1];
  if (bucketTime === last.time) {
    const updatedBar: Candle = {
      time: last.time,
      open: last.open,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
      volume: last.volume ?? 0,
    };
    const next = candles.slice();
    next[next.length - 1] = updatedBar;
    return { candles: next, updatedBar };
  }

  if (bucketTime > last.time) {
    const updatedBar: Candle = {
      time: bucketTime,
      open: last.close,
      high: Math.max(last.close, price),
      low: Math.min(last.close, price),
      close: price,
      volume: 0,
    };
    return { candles: [...candles, updatedBar], updatedBar };
  }

  return { candles, updatedBar: last };
}

function roundDecimal(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function mergeLiveTickIntoOtcCandles(params: {
  candles: Candle[];
  price: number;
  timestampMs: number;
  intervalSeconds: number;
  decimals: number;
  maxWickExtension: number;
}): { candles: Candle[]; updatedBar: Candle } {
  const { candles, price, timestampMs, intervalSeconds, decimals, maxWickExtension } = params;
  const tickSize = Math.pow(10, -decimals);
  const bucketTime = Math.floor(timestampMs / 1000 / intervalSeconds) * intervalSeconds;
  const roundedPrice = roundDecimal(Math.max(tickSize * 10, price), decimals);

  const buildClampedBar = (
    time: number,
    open: number,
    close: number,
    rawHigh: number,
    rawLow: number,
    volume: number
  ): Candle => {
    const bodyTop = Math.max(open, close);
    const bodyBottom = Math.min(open, close);
    const bodySize = bodyTop - bodyBottom;
    const wickCap = Math.max(
      tickSize * 1.5,
      Math.min(maxWickExtension, Math.max(maxWickExtension * 0.55, bodySize * 0.26 + tickSize * 1.2))
    );
    const clampedHigh = roundDecimal(Math.min(Math.max(rawHigh, bodyTop), bodyTop + wickCap), decimals);
    const clampedLow = roundDecimal(
      Math.max(tickSize * 10, Math.max(Math.min(rawLow, bodyBottom), bodyBottom - wickCap)),
      decimals
    );
    return {
      time,
      open: roundDecimal(open, decimals),
      high: Math.max(clampedHigh, roundDecimal(bodyTop, decimals)),
      low: Math.min(clampedLow, roundDecimal(bodyBottom, decimals)),
      close: roundDecimal(close, decimals),
      volume,
    };
  };

  if (candles.length === 0) {
    const firstBar: Candle = {
      time: bucketTime,
      open: roundedPrice,
      high: roundedPrice,
      low: roundedPrice,
      close: roundedPrice,
      volume: 0,
    };
    return { candles: [firstBar], updatedBar: firstBar };
  }

  const last = candles[candles.length - 1];
  if (bucketTime === last.time) {
    const updatedBar = buildClampedBar(
      last.time,
      last.open,
      roundedPrice,
      Math.max(last.high, roundedPrice),
      Math.min(last.low, roundedPrice),
      last.volume ?? 0
    );
    const next = candles.slice();
    next[next.length - 1] = updatedBar;
    return { candles: next, updatedBar };
  }

  if (bucketTime > last.time) {
    // Strict candle-to-candle continuity: newCandle.open === prevCandle.close
    const open = roundDecimal(last.close, decimals);
    const updatedBar = buildClampedBar(
      bucketTime,
      open,
      roundedPrice,
      Math.max(open, roundedPrice),
      Math.min(open, roundedPrice),
      0
    );
    return { candles: [...candles, updatedBar], updatedBar };
  }

  return { candles, updatedBar: last };
}

