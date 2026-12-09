import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKEND_UNAVAILABLE_AUTH_MESSAGE,
  buildClientFallbackCandles,
  parseApiResponse,
  resolveApiUrl,
} from './apiClient.ts';

test('resolveApiUrl keeps relative paths on same-origin and prepends configured external base cleanly', () => {
  assert.equal(resolveApiUrl('/api/auth/login', ''), '/api/auth/login');
  assert.equal(
    resolveApiUrl('/api/auth/login', 'https://api.example.com/'),
    'https://api.example.com/api/auth/login'
  );
  assert.equal(
    resolveApiUrl('https://other.example.com/x', 'https://api.example.com'),
    'https://other.example.com/x'
  );
});

test('parseApiResponse never throws SyntaxError on empty 404 or HTML responses from static hosts', async () => {
  const empty404 = new Response('', { status: 404, headers: { 'content-type': 'text/plain' } });
  const r1 = await parseApiResponse<{ otpRequired?: boolean }>(empty404, 'Login failed.');
  assert.equal(r1.ok, false);
  assert.equal(r1.isBackendUnavailable, true);
  assert.equal(r1.error, BACKEND_UNAVAILABLE_AUTH_MESSAGE);

  const html404 = new Response('<!doctype html><html><body>Not Found</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const r2 = await parseApiResponse<{ otpRequired?: boolean }>(html404, 'Login failed.');
  assert.equal(r2.ok, false);
  assert.equal(r2.isBackendUnavailable, true);
  assert.equal(r2.error, BACKEND_UNAVAILABLE_AUTH_MESSAGE);

  const validErr = new Response(JSON.stringify({ error: 'Invalid email or password.' }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
  const r3 = await parseApiResponse<{ error?: string }>(validErr, 'Login failed.');
  assert.equal(r3.ok, false);
  assert.equal(r3.isBackendUnavailable, false);
  assert.equal(r3.error, 'Invalid email or password.');

  const validOk = new Response(JSON.stringify({ otpRequired: true, challengeToken: 'abc' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const r4 = await parseApiResponse<{ otpRequired?: boolean; challengeToken?: string }>(
    validOk,
    'Login failed.'
  );
  assert.equal(r4.ok, true);
  assert.equal(r4.isBackendUnavailable, false);
  assert.equal(r4.data?.otpRequired, true);
});

test('buildClientFallbackCandles produces continuous bounded OHLC bars for static fallback', () => {
  const bars = buildClientFallbackCandles('EURUSD_OTC', '1m', 50, 1700000000000);
  assert.equal(bars.length, 50);
  for (let i = 1; i < bars.length; i += 1) {
    assert.equal(bars[i].open, bars[i - 1].close);
    assert.ok(bars[i].high >= Math.max(bars[i].open, bars[i].close));
    assert.ok(bars[i].low <= Math.min(bars[i].open, bars[i].close));
  }
});
