import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PLATFORM_SETTINGS,
  clampGridOpacity,
  formatTimeWithOffset,
  formatUtcOffsetTag,
  getChartThemePalette,
  sanitizePlatformSettings,
} from './platformSettings';

test('clampGridOpacity bounds values cleanly between 0 and 20', () => {
  assert.equal(clampGridOpacity(-5), 0);
  assert.equal(clampGridOpacity(0), 0);
  assert.equal(clampGridOpacity(8.4), 8);
  assert.equal(clampGridOpacity(20), 20);
  assert.equal(clampGridOpacity(99), 20);
  assert.equal(clampGridOpacity(Number.NaN), DEFAULT_PLATFORM_SETTINGS.gridOpacity);
});

test('sanitizePlatformSettings preserves valid fields and falls back on invalid inputs', () => {
  const sanitized = sanitizePlatformSettings({
    chartStyle: 'heiken_ashi',
    themeTemplate: 'light',
    gridOpacity: 14,
    autoScrolling: false,
    oneClickTrade: false,
    timezoneOffsetMinutes: 360,
    language: 'bn',
    soundEnabled: false,
  });

  assert.equal(sanitized.chartStyle, 'heiken_ashi');
  assert.equal(sanitized.themeTemplate, 'light');
  assert.equal(sanitized.gridOpacity, 14);
  assert.equal(sanitized.autoScrolling, false);
  assert.equal(sanitized.oneClickTrade, false);
  assert.equal(sanitized.timezoneOffsetMinutes, 360);
  assert.equal(sanitized.language, 'bn');
  assert.equal(sanitized.soundEnabled, false);

  const fallback = sanitizePlatformSettings({
    chartStyle: 'unknown' as never,
    timezoneOffsetMinutes: 999,
    gridOpacity: -2,
  });
  assert.equal(fallback.chartStyle, 'candles');
  assert.equal(fallback.timezoneOffsetMinutes, 0);
  assert.equal(fallback.gridOpacity, 0);
});

test('formatTimeWithOffset and formatUtcOffsetTag render shifted clocks accurately', () => {
  const baseUtcMs = Date.UTC(2026, 11, 4, 16, 35, 38);
  assert.equal(formatTimeWithOffset(baseUtcMs, 0), '16:35:38');
  assert.equal(formatTimeWithOffset(baseUtcMs, 360), '22:35:38');
  assert.equal(formatTimeWithOffset(baseUtcMs, 330, false), '22:05');
  assert.equal(formatTimeWithOffset(baseUtcMs, -300), '11:35:38');

  assert.equal(formatUtcOffsetTag(0), 'UTC');
  assert.equal(formatUtcOffsetTag(360), 'UTC+6');
  assert.equal(formatUtcOffsetTag(330), 'UTC+5:30');
  assert.equal(formatUtcOffsetTag(-300), 'UTC-5');
});

test('getChartThemePalette maps gridOpacity to alpha and switches light/twilight/full_night', () => {
  const zeroGrid = getChartThemePalette('full_night', 0);
  assert.ok(zeroGrid.gridColor.endsWith(', 0)'));

  const lightPalette = getChartThemePalette('light', 10);
  assert.equal(lightPalette.chartBg, '#f8fafc');
  assert.ok(lightPalette.gridColor.includes('15, 23, 42'));

  const twilightPalette = getChartThemePalette('twilight', 8);
  assert.equal(twilightPalette.chartBg, '#161e2e');
});
