import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveExternalOtcPrice,
  normalizeOtcSymbolAlias,
  parseExternalCandlesPayload,
  parseExternalQuotesPayload,
  recordExternalOtcTick,
  validateExternalFeedUrl,
  verifyIngestApiKey,
} from './otcExternalFeed';

test('normalizeOtcSymbolAlias resolves Quotex OTC symbol formats cleanly', () => {
  assert.equal(normalizeOtcSymbolAlias('EURUSD_OTC'), 'EURUSD_OTC');
  assert.equal(normalizeOtcSymbolAlias('EURUSD_otc'), 'EURUSD_OTC');
  assert.equal(normalizeOtcSymbolAlias('EUR/USD (OTC)'), 'EURUSD_OTC');
  assert.equal(normalizeOtcSymbolAlias('EUR/JPY_otc'), 'EURJPY_OTC');
  assert.equal(normalizeOtcSymbolAlias('USDJPY-OTC'), 'USDJPY_OTC');
  assert.equal(normalizeOtcSymbolAlias('USDBRL'), 'USDBRL_OTC');
  assert.equal(normalizeOtcSymbolAlias('BTCUSD'), null);
  assert.equal(normalizeOtcSymbolAlias(''), null);
});

test('validateExternalFeedUrl enforces HTTPS and blocks SSRF loopback/private targets', () => {
  const valid = validateExternalFeedUrl('https://api.marketdata.example.com/v1/quotex/otc');
  assert.equal(valid.valid, true);

  for (const unsafe of [
    'http://api.example.com/otc',
    'https://localhost/otc',
    'https://127.0.0.1/otc',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/otc',
    'https://192.168.1.10/otc',
    'https://172.16.4.2/otc',
    'https://user:pass@api.example.com/otc',
    'file:///etc/passwd',
  ]) {
    const res = validateExternalFeedUrl(unsafe);
    assert.equal(res.valid, false, `Expected ${unsafe} to be blocked`);
  }
});

test('verifyIngestApiKey performs constant-time validation without falling back to empty secrets', () => {
  assert.equal(verifyIngestApiKey('qx_live_secret_123', 'qx_live_secret_123'), true);
  assert.equal(verifyIngestApiKey('qx_live_secret_124', 'qx_live_secret_123'), false);
  assert.equal(verifyIngestApiKey('', ''), false);
  assert.equal(verifyIngestApiKey(undefined, 'secret'), false);
});

test('parseExternalQuotesPayload parses object maps, nested data arrays, and single quotes', () => {
  const mapParsed = parseExternalQuotesPayload({
    ticks: {
      EURUSD_otc: 1.092214,
      'USD/JPY (OTC)': 159.6429,
    },
  });
  assert.equal(mapParsed.EURUSD_OTC, 1.09221);
  assert.equal(mapParsed.USDJPY_OTC, 159.643);

  const arrayParsed = parseExternalQuotesPayload({
    data: [
      { symbol: 'GBPUSD-OTC', bid: 1.3086, ask: 1.30864 },
      { pair: 'EUR/JPY (OTC)', close: 174.444 },
    ],
  });
  assert.equal(arrayParsed.GBPUSD_OTC, 1.30862);
  assert.equal(arrayParsed.EURJPY_OTC, 174.444);

  const singleParsed = parseExternalQuotesPayload({ price: 111.965 }, 'CADJPY_OTC');
  assert.equal(singleParsed.CADJPY_OTC, 111.965);
});

test('parseExternalCandlesPayload normalizes OHLC bars and enforces strict continuity', () => {
  const candles = parseExternalCandlesPayload(
    {
      candles: [
        { time: 1700000060, open: 159.61, high: 159.625, low: 159.605, close: 159.618 },
        { time: 1700000120, open: 159.69, high: 159.695, low: 159.615, close: 159.624 },
      ],
    },
    'USDJPY_OTC'
  );
  assert.equal(candles.length, 2);
  assert.equal(candles[1].open, candles[0].close);
  assert.ok(candles[1].high >= Math.max(candles[1].open, candles[1].close));
  assert.ok(candles[1].low <= Math.min(candles[1].open, candles[1].close));
});

test('recordExternalOtcTick caches fresh external quotes within TTL and expires stale entries', () => {
  const baseTime = 1_800_000_000_000;
  const saved = recordExternalOtcTick('EURUSD_OTC', 1.09451, 'quotex_api', baseTime);
  assert.equal(saved, 1.09451);
  assert.equal(getActiveExternalOtcPrice('EURUSD_OTC', baseTime + 5_000), 1.09451);
  assert.equal(getActiveExternalOtcPrice('EURUSD_OTC', baseTime + 25_000), null);
});
