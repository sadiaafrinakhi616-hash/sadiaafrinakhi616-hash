import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHART_ZOOM_MAX_BAR_SPACING,
  CHART_ZOOM_MIN_BAR_SPACING,
  clampBarSpacing,
  clampRightOffset,
  computeCandleAnchorBarTime,
  computeCandleTimerCoordinates,
  computeFutureTimeCoordinate,
  computeZoomStepSpacing,
  detectSupportResistanceLevels,
  doesPointOverlapBoxes,
  estimateEntryPillWidth,
  findVisibleSwingExtremes,
  formatCandleCountdown,
  formatCompactTradeAmount,
  formatEntryPillAmount,
  formatUtcClock,
  getCandleRemainingSeconds,
  layoutHorizontalEntryPills,
  parseSavedChartZoom,
  resolveCollisionFreeOffsets,
  resolveTimeCoordinateStable,
  shouldAutoScrollToLiveCandle,
} from './chartOverlay';

test('getCandleRemainingSeconds and formatCandleCountdown track active bar countdown accurately', () => {
  const barStart = 1_700_000_040; // aligned on 15s / 1m boundaries
  assert.equal(getCandleRemainingSeconds(barStart, 60, (barStart + 10) * 1000), 50);
  assert.equal(getCandleRemainingSeconds(barStart, 60, (barStart + 31) * 1000), 29);
  assert.equal(getCandleRemainingSeconds(barStart, 15, (barStart + 5) * 1000), 10);
  assert.equal(getCandleRemainingSeconds(barStart, 60, (barStart + 65) * 1000), 55);

  assert.equal(formatCandleCountdown(50), '00:50');
  assert.equal(formatCandleCountdown(29), '00:29');
  assert.equal(formatCandleCountdown(125), '02:05');
});

test('formatCompactTradeAmount formats whole dollars concisely and retains cents when needed', () => {
  assert.equal(formatCompactTradeAmount(1), '$1');
  assert.equal(formatCompactTradeAmount(100), '$100');
  assert.equal(formatCompactTradeAmount(25.5), '$25.50');
  assert.equal(formatEntryPillAmount(1), '1 $');
  assert.equal(formatEntryPillAmount(100), '100 $');
  assert.equal(formatEntryPillAmount(25.5), '25.50 $');
  assert.ok(estimateEntryPillWidth('1 $') >= 48);
});

test('computeCandleAnchorBarTime and computeFutureTimeCoordinate project time to pixel positions', () => {
  const anchor = computeCandleAnchorBarTime(1_700_000_093_500, 60);
  assert.equal(anchor, 1_700_000_040);

  const futureX = computeFutureTimeCoordinate({
    targetSec: 1_700_000_100,
    latestBarSec: 1_700_000_040,
    latestBarX: 500,
    barSpacing: 12,
    intervalSeconds: 60,
  });
  assert.equal(futureX, 512);
});

test('resolveCollisionFreeOffsets separates overlapping badge rows while leaving separated rows untouched', () => {
  assert.deepEqual(resolveCollisionFreeOffsets([120, 200], 26), [0, 0]);
  const nudged = resolveCollisionFreeOffsets([150, 154, 160], 26);
  assert.equal(nudged[0], 0);
  assert.ok(154 + nudged[1] - 150 >= 26);
  assert.ok(160 + nudged[2] - (154 + nudged[1]) >= 26);
});

test('layoutHorizontalEntryPills chains close entry pills horizontally to the left without overlap', () => {
  const clustered = Array.from({ length: 6 }, (_, idx) => ({
    id: `t-${idx}`,
    entryX: 540,
    entryY: 220 + idx * 3,
    openedAt: 1000 + idx * 500,
    widthPx: 48,
  }));
  const laidOut = layoutHorizontalEntryPills(clustered, { minLeftPx: 12, maxY: 460 });
  assert.equal(laidOut.length, 6);
  // All 6 fit horizontally on the top anchor row (badgeY = 220)
  for (const pos of laidOut) {
    assert.equal(pos.badgeY, 220);
  }
  // Newest pill sits rightmost next to entryX - 10; older pills extend leftward without overlapping
  const byRight = [...laidOut].sort((a, b) => b.badgeRightX - a.badgeRightX);
  assert.equal(byRight[0].id, 't-5');
  assert.equal(byRight[0].badgeRightX, 530);
  for (let i = 1; i < byRight.length; i += 1) {
    assert.ok(byRight[i].badgeRightX <= byRight[i - 1].badgeLeftX - 5);
  }

  // Far-apart rows stay on their own separate Y coordinates
  const separated = layoutHorizontalEntryPills([
    { id: 'top', entryX: 540, entryY: 140, openedAt: 1000, widthPx: 48 },
    { id: 'bottom', entryX: 540, entryY: 310, openedAt: 2000, widthPx: 48 },
  ]);
  assert.equal(separated[0].badgeY, 140);
  assert.equal(separated[1].badgeY, 310);
  assert.equal(separated[0].badgeRightX, 530);
  assert.equal(separated[1].badgeRightX, 530);
});

test('findVisibleSwingExtremes locates peak high and trough low inside visible range and formatUtcClock formats UTC HH:MM:SS', () => {
  const sampleBars = [
    { time: 100, high: 1.092, low: 1.091 },
    { time: 160, high: 1.095, low: 1.0915 },
    { time: 220, high: 1.093, low: 1.089 },
    { time: 280, high: 1.094, low: 1.0905 },
    { time: 340, high: 1.099, low: 1.092 },
  ];
  const window = findVisibleSwingExtremes(sampleBars, 0, 3);
  assert.equal(window.high?.time, 160);
  assert.equal(window.high?.price, 1.095);
  assert.equal(window.low?.time, 220);
  assert.equal(window.low?.price, 1.089);

  assert.equal(formatUtcClock(Date.UTC(2026, 10, 30, 9, 41, 8)), '09:41:08');
});

