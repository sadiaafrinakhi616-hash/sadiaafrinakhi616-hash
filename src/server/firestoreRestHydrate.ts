import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  canonicalizeEmail,
  isValidIdDocumentType,
  type IdDocumentType,
} from '../shared/auth.ts';
import {
  cloudAffiliateProgramConfigDocToItem,
  cloudBonusCodeDocToItem,
  cloudMethodDocToConfig,
  cloudNotificationDocToItem,
  cloudUserAccountDocToItem,
  cloudWalletRequestDocToItem,
  type CloudRestoredUserAccount,
  type CloudRestoredWalletRequest,
} from '../shared/firestorePayload.ts';
import type { CloudTraderImportItem } from './authStore.ts';
import type {
  AdminBroadcastNotification,
  BonusPromoCode,
  PaymentMethodConfig,
} from '../shared/trading.ts';
import type { AffiliateProgramSettings } from '../shared/affiliate.ts';
import { resolveFirebaseConfigPath } from './dataDir.ts';

interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

interface FirestoreRestValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
}

export interface CloudKycLookupResult {
  kycStatus: 'VERIFIED' | 'UNVERIFIED';
  documentType?: IdDocumentType;
  maskedDocumentNumber?: string;
  issuingCountry?: string;
  verifiedAt?: number;
}

const REQUEST_TIMEOUT_MS = 3200;

function readFirebaseClientConfig(): FirebaseClientConfig | null {
  try {
    const configPath = resolveFirebaseConfigPath();
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<FirebaseClientConfig>;
    if (!raw.projectId || !raw.apiKey) return null;
    return {
      projectId: raw.projectId.trim(),
      firestoreDatabaseId: (raw.firestoreDatabaseId || '(default)').trim(),
      apiKey: raw.apiKey.trim(),
    };
  } catch {
    return null;
  }
}

export function sha256CanonicalEmailServer(email: string): string {
  const canonical = canonicalizeEmail(email);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (typeof val.integerValue === 'string') {
    const parsed = Number(val.integerValue);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.timestampValue === 'string') {
    const ms = Date.parse(val.timestampValue);
    return Number.isFinite(ms) ? ms : val.timestampValue;
  }
  if (val.arrayValue && typeof val.arrayValue === 'object') {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if (val.mapValue && typeof val.mapValue === 'object') {
    return decodeFirestoreFields(val.mapValue.fields);
  }
  return undefined;
}

export function decodeFirestoreFields(
  fields: Record<string, FirestoreRestValue> | undefined
): Record<string, unknown> {
  if (!fields || typeof fields !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(fields)) {
    const decoded = decodeFirestoreValue(val);
    if (decoded !== undefined) {
      out[key] = decoded;
    }
  }
  return out;
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{ status: number; json: unknown } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json', ...headers },
    });
    if (res.status === 404) {
      return { status: 404, json: null };
    }
    if (!res.ok) {
      return { status: res.status, json: null };
    }
    const json = (await res.json()) as unknown;
    return { status: res.status, json };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildDocBaseUrl(cfg: FirebaseClientConfig): string {
  const proj = encodeURIComponent(cfg.projectId);
  const dbId = encodeURIComponent(cfg.firestoreDatabaseId);
  return `https://firestore.googleapis.com/v1/projects/${proj}/databases/${dbId}/documents`;
}

export async function fetchCloudPaymentMethodsRest(): Promise<
  Array<PaymentMethodConfig & { sortOrder?: number }> | null
> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/paymentMethods?pageSize=100&key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url);
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const body = res.json as { documents?: FirestoreRestDocument[] };
  const docs = Array.isArray(body.documents) ? body.documents : [];
  const methods: Array<PaymentMethodConfig & { sortOrder?: number }> = [];

  for (const docItem of docs) {
    if (!docItem.fields) continue;
    const decoded = decodeFirestoreFields(docItem.fields);
    if (decoded.isPublicCatalog !== true) continue;
    const converted = cloudMethodDocToConfig(decoded);
    if (converted) {
      methods.push(converted);
    }
  }

  methods.sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
  return methods;
}

export async function fetchCloudPlatformSettingsRest(): Promise<{
  payouts?: Record<string, unknown>;
  otcControls?: Record<string, unknown>;
} | null> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/platformConfig/settings?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url);
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const docItem = res.json as FirestoreRestDocument;
  if (!docItem.fields) return null;
  const decoded = decodeFirestoreFields(docItem.fields);
  if (decoded.isPublicCatalog !== true) return null;

  return {
    payouts:
      decoded.payouts && typeof decoded.payouts === 'object'
        ? (decoded.payouts as Record<string, unknown>)
        : undefined,
    otcControls:
      decoded.otcControls && typeof decoded.otcControls === 'object'
        ? (decoded.otcControls as Record<string, unknown>)
        : undefined,
  };
}

