import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  FirebasePopupAuthError,
  parseFirebaseGoogleAuthError,
} from '../shared/firebaseAuthHelpers';
import {
  AUTHORIZED_ADMIN_EMAILS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  cloudAdminAffiliateAttributionDocToItem,
  cloudAdminAffiliateDocToItem,
  cloudAdminAffiliatePayoutDocToItem,
  cloudAffiliateProgramConfigDocToItem,
  cloudBonusCodeDocToItem,
  cloudMethodDocToConfig,
  cloudNotificationDocToItem,
  cloudUserAccountDocToItem,
  cloudWalletRequestDocToItem,
  isSamePaymentMethodCatalogData,
  sanitizeAdminAffiliateAttributionForCloud,
  sanitizeAdminAffiliateForCloud,
  sanitizeAdminAffiliatePayoutForCloud,
  sanitizeAdminUserBackupForCloud,
  sanitizeAffiliateProgramConfigForCloud,
  sanitizeBonusCodeForCloud,
  sanitizeKycRegistryForCloud,
  sanitizeNotificationForCloud,
  sanitizePaymentMethodForCloud,
  sanitizePlatformSettingsForCloud,
  sanitizeUserAccountForCloud,
  sanitizeWalletRequestBackupForCloud,
  type AdminUserBackupInput,
  type AdminWalletRequestBackupInput,
  type CloudAdminAffiliateAttributionBackupPayload,
  type CloudAdminAffiliateBackupPayload,
  type CloudAdminAffiliatePayoutBackupPayload,
  type CloudAdminUserBackupPayload,
  type CloudBonusCodePayload,
  type CloudRestoredUserAccount,
  type CloudRestoredWalletRequest,
  type CloudWalletRequestBackupPayload,
  type UserAccountCloudInput,
} from '../shared/firestorePayload';
import {
  canonicalizeEmail,
  isOwnerAdminEmail,
  type IdDocumentType,
  type KycStatus,
} from '../shared/auth';
import type {
  AdminBroadcastNotification,
  AssetPayoutMap,
  BonusPromoCode,
  OtcControlMap,
  PaymentMethodConfig,
} from '../shared/trading';
import type {
  AffiliatePartner,
  AffiliatePayoutRequest,
  AffiliateProgramSettings,
  AffiliateReferralAttribution,
} from '../shared/affiliate';

export interface CloudRestoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  country: string;
  phone: string;
  dateOfBirth: string;
  createdAt: number;
  kycStatus: KycStatus;
  kycSubmission: {
    documentType: IdDocumentType;
    maskedDocumentNumber: string;
    issuingCountry: string;
    submittedAt: number;
    hasFrontPhoto: boolean;
    hasBackPhoto: boolean;
    frontMime: string;
    backMime: string;
  } | null;
  demoBalance: number;
  liveBalance: number;
  activeMode: 'DEMO' | 'LIVE';
  ledgerUpdatedAt?: number;
  depositedMethodIds?: string[];
}

export async function sha256CanonicalEmailBrowser(email: string): Promise<string> {
  const canonical = canonicalizeEmail(email);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyAdminCloudRole(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const email = user.email?.toLowerCase();
  if (
    isOwnerAdminEmail(user.email) ||
    (email && AUTHORIZED_ADMIN_EMAILS.some((allowed) => canonicalizeEmail(allowed) === canonicalizeEmail(email)))
  ) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeFirebaseAdminAuth(
  cb: (state: { user: User | null; isAdmin: boolean }) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cb({ user: null, isAdmin: false });
      return;
    }
    void verifyAdminCloudRole(user).then((isAdmin) => {
      cb({ user, isAdmin });
    });
  });
}

export async function signInAdminWithGoogle(): Promise<User> {
  let cred;
  try {
    cred = await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    const parsed = parseFirebaseGoogleAuthError(err, host, firebaseConfig.projectId);
    throw new FirebasePopupAuthError(parsed);
  }
  const allowed = await verifyAdminCloudRole(cred.user);
  if (!allowed) {
    const signedEmail = cred.user.email ?? 'this Google account';
    await signOut(auth).catch(() => undefined);
    throw new Error(
      `${signedEmail} is not authorized as the owner admin (${BOOTSTRAPPED_ADMIN_EMAIL}). Please sign in with the owner Gmail account.`
    );
  }
  return cred.user;
}

