import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  canonicalizeEmail,
  isValidIdDocumentType,
  maskDocumentNumber,
  normalizeEmail,
  type IdDocumentType,
  type KycStatus,
  type KycSubmissionSummary,
  type UserProfile,
} from '../shared/auth.ts';
import {
  isValidAccountMode,
  type AccountMode,
  type ActiveTrade,
  type ClosedTrade,
  type WalletTransaction,
} from '../shared/trading.ts';
import {
  atomicWriteJsonFile,
  preserveCorruptFileIfPresent,
  readJsonWithBackup,
} from './diskStorage.ts';
import { resolveServerDataDir } from './dataDir.ts';
import type { CloudKycLookupResult } from './firestoreRestHydrate.ts';

export interface WalletLedger {
  balance: number;
  activeTrades: ActiveTrade[];
  closedTrades: ClosedTrade[];
  transactions: WalletTransaction[];
}

export interface UserAccountData {
  activeMode: AccountMode;
  ledgerUpdatedAt?: number;
  demo: WalletLedger;
  live: WalletLedger;
}

export interface StoredKycFiles {
  frontFile: string;
  backFile: string;
  documentFile?: string;
}

export interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  country: string;
  phone: string;
  dateOfBirth: string;
  createdAt: number;
  kycStatus: KycStatus;
  kycSubmission: KycSubmissionSummary | null;
  kycFiles: StoredKycFiles | null;
  account: UserAccountData;
}

function getDataDir(): string {
  return resolveServerDataDir();
}

function getUsersFile(): string {
  return path.resolve(getDataDir(), 'users.json');
}

function getKycDir(): string {
  return path.resolve(getDataDir(), 'kyc');
}

function getSecretFile(): string {
  return path.resolve(getDataDir(), '.session-secret');
}

export function deriveSessionSecretFromEnv(
  env: Record<string, string | undefined> = process.env
): string | null {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return explicit;
  }
  const serverSecrets = [
    env.GMAIL_APP_PASSWORD?.replace(/\s+/g, ''),
    env.RESEND_API_KEY?.trim(),
    env.SMTP_PASS?.trim(),
    env.ADMIN_PASSCODE?.trim(),
  ].filter((part): part is string => Boolean(part && part.length > 0));

  if (serverSecrets.length > 0) {
    return crypto
      .createHmac('sha256', serverSecrets.join('|'))
      .update('option-trading-session-secret-v1')
      .digest('hex');
  }
  return null;
}

