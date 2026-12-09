export function getCandleRemainingSeconds(
  latestBarTimeSec: number | null,
  intervalSeconds: number,
  nowMs: number
): number {
  const safeInterval = Math.max(1, Math.floor(intervalSeconds));
  const nowSec = Math.floor(nowMs / 1000);

  if (latestBarTimeSec === null || !Number.isFinite(latestBarTimeSec)) {
    const elapsed = ((nowSec % safeInterval) + safeInterval) % safeInterval;
    return Math.max(0, safeInterval - elapsed);
  }

  const diff = latestBarTimeSec + safeInterval - nowSec;
  if (diff > 0 && diff <= safeInterval) {
    return diff;
  }

  const elapsedSinceBar = ((nowSec - latestBarTimeSec) % safeInterval + safeInterval) % safeInterval;
  return Math.max(0, safeInterval - elapsedSinceBar);
}

export function formatCandleCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCompactTradeAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '$0';
  if (Math.abs(amount - Math.round(amount)) < 1e-6) {
    return `$${Math.round(amount)}`;
  }
  return `$${amount.toFixed(2)}`;
}

export function computeCandleAnchorBarTime(
  timestampMs: number,
  intervalSeconds: number
): number {
  const safeInterval = Math.max(1, Math.floor(intervalSeconds));
  const sec = Math.floor(timestampMs / 1000);
  return Math.floor(sec / safeInterval) * safeInterval;
}

export function computeFutureTimeCoordinate(params: {
  targetSec: number;
  latestBarSec: number;
  latestBarX: number;
  barSpacing: number;
  intervalSeconds: number;
}): number {
  const safeInterval = Math.max(1, params.intervalSeconds);
  const deltaBars = (params.targetSec - params.latestBarSec) / safeInterval;
  return params.latestBarX + deltaBars * params.barSpacing;
}

export function resolveCollisionFreeOffsets(
  ys: number[],
  minGapPx = 26
): number[] {
  if (ys.length <= 1) return ys.map(() => 0);

  const indexed = ys.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y);
  const shifted = indexed.map((item) => item.y);

  for (let i = 1; i < shifted.length; i += 1) {
    if (shifted[i] - shifted[i - 1] < minGapPx) {
      shifted[i] = shifted[i - 1] + minGapPx;
    }
  }

  const result = new Array<number>(ys.length).fill(0);
  for (let i = 0; i < indexed.length; i += 1) {
    result[indexed[i].index] = shifted[i] - indexed[i].y;
  }
  return result;
}

export function formatEntryPillAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '0 $';
  if (Math.abs(amount - Math.round(amount)) < 1e-6) {
    return `${Math.round(amount)} $`;
  }
  return `${amount.toFixed(2)} $`;
}

export function estimateEntryPillWidth(label: string): number {
  return Math.max(48, Math.round(26 + label.length * 6.2));
}

export interface OverlayBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function boxesOverlap(a: OverlayBox, b: OverlayBox, paddingPx = 4): boolean {
  return !(
    a.right + paddingPx < b.left ||
    a.left - paddingPx > b.right ||
    a.bottom + paddingPx < b.top ||
    a.top - paddingPx > b.bottom
  );
}

export function doesPointOverlapBoxes(
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
  boxes: readonly OverlayBox[],
  paddingPx = 4
): boolean {
  const probe: OverlayBox = {
    left: x - halfWidth,
    right: x + halfWidth,
    top: y - halfHeight,
    bottom: y + halfHeight,
  };
  return boxes.some((box) => boxesOverlap(probe, box, paddingPx));
}

export function computeCandleTimerCoordinates(params: {
  latestBarX: number;
  livePriceY: number;
  plotRightLimit: number;
  height: number;
  barSpacing: number;
  entryYs?: readonly number[];
}): { x: number; y: number } {
  const { latestBarX, livePriceY, plotRightLimit, height, barSpacing } = params;
  const x = Math.min(
    Math.max(18, plotRightLimit - 52),
    Math.max(18, latestBarX + Math.max(14, barSpacing * 1.45))
  );
  const y = Math.max(18, Math.min(Math.max(24, height - 38), livePriceY));
  return { x, y };
}

