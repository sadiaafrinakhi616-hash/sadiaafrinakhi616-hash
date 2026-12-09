import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_SESSION_IDLE_TTL_MS,
  ADMIN_SESSION_MAX_TTL_MS,
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  getActiveAdminSessionCount,
  recordAdminLoginFailure,
  registerAdminSession,
  resetAllAdminLoginRateLimits,
  revokeAllAdminSessions,
  revokeAdminSession,
  validateAdminSession,
} from './adminSecurity.ts';
import { createAdminToken, revokeAdminToken, verifyAdminToken } from './platformStore.ts';

test('admin sessions enforce single active session, immediate revocation, idle timeout, and max TTL', () => {
  revokeAllAdminSessions();

  const t0 = 1_700_000_000_000;
  registerAdminSession('sid-1', t0, ADMIN_SESSION_MAX_TTL_MS);
  assert.equal(getActiveAdminSessionCount(), 1);
  assert.equal(validateAdminSession('sid-1', { nowMs: t0 + 1000 }), true);

  // Issuing a new admin session replaces older sessions immediately.
  registerAdminSession('sid-2', t0 + 2000, ADMIN_SESSION_MAX_TTL_MS);
  assert.equal(getActiveAdminSessionCount(), 1);
  assert.equal(validateAdminSession('sid-1', { nowMs: t0 + 3000 }), false);
  assert.equal(validateAdminSession('sid-2', { nowMs: t0 + 3000 }), true);

  // Activity keeps idle timer alive, while inactivity past idle TTL revokes session.
  const activeTouch = t0 + ADMIN_SESSION_IDLE_TTL_MS - 1000;
  assert.equal(validateAdminSession('sid-2', { touch: true, nowMs: activeTouch }), true);
  assert.equal(
    validateAdminSession('sid-2', { touch: false, nowMs: activeTouch + 30_000 }),
    true
  );
  assert.equal(
    validateAdminSession('sid-2', {
      touch: false,
      nowMs: activeTouch + ADMIN_SESSION_IDLE_TTL_MS + 1,
    }),
    false
  );

  // Absolute max TTL enforces hard ceiling even with continuous activity.
  registerAdminSession('sid-3', t0, 60_000);
  assert.equal(validateAdminSession('sid-3', { nowMs: t0 + 59_000 }), true);
  assert.equal(validateAdminSession('sid-3', { nowMs: t0 + 60_001 }), false);

  // Explicit revocation invalidates immediately.
  registerAdminSession('sid-4', t0, ADMIN_SESSION_MAX_TTL_MS);
  assert.equal(revokeAdminSession('sid-4'), true);
  assert.equal(validateAdminSession('sid-4', { nowMs: t0 + 500 }), false);

  revokeAllAdminSessions();
});

test('createAdminToken and revokeAdminToken invalidate server token state immediately', () => {
  revokeAllAdminSessions();
  const token = createAdminToken();
  assert.equal(verifyAdminToken(token), true);

  assert.equal(revokeAdminToken(token), true);
  assert.equal(verifyAdminToken(token), false);
  revokeAllAdminSessions();
});

test('admin login rate limiter locks out on 5th wrong passcode for 15 minutes and resets cleanly', () => {
  resetAllAdminLoginRateLimits();
  const client = '203.0.113.42';
  const t0 = 1_700_000_000_000;

  for (let i = 1; i <= 4; i++) {
    assert.equal(checkAdminLoginRateLimit(client, t0).allowed, true);
    const fail = recordAdminLoginFailure(client, t0 + i * 100);
    assert.equal(fail.locked, false);
    assert.equal(fail.attemptsRemaining, 5 - i);
  }

  const fifthFail = recordAdminLoginFailure(client, t0 + 500);
  assert.equal(fifthFail.locked, true);
  assert.equal(fifthFail.attemptsRemaining, 0);

  const blocked = checkAdminLoginRateLimit(client, t0 + 60_000);
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) {
    assert.ok(blocked.retryAfterSeconds > 800);
  }

  // Unlocks automatically after lockout window expires.
  const unlockedLater = checkAdminLoginRateLimit(client, t0 + 500 + 15 * 60 * 1000 + 1);
  assert.equal(unlockedLater.allowed, true);

  // Successful login resets failures cleanly.
  recordAdminLoginFailure(client, t0 + 2_000_000);
  clearAdminLoginFailures(client);
  assert.equal(recordAdminLoginFailure(client, t0 + 2_000_100).attemptsRemaining, 4);

  resetAllAdminLoginRateLimits();
});