function loadOrCreateSessionSecret(): string {
  const derived = deriveSessionSecretFromEnv(process.env);
  if (derived) {
    return derived;
  }
  try {
    const dataDir = getDataDir();
    const secretFile = getSecretFile();
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REMEMBER_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signTokenPayload(data: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function computeScopedHmac(value: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value, 'utf8').digest('hex');
}

export function verifySignedTokenPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function createSessionToken(userId: string): string {
  return signTokenPayload({ uid: userId, kind: 'session', exp: Date.now() + SESSION_TTL_MS });
}

export function verifySessionToken(token: string): string | null {
  const parsed = verifySignedTokenPayload(token);
  if (
    parsed &&
    typeof parsed.uid === 'string' &&
    typeof parsed.exp === 'number' &&
    parsed.exp > Date.now() &&
    (parsed.kind === undefined || parsed.kind === 'session')
  ) {
    return parsed.uid;
  }
  return null;
}

export function createRememberToken(userId: string): string {
  return signTokenPayload({ uid: userId, kind: 'remember', exp: Date.now() + REMEMBER_TTL_MS });
}

export function verifyRememberToken(token: string): string | null {
  const parsed = verifySignedTokenPayload(token);
  if (
    parsed &&
    parsed.kind === 'remember' &&
    typeof parsed.uid === 'string' &&
    typeof parsed.exp === 'number' &&
    parsed.exp > Date.now()
  ) {
    return parsed.uid;
  }
  return null;
}

export function touchUserLedger(account: UserAccountData, ts = Date.now()): void {
  account.ledgerUpdatedAt = ts;
}

export function hasRealLiveDebitOrTradeActivity(account: UserAccountData): boolean {
  if (account.live.activeTrades.length > 0 || account.live.closedTrades.length > 0) {
    return true;
  }
  return account.live.transactions.some(
    (tx) =>
      tx.type === 'TRADE_LOSS' ||
      tx.type === 'TRADE_WIN' ||
      tx.type === 'TRADE_TIE' ||
      tx.type === 'WITHDRAWAL'
  );
}

function createDefaultAccountData(): UserAccountData {
  const now = Date.now();
  return {
    activeMode: 'DEMO',
    ledgerUpdatedAt: 0,
    demo: {
      balance: 10000,
      activeTrades: [],
      closedTrades: [],
      transactions: [
        {
          id: `tx-${crypto.randomUUID()}`,
          type: 'DEPOSIT',
          amount: 10000,
          balanceAfter: 10000,
          methodOrAsset: 'Demo Practice Account',
          status: 'COMPLETED',
          timestamp: now,
          note: 'Initial virtual demo credit',
        },
      ],
    },
    live: {
      balance: 0,
      activeTrades: [],
      closedTrades: [],
      transactions: [],
    },
  };
}

function normalizeUserAccount(raw: unknown): UserAccountData {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const ledgerUpdatedAt =
      typeof obj.ledgerUpdatedAt === 'number' &&
      Number.isFinite(obj.ledgerUpdatedAt) &&
      obj.ledgerUpdatedAt >= 0
        ? obj.ledgerUpdatedAt
        : undefined;
    if (obj.demo && typeof obj.demo === 'object' && obj.live && typeof obj.live === 'object') {
      const demo = obj.demo as Partial<WalletLedger>;
      const live = obj.live as Partial<WalletLedger>;
      return {
        activeMode: isValidAccountMode(obj.activeMode) ? obj.activeMode : 'DEMO',
        ledgerUpdatedAt,
        demo: {
          balance: typeof demo.balance === 'number' ? demo.balance : 10000,
          activeTrades: Array.isArray(demo.activeTrades) ? demo.activeTrades : [],
          closedTrades: Array.isArray(demo.closedTrades) ? demo.closedTrades : [],
          transactions: Array.isArray(demo.transactions) ? demo.transactions : [],
        },
        live: {
          balance: typeof live.balance === 'number' ? live.balance : 0,
          activeTrades: Array.isArray(live.activeTrades) ? live.activeTrades : [],
          closedTrades: Array.isArray(live.closedTrades) ? live.closedTrades : [],
          transactions: Array.isArray(live.transactions) ? live.transactions : [],
        },
      };
    }
    if (typeof obj.balance === 'number') {
      return {
        activeMode: 'DEMO',
        ledgerUpdatedAt,
        demo: {
          balance: obj.balance,
          activeTrades: Array.isArray(obj.activeTrades) ? (obj.activeTrades as ActiveTrade[]) : [],
          closedTrades: Array.isArray(obj.closedTrades) ? (obj.closedTrades as ClosedTrade[]) : [],
          transactions: Array.isArray(obj.transactions) ? (obj.transactions as WalletTransaction[]) : [],
        },
        live: {
          balance: 0,
          activeTrades: [],
          closedTrades: [],
          transactions: [],
        },
      };
    }
  }
  return createDefaultAccountData();
}

function ensureDataDirs(): void {
  const dataDir = getDataDir();
  const kycDir = getKycDir();
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(kycDir)) {
    fs.mkdirSync(kycDir, { recursive: true });
  }
}

function loadUsersFromDisk(): StoredUser[] {
  ensureDataDirs();
  try {
    const parsed = readJsonWithBackup<unknown>(getUsersFile());
    if (Array.isArray(parsed)) {
      return (parsed as StoredUser[]).map((u) => ({
        ...u,
        account: normalizeUserAccount(u.account),
      }));
    }
  } catch (err) {
    console.error('Failed to read users file:', err);
  }

  preserveCorruptFileIfPresent(getUsersFile());

  const seededDemo: StoredUser = {
    id: 'usr-demo-trader',
    fullName: 'Demo Trader',
    email: 'demo@optiontrading.app',
    passwordHash: hashPassword('DemoPass123!'),
    country: 'United States',
    phone: '+1 555 014 8820',
    dateOfBirth: '1996-05-14',
    createdAt: Date.now() - 86_400_000 * 14,
    kycStatus: 'UNVERIFIED',
    kycSubmission: null,
    kycFiles: null,
    account: createDefaultAccountData(),
  };
  const initial = [seededDemo];
  saveUsersToDisk(initial);
  return initial;
}

