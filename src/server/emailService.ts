import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import {
  buildCompleteWithdrawEmailContent,
  buildDepositCompleteEmailContent,
  buildLoginOtpEmailContent,
  buildPendingWithdrawEmailContent,
  buildWithdrawOtpEmailContent,
  maskEmailAddress,
  normalizeOtpInput,
  type EmailAlertKind,
  type EmailDeliveryMode,
  type EmailOutboxEntry,
  type EmailTransportProvider,
  type EmailTransportStatus,
  type OtpChallengePrompt,
} from '../shared/emailAlerts.ts';
import {
  computeScopedHmac,
  signTokenPayload,
  verifySignedTokenPayload,
} from './authStore.ts';
import { atomicWriteJsonFile, readJsonWithBackup } from './diskStorage.ts';
import { resolveServerDataDir } from './dataDir.ts';

export type OtpPurpose = 'LOGIN' | 'WITHDRAW';

interface StoredOtpChallenge {
  challengeId: string;
  purpose: OtpPurpose;
  userId: string;
  email: string;
  rememberMe?: boolean;
  withdrawFingerprint?: string;
  otpHash: string;
  attemptsLeft: number;
  consumed: boolean;
  createdAt: number;
  expiresAt: number;
  resendAvailableAt: number;
}

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_ACTIVE_CHALLENGES = 2000;
const MAX_OUTBOX_ENTRIES = 80;

const otpChallenges = new Map<string, StoredOtpChallenge>();
const consumedChallengeIds = new Set<string>();
let otpChallengesLoadedDir: string | null = null;
let outboxCache: EmailOutboxEntry[] | null = null;

function getDataDir(): string {
  return resolveServerDataDir();
}

function getOutboxFile(): string {
  return path.resolve(getDataDir(), 'email-outbox.json');
}

function getOtpChallengesFile(): string {
  return path.resolve(getDataDir(), 'otp-challenges.json');
}

function ensureOtpChallengesLoaded(): void {
  const dir = getDataDir();
  if (otpChallengesLoadedDir === dir) return;
  otpChallengesLoadedDir = dir;
  otpChallenges.clear();
  try {
    const raw = readJsonWithBackup<unknown>(getOtpChallengesFile());
    if (Array.isArray(raw)) {
      const now = Date.now();
      for (const item of raw) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as StoredOtpChallenge).challengeId === 'string' &&
          typeof (item as StoredOtpChallenge).otpHash === 'string' &&
          typeof (item as StoredOtpChallenge).expiresAt === 'number' &&
          (item as StoredOtpChallenge).expiresAt > now &&
          !(item as StoredOtpChallenge).consumed
        ) {
          otpChallenges.set((item as StoredOtpChallenge).challengeId, item as StoredOtpChallenge);
        }
      }
    }
  } catch {
    // Non-fatal read fallback
  }
}

function saveOtpChallengesToDisk(): void {
  try {
    const dir = getDataDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const active = Array.from(otpChallenges.values()).slice(-MAX_ACTIVE_CHALLENGES);
    atomicWriteJsonFile(getOtpChallengesFile(), active);
  } catch {
    // Non-fatal persistence error
  }
}

function loadOutboxFromDisk(): EmailOutboxEntry[] {
  try {
    const raw = readJsonWithBackup<unknown>(getOutboxFile());
    if (Array.isArray(raw)) {
      return (raw as EmailOutboxEntry[]).slice(0, MAX_OUTBOX_ENTRIES);
    }
  } catch {
    // Ignore read errors and fall back to empty list
  }
  return [];
}

function getOutboxCache(): EmailOutboxEntry[] {
  if (!outboxCache) {
    outboxCache = loadOutboxFromDisk();
  }
  return outboxCache;
}

export function reloadEmailOutboxFromDisk(): EmailOutboxEntry[] {
  outboxCache = loadOutboxFromDisk();
  return outboxCache;
}

function recordOutboxEntry(entry: EmailOutboxEntry): void {
  const list = [entry, ...getOutboxCache()].slice(0, MAX_OUTBOX_ENTRIES);
  outboxCache = list;
  try {
    const dir = getDataDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    atomicWriteJsonFile(getOutboxFile(), list);
  } catch {
    // Non-fatal persistence error
  }
}