export async function signOutAdminFirebase(): Promise<void> {
  await signOut(auth);
}

export async function loadPaymentMethodsFromCloud(): Promise<
  Array<PaymentMethodConfig & { sortOrder?: number }>
> {
  const path = 'paymentMethods';
  try {
    const q = query(
      collection(db, path),
      where('isPublicCatalog', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    const results: Array<PaymentMethodConfig & { sortOrder?: number }> = [];
    for (const d of snap.docs) {
      const converted = cloudMethodDocToConfig(d.data() as Record<string, unknown>);
      if (converted) results.push(converted);
    }
    results.sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadPlatformSettingsFromCloud(): Promise<{
  payouts?: AssetPayoutMap;
  otcControls?: OtcControlMap;
} | null> {
  const path = 'platformConfig/settings';
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'settings'));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      payouts?: AssetPayoutMap;
      otcControls?: OtcControlMap;
    };
    return {
      payouts: data.payouts,
      otcControls: data.otcControls,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePaymentMethodToCloud(
  method: PaymentMethodConfig,
  sortOrder = 0
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const payload = sanitizePaymentMethodForCloud(method, uid, sortOrder);
  if (!payload) return;

  const docPath = `paymentMethods/${payload.id}`;
  const docRef = doc(db, 'paymentMethods', payload.id);
  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, ...updatable } = payload;
      await updateDoc(docRef, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function syncAllPaymentMethodsToCloud(
  methods: PaymentMethodConfig[]
): Promise<{ uploadedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || methods.length === 0) return { uploadedCount: 0 };

  const collectionPath = 'paymentMethods';
  let existingMap = new Map<string, PaymentMethodConfig>();
  try {
    const existingSnap = await getDocs(
      query(collection(db, collectionPath), where('isPublicCatalog', '==', true), limit(100))
    );
    for (const d of existingSnap.docs) {
      const converted = cloudMethodDocToConfig(d.data() as Record<string, unknown>);
      if (converted) existingMap.set(converted.id, converted);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  const batch = writeBatch(db);
  let writeCount = 0;

  methods.forEach((method, idx) => {
    const payload = sanitizePaymentMethodForCloud(method, uid, idx);
    if (!payload) return;
    const prev = existingMap.get(method.id);
    if (prev && isSamePaymentMethodCatalogData(prev, method)) {
      return;
    }
    const ref = doc(db, collectionPath, payload.id);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, ...updatable } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    writeCount += 1;
  });

  if (writeCount === 0) return { uploadedCount: 0 };

  try {
    await batch.commit();
    return { uploadedCount: writeCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function deletePaymentMethodFromCloud(methodId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `paymentMethods/${methodId}`;
  try {
    await deleteDoc(doc(db, 'paymentMethods', methodId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function savePlatformSettingsToCloud(
  payouts: AssetPayoutMap,
  otcControls: OtcControlMap
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const payload = sanitizePlatformSettingsForCloud({ payouts, otcControls, uid });
  if (!payload) return;

  const docPath = 'platformConfig/settings';
  const ref = doc(db, 'platformConfig', 'settings');
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function saveKycRegistryToCloud(params: {
  email: string;
  kycStatus: 'VERIFIED' | 'UNVERIFIED';
  documentType?: IdDocumentType;
  maskedDocumentNumber?: string;
  issuingCountry?: string;
  verifiedAt?: number;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const emailHash = await sha256CanonicalEmailBrowser(params.email);
  const payload = sanitizeKycRegistryForCloud({
    emailHash,
    kycStatus: params.kycStatus,
    documentType: params.documentType,
    maskedDocumentNumber: params.maskedDocumentNumber,
    issuingCountry: params.issuingCountry,
    verifiedAt: params.verifiedAt,
    uid,
  });
  if (!payload) return;

  const docPath = `kycRegistry/${emailHash}`;
  const ref = doc(db, 'kycRegistry', emailHash);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { emailHash: _hash, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function syncAdminUsersToCloud(
  traders: AdminUserBackupInput[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || traders.length === 0) return { syncedCount: 0 };

  const existingById = new Map<string, Partial<CloudAdminUserBackupPayload>>();
  const existingByEmail = new Map<string, Partial<CloudAdminUserBackupPayload>>();
  const adminUsersPath = 'adminUsers';
  try {
    const snap = await getDocs(
      query(collection(db, adminUsersPath), where('isAdminBackup', '==', true), limit(250))
    );
    for (const d of snap.docs) {
      const data = d.data() as Partial<CloudAdminUserBackupPayload>;
      existingById.set(d.id, data);
      if (typeof data.email === 'string' && data.email.includes('@')) {
        const key = canonicalizeEmail(data.email);
        const prev = existingByEmail.get(key);
        if (!prev || (data.liveBalance ?? 0) > (prev.liveBalance ?? 0)) {
          existingByEmail.set(key, data);
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, adminUsersPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const trader of traders.slice(0, 250)) {
    const basePayload = sanitizeAdminUserBackupForCloud(trader, uid);
    if (!basePayload) continue;
    const prevById = existingById.get(basePayload.id);
    const prevByEmail = existingByEmail.get(canonicalizeEmail(basePayload.email));
    const prev = prevById ?? prevByEmail;
    const targetDocId = prevById ? basePayload.id : prevByEmail?.id ?? basePayload.id;

    let payload = basePayload;
    // Never overwrite a non-zero live balance in Cloud Firestore with $0 unless the trader actually had live debits/trades
    if (
      prev &&
      typeof prev.liveBalance === 'number' &&
      prev.liveBalance > 0 &&
      payload.liveBalance === 0 &&
      trader.hasLiveDebitActivity !== true
    ) {
      payload = {
        ...payload,
        liveBalance: prev.liveBalance,
        ledgerUpdatedAt: Math.max(payload.ledgerUpdatedAt ?? 0, prev.ledgerUpdatedAt ?? 0),
      };
    }

    if (
      prev &&
      prev.kycStatus === payload.kycStatus &&
      prev.fullName === payload.fullName &&
      prev.demoBalance === payload.demoBalance &&
      prev.liveBalance === payload.liveBalance &&
      prev.activeMode === payload.activeMode &&
      prev.country === payload.country &&
      (prev.ledgerUpdatedAt ?? 0) === (payload.ledgerUpdatedAt ?? 0) &&
      JSON.stringify(prev.depositedMethodIds ?? []) ===
        JSON.stringify(payload.depositedMethodIds ?? [])
    ) {
      continue;
    }

    const ref = doc(db, adminUsersPath, targetDocId);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, email: _email, ...updatable } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    syncedCount += 1;

    if (payload.kycStatus === 'VERIFIED') {
      await saveKycRegistryToCloud({
        email: payload.email,
        kycStatus: 'VERIFIED',
        documentType: payload.documentType,
        maskedDocumentNumber: payload.maskedDocumentNumber,
        issuingCountry: payload.issuingCountry,
      });
    }
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, adminUsersPath);
    }
  }

  return { syncedCount };
}

export async function loadAdminUsersFromCloud(): Promise<CloudRestoredUser[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'adminUsers';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isAdminBackup', '==', true), limit(250))
    );
    const out: CloudRestoredUser[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Partial<CloudAdminUserBackupPayload>;
      if (!data.id || !data.email || !data.passwordHash || !data.fullName) continue;
      const kycStatus: KycStatus =
        data.kycStatus === 'VERIFIED' || data.kycStatus === 'PENDING_REVIEW'
          ? data.kycStatus
          : 'UNVERIFIED';
      const hasKycSub = Boolean(data.documentType && data.maskedDocumentNumber);
      out.push({
        id: data.id,
        fullName: data.fullName,
        email: data.email,
        passwordHash: data.passwordHash,
        country: data.country || 'United States',
        phone: data.phone ?? '',
        dateOfBirth: data.dateOfBirth ?? '',
        createdAt: typeof data.accountCreatedAt === 'number' ? data.accountCreatedAt : Date.now(),
        kycStatus,
        kycSubmission: hasKycSub
          ? {
              documentType: data.documentType!,
              maskedDocumentNumber: data.maskedDocumentNumber!,
              issuingCountry: data.issuingCountry || data.country || 'United States',
              submittedAt: typeof data.submittedAt === 'number' ? data.submittedAt : Date.now(),
              hasFrontPhoto: false,
              hasBackPhoto: false,
              frontMime: 'image/jpeg',
              backMime: 'image/jpeg',
            }
          : null,
        demoBalance: typeof data.demoBalance === 'number' ? data.demoBalance : 10000,
        liveBalance: typeof data.liveBalance === 'number' ? data.liveBalance : 0,
        activeMode: data.activeMode === 'LIVE' ? 'LIVE' : 'DEMO',
        ledgerUpdatedAt:
          typeof data.ledgerUpdatedAt === 'number' && Number.isFinite(data.ledgerUpdatedAt)
            ? data.ledgerUpdatedAt
            : undefined,
        depositedMethodIds: Array.isArray(data.depositedMethodIds)
          ? data.depositedMethodIds.filter((m): m is string => typeof m === 'string')
          : undefined,
      });
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncWalletRequestsToCloud(
  requests: AdminWalletRequestBackupInput[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || requests.length === 0) return { syncedCount: 0 };

  const collectionPath = 'adminWalletRequests';
  const existingById = new Map<string, Partial<CloudWalletRequestBackupPayload>>();
  try {
    const snap = await getDocs(
      query(collection(db, collectionPath), where('isAdminBackup', '==', true), limit(250))
    );
    for (const d of snap.docs) {
      existingById.set(d.id, d.data() as Partial<CloudWalletRequestBackupPayload>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const item of requests.slice(0, 200)) {
    const payload = sanitizeWalletRequestBackupForCloud(item, uid);
    if (!payload) continue;
    const prev = existingById.get(payload.id);
    if (
      prev &&
      prev.status === payload.status &&
      prev.amount === payload.amount &&
      prev.reviewedAt === payload.reviewedAt &&
      prev.reviewNote === payload.reviewNote &&
      prev.methodId === payload.methodId &&
      prev.promoCode === payload.promoCode &&
      prev.bonusPercent === payload.bonusPercent &&
      prev.bonusAmount === payload.bonusAmount
    ) {
      continue;
    }

    const ref = doc(db, collectionPath, payload.id);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const {
        id: _id,
        requestKind: _kind,
        userId: _uid,
        userEmail: _email,
        requestCreatedAt: _rca,
        ...updatable
      } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, collectionPath);
    }
  }

  return { syncedCount };
}

export async function loadWalletRequestsFromCloud(): Promise<CloudRestoredWalletRequest[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'adminWalletRequests';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isAdminBackup', '==', true), limit(250))
    );
    const out: CloudRestoredWalletRequest[] = [];
    for (const d of snap.docs) {
      const item = cloudWalletRequestDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadNotificationsFromCloud(): Promise<AdminBroadcastNotification[]> {
  const path = 'adminNotifications';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isPublicNotification', '==', true), limit(50))
    );
    const out: AdminBroadcastNotification[] = [];
    for (const d of snap.docs) {
      const item = cloudNotificationDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out.slice(0, 50);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNotificationToCloud(notif: AdminBroadcastNotification): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const payload = sanitizeNotificationForCloud(notif, uid);
  if (!payload) return;

  const docPath = `adminNotifications/${payload.id}`;
  const ref = doc(db, 'adminNotifications', payload.id);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteNotificationFromCloud(notifId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `adminNotifications/${notifId}`;
  try {
    await deleteDoc(doc(db, 'adminNotifications', notifId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncAllNotificationsToCloud(
  notifications: AdminBroadcastNotification[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || notifications.length === 0) return { syncedCount: 0 };

  const collectionPath = 'adminNotifications';
  const existingIds = new Set<string>();
  try {
    const snap = await getDocs(
      query(collection(db, collectionPath), where('isPublicNotification', '==', true), limit(50))
    );
    for (const d of snap.docs) {
      existingIds.add(d.id);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const notif of notifications.slice(0, 50)) {
    const payload = sanitizeNotificationForCloud(notif, uid);
    if (!payload || existingIds.has(payload.id)) continue;
    batch.set(doc(db, collectionPath, payload.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, collectionPath);
    }
  }
  return { syncedCount };
}

export async function loadBonusCodesFromCloud(): Promise<BonusPromoCode[]> {
  const path = 'bonusCodes';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isPublicPromo', '==', true), limit(100))
    );
    const out: BonusPromoCode[] = [];
    for (const d of snap.docs) {
      const item = cloudBonusCodeDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out.slice(0, 100);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBonusCodeToCloud(promo: BonusPromoCode): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const payload = sanitizeBonusCodeForCloud(promo, uid);
  if (!payload) return;

  const docPath = `bonusCodes/${payload.id}`;
  const ref = doc(db, 'bonusCodes', payload.id);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, codeCreatedAt: _cca, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteBonusCodeFromCloud(codeId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `bonusCodes/${codeId}`;
  try {
    await deleteDoc(doc(db, 'bonusCodes', codeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncAllBonusCodesToCloud(
  codes: BonusPromoCode[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || codes.length === 0) return { syncedCount: 0 };

  const collectionPath = 'bonusCodes';
  const existingById = new Map<string, Partial<CloudBonusCodePayload>>();
  try {
    const snap = await getDocs(
      query(collection(db, collectionPath), where('isPublicPromo', '==', true), limit(100))
    );
    for (const d of snap.docs) {
      existingById.set(d.id, d.data() as Partial<CloudBonusCodePayload>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const promo of codes.slice(0, 100)) {
    const payload = sanitizeBonusCodeForCloud(promo, uid);
    if (!payload) continue;
    const prev = existingById.get(payload.id);
    if (
      prev &&
      prev.code === payload.code &&
      prev.bonusPercent === payload.bonusPercent &&
      prev.minDeposit === payload.minDeposit &&
      prev.enabled === payload.enabled &&
      (prev.codeUpdatedAt ?? 0) === payload.codeUpdatedAt
    ) {
      continue;
    }

    const ref = doc(db, collectionPath, payload.id);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, codeCreatedAt: _cca, ...updatable } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, collectionPath);
    }
  }
  return { syncedCount };
}

export async function loadAffiliateProgramConfigFromCloud(): Promise<AffiliateProgramSettings | null> {
  const path = 'affiliateProgramConfig/settings';
  try {
    const snap = await getDoc(doc(db, 'affiliateProgramConfig', 'settings'));
    if (!snap.exists()) return null;
    return cloudAffiliateProgramConfigDocToItem(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAffiliateProgramConfigToCloud(
  settings: AffiliateProgramSettings
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const payload = sanitizeAffiliateProgramConfigForCloud(settings, uid);
  if (!payload) return;

  const docPath = 'affiliateProgramConfig/settings';
  const ref = doc(db, 'affiliateProgramConfig', 'settings');
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function loadAffiliatesFromCloud(): Promise<AffiliatePartner[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'adminAffiliates';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isAdminBackup', '==', true), limit(200))
    );
    const out: AffiliatePartner[] = [];
    for (const d of snap.docs) {
      const item = cloudAdminAffiliateDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncAllAffiliatesToCloud(
  partners: AffiliatePartner[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || partners.length === 0) return { syncedCount: 0 };

  const collectionPath = 'adminAffiliates';
  const existingById = new Map<string, Partial<CloudAdminAffiliateBackupPayload>>();
  try {
    const snap = await getDocs(
      query(collection(db, collectionPath), where('isAdminBackup', '==', true), limit(200))
    );
    for (const d of snap.docs) {
      existingById.set(d.id, d.data() as Partial<CloudAdminAffiliateBackupPayload>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const partner of partners.slice(0, 150)) {
    const payload = sanitizeAdminAffiliateForCloud(partner, uid);
    if (!payload) continue;
    const prev = existingById.get(payload.id);
    if (
      prev &&
      prev.partnerCode === payload.partnerCode &&
      prev.status === payload.status &&
      prev.commissionModel === payload.commissionModel &&
      prev.level === payload.level &&
      (prev.customRevSharePercent ?? null) === (payload.customRevSharePercent ?? null) &&
      (prev.customTurnoverPercent ?? null) === (payload.customTurnoverPercent ?? null) &&
      prev.clicksCount === payload.clicksCount &&
      prev.registrationsCount === payload.registrationsCount &&
      prev.ftdCount === payload.ftdCount &&
      prev.totalDepositsAmount === payload.totalDepositsAmount &&
      prev.totalTurnoverAmount === payload.totalTurnoverAmount &&
      prev.revShareEarned === payload.revShareEarned &&
      prev.turnoverEarned === payload.turnoverEarned &&
      prev.subAffiliateEarned === payload.subAffiliateEarned &&
      prev.manualAdjustment === payload.manualAdjustment &&
      prev.totalWithdrawn === payload.totalWithdrawn &&
      prev.pendingWithdrawal === payload.pendingWithdrawal
    ) {
      continue;
    }

    const ref = doc(db, collectionPath, payload.id);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const {
        id: _id,
        userId: _uid,
        email: _email,
        partnerCreatedAt: _pca,
        ...updatable
      } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, collectionPath);
    }
  }
  return { syncedCount };
}

export async function loadAffiliatePayoutsFromCloud(): Promise<AffiliatePayoutRequest[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'adminAffiliatePayouts';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isAdminBackup', '==', true), limit(200))
    );
    const out: AffiliatePayoutRequest[] = [];
    for (const d of snap.docs) {
      const item = cloudAdminAffiliatePayoutDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncAllAffiliatePayoutsToCloud(
  payouts: AffiliatePayoutRequest[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || payouts.length === 0) return { syncedCount: 0 };

  const collectionPath = 'adminAffiliatePayouts';
  const existingById = new Map<string, Partial<CloudAdminAffiliatePayoutBackupPayload>>();
  try {
    const snap = await getDocs(
      query(collection(db, collectionPath), where('isAdminBackup', '==', true), limit(200))
    );
    for (const d of snap.docs) {
      existingById.set(d.id, d.data() as Partial<CloudAdminAffiliatePayoutBackupPayload>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const payout of payouts.slice(0, 150)) {
    const payload = sanitizeAdminAffiliatePayoutForCloud(payout, uid);
    if (!payload) continue;
    const prev = existingById.get(payload.id);
    if (
      prev &&
      prev.status === payload.status &&
      prev.amount === payload.amount &&
      prev.reviewedAt === payload.reviewedAt &&
      prev.reviewNote === payload.reviewNote
    ) {
      continue;
    }

    const ref = doc(db, collectionPath, payload.id);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const {
        id: _id,
        partnerId: _pid,
        userId: _uid,
        requestCreatedAt: _rca,
        ...updatable
      } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, collectionPath);
    }
  }
  return { syncedCount };
}

export async function loadAffiliateAttributionsFromCloud(): Promise<AffiliateReferralAttribution[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'adminAffiliateAttributions';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isAdminBackup', '==', true), limit(250))
    );
    const out: AffiliateReferralAttribution[] = [];
    for (const d of snap.docs) {
      const item = cloudAdminAffiliateAttributionDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    out.sort((a, b) => b.registeredAt - a.registeredAt);
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncAllAffiliateAttributionsToCloud(
  attributions: AffiliateReferralAttribution[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid || attributions.length === 0) return { syncedCount: 0 };

  const collectionPath = 'adminAffiliateAttributions';
  const existingById = new Map<string, Partial<CloudAdminAffiliateAttributionBackupPayload>>();
  try {
    const snap = await getDocs(
      query(collection(db, collectionPath), where('isAdminBackup', '==', true), limit(250))
    );
    for (const d of snap.docs) {
      existingById.set(d.id, d.data() as Partial<CloudAdminAffiliateAttributionBackupPayload>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  for (const attr of attributions.slice(0, 200)) {
    const payload = sanitizeAdminAffiliateAttributionForCloud(attr, uid);
    if (!payload) continue;
    const prev = existingById.get(payload.traderUserId);
    if (
      prev &&
      prev.ftdTriggered === payload.ftdTriggered &&
      prev.totalDeposited === payload.totalDeposited &&
      prev.liveTradesCount === payload.liveTradesCount &&
      prev.liveTurnover === payload.liveTurnover &&
      prev.commissionGenerated === payload.commissionGenerated
    ) {
      continue;
    }

    const ref = doc(db, collectionPath, payload.traderUserId);
    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const {
        traderUserId: _tuid,
        partnerId: _pid,
        registeredAt: _ra,
        ...updatable
      } = payload;
      batch.update(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, collectionPath);
    }
  }
  return { syncedCount };
}

export async function loadUserAccountsFromCloud(): Promise<CloudRestoredUserAccount[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'userAccounts';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('isUserAccount', '==', true), limit(250))
    );
    const out: CloudRestoredUserAccount[] = [];
    for (const d of snap.docs) {
      const item = cloudUserAccountDocToItem(d.data() as Record<string, unknown>);
      if (item) out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

export async function loadUserAccountFromCloud(
  uid?: string
): Promise<CloudRestoredUserAccount | null> {
  const currentUser = auth.currentUser;
  const targetUid = uid?.trim() || currentUser?.uid;
  if (!targetUid || !currentUser || currentUser.uid !== targetUid || !currentUser.emailVerified) {
    return null;
  }
  const path = `userAccounts/${targetUid}`;
  try {
    const snap = await getDoc(doc(db, 'userAccounts', targetUid));
    if (!snap.exists()) return null;
    return cloudUserAccountDocToItem(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserAccountToCloud(
  input: UserAccountCloudInput
): Promise<CloudRestoredUserAccount | null> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== input.uid || !currentUser.emailVerified) {
    return null;
  }
  const initialPayload = sanitizeUserAccountForCloud(input, currentUser.uid);
  if (!initialPayload) return null;

  const docPath = `userAccounts/${initialPayload.uid}`;
  const ref = doc(db, 'userAccounts', initialPayload.uid);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...initialPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid: initialPayload.uid,
        email: initialPayload.email,
        fullName: initialPayload.fullName,
        demoBalance: initialPayload.demoBalance,
        liveBalance: initialPayload.liveBalance,
        activeMode: initialPayload.activeMode,
        ledgerUpdatedAt: initialPayload.ledgerUpdatedAt,
        depositedMethodIds: initialPayload.depositedMethodIds ?? [],
      };
    }

    const existingItem = cloudUserAccountDocToItem(
      existingSnap.data() as Record<string, unknown>
    );
    let payload = initialPayload;
    if (existingItem && existingItem.ledgerUpdatedAt > payload.ledgerUpdatedAt) {
      // Never overwrite a newer cloud ledger snapshot with stale client/server state
      return existingItem;
    }
    if (
      existingItem &&
      existingItem.liveBalance > 0 &&
      payload.liveBalance === 0 &&
      !input.allowZeroLiveOverwrite
    ) {
      // Preserve existing non-zero cloud liveBalance when client has an unhydrated/demo/zero liveBalance
      payload = {
        ...payload,
        liveBalance: existingItem.liveBalance,
        ledgerUpdatedAt: Math.max(existingItem.ledgerUpdatedAt, payload.ledgerUpdatedAt),
      };
    }
    if (
      existingItem &&
      existingItem.liveBalance === payload.liveBalance &&
      existingItem.demoBalance === payload.demoBalance &&
      existingItem.activeMode === payload.activeMode &&
      existingItem.fullName === payload.fullName &&
      JSON.stringify(existingItem.depositedMethodIds) ===
        JSON.stringify(payload.depositedMethodIds ?? [])
    ) {
      return existingItem;
    }

    const { uid: _uid, email: _email, ...updatable } = payload;
    await updateDoc(ref, {
      ...updatable,
      updatedAt: serverTimestamp(),
    });
    return {
      uid: payload.uid,
      email: payload.email,
      fullName: payload.fullName,
      demoBalance: payload.demoBalance,
      liveBalance: payload.liveBalance,
      activeMode: payload.activeMode,
      ledgerUpdatedAt: payload.ledgerUpdatedAt,
      depositedMethodIds: payload.depositedMethodIds ?? [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