let usersCache: StoredUser[] = loadUsersFromDisk();

export function reloadUsersFromDisk(): StoredUser[] {
  usersCache = loadUsersFromDisk();
  return usersCache;
}

export function saveUsersToDisk(users: StoredUser[] = usersCache): void {
  ensureDataDirs();
  atomicWriteJsonFile(getUsersFile(), users);
}

export function getAllUsers(): StoredUser[] {
  return usersCache;
}

export function findUserById(userId: string): StoredUser | undefined {
  return usersCache.find((u) => u.id === userId);
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const targetCanonical = canonicalizeEmail(email);
  return usersCache.find((u) => canonicalizeEmail(u.email) === targetCanonical);
}

export function createUser(params: {
  fullName: string;
  email: string;
  password: string;
  country?: string;
}): StoredUser {
  const user: StoredUser = {
    id: `usr-${crypto.randomUUID()}`,
    fullName: params.fullName.trim().slice(0, 80),
    email: normalizeEmail(params.email),
    passwordHash: hashPassword(params.password),
    country: params.country?.trim().slice(0, 60) || 'United States',
    phone: '',
    dateOfBirth: '',
    createdAt: Date.now(),
    kycStatus: 'UNVERIFIED',
    kycSubmission: null,
    kycFiles: null,
    account: createDefaultAccountData(),
  };
  usersCache.push(user);
  saveUsersToDisk();
  return user;
}

export function findOrCreateGoogleUser(params: {
  fullName?: string;
  email: string;
}): StoredUser {
  const existing = findUserByEmail(params.email);
  if (existing) {
    return existing;
  }
  const fallbackName = params.email.split('@')[0] || 'Trader';
  const resolvedName = (params.fullName ?? '').trim() || fallbackName;
  return createUser({
    fullName: resolvedName.slice(0, 80),
    email: params.email,
    password: crypto.randomBytes(24).toString('hex'),
  });
}

export function toPublicUserProfile(user: StoredUser): UserProfile {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    country: user.country,
    phone: user.phone,
    dateOfBirth: user.dateOfBirth,
    createdAt: user.createdAt,
    kycStatus: user.kycStatus,
    kycSubmission: user.kycSubmission,
  };
}

function getExtensionFromMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
    default:
      return '.bin';
  }
}

export function saveKycDocumentsForUser(
  user: StoredUser,
  params: {
    documentType: IdDocumentType;
    documentNumber: string;
    issuingCountry: string;
    front: { mime: string; buffer: Buffer };
    back: { mime: string; buffer: Buffer };
  }
): UserProfile {
  ensureDataDirs();
  const kycDir = getKycDir();
  const safeUserFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const userKycDir = path.resolve(kycDir, safeUserFolder);
  if (!userKycDir.startsWith(kycDir + path.sep)) {
    throw new Error('Invalid user directory');
  }
  if (!fs.existsSync(userKycDir)) {
    fs.mkdirSync(userKycDir, { recursive: true });
  }

  const frontName = `front-${crypto.randomUUID()}${getExtensionFromMime(params.front.mime)}`;
  const backName = `back-${crypto.randomUUID()}${getExtensionFromMime(params.back.mime)}`;

  const frontPath = path.resolve(userKycDir, frontName);
  const backPath = path.resolve(userKycDir, backName);

  if (
    !frontPath.startsWith(userKycDir + path.sep) ||
    !backPath.startsWith(userKycDir + path.sep)
  ) {
    throw new Error('Invalid file path');
  }

  fs.writeFileSync(frontPath, params.front.buffer);
  fs.writeFileSync(backPath, params.back.buffer);

  user.kycStatus = 'PENDING_REVIEW';
  user.kycFiles = {
    frontFile: frontName,
    backFile: backName,
  };
  user.kycSubmission = {
    documentType: params.documentType,
    maskedDocumentNumber: maskDocumentNumber(params.documentNumber),
    issuingCountry: params.issuingCountry,
    submittedAt: Date.now(),
    hasFrontPhoto: true,
    hasBackPhoto: true,
    hasDocumentFile: false,
    frontMime: params.front.mime,
    backMime: params.back.mime,
  };

  saveUsersToDisk();
  return toPublicUserProfile(user);
}