export interface EntryPillLayoutInput {
  id: string;
  entryX: number;
  entryY: number;
  openedAt: number;
  widthPx: number;
}

export interface EntryPillLayoutResult {
  id: string;
  badgeRightX: number;
  badgeLeftX: number;
  badgeY: number;
}

export function layoutHorizontalEntryPills(
  items: readonly EntryPillLayoutInput[],
  options: {
    minLeftPx?: number;
    minY?: number;
    maxY?: number;
    clusterThresholdPx?: number;
    horizontalGapPx?: number;
    rowStepPx?: number;
    anchorOffsetPx?: number;
  } = {}
): EntryPillLayoutResult[] {
  if (items.length === 0) return [];

  const minLeftPx = options.minLeftPx ?? 12;
  const minY = options.minY ?? 18;
  const maxY = Math.max(minY + 10, options.maxY ?? 500);
  const clusterThresholdPx = options.clusterThresholdPx ?? 24;
  const horizontalGapPx = options.horizontalGapPx ?? 5;
  const rowStepPx = options.rowStepPx ?? 26;
  const anchorOffsetPx = options.anchorOffsetPx ?? 10;

  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));

  const sortedByY = [...items].sort((a, b) =>
    a.entryY !== b.entryY ? a.entryY - b.entryY : a.openedAt - b.openedAt
  );

  const clusters: { minY: number; items: EntryPillLayoutInput[] }[] = [];
  for (const item of sortedByY) {
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && item.entryY - lastCluster.minY <= clusterThresholdPx) {
      lastCluster.items.push(item);
    } else {
      clusters.push({ minY: item.entryY, items: [item] });
    }
  }

  const placedById = new Map<string, EntryPillLayoutResult>();
  const usedRowYs: number[] = [];

  for (const cluster of clusters) {
    let baseRowY = clampY(cluster.minY);
    while (usedRowYs.some((uy) => Math.abs(uy - baseRowY) < rowStepPx - 2)) {
      if (baseRowY + rowStepPx <= maxY) {
        baseRowY += rowStepPx;
      } else {
        break;
      }
    }

    const ordered = [...cluster.items].sort((a, b) => b.openedAt - a.openedAt);
    let rowIndex = 0;
    let cursorRightX: number | null = null;
    let currentRowY = clampY(baseRowY);
    usedRowYs.push(currentRowY);

    for (const item of ordered) {
      const idealRight: number = item.entryX - anchorOffsetPx;
      let candidateRight: number =
        cursorRightX !== null
          ? Math.min(idealRight, cursorRightX - horizontalGapPx)
          : idealRight;
      let candidateLeft: number = candidateRight - item.widthPx;

      if (candidateLeft < minLeftPx && cursorRightX !== null) {
        rowIndex += 1;
        currentRowY = clampY(baseRowY + rowIndex * rowStepPx);
        while (usedRowYs.some((uy) => Math.abs(uy - currentRowY) < rowStepPx - 2)) {
          if (currentRowY + rowStepPx <= maxY) {
            currentRowY += rowStepPx;
          } else {
            break;
          }
        }
        usedRowYs.push(currentRowY);
        candidateRight = Math.max(minLeftPx + item.widthPx, idealRight);
        candidateLeft = candidateRight - item.widthPx;
      } else if (candidateLeft < minLeftPx) {
        candidateLeft = minLeftPx;
        candidateRight = minLeftPx + item.widthPx;
      }

      placedById.set(item.id, {
        id: item.id,
        badgeRightX: candidateRight,
        badgeLeftX: candidateLeft,
        badgeY: currentRowY,
      });
      cursorRightX = candidateLeft;
    }
  }

  return items.map((item) => placedById.get(item.id)!);
}


export interface SwingExtremeBar {
  time: number;
  price: number;
}