export function getAdminEmailOutbox(): EmailOutboxEntry[] {
  return [...getOutboxCache()];
}

export function getEmailTransportStatus(): EmailTransportStatus {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpFrom = process.env.SMTP_FROM?.trim();
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');

  if (resendKey) {
    return {
      configured: true,
      provider: 'RESEND',
      senderAddress: smtpFrom || gmailUser || 'onboarding@resend.dev',
    };
  }
  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: 'CUSTOM_SMTP',
      senderAddress: smtpFrom || smtpUser,
    };
  }
  if (gmailUser && gmailAppPassword) {
    return {
      configured: true,
      provider: 'GMAIL_SMTP',
      senderAddress: smtpFrom || gmailUser,
    };
  }
  return {
    configured: false,
    provider: 'NONE',
    senderAddress: null,
  };
}

export interface EmailSendResult {
  deliveryMode: EmailDeliveryMode;
  provider: EmailTransportProvider;
  errorMessage?: string;
}

function sanitizeOutboxText(
  kind: EmailAlertKind,
  text: string,
  deliveryMode: EmailDeliveryMode
): string {
  // Never store real live OTP codes on disk once delivered to inbox
  if (deliveryMode === 'SENT' && (kind === 'LOGIN_OTP' || kind === 'WITHDRAW_OTP')) {
    return text.replace(/OTP Code:\s*\d{6}/g, 'OTP Code: ****** (delivered to user inbox)');
  }
  return text.slice(0, 800);
}

function sanitizeOutboxSubject(
  kind: EmailAlertKind,
  subject: string,
  deliveryMode: EmailDeliveryMode
): string {
  if (deliveryMode === 'SENT' && (kind === 'LOGIN_OTP' || kind === 'WITHDRAW_OTP')) {
    return subject.replace(/\b\d{6}\b/g, '******');
  }
  return subject.slice(0, 160);
}