export function readKycFileForUser(
  user: StoredUser,
  slot: 'front' | 'back' | 'document'
): { buffer: Buffer; mime: string } | null {
  if (!user.kycFiles || !user.kycSubmission) return null;
  const kycDir = getKycDir();
  const safeUserFolder = user.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const userKycDir = path.resolve(kycDir, safeUserFolder);
  if (!userKycDir.startsWith(kycDir + path.sep)) return null;

  const fileName =
    slot === 'front'
      ? user.kycFiles.frontFile
      : slot === 'back'
        ? user.kycFiles.backFile
        : user.kycFiles.documentFile;

  const mime =
    slot === 'front'
      ? user.kycSubmission.frontMime
      : slot === 'back'
        ? user.kycSubmission.backMime
        : user.kycSubmission.documentMime;

  if (!fileName || !mime) return null;

  const resolved = path.resolve(userKycDir, path.basename(fileName));
  if (!resolved.startsWith(userKycDir + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  return { buffer: fs.readFileSync(resolved), mime };
}

export function applyKycRegistryToUser(
  user: StoredUser,
  registry: CloudKycLookupResult | null
): boolean {
  if (!registry || registry.kycStatus !== 'VERIFIED') return false;
  let changed = false;

  if (user.kycStatus !== 'VERIFIED') {
    user.kycStatus = 'VERIFIED';
    changed = true;
  }
  if (!user.kycSubmission && registry.documentType && registry.maskedDocumentNumber) {
    user.kycSubmission = {
      documentType: registry.documentType,
      maskedDocumentNumber: registry.maskedDocumentNumber,
      issuingCountry: registry.issuingCountry || user.country || 'United States',
      submittedAt:
        typeof registry.verifiedAt === 'number' && Number.isFinite(registry.verifiedAt)
          ? registry.verifiedAt
          : Date.now(),
      hasFrontPhoto: false,
      hasBackPhoto: false,
      hasDocumentFile: false,
      frontMime: 'image/jpeg',
      backMime: 'image/jpeg',
    };
    changed = true;
  }

  if (changed) {
    saveUsersToDisk();
  }
  return changed;
}

export interface CloudTraderImportItem {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  country?: string;
  phone?: string;
  dateOfBirth?: string;
  createdAt?: number;
  kycStatus?: KycStatus;
  kycSubmission?: {
    documentType?: unknown;
    maskedDocumentNumber?: string;
    issuingCountry?: string;
    submittedAt?: number;
  } | null;
  demoBalance?: number;
  liveBalance?: number;
  activeMode?: AccountMode;
  ledgerUpdatedAt?: number;
  depositedMethodIds?: string[];
}

export function restoreOrMergeCloudTraders(
  cloudUsers: CloudTraderImportItem[]
): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  const round2 = (n: number) => Math.round(n * 100) / 100;

  for (const cu of cloudUsers) {
    if (
      !cu ||
      typeof cu.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{2,64}$/.test(cu.id) ||
      typeof cu.email !== 'string' ||
      !cu.email.includes('@') ||
      typeof cu.passwordHash !== 'string' ||
      cu.passwordHash.length < 10 ||
      typeof cu.fullName !== 'string' ||
      cu.fullName.trim().length < 2
    ) {
      continue;
    }

    const existing = findUserById(cu.id) ?? findUserByEmail(cu.email);
    const cloudKycStatus: KycStatus =
      cu.kycStatus === 'VERIFIED' || cu.kycStatus === 'PENDING_REVIEW'
        ? cu.kycStatus
        : 'UNVERIFIED';

    const buildSummary = (): KycSubmissionSummary | null => {
      if (
        cu.kycSubmission &&
        isValidIdDocumentType(cu.kycSubmission.documentType) &&
        typeof cu.kycSubmission.maskedDocumentNumber === 'string' &&
        cu.kycSubmission.maskedDocumentNumber.trim().length > 0
      ) {
        return {
          documentType: cu.kycSubmission.documentType,
          maskedDocumentNumber: cu.kycSubmission.maskedDocumentNumber.trim().slice(0, 30),
          issuingCountry: (cu.kycSubmission.issuingCountry || cu.country || 'United States')
            .trim()
            .slice(0, 60),
          submittedAt:
            typeof cu.kycSubmission.submittedAt === 'number' &&
            Number.isFinite(cu.kycSubmission.submittedAt)
              ? cu.kycSubmission.submittedAt
              : Date.now(),
          hasFrontPhoto: false,
          hasBackPhoto: false,
          hasDocumentFile: false,
          frontMime: 'image/jpeg',
          backMime: 'image/jpeg',
        };
      }
      return null;
    };

    const cloudLedgerAt =
      typeof cu.ledgerUpdatedAt === 'number' &&
      Number.isFinite(cu.ledgerUpdatedAt) &&
      cu.ledgerUpdatedAt >= 0
        ? cu.ledgerUpdatedAt
        : 0;

    if (!existing) {
      const account = createDefaultAccountData();
      if (typeof cu.demoBalance === 'number' && Number.isFinite(cu.demoBalance) && cu.demoBalance >= 0) {
        account.demo.balance = round2(cu.demoBalance);
      }
      if (typeof cu.liveBalance === 'number' && Number.isFinite(cu.liveBalance) && cu.liveBalance >= 0) {
        account.live.balance = round2(cu.liveBalance);
      }
      if (isValidAccountMode(cu.activeMode)) {
        account.activeMode = cu.activeMode;
      }
      account.ledgerUpdatedAt = cloudLedgerAt > 0 ? cloudLedgerAt : 0;

      usersCache.push({
        id: cu.id,
        fullName: cu.fullName.trim().slice(0, 80),
        email: normalizeEmail(cu.email),
        passwordHash: cu.passwordHash,
        country: (cu.country || 'United States').trim().slice(0, 60),
        phone: (cu.phone || '').trim().slice(0, 40),
        dateOfBirth: (cu.dateOfBirth || '').trim().slice(0, 20),
        createdAt:
          typeof cu.createdAt === 'number' && Number.isFinite(cu.createdAt)
            ? cu.createdAt
            : Date.now(),
        kycStatus: cloudKycStatus,
        kycSubmission: buildSummary(),
        kycFiles: null,
        account,
      });
      added += 1;
      continue;
    }

    let userModified = false;
    if (cloudKycStatus === 'VERIFIED' && existing.kycStatus !== 'VERIFIED') {
      existing.kycStatus = 'VERIFIED';
      userModified = true;
    }
    if (!existing.kycSubmission) {
      const summary = buildSummary();
      if (summary) {
        existing.kycSubmission = summary;
        userModified = true;
      }
    }
    if (!existing.phone && typeof cu.phone === 'string' && cu.phone.trim()) {
      existing.phone = cu.phone.trim().slice(0, 40);
      userModified = true;
    }
    if (!existing.dateOfBirth && typeof cu.dateOfBirth === 'string' && cu.dateOfBirth.trim()) {
      existing.dateOfBirth = cu.dateOfBirth.trim().slice(0, 20);
      userModified = true;
    }

    const localLedgerAt = existing.account.ledgerUpdatedAt ?? 0;
    const localHasLiveDebit = hasRealLiveDebitOrTradeActivity(existing.account);
    const localZeroUntouchedLive = existing.account.live.balance === 0 && !localHasLiveDebit;
    const cloudLiveValid =
      typeof cu.liveBalance === 'number' && Number.isFinite(cu.liveBalance) && cu.liveBalance >= 0
        ? round2(cu.liveBalance)
        : null;
    const cloudDemoValid =
      typeof cu.demoBalance === 'number' && Number.isFinite(cu.demoBalance) && cu.demoBalance >= 0
        ? round2(cu.demoBalance)
        : null;

    if (cloudLedgerAt > localLedgerAt) {
      const wouldDropNonZeroToZero =
        existing.account.live.balance > 0 && cloudLiveValid === 0 && !localHasLiveDebit;
      if (
        cloudLiveValid !== null &&
        existing.account.live.balance !== cloudLiveValid &&
        !wouldDropNonZeroToZero
      ) {
        existing.account.live.balance = cloudLiveValid;
        userModified = true;
      }
      if (cloudDemoValid !== null && existing.account.demo.balance !== cloudDemoValid) {
        existing.account.demo.balance = cloudDemoValid;
        userModified = true;
      }
      if (isValidAccountMode(cu.activeMode) && existing.account.activeMode !== cu.activeMode) {
        existing.account.activeMode = cu.activeMode;
        userModified = true;
      }
      if (existing.account.ledgerUpdatedAt !== cloudLedgerAt && !wouldDropNonZeroToZero) {
        existing.account.ledgerUpdatedAt = cloudLedgerAt;
        userModified = true;
      }
    } else if (localZeroUntouchedLive && cloudLiveValid !== null && cloudLiveValid > 0) {
      existing.account.live.balance = cloudLiveValid;
      if (
        cloudDemoValid !== null &&
        existing.account.demo.closedTrades.length === 0 &&
        existing.account.demo.activeTrades.length === 0
      ) {
        existing.account.demo.balance = cloudDemoValid;
      }
      if (isValidAccountMode(cu.activeMode) && existing.account.activeMode !== cu.activeMode) {
        existing.account.activeMode = cu.activeMode;
      }
      existing.account.ledgerUpdatedAt = Math.max(localLedgerAt, cloudLedgerAt);
      userModified = true;
    }

    if (userModified) {
      updated += 1;
    }
  }

  if (added > 0 || updated > 0) {
    saveUsersToDisk();
  }
  return { added, updated };
}

export function mergeCloudUserAccountIntoLocal(
  user: StoredUser,
  cloudAccount: {
    demoBalance: number;
    liveBalance: number;
    activeMode: AccountMode;
    ledgerUpdatedAt: number;
  },
  options: { save?: boolean } = { save: true }
): boolean {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const localUpdatedAt = user.account.ledgerUpdatedAt ?? 0;
  const cloudUpdatedAt =
    typeof cloudAccount.ledgerUpdatedAt === 'number' &&
    Number.isFinite(cloudAccount.ledgerUpdatedAt) &&
    cloudAccount.ledgerUpdatedAt >= 0
      ? cloudAccount.ledgerUpdatedAt
      : 0;
  const cloudLive =
    typeof cloudAccount.liveBalance === 'number' &&
    Number.isFinite(cloudAccount.liveBalance) &&
    cloudAccount.liveBalance >= 0
      ? round2(cloudAccount.liveBalance)
      : 0;
  const cloudDemo =
    typeof cloudAccount.demoBalance === 'number' &&
    Number.isFinite(cloudAccount.demoBalance) &&
    cloudAccount.demoBalance >= 0
      ? round2(cloudAccount.demoBalance)
      : 10000;

  const localHasLiveDebit = hasRealLiveDebitOrTradeActivity(user.account);
  const localZeroUntouched = user.account.live.balance === 0 && !localHasLiveDebit;
  let changed = false;

  // Never allow a $0 cloud userAccount record to overwrite an existing non-zero live balance.
  if (localZeroUntouched && cloudLive > 0) {
    user.account.live.balance = cloudLive;
    changed = true;
  } else if (
    cloudLive > 0 &&
    cloudUpdatedAt > localUpdatedAt &&
    user.account.live.balance !== cloudLive
  ) {
    user.account.live.balance = cloudLive;
    changed = true;
  }

  if (cloudUpdatedAt > localUpdatedAt) {
    if (
      user.account.demo.balance !== cloudDemo &&
      user.account.demo.closedTrades.length === 0 &&
      user.account.demo.activeTrades.length === 0
    ) {
      user.account.demo.balance = cloudDemo;
      changed = true;
    }
    if (isValidAccountMode(cloudAccount.activeMode) && user.account.activeMode !== cloudAccount.activeMode) {
      user.account.activeMode = cloudAccount.activeMode;
      changed = true;
    }
    const nextTs = Math.max(localUpdatedAt, cloudUpdatedAt);
    if (user.account.ledgerUpdatedAt !== nextTs) {
      user.account.ledgerUpdatedAt = nextTs;
      changed = true;
    }
  } else if (changed && cloudUpdatedAt > localUpdatedAt) {
    user.account.ledgerUpdatedAt = cloudUpdatedAt;
  }

  if (changed && options.save !== false) {
    saveUsersToDisk();
  }
  return changed;
}
