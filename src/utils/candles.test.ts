import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateCandlesToInterval,
  mergeLiveTickIntoCandles,
  parseBinanceKlines,
  type Candle,
} from './candles';

test('parseBinanceKlines parses raw Binance rows into sorted UTC candles', () => {
  const rows = [
    [1700000060000, '100.5', '102.0', '99.5', '101.2', '12.5'],
    [1700000000000, '99.0', '101.0', '98.5', '100.5', '8.0'],
  ];
  const candles = parseBinanceKlines(rows);
  assert.equal(candles.length, 2);
  assert.equal(candles[0].time, 1700000000);
  assert.equal(candles[0].open, 99);
  assert.equal(candles[1].time, 1700000060);
  assert.equal(candles[1].close, 101.2);
});

test('aggregateCandlesToInterval rolls 1s candles into 15s OHLCV bars', () => {
  const oneSec: Candle[] = [
    { time: 15, open: 100, high: 102, low: 99, close: 101, volume: 2 },
    { time: 16, open: 101, high: 105, low: 100, close: 103, volume: 3 },
    { time: 29, open: 103, high: 104, low: 98, close: 99.5, volume: 5 },
    { time: 30, open: 99.5, high: 101, low: 99, close: 100.5, volume: 4 },
  ];
  const aggregated = aggregateCandlesToInterval(oneSec, 15);
  assert.equal(aggregated.length, 2);
  assert.equal(aggregated[0].time, 15);
  assert.equal(aggregated[0].open, 100);
  assert.equal(aggregated[0].high, 105);
  assert.equal(aggregated[0].low, 98);
  assert.equal(aggregated[0].close, 99.5);
  assert.equal(aggregated[0].volume, 10);
  assert.equal(aggregated[1].time, 30);
});

test('mergeLiveTickIntoCandles updates current bucket or creates next bucket', () => {
  const initial: Candle[] = [
    { time: 60, open: 100, high: 101, low: 99, close: 100.5, volume: 1 },
  ];

  const sameBucket = mergeLiveTickIntoCandles(initial, 103, 75_000, 60);
  assert.equal(sameBucket.candles.length, 1);
  assert.equal(sameBucket.updatedBar.high, 103);
  assert.equal(sameBucket.updatedBar.close, 103);

  const nextBucket = mergeLiveTickIntoCandles(sameBucket.candles, 102, 121_000, 60);
  assert.equal(nextBucket.candles.length, 2);
  assert.equal(nextBucket.updatedBar.time, 120);
  assert.equal(nextBucket.updatedBar.open, 103);
  assert.equal(nextBucket.updatedBar.low, 102);
  assert.equal(nextBucket.updatedBar.close, 102);
});

import { computeHeikenAshiCandles, computeNextHeikenAshiBar } from './candles';

test('computeHeikenAshiCandles transforms OHLC candles accurately and matches incremental step', () => {
  const raw: Candle[] = [
    { time: 60, open: 100, high: 110, low: 95, close: 105 },
    { time: 120, open: 105, high: 112, low: 101, close: 108 },
    { time: 180, open: 108, high: 109, low: 99, close: 100 },
  ];

  const ha = computeHeikenAshiCandles(raw);
  assert.equal(ha.length, 3);

  // First bar: haClose = (100+110+95+105)/4 = 102.5, haOpen = (100+105)/2 = 102.5
  assert.equal(ha[0].open, 102.5);
  assert.equal(ha[0].close, 102.5);
  assert.equal(ha[0].high, 110);
  assert.equal(ha[0].low, 95);

  // Second bar: haOpen = (102.5+102.5)/2 = 102.5, haClose = (105+112+101+108)/4 = 106.5
  assert.equal(ha[1].open, 102.5);
  assert.equal(ha[1].close, 106.5);
  assert.equal(ha[1].high, 112);
  assert.equal(ha[1].low, 101);

  // Incremental step parity
  const step3 = computeNextHeikenAshiBar(raw[2], ha[1]);
  assert.deepEqual(step3, ha[2]);
});

