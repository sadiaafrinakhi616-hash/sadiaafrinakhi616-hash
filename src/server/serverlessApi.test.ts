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
        token: string;
        user: { email: string };
      };
      assert.equal(loginJson.otpRequired, false);
      assert.ok(loginJson.token.length > 10);
      assert.equal(loginJson.user.email, uniqueEmail);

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

test('deriveSessionSecretFromEnv produces deterministic secret across serverless containers', async () => {
  const { deriveSessionSecretFromEnv } = await import('./authStore.ts');

  assert.equal(deriveSessionSecretFromEnv({}), null);

  const explicit = deriveSessionSecretFromEnv({
    SESSION_SECRET: 'custom-explicit-secret-123456',
    GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
  });
  assert.equal(explicit, 'custom-explicit-secret-123456');

  const containerA = deriveSessionSecretFromEnv({
    GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
  });
  const containerB = deriveSessionSecretFromEnv({
    GMAIL_APP_PASSWORD: 'abcdefghijklmnop',
  });
  assert.ok(containerA && containerA.length === 64);
  assert.equal(containerA, containerB);
});

test('verifyAdminToken stays valid across serverless cold starts when NETLIFY is set and respects revocation', async () => {
  const prevNetlify = process.env.NETLIFY;
  try {
    delete process.env.NETLIFY;
    const { revokeAllAdminSessions } = await import('./adminSecurity.ts');
    const { createAdminToken, verifyAdminToken, revokeAdminToken } = await import('./platformStore.ts');

    const token = createAdminToken();
    assert.equal(verifyAdminToken(token), true);

    // Simulate a second serverless Lambda instance where in-memory activeAdminSessions was cleared
    revokeAllAdminSessions();
    assert.equal(verifyAdminToken(token), false);

    process.env.NETLIFY = 'true';
    assert.equal(verifyAdminToken(token), true);

    assert.equal(revokeAdminToken(token), true);
    assert.equal(verifyAdminToken(token), false);
  } finally {
    if (prevNetlify === undefined) {
      delete process.env.NETLIFY;
    } else {
      process.env.NETLIFY = prevNetlify;
    }
  }
});