export function findVisibleSwingExtremes(
  candles: readonly { time: number; high: number; low: number }[],
  fromLogical: number,
  toLogical: number
): { high: SwingExtremeBar | null; low: SwingExtremeBar | null } {
  if (candles.length < 4) return { high: null, low: null };
  const start = Math.max(0, Math.floor(fromLogical));
  const end = Math.min(candles.length - 1, Math.ceil(toLogical));
  if (end - start < 3) return { high: null, low: null };

  let highBar = candles[start];
  let lowBar = candles[start];
  for (let i = start + 1; i <= end; i += 1) {
    const c = candles[i];
    if (c.high > highBar.high) highBar = c;
    if (c.low < lowBar.low) lowBar = c;
  }

  return {
    high: { time: highBar.time, price: highBar.high },
    low: { time: lowBar.time, price: lowBar.low },
  };
}

export function formatUtcClock(timestampMs: number): string {
  const date = new Date(timestampMs);
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function shouldAutoScrollToLiveCandle(
  visibleToLogical: number | null | undefined,
  totalBars: number,
  thresholdBars = 2.5
): boolean {
  if (totalBars <= 0) return true;
  if (typeof visibleToLogical !== 'number' || !Number.isFinite(visibleToLogical)) {
    return true;
  }
  return visibleToLogical >= totalBars - 1 - thresholdBars;
}

export interface SupportResistanceLevels {
  support: number[];
  resistance: number[];
}

export function detectSupportResistanceLevels(
  candles: readonly { high: number; low: number }[],
  lookback = 50,
  maxPerSide = 2
): SupportResistanceLevels {
  if (candles.length < 10) {
    return { support: [], resistance: [] };
  }

  // Use completed recent candles so S/R lines remain calm and steady across live ticks
  const windowSize = Math.max(10, Math.min(lookback, candles.length - 1));
  const slice = candles.slice(Math.max(0, candles.length - 1 - windowSize), candles.length - 1);
  if (slice.length < 6) {
    return { support: [], resistance: [] };
  }

  let maxHigh = Number.NEGATIVE_INFINITY;
  let minLow = Number.POSITIVE_INFINITY;
  for (const bar of slice) {
    if (bar.high > maxHigh) maxHigh = bar.high;
    if (bar.low < minLow) minLow = bar.low;
  }

  const range = maxHigh - minLow;
  if (!Number.isFinite(range) || range <= 0) {
    return { support: [], resistance: [] };
  }

  const minSeparation = range * 0.16;
  const pivotHighs: number[] = [];
  const pivotLows: number[] = [];

  for (let i = 2; i <= slice.length - 3; i += 1) {
    const h = slice[i].high;
    if (
      h >= slice[i - 1].high &&
      h >= slice[i - 2].high &&
      h >= slice[i + 1].high &&
      h >= slice[i + 2].high
    ) {
      pivotHighs.push(h);
    }

    const l = slice[i].low;
    if (
      l <= slice[i - 1].low &&
      l <= slice[i - 2].low &&
      l <= slice[i + 1].low &&
      l <= slice[i + 2].low
    ) {
      pivotLows.push(l);
    }
  }

  if (pivotHighs.length === 0) pivotHighs.push(maxHigh);
  if (pivotLows.length === 0) pivotLows.push(minLow);

  pivotHighs.sort((a, b) => b - a);
  pivotLows.sort((a, b) => a - b);

  const resistance: number[] = [];
  for (const level of pivotHighs) {
    if (resistance.every((existing) => Math.abs(existing - level) >= minSeparation)) {
      resistance.push(level);
      if (resistance.length >= maxPerSide) break;
    }
  }

  const support: number[] = [];
  for (const level of pivotLows) {
    const farFromSupport = support.every((existing) => Math.abs(existing - level) >= minSeparation);
    const farFromResistance = resistance.every(
      (res) => Math.abs(res - level) >= minSeparation * 0.75
    );
    if (farFromSupport && farFromResistance) {
      support.push(level);
      if (support.length >= maxPerSide) break;
    }
  }

  return { support, resistance };
}

export const CHART_ZOOM_STORAGE_KEY = 'ot_chart_zoom_v1';
export const CHART_ZOOM_MIN_BAR_SPACING = 3.5;
export const CHART_ZOOM_MAX_BAR_SPACING = 44;

export function getDefaultChartZoom(isMobile: boolean): {
  barSpacing: number;
  rightOffset: number;
} {
  return {
    barSpacing: isMobile ? 7.8 : 11,
    rightOffset: isMobile ? 14 : 11,
  };
}

export function clampBarSpacing(value: unknown, isMobile: boolean): number {
  const fallback = getDefaultChartZoom(isMobile).barSpacing;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  const clamped = Math.max(
    CHART_ZOOM_MIN_BAR_SPACING,
    Math.min(CHART_ZOOM_MAX_BAR_SPACING, value)
  );
  return Math.round(clamped * 100) / 100;
}

export function clampRightOffset(value: unknown, isMobile: boolean): number {
  const fallback = getDefaultChartZoom(isMobile).rightOffset;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(2, Math.min(60, value));
  return Math.round(clamped * 100) / 100;
}

export function computeZoomStepSpacing(
  currentSpacing: number,
  direction: 'in' | 'out',
  isMobile: boolean
): number {
  const safeCurrent = clampBarSpacing(currentSpacing, isMobile);
  const factor = direction === 'in' ? 1.2 : 1 / 1.2;
  return clampBarSpacing(safeCurrent * factor, isMobile);
}

export function parseSavedChartZoom(
  raw: string | null,
  isMobile: boolean
): { barSpacing: number; rightOffset: number; hasSaved: boolean } {
  const defaults = getDefaultChartZoom(isMobile);
  if (!raw) {
    return { ...defaults, hasSaved: false };
  }
  try {
    const parsed = JSON.parse(raw) as { barSpacing?: unknown; rightOffset?: unknown };
    const hasSpacing =
      typeof parsed?.barSpacing === 'number' && Number.isFinite(parsed.barSpacing);
    const hasOffset =
      typeof parsed?.rightOffset === 'number' && Number.isFinite(parsed.rightOffset);
    return {
      barSpacing: clampBarSpacing(parsed?.barSpacing, isMobile),
      rightOffset: clampRightOffset(parsed?.rightOffset, isMobile),
      hasSaved: hasSpacing || hasOffset,
    };
  } catch {
    return { ...defaults, hasSaved: false };
  }
}

export function resolveTimeCoordinateStable(params: {
  targetSec: number;
  exactBarX: number | null;
  candles: readonly { time: number }[];
  latestBarSec: number | null;
  latestBarX: number | null;
  barSpacing: number;
  intervalSeconds: number;
  timeToCoord: (timeSec: number) => number | null;
}): number | null {
  if (typeof params.exactBarX === 'number' && Number.isFinite(params.exactBarX)) {
    return params.exactBarX;
  }

  const { targetSec, candles, latestBarSec, latestBarX, barSpacing, intervalSeconds, timeToCoord } =
    params;

  if (
    candles.length > 0 &&
    targetSec >= candles[0].time &&
    latestBarSec !== null &&
    targetSec <= latestBarSec
  ) {
    // Binary search for the nearest enclosing candle when timeframe/gap causes exact bar miss
    let lo = 0;
    let hi = candles.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const t = candles[mid].time;
      if (t === targetSec) {
        const x = timeToCoord(t);
        if (typeof x === 'number' && Number.isFinite(x)) return x;
        break;
      }
      if (t < targetSec) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const leftIdx = Math.max(0, Math.min(candles.length - 1, hi));
    const rightIdx = Math.max(0, Math.min(candles.length - 1, lo));
    const leftBar = candles[leftIdx];
    const rightBar = candles[rightIdx];
    const lx = timeToCoord(leftBar.time);
    const rx = timeToCoord(rightBar.time);
    if (
      typeof lx === 'number' &&
      Number.isFinite(lx) &&
      typeof rx === 'number' &&
      Number.isFinite(rx) &&
      rightBar.time > leftBar.time
    ) {
      const ratio = (targetSec - leftBar.time) / (rightBar.time - leftBar.time);
      return lx + ratio * (rx - lx);
    }
    if (typeof lx === 'number' && Number.isFinite(lx)) {
      return lx + ((targetSec - leftBar.time) / Math.max(1, intervalSeconds)) * barSpacing;
    }
  }

  if (latestBarSec !== null && latestBarX !== null) {
    return computeFutureTimeCoordinate({
      targetSec,
      latestBarSec,
      latestBarX,
      barSpacing,
      intervalSeconds,
    });
  }

  return null;
}


