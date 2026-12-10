import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { isServerlessRuntime, resolveServerDataDir } from './dataDir.ts';

test('isServerlessRuntime and resolveServerDataDir switch to writable tmpdir on Netlify/Lambda', () => {
  assert.equal(isServerlessRuntime({}), false);
  assert.equal(isServerlessRuntime({ NETLIFY: 'true' }), true);
  assert.equal(isServerlessRuntime({ AWS_LAMBDA_FUNCTION_NAME: 'api' }), true);

  const localDir = resolveServerDataDir({}, '/srv/app');
  assert.equal(localDir, path.resolve('/srv/app/.data'));

  const explicitDir = resolveServerDataDir(
    { NETLIFY: 'true', OT_DATA_DIR: '/custom/ot-data' },
    '/srv/app'
  );
  assert.equal(explicitDir, path.resolve('/custom/ot-data'));

  const serverlessTmp = resolveServerDataDir({ NETLIFY: 'true' }, '/nonexistent-cwd-check');
  assert.equal(serverlessTmp, path.resolve(os.tmpdir(), 'ot-data'));
  assert.equal(fs.existsSync(serverlessTmp), true);
});

test('serverless Express app handles Netlify path normalization, signup, login, tickers, and 204 SSE', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-serverless-test-'));
  const prevDataDir = process.env.OT_DATA_DIR;
  process.env.OT_DATA_DIR = tempDir;

  try {
    const { createBrokerApp, normalizeServerlessApiPath } = await import('./app.ts');

    assert.equal(normalizeServerlessApiPath('/api/auth/login'), '/api/auth/login');
    assert.equal(
      normalizeServerlessApiPath('/.netlify/functions/api/auth/login'),
      '/api/auth/login'
    );
    assert.equal(
      normalizeServerlessApiPath('/.netlify/functions/api/api/auth/me?foo=1'),
      '/api/auth/me?foo=1'
    );
    assert.equal(normalizeServerlessApiPath('/auth/signup'), '/api/auth/signup');
    assert.equal(normalizeServerlessApiPath('/.netlify/functions/api'), '/api');

    const { app } = await createBrokerApp({ serverless: true });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const base = `http://127.0.0.1:${addr.port}`;

      const meRes = await fetch(`${base}/.netlify/functions/api/auth/me`);
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as { authenticated: boolean; state: { demoBalance: number } };
      assert.equal(meJson.authenticated, false);
      assert.ok(meJson.state.demoBalance > 0);

      const uniqueEmail = `netlify.test.${Date.now()}@gmail.com`;
      const signupRes = await fetch(`${base}/.netlify/functions/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Netlify Tester',
          email: uniqueEmail,
          password: 'StrongPassword123!',
          confirmPassword: 'StrongPassword123!',
          country: 'Bangladesh',
        }),
      });
      assert.equal(signupRes.status, 201);
      const signupJson = (await signupRes.json()) as {
        token: string;
        user: { email: string };
      };
      assert.ok(signupJson.token.length > 10);
      assert.equal(signupJson.user.email, uniqueEmail);

      const authedMeRes = await fetch(`${base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${signupJson.token}` },
      });
      assert.equal(authedMeRes.status, 200);
      const authedMeJson = (await authedMeRes.json()) as {
        authenticated: boolean;
        user: { email: string } | null;
      };
      assert.equal(authedMeJson.authenticated, true);
      assert.equal(authedMeJson.user?.email, uniqueEmail);

      const loginRes = await fetch(`${base}/.netlify/functions/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: uniqueEmail,
          password: 'StrongPassword123!',
          rememberMe: true,
        }),
      });
      assert.equal(loginRes.status, 200);
      const loginJson = (await loginRes.json()) as {
        otpRequired: boolean;
        challengeToken: string;
      };
      assert.equal(loginJson.otpRequired, true);
      assert.ok(loginJson.challengeToken.length > 10);

      const tickersRes = await fetch(`${base}/api/market/tickers`);
      assert.equal(tickersRes.status, 200);
      const tickersJson = (await tickersRes.json()) as { tickers: Record<string, { price: number }> };
      assert.ok(tickersJson.tickers.EURUSD_OTC?.price > 0);

      const streamRes = await fetch(`${base}/api/market/stream?symbol=EURUSD_OTC&interval=1m`);
      assert.equal(streamRes.status, 204);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.OT_DATA_DIR;
    } else {
      process.env.OT_DATA_DIR = prevDataDir;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