test('Gmail OTP defaults to OFF and Admin Panel can toggle login & withdrawal OTP ON/OFF with persistence', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-otp-toggle-test-'));
  const prevDataDir = process.env.OT_DATA_DIR;
  process.env.OT_DATA_DIR = tempDir;

  try {
    const authStore = await import('./authStore.ts');
    const platformStore = await import('./platformStore.ts');
    authStore.reloadUsersFromDisk();
    platformStore.reloadPlatformDataFromDisk();

    assert.deepEqual(platformStore.getOtpSecuritySettings(), {
      loginOtpEnabled: false,
      withdrawOtpEnabled: false,
    });

    const { createBrokerApp } = await import('./app.ts');
    const { app } = await createBrokerApp({ serverless: false });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const base = `http://127.0.0.1:${addr.port}`;

      // 1. Register owner account (also tests direct login when OTP is OFF)
      const ownerEmail = 'shifatfx86@gmail.com';
      const signupRes = await fetch(`${base}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Owner Admin',
          email: ownerEmail,
          password: 'OwnerStrongPassword123!',
          confirmPassword: 'OwnerStrongPassword123!',
          country: 'Bangladesh',
        }),
      });
      assert.equal(signupRes.status, 201);
      const signupJson = (await signupRes.json()) as { token: string };

      // 2. Claim admin passcode
      const bootRes = await fetch(`${base}/api/admin/bootstrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-User-Authorization': `Bearer ${signupJson.token}`,
        },
        body: JSON.stringify({
          passcode: 'AdminPass123!',
          confirmPasscode: 'AdminPass123!',
        }),
      });
      assert.equal(bootRes.status, 201);
      const bootJson = (await bootRes.json()) as { adminToken: string };
      assert.ok(bootJson.adminToken.length > 10);

      // 3. Submit & approve a deposit so withdrawal is unlocked for trc20
      const depRes = await fetch(`${base}/api/wallet/deposit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${signupJson.token}`,
        },
        body: JSON.stringify({
          methodId: 'trc20',
          amount: 200,
          txHash: '0xabc123def4567890abc123def4567890',
        }),
      });
      assert.equal(depRes.status, 201);
      const depJson = (await depRes.json()) as { request: { id: string } };

      const appDepRes = await fetch(`${base}/api/admin/deposits/${depJson.request.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bootJson.adminToken}`,
          'X-User-Authorization': `Bearer ${signupJson.token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({}),
      });
      assert.equal(appDepRes.status, 200);

      // 4. With OTP OFF by default, withdrawal request-otp returns otpRequired=false and direct withdraw succeeds
      const reqOtpOffRes = await fetch(`${base}/api/wallet/withdraw/request-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${signupJson.token}`,
        },
        body: JSON.stringify({
          methodId: 'trc20',
          amount: 50,
          destinationAddress: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb',
        }),
      });
      assert.equal(reqOtpOffRes.status, 200);
      const reqOtpOffJson = (await reqOtpOffRes.json()) as { otpRequired: boolean };
      assert.equal(reqOtpOffJson.otpRequired, false);

      const directWdRes = await fetch(`${base}/api/wallet/withdraw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${signupJson.token}`,
        },
        body: JSON.stringify({
          methodId: 'trc20',
          amount: 50,
          destinationAddress: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb',
          otpChallengeToken: '',
          otpCode: '',
        }),
      });
      assert.equal(directWdRes.status, 201);

      // 5. Admin toggles BOTH loginOtpEnabled and withdrawOtpEnabled ON
      const enableRes = await fetch(`${base}/api/admin/otp-settings`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bootJson.adminToken}`,
          'X-User-Authorization': `Bearer ${signupJson.token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          loginOtpEnabled: true,
          withdrawOtpEnabled: true,
        }),
      });
      assert.equal(enableRes.status, 200);
      const enableJson = (await enableRes.json()) as {
        otpSettings: { loginOtpEnabled: boolean; withdrawOtpEnabled: boolean };
      };
      assert.deepEqual(enableJson.otpSettings, {
        loginOtpEnabled: true,
        withdrawOtpEnabled: true,
      });

      // Reload from disk to verify persistence
      platformStore.reloadPlatformDataFromDisk();
      assert.deepEqual(platformStore.getOtpSecuritySettings(), {
        loginOtpEnabled: true,
        withdrawOtpEnabled: true,
      });

      // 6. Now Login requires OTP and Withdrawal requires OTP
      const loginOnRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ownerEmail,
          password: 'OwnerStrongPassword123!',
        }),
      });
      assert.equal(loginOnRes.status, 200);
      const loginOnJson = (await loginOnRes.json()) as {
        otpRequired: boolean;
        challengeToken?: string;
      };
      assert.equal(loginOnJson.otpRequired, true);
      assert.ok(loginOnJson.challengeToken && loginOnJson.challengeToken.length > 10);

      const reqOtpOnRes = await fetch(`${base}/api/wallet/withdraw/request-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${signupJson.token}`,
        },
        body: JSON.stringify({
          methodId: 'trc20',
          amount: 40,
          destinationAddress: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb',
        }),
      });
      assert.equal(reqOtpOnRes.status, 200);
      const reqOtpOnJson = (await reqOtpOnRes.json()) as {
        otpRequired: boolean;
        challengeToken?: string;
      };
      assert.equal(reqOtpOnJson.otpRequired, true);
      assert.ok(reqOtpOnJson.challengeToken && reqOtpOnJson.challengeToken.length > 10);

      const blockedWdRes = await fetch(`${base}/api/wallet/withdraw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${signupJson.token}`,
        },
        body: JSON.stringify({
          methodId: 'trc20',
          amount: 40,
          destinationAddress: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb',
          otpChallengeToken: '',
          otpCode: '',
        }),
      });
      assert.ok(blockedWdRes.status >= 400);

      // 7. Admin turns OTP back OFF -> direct login works immediately again
      const disableRes = await fetch(`${base}/api/admin/otp-settings`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bootJson.adminToken}`,
          'X-User-Authorization': `Bearer ${signupJson.token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          loginOtpEnabled: false,
          withdrawOtpEnabled: false,
        }),
      });
      assert.equal(disableRes.status, 200);

      const loginOffAgainRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ownerEmail,
          password: 'OwnerStrongPassword123!',
        }),
      });
      assert.equal(loginOffAgainRes.status, 200);
      const loginOffAgainJson = (await loginOffAgainRes.json()) as {
        otpRequired: boolean;
        token?: string;
      };
      assert.equal(loginOffAgainJson.otpRequired, false);
      assert.ok(loginOffAgainJson.token && loginOffAgainJson.token.length > 10);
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