test('shouldAutoScrollToLiveCandle follows live edge and pauses when scrolled into history', () => {
  assert.equal(shouldAutoScrollToLiveCandle(210, 200), true);
  assert.equal(shouldAutoScrollToLiveCandle(197.5, 200), true);
  assert.equal(shouldAutoScrollToLiveCandle(150, 200), false);
});

test('detectSupportResistanceLevels finds distinct recent swing highs and lows without clumping', () => {
  const waveBars = [
    { high: 174.1, low: 173.9 },
    { high: 174.2, low: 173.95 },
    { high: 174.45, low: 174.15 }, // swing high ~ 174.45
    { high: 174.25, low: 174.05 },
    { high: 174.1, low: 173.82 }, // swing low ~ 173.82
    { high: 174.18, low: 173.92 },
    { high: 174.36, low: 174.12 }, // secondary swing high ~ 174.36
    { high: 174.2, low: 173.96 },
    { high: 174.12, low: 173.88 },
    { high: 174.22, low: 173.95 },
    { high: 174.28, low: 174.02 },
    { high: 174.24, low: 174.01 }, // live tail ignored
  ];
  const levels = detectSupportResistanceLevels(waveBars, 40, 2);
  assert.ok(levels.resistance.length >= 1);
  assert.ok(levels.support.length >= 1);
  assert.equal(levels.resistance[0], 174.45);
  assert.equal(levels.support[0], 173.82);
  assert.ok(levels.resistance[0] > levels.support[0]);
  assert.deepEqual(detectSupportResistanceLevels(waveBars.slice(0, 5)), { support: [], resistance: [] });
});

test('computeCandleTimerCoordinates keeps timer steady to the right of the live candle without jumping', () => {
  const pos1 = computeCandleTimerCoordinates({
    latestBarX: 210,
    livePriceY: 240,
    plotRightLimit: 320,
    height: 440,
    barSpacing: 8,
  });
  const pos2 = computeCandleTimerCoordinates({
    latestBarX: 210,
    livePriceY: 241,
    plotRightLimit: 320,
    height: 440,
    barSpacing: 8,
  });
  assert.equal(pos1.x, pos2.x);
  assert.ok(pos1.x > 210 && pos1.x <= 320 - 52);
  assert.equal(pos2.y - pos1.y, 1);
});

test('doesPointOverlapBoxes detects swing tag overlap against active trade pills and dots', () => {
  const pillBox = { left: 120, right: 175, top: 210, bottom: 232 };
  assert.equal(doesPointOverlapBoxes(150, 222, 26, 10, [pillBox]), true);
  assert.equal(doesPointOverlapBoxes(150, 160, 26, 10, [pillBox]), false);
});

test('chart zoom helpers clamp barSpacing/rightOffset, step smoothly, and restore saved JSON safely', () => {
  assert.equal(clampBarSpacing(1, false), CHART_ZOOM_MIN_BAR_SPACING);
  assert.equal(clampBarSpacing(999, false), CHART_ZOOM_MAX_BAR_SPACING);
  assert.equal(clampRightOffset(1, false), 2);
  assert.equal(clampRightOffset(120, true), 60);

  const zoomedIn = computeZoomStepSpacing(11, 'in', false);
  const zoomedOut = computeZoomStepSpacing(11, 'out', false);
  assert.ok(zoomedIn > 11 && zoomedOut < 11);

  const restored = parseSavedChartZoom(JSON.stringify({ barSpacing: 18.5, rightOffset: 15 }), false);
  assert.equal(restored.hasSaved, true);
  assert.equal(restored.barSpacing, 18.5);
  assert.equal(restored.rightOffset, 15);

  const corrupt = parseSavedChartZoom('not-json', true);
  assert.equal(corrupt.hasSaved, false);
  assert.equal(corrupt.barSpacing, 7.8);
});

test('resolveTimeCoordinateStable interpolates between candles cleanly when exact bar timestamp is absent', () => {
  const candles = [{ time: 1000 }, { time: 1060 }, { time: 1120 }];
  const coordMap = new Map<number, number>([
    [1000, 100],
    [1060, 112],
    [1120, 124],
  ]);

  // Exact match
  assert.equal(
    resolveTimeCoordinateStable({
      targetSec: 1060,
      exactBarX: 112,
      candles,
      latestBarSec: 1120,
      latestBarX: 124,
      barSpacing: 12,
      intervalSeconds: 60,
      timeToCoord: (t) => coordMap.get(t) ?? null,
    }),
    112
  );

  // Midpoint between 1060 and 1120 -> 118
  assert.equal(
    resolveTimeCoordinateStable({
      targetSec: 1090,
      exactBarX: null,
      candles,
      latestBarSec: 1120,
      latestBarX: 124,
      barSpacing: 12,
      intervalSeconds: 60,
      timeToCoord: (t) => coordMap.get(t) ?? null,
    }),
    118
  );

  // Future timestamp after latestBarSec -> extrapolated cleanly
  assert.equal(
    resolveTimeCoordinateStable({
      targetSec: 1180,
      exactBarX: null,
      candles,
      latestBarSec: 1120,
      latestBarX: 124,
      barSpacing: 12,
      intervalSeconds: 60,
      timeToCoord: (t) => coordMap.get(t) ?? null,
    }),
    136
  );
});



