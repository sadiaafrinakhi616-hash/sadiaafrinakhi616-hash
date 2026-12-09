import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

export const ADMIN_SESSION_MAX_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours absolute max
export const ADMIN_SESSION_IDLE_TTL_MS = 10 * 60 * 1000; // 10 minutes inactivity timeout
export const MAX_ADMIN_LOGIN_FAILURES = 5;
export const ADMIN_LOGIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout after 5 wrong passcodes

export interface AdminSessionRecord {
  sessionId: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

interface LoginAttemptRecord {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number | null;
}

const activeAdminSessions = new Map<string, AdminSessionRecord>();
const adminLoginAttempts = new Map<string, LoginAttemptRecord>();

export function registerAdminSession(
  sessionId: string = crypto.randomUUID(),
  nowMs: number = Date.now(),
  maxTtlMs: number = ADMIN_SESSION_MAX_TTL_MS
): AdminSessionRecord {
  // Single active admin session at a time: issuing a new session revokes older ones.
  activeAdminSessions.clear();

  const record: AdminSessionRecord = {
    sessionId,
    createdAt: nowMs,
    lastActivityAt: nowMs,
    expiresAt: nowMs + maxTtlMs,
  };
  activeAdminSessions.set(sessionId, record);
  return { ...record };
}

export function validateAdminSession(
  sessionId: string | undefined,
  options: {
    touch?: boolean;
    nowMs?: number;
    idleTtlMs?: number;
  } = {}
): boolean {
  if (!sessionId) return false;
  const record = activeAdminSessions.get(sessionId);
  if (!record) return false;

  const nowMs = options.nowMs ?? Date.now();
  const idleTtlMs = options.idleTtlMs ?? ADMIN_SESSION_IDLE_TTL_MS;

  if (nowMs > record.expiresAt) {
    activeAdminSessions.delete(sessionId);
    return false;
  }
  if (nowMs - record.lastActivityAt > idleTtlMs) {
    activeAdminSessions.delete(sessionId);
    return false;
  }

  if (options.touch !== false) {
    record.lastActivityAt = nowMs;
  }
  return true;
}

export function revokeAdminSession(sessionId: string | undefined): boolean {
  if (!sessionId) return false;
  return activeAdminSessions.delete(sessionId);
}

export function revokeAllAdminSessions(): void {
  activeAdminSessions.clear();
}

export function getActiveAdminSessionCount(): number {
  return activeAdminSessions.size;
}

export function extractAdminClientKey(params: {
  ip?: string;
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>;
}): string {
  const forwarded = params.headers['x-forwarded-for'];
  const rawForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof rawForwarded === 'string' && rawForwarded.trim()) {
    const first = rawForwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 128);
  }
  return (params.ip || 'unknown').slice(0, 128);
}

export function checkAdminLoginRateLimit(
  clientKey: string,
  nowMs: number = Date.now()
): { allowed: true } | { allowed: false; retryAfterSeconds: number; error: string } {
  const entry = adminLoginAttempts.get(clientKey);
  if (!entry) return { allowed: true };

  if (entry.lockedUntil !== null) {
    if (nowMs < entry.lockedUntil) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.lockedUntil - nowMs) / 1000));
      const retryMinutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
      return {
        allowed: false,
        retryAfterSeconds,
        error: `Too many incorrect passcode attempts. Admin login locked for ${retryMinutes} minute(s).`,
      };
    }
    adminLoginAttempts.delete(clientKey);
  }
  return { allowed: true };
}

export function recordAdminLoginFailure(
  clientKey: string,
  nowMs: number = Date.now(),
  maxFailures: number = MAX_ADMIN_LOGIN_FAILURES,
  lockoutMs: number = ADMIN_LOGIN_LOCKOUT_MS
): { locked: boolean; attemptsRemaining: number; retryAfterSeconds?: number } {
  const existing = adminLoginAttempts.get(clientKey);
  // Reset stale failure windows older than lockout duration.
  const failures =
    existing && nowMs - existing.firstFailureAt <= lockoutMs ? existing.failures + 1 : 1;
  const firstFailureAt =
    existing && nowMs - existing.firstFailureAt <= lockoutMs ? existing.firstFailureAt : nowMs;

  if (failures >= maxFailures) {
    const lockedUntil = nowMs + lockoutMs;
    adminLoginAttempts.set(clientKey, {
      failures,
      firstFailureAt,
      lockedUntil,
    });
    return {
      locked: true,
      attemptsRemaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(lockoutMs / 1000)),
    };
  }

  adminLoginAttempts.set(clientKey, {
    failures,
    firstFailureAt,
    lockedUntil: null,
  });
  return {
    locked: false,
    attemptsRemaining: Math.max(0, maxFailures - failures),
  };
}

export function clearAdminLoginFailures(clientKey: string): void {
  adminLoginAttempts.delete(clientKey);
}

export function resetAllAdminLoginRateLimits(): void {
  adminLoginAttempts.clear();
}