export async function lookupCloudKycRegistryRest(
  email: string
): Promise<CloudKycLookupResult | null> {
  const cfg = readFirebaseClientConfig();
  if (!cfg || !email.trim()) return null;

  const emailHash = sha256CanonicalEmailServer(email);
  const base = buildDocBaseUrl(cfg);
  const url = `${base}/kycRegistry/${emailHash}?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url);
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const docItem = res.json as FirestoreRestDocument;
  if (!docItem.fields) return null;
  const decoded = decodeFirestoreFields(docItem.fields);
  if (decoded.isVerifiedRegistry !== true) return null;

  const status = decoded.kycStatus === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
  return {
    kycStatus: status,
    documentType: isValidIdDocumentType(decoded.documentType) ? decoded.documentType : undefined,
    maskedDocumentNumber:
      typeof decoded.maskedDocumentNumber === 'string'
        ? decoded.maskedDocumentNumber
        : undefined,
    issuingCountry:
      typeof decoded.issuingCountry === 'string' ? decoded.issuingCountry : undefined,
    verifiedAt: typeof decoded.verifiedAt === 'number' ? decoded.verifiedAt : undefined,
  };
}

export async function fetchCloudNotificationsRest(): Promise<AdminBroadcastNotification[] | null> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/adminNotifications?pageSize=50&key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url);
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const body = res.json as { documents?: FirestoreRestDocument[] };
  const docs = Array.isArray(body.documents) ? body.documents : [];
  const items: AdminBroadcastNotification[] = [];

  for (const docItem of docs) {
    if (!docItem.fields) continue;
    const decoded = decodeFirestoreFields(docItem.fields);
    if (decoded.isPublicNotification !== true) continue;
    const item = cloudNotificationDocToItem(decoded);
    if (item) {
      items.push(item);
    }
  }

  items.sort((a, b) => b.createdAt - a.createdAt);
  return items.slice(0, 50);
}

export async function fetchCloudBonusCodesRest(): Promise<BonusPromoCode[] | null> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/bonusCodes?pageSize=100&key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url);
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const body = res.json as { documents?: FirestoreRestDocument[] };
  const docs = Array.isArray(body.documents) ? body.documents : [];
  const items: BonusPromoCode[] = [];

  for (const docItem of docs) {
    if (!docItem.fields) continue;
    const decoded = decodeFirestoreFields(docItem.fields);
    if (decoded.isPublicPromo !== true) continue;
    const item = cloudBonusCodeDocToItem(decoded);
    if (item) {
      items.push(item);
    }
  }

  items.sort((a, b) => b.createdAt - a.createdAt);
  return items.slice(0, 100);
}

export async function fetchCloudAffiliateProgramConfigRest(): Promise<AffiliateProgramSettings | null> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/affiliateProgramConfig/settings?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url);
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const docItem = res.json as FirestoreRestDocument;
  if (!docItem.fields) return null;
  const decoded = decodeFirestoreFields(docItem.fields);
  if (decoded.isPublicCatalog !== true) return null;

  return cloudAffiliateProgramConfigDocToItem(decoded);
}

export async function fetchCloudUserAccountWithIdTokenRest(
  firebaseUid: string,
  idToken: string
): Promise<CloudRestoredUserAccount | null> {
  const cfg = readFirebaseClientConfig();
  const cleanUid = firebaseUid.trim();
  const cleanToken = idToken.trim();
  if (!cfg || !cleanUid || !cleanToken) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/userAccounts/${encodeURIComponent(cleanUid)}?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchJsonWithTimeout(url, {
    Authorization: `Bearer ${cleanToken}`,
  });
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const docItem = res.json as FirestoreRestDocument;
  if (!docItem.fields) return null;
  const decoded = decodeFirestoreFields(docItem.fields);
  if (decoded.isUserAccount !== true) return null;

  return cloudUserAccountDocToItem(decoded);
}

let cachedMetadataToken: { token: string; expiresAt: number } | null = null;
let metadataCheckedAt = 0;

export async function getGcpMetadataAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedMetadataToken && cachedMetadataToken.expiresAt - 30_000 > now) {
    return cachedMetadataToken.token;
  }
  if (metadataCheckedAt > 0 && now - metadataCheckedAt < 5_000 && !cachedMetadataToken) {
    return null;
  }
  metadataCheckedAt = now;

  const res = await fetchJsonWithTimeout(
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    { 'Metadata-Flavor': 'Google' },
    1200
  );
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }
  const body = res.json as { access_token?: unknown; expires_in?: unknown };
  if (typeof body.access_token !== 'string' || !body.access_token.trim()) {
    return null;
  }
  const expiresInSec = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 300;
  cachedMetadataToken = {
    token: body.access_token.trim(),
    expiresAt: now + expiresInSec * 1000,
  };
  return cachedMetadataToken.token;
}

export async function fetchCloudAdminUsersWithMetadataRest(): Promise<CloudTraderImportItem[] | null> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;
  const accessToken = await getGcpMetadataAccessToken();
  if (!accessToken) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/adminUsers?pageSize=200`;
  const res = await fetchJsonWithTimeout(url, { Authorization: `Bearer ${accessToken}` });
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const body = res.json as { documents?: FirestoreRestDocument[] };
  const docs = Array.isArray(body.documents) ? body.documents : [];
  const items: CloudTraderImportItem[] = [];
  for (const docItem of docs) {
    if (!docItem.fields) continue;
    const raw = decodeFirestoreFields(docItem.fields);
    if (raw.isAdminBackup !== true) continue;
    if (typeof raw.id !== 'string' || typeof raw.email !== 'string' || typeof raw.passwordHash !== 'string' || typeof raw.fullName !== 'string') {
      continue;
    }
    const kycStatus =
      raw.kycStatus === 'VERIFIED' || raw.kycStatus === 'PENDING_REVIEW'
        ? raw.kycStatus
        : 'UNVERIFIED';
    items.push({
      id: raw.id,
      fullName: raw.fullName,
      email: raw.email,
      passwordHash: raw.passwordHash,
      country: typeof raw.country === 'string' ? raw.country : 'United States',
      phone: typeof raw.phone === 'string' ? raw.phone : '',
      dateOfBirth: typeof raw.dateOfBirth === 'string' ? raw.dateOfBirth : '',
      createdAt: typeof raw.accountCreatedAt === 'number' ? raw.accountCreatedAt : Date.now(),
      kycStatus,
      kycSubmission:
        typeof raw.documentType === 'string' && typeof raw.maskedDocumentNumber === 'string'
          ? {
              documentType: raw.documentType,
              maskedDocumentNumber: raw.maskedDocumentNumber,
              issuingCountry:
                typeof raw.issuingCountry === 'string' ? raw.issuingCountry : 'United States',
              submittedAt: typeof raw.submittedAt === 'number' ? raw.submittedAt : Date.now(),
            }
          : null,
      demoBalance: typeof raw.demoBalance === 'number' ? raw.demoBalance : 10000,
      liveBalance: typeof raw.liveBalance === 'number' ? raw.liveBalance : 0,
      activeMode: raw.activeMode === 'LIVE' ? 'LIVE' : 'DEMO',
      ledgerUpdatedAt: typeof raw.ledgerUpdatedAt === 'number' ? raw.ledgerUpdatedAt : 0,
      depositedMethodIds: Array.isArray(raw.depositedMethodIds)
        ? raw.depositedMethodIds.filter((m): m is string => typeof m === 'string')
        : undefined,
    });
  }
  return items;
}

export async function fetchCloudWalletRequestsWithMetadataRest(): Promise<
  CloudRestoredWalletRequest[] | null
> {
  const cfg = readFirebaseClientConfig();
  if (!cfg) return null;
  const accessToken = await getGcpMetadataAccessToken();
  if (!accessToken) return null;

  const base = buildDocBaseUrl(cfg);
  const url = `${base}/adminWalletRequests?pageSize=250`;
  const res = await fetchJsonWithTimeout(url, { Authorization: `Bearer ${accessToken}` });
  if (!res || res.status !== 200 || !res.json || typeof res.json !== 'object') {
    return null;
  }

  const body = res.json as { documents?: FirestoreRestDocument[] };
  const docs = Array.isArray(body.documents) ? body.documents : [];
  const items: CloudRestoredWalletRequest[] = [];
  for (const docItem of docs) {
    if (!docItem.fields) continue;
    const raw = decodeFirestoreFields(docItem.fields);
    if (raw.isAdminBackup !== true) continue;
    const item = cloudWalletRequestDocToItem(raw);
    if (item) items.push(item);
  }
  items.sort((a, b) => b.createdAt - a.createdAt);
  return items;
}