export async function sendPlatformEmail(params: {
  kind: EmailAlertKind;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailSendResult> {
  const status = getEmailTransportStatus();
  const cleanTo = params.to.trim();
  let deliveryMode: EmailDeliveryMode = 'PREVIEW_ONLY';
  let errorMessage: string | undefined;

  if (status.provider === 'RESEND') {
    try {
      const apiKey = process.env.RESEND_API_KEY?.trim() ?? '';
      const fromHeader = status.senderAddress?.includes('<')
        ? status.senderAddress
        : `Option Trading <${status.senderAddress ?? 'onboarding@resend.dev'}>`;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(7500),
        body: JSON.stringify({
          from: fromHeader,
          reply_to: status.senderAddress ?? undefined,
          to: [cleanTo],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        deliveryMode = 'FAILED';
        errorMessage = `Email provider returned ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`;
      } else {
        deliveryMode = 'SENT';
      }
    } catch (err) {
      deliveryMode = 'FAILED';
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        errorMessage = 'Resend API request timed out after 7.5s.';
      } else {
        errorMessage = err instanceof Error ? err.message : 'Failed to reach Resend API.';
      }
    }
  } else if (status.provider === 'CUSTOM_SMTP' || status.provider === 'GMAIL_SMTP') {
    try {
      const portNum = Number(process.env.SMTP_PORT || 465);
      const safePort = Number.isFinite(portNum) && portNum > 0 ? portNum : 465;
      const fromAddr = (status.senderAddress ?? '').trim();
      const gmailUserClean = (process.env.GMAIL_USER ?? '').trim();
      const gmailPassClean = (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');
      const senderDomain = fromAddr.includes('@') ? fromAddr.split('@')[1] : 'gmail.com';
      const transporter =
        status.provider === 'CUSTOM_SMTP'
          ? nodemailer.createTransport({
              host: process.env.SMTP_HOST?.trim(),
              port: safePort,
              secure: safePort === 465,
              connectionTimeout: 6000,
              greetingTimeout: 6000,
              socketTimeout: 8000,
              auth: {
                user: process.env.SMTP_USER?.trim(),
                pass: process.env.SMTP_PASS?.trim(),
              },
            })
          : nodemailer.createTransport({
              host: 'smtp.gmail.com',
              port: 465,
              secure: true,
              connectionTimeout: 6000,
              greetingTimeout: 6000,
              socketTimeout: 8000,
              auth: {
                user: gmailUserClean,
                pass: gmailPassClean,
              },
            });

      await transporter.sendMail({
        from: `Option Trading <${fromAddr}>`,
        replyTo: fromAddr,
        to: cleanTo,
        subject: params.subject,
        text: params.text,
        html: params.html,
        messageId: `<${crypto.randomUUID()}@${senderDomain}>`,
        headers: {
          'X-Auto-Response-Suppress': 'OOF, AutoReply',
        },
      });
      deliveryMode = 'SENT';
    } catch (err) {
      deliveryMode = 'FAILED';
      errorMessage = err instanceof Error ? err.message : 'SMTP delivery failed.';
    }
  }

  recordOutboxEntry({
    id: `mail-${crypto.randomUUID()}`,
    kind: params.kind,
    to: cleanTo,
    subject: sanitizeOutboxSubject(params.kind, params.subject, deliveryMode),
    messagePreview: sanitizeOutboxText(params.kind, params.text, deliveryMode),
    deliveryMode,
    provider: status.provider,
    errorMessage,
    createdAt: Date.now(),
  });

  return {
    deliveryMode,
    provider: status.provider,
    errorMessage,
  };
}

function pruneChallenges(): void {
  const now = Date.now();
  for (const [id, item] of otpChallenges.entries()) {
    if (item.consumed || item.expiresAt <= now) {
      otpChallenges.delete(id);
    }
  }
  while (otpChallenges.size >= MAX_ACTIVE_CHALLENGES) {
    const oldestKey = otpChallenges.keys().next().value;
    if (!oldestKey) break;
    otpChallenges.delete(oldestKey);
  }
}

function hashOtpCode(challengeId: string, purpose: OtpPurpose, userId: string, otpCode: string): string {
  return computeScopedHmac(`otp:${challengeId}:${purpose}:${userId}:${otpCode}`);
}

export function computeWithdrawFingerprint(params: {
  methodId: string;
  amount: number;
  destinationAddress: string;
}): string {
  const canonical = `${params.methodId}|${params.amount.toFixed(2)}|${params.destinationAddress.trim()}`;
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function verifyOtpDigest(expectedHex: string, candidateHex: string): boolean {
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(candidateHex, 'hex');
  return a.length === 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function issueLoginOtpChallenge(params: {
  userId: string;
  fullName: string;
  email: string;
  rememberMe: boolean;
}): Promise<OtpChallengePrompt> {
  ensureOtpChallengesLoaded();
  pruneChallenges();
  const now = Date.now();
  const challengeId = `otp-${crypto.randomUUID()}`;
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtpCode(challengeId, 'LOGIN', params.userId, otpCode);
  const expiresAt = now + OTP_TTL_MS;

  otpChallenges.set(challengeId, {
    challengeId,
    purpose: 'LOGIN',
    userId: params.userId,
    email: params.email,
    rememberMe: params.rememberMe,
    otpHash,
    attemptsLeft: MAX_OTP_ATTEMPTS,
    consumed: false,
    createdAt: now,
    expiresAt,
    resendAvailableAt: now + OTP_RESEND_COOLDOWN_MS,
  });
  saveOtpChallengesToDisk();

  const emailContent = buildLoginOtpEmailContent({
    fullName: params.fullName,
    email: params.email,
    otpCode,
  });
  const sendResult = await sendPlatformEmail({
    kind: 'LOGIN_OTP',
    to: params.email,
    ...emailContent,
  });

  const challengeToken = signTokenPayload({
    kind: 'otp_challenge',
    cid: challengeId,
    purpose: 'LOGIN',
    uid: params.userId,
    em: params.email,
    rm: params.rememberMe,
    oh: otpHash,
    ra: now + OTP_RESEND_COOLDOWN_MS,
    exp: expiresAt,
  });

  return {
    challengeToken,
    maskedEmail: maskEmailAddress(params.email),
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    deliveryMode: sendResult.deliveryMode,
    provider: sendResult.provider,
    emailError: sendResult.errorMessage,
  };
}

export async function resendLoginOtpChallenge(params: {
  challengeToken: string;
  fullName: string;
  email?: string;
}): Promise<
  | { ok: true; prompt: OtpChallengePrompt }
  | { ok: false; status: number; error: string; retryAfterSeconds?: number }
> {
  ensureOtpChallengesLoaded();
  const parsed = verifySignedTokenPayload(params.challengeToken);
  if (
    !parsed ||
    parsed.kind !== 'otp_challenge' ||
    parsed.purpose !== 'LOGIN' ||
    typeof parsed.cid !== 'string' ||
    typeof parsed.uid !== 'string' ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, status: 400, error: 'Login verification session is invalid. Please sign in again.' };
  }

  const now = Date.now();
  if (parsed.exp <= now || consumedChallengeIds.has(parsed.cid)) {
    return { ok: false, status: 410, error: 'OTP session expired. Please enter your password again.' };
  }

  const existing = otpChallenges.get(parsed.cid);
  const resendAvailableAt = existing
    ? existing.resendAvailableAt
    : typeof parsed.ra === 'number'
      ? parsed.ra
      : 0;
  if (existing && (existing.consumed || existing.expiresAt <= now)) {
    return { ok: false, status: 410, error: 'OTP session expired. Please enter your password again.' };
  }
  if (resendAvailableAt > now) {
    const waitSeconds = Math.max(1, Math.ceil((resendAvailableAt - now) / 1000));
    return {
      ok: false,
      status: 429,
      error: `Please wait ${waitSeconds}s before requesting a new OTP code.`,
      retryAfterSeconds: waitSeconds,
    };
  }

  const targetEmail =
    existing?.email ||
    (typeof parsed.em === 'string' && parsed.em.includes('@') ? parsed.em : params.email || '');
  if (!targetEmail) {
    return { ok: false, status: 410, error: 'OTP session expired. Please enter your password again.' };
  }

  if (existing) {
    existing.consumed = true;
    otpChallenges.delete(existing.challengeId);
  }
  consumedChallengeIds.add(parsed.cid);
  saveOtpChallengesToDisk();

  const prompt = await issueLoginOtpChallenge({
    userId: existing?.userId ?? parsed.uid,
    fullName: params.fullName,
    email: targetEmail,
    rememberMe: Boolean(existing ? existing.rememberMe : parsed.rm),
  });
  return { ok: true, prompt };
}

export function verifyLoginOtpChallenge(params: {
  challengeToken: string;
  otpCode: unknown;
}):
  | { ok: true; userId: string; rememberMe: boolean }
  | { ok: false; status: number; error: string } {
  ensureOtpChallengesLoaded();
  const parsed = verifySignedTokenPayload(params.challengeToken);
  if (
    !parsed ||
    parsed.kind !== 'otp_challenge' ||
    parsed.purpose !== 'LOGIN' ||
    typeof parsed.cid !== 'string' ||
    typeof parsed.uid !== 'string' ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, status: 400, error: 'Invalid login OTP session. Please log in again.' };
  }

  const now = Date.now();
  const challenge = otpChallenges.get(parsed.cid);
  if (
    parsed.exp <= now ||
    consumedChallengeIds.has(parsed.cid) ||
    (challenge && (challenge.consumed || challenge.expiresAt <= now))
  ) {
    return { ok: false, status: 410, error: 'OTP code expired. Please log in again to get a new code.' };
  }

  const expectedHash =
    challenge?.otpHash ?? (typeof parsed.oh === 'string' ? parsed.oh : '');
  if (!expectedHash) {
    return { ok: false, status: 410, error: 'OTP code expired. Please log in again to get a new code.' };
  }

  const normalizedOtp = normalizeOtpInput(params.otpCode);
  if (normalizedOtp.length !== 6) {
    return { ok: false, status: 400, error: 'Enter the 6-digit OTP code sent to your Gmail.' };
  }

  const candidateHash = hashOtpCode(parsed.cid, 'LOGIN', parsed.uid, normalizedOtp);
  if (!verifyOtpDigest(expectedHash, candidateHash)) {
    if (challenge) {
      challenge.attemptsLeft -= 1;
      if (challenge.attemptsLeft <= 0) {
        challenge.consumed = true;
        otpChallenges.delete(challenge.challengeId);
        consumedChallengeIds.add(challenge.challengeId);
        saveOtpChallengesToDisk();
        return {
          ok: false,
          status: 429,
          error: 'Too many incorrect OTP attempts. Please sign in again for a fresh code.',
        };
      }
      saveOtpChallengesToDisk();
      return {
        ok: false,
        status: 401,
        error: `Incorrect OTP code. ${challenge.attemptsLeft} attempt(s) remaining.`,
      };
    }
    return {
      ok: false,
      status: 401,
      error: 'Incorrect OTP code. Please check the 6-digit code and try again.',
    };
  }

  if (challenge) {
    challenge.consumed = true;
    otpChallenges.delete(challenge.challengeId);
  }
  consumedChallengeIds.add(parsed.cid);
  saveOtpChallengesToDisk();
  return {
    ok: true,
    userId: challenge?.userId ?? parsed.uid,
    rememberMe: Boolean(challenge ? challenge.rememberMe : parsed.rm),
  };
}

export async function issueWithdrawOtpChallenge(params: {
  userId: string;
  fullName: string;
  email: string;
  methodId: string;
  methodLabel: string;
  amount: number;
  destinationAddress: string;
}): Promise<OtpChallengePrompt> {
  ensureOtpChallengesLoaded();
  pruneChallenges();
  const now = Date.now();
  const challengeId = `otp-${crypto.randomUUID()}`;
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtpCode(challengeId, 'WITHDRAW', params.userId, otpCode);
  const withdrawFingerprint = computeWithdrawFingerprint({
    methodId: params.methodId,
    amount: params.amount,
    destinationAddress: params.destinationAddress,
  });
  const expiresAt = now + OTP_TTL_MS;

  otpChallenges.set(challengeId, {
    challengeId,
    purpose: 'WITHDRAW',
    userId: params.userId,
    email: params.email,
    withdrawFingerprint,
    otpHash,
    attemptsLeft: MAX_OTP_ATTEMPTS,
    consumed: false,
    createdAt: now,
    expiresAt,
    resendAvailableAt: now + OTP_RESEND_COOLDOWN_MS,
  });
  saveOtpChallengesToDisk();

  const emailContent = buildWithdrawOtpEmailContent({
    fullName: params.fullName,
    amount: params.amount,
    methodLabel: params.methodLabel,
    destinationAddress: params.destinationAddress,
    otpCode,
  });
  const sendResult = await sendPlatformEmail({
    kind: 'WITHDRAW_OTP',
    to: params.email,
    ...emailContent,
  });

  const challengeToken = signTokenPayload({
    kind: 'otp_challenge',
    cid: challengeId,
    purpose: 'WITHDRAW',
    uid: params.userId,
    wf: withdrawFingerprint,
    oh: otpHash,
    exp: expiresAt,
  });

  return {
    challengeToken,
    maskedEmail: maskEmailAddress(params.email),
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    deliveryMode: sendResult.deliveryMode,
    provider: sendResult.provider,
    emailError: sendResult.errorMessage,
  };
}

export function verifyWithdrawOtpChallenge(params: {
  challengeToken: string;
  otpCode: unknown;
  userId: string;
  methodId: string;
  amount: number;
  destinationAddress: string;
}):
  | { ok: true }
  | { ok: false; status: number; error: string } {
  ensureOtpChallengesLoaded();
  const parsed = verifySignedTokenPayload(params.challengeToken);
  if (
    !parsed ||
    parsed.kind !== 'otp_challenge' ||
    parsed.purpose !== 'WITHDRAW' ||
    typeof parsed.cid !== 'string' ||
    parsed.uid !== params.userId ||
    typeof parsed.exp !== 'number'
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Withdrawal OTP session is invalid. Please request a new OTP code.',
    };
  }

  const now = Date.now();
  const challenge = otpChallenges.get(parsed.cid);
  if (
    parsed.exp <= now ||
    consumedChallengeIds.has(parsed.cid) ||
    (challenge && (challenge.consumed || challenge.userId !== params.userId || challenge.expiresAt <= now))
  ) {
    return {
      ok: false,
      status: 410,
      error: 'Withdrawal OTP expired. Please request a fresh OTP code.',
    };
  }

  const expectedFingerprint = computeWithdrawFingerprint({
    methodId: params.methodId,
    amount: params.amount,
    destinationAddress: params.destinationAddress,
  });
  const challengeFingerprint =
    challenge?.withdrawFingerprint ?? (typeof parsed.wf === 'string' ? parsed.wf : '');
  if (!challengeFingerprint || challengeFingerprint !== expectedFingerprint) {
    return {
      ok: false,
      status: 400,
      error: 'Withdrawal amount or address changed after OTP was sent. Request a new OTP code.',
    };
  }

  const expectedHash =
    challenge?.otpHash ?? (typeof parsed.oh === 'string' ? parsed.oh : '');
  if (!expectedHash) {
    return {
      ok: false,
      status: 410,
      error: 'Withdrawal OTP expired. Please request a fresh OTP code.',
    };
  }

  const normalizedOtp = normalizeOtpInput(params.otpCode);
  if (normalizedOtp.length !== 6) {
    return {
      ok: false,
      status: 400,
      error: 'Enter the 6-digit OTP code sent to your Gmail.',
    };
  }

  const candidateHash = hashOtpCode(parsed.cid, 'WITHDRAW', params.userId, normalizedOtp);
  if (!verifyOtpDigest(expectedHash, candidateHash)) {
    if (challenge) {
      challenge.attemptsLeft -= 1;
      if (challenge.attemptsLeft <= 0) {
        challenge.consumed = true;
        otpChallenges.delete(challenge.challengeId);
        consumedChallengeIds.add(challenge.challengeId);
        saveOtpChallengesToDisk();
        return {
          ok: false,
          status: 429,
          error: 'Too many incorrect OTP attempts. Please request a new withdrawal OTP.',
        };
      }
      saveOtpChallengesToDisk();
      return {
        ok: false,
        status: 401,
        error: `Incorrect withdrawal OTP code. ${challenge.attemptsLeft} attempt(s) remaining.`,
      };
    }
    return {
      ok: false,
      status: 401,
      error: 'Incorrect withdrawal OTP code. Please check the 6-digit code and try again.',
    };
  }

  if (challenge) {
    challenge.consumed = true;
    otpChallenges.delete(challenge.challengeId);
  }
  consumedChallengeIds.add(parsed.cid);
  saveOtpChallengesToDisk();
  return { ok: true };
}

export async function sendDepositCompleteEmail(params: {
  email: string;
  fullName: string;
  amount: number;
  methodLabel: string;
  txHash: string;
  liveBalance: number;
}): Promise<EmailSendResult | null> {
  const cleanEmail = params.email.trim();
  if (!cleanEmail || cleanEmail === 'guest@optiontrading.app') return null;
  const content = buildDepositCompleteEmailContent({
    fullName: params.fullName,
    amount: params.amount,
    methodLabel: params.methodLabel,
    txHash: params.txHash,
    liveBalance: params.liveBalance,
  });
  return sendPlatformEmail({
    kind: 'DEPOSIT_COMPLETE',
    to: cleanEmail,
    ...content,
  });
}

export async function sendPendingWithdrawEmail(params: {
  email: string;
  fullName: string;
  amount: number;
  methodLabel: string;
  destinationAddress: string;
  liveBalance: number;
}): Promise<EmailSendResult | null> {
  const cleanEmail = params.email.trim();
  if (!cleanEmail || cleanEmail === 'guest@optiontrading.app') return null;
  const content = buildPendingWithdrawEmailContent({
    fullName: params.fullName,
    amount: params.amount,
    methodLabel: params.methodLabel,
    destinationAddress: params.destinationAddress,
    liveBalance: params.liveBalance,
  });
  return sendPlatformEmail({
    kind: 'PENDING_WITHDRAW',
    to: cleanEmail,
    ...content,
  });
}

export async function sendCompleteWithdrawEmail(params: {
  email: string;
  fullName: string;
  amount: number;
  methodLabel: string;
  destinationAddress: string;
}): Promise<EmailSendResult | null> {
  const cleanEmail = params.email.trim();
  if (!cleanEmail || cleanEmail === 'guest@optiontrading.app') return null;
  const content = buildCompleteWithdrawEmailContent({
    fullName: params.fullName,
    amount: params.amount,
    methodLabel: params.methodLabel,
    destinationAddress: params.destinationAddress,
  });
  return sendPlatformEmail({
    kind: 'COMPLETE_WITHDRAW',
    to: cleanEmail,
    ...content,
  });
}
