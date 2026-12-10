import {
  ASSET_MAP,
  DEFAULT_ASSET_PAYOUTS,
  DEFAULT_OTC_CONTROLS,
  DEFAULT_PAYMENT_METHODS,
  OTC_SYMBOLS,
  inferPaymentMethodCategory,
  isValidAccountMode,
  isValidNotificationCategory,
  isValidOtcCandleSizeMode,
  isValidOtcControlMode,
  isValidOtcMarketPattern,
  isValidOtcSmoothnessMode,
  isValidPayoutPercent,
  isValidPromoCodeFormat,
  normalizePromoCode,
  type AccountMode,
  type AdminBroadcastNotification,
  type AssetPayoutMap,
  type AssetSymbol,
  type BonusPromoCode,
  type CryptoDepositRequest,
  type CryptoWithdrawalRequest,
  type NotificationCategory,
  type OtcControlMap,
  type OtcSymbol,
  type PaymentMethodCategory,
  type PaymentMethodConfig,
  type PaymentMethodKind,
  type RequestStatus,
} from './trading.ts';
import {
  isValidIdDocumentType,
  type IdDocumentType,
  type KycStatus,
  type KycSubmissionSummary,
} from './auth.ts';
import {
  DEFAULT_AFFILIATE_PROGRAM_SETTINGS,
  isValidPartnerCode,
  normalizeCampaignSlug,
  normalizePartnerCode,
  type AffiliateCommissionModel,
  type AffiliatePartner,
  type AffiliatePartnerStatus,
  type AffiliatePayoutRequest,
  type AffiliatePayoutStatus,
  type AffiliateProgramSettings,
  type AffiliateReferralAttribution,
} from './affiliate.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'shifatfx86@gmail.com';
export const AUTHORIZED_ADMIN_EMAILS = [
  'shifatfx86@gmail.com',
  'sadiaafrinakhi616@gmail.com',
] as const;

const ID_PATTERN = /^[a-zA-Z0-9_-]{2,40}$/;
const USER_ID_PATTERN = /^[a-zA-Z0-9_-]{2,64}$/;
const FIREBASE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

export interface CloudPaymentMethodPayload {
  id: string;
  label: string;
  networkName: string;
  address: string;
  minAmount: number;
  confirmations: string;
  enabled: boolean;
  allowDeposit: boolean;
  allowWithdraw: boolean;
  kind: PaymentMethodKind;
  hasCustomScanner: boolean;
  scannerUpdatedAt?: number;
  category?: PaymentMethodCategory;
  popular?: boolean;
  iconKey?: string;
  sortOrder?: number;
  isPublicCatalog: true;
  updatedByUid: string;
}

export interface CloudPlatformSettingsPayload {
  payouts: AssetPayoutMap;
  otcControls: OtcControlMap;
  isPublicCatalog: true;
  updatedByUid: string;
}

export interface CloudKycRegistryPayload {
  emailHash: string;
  kycStatus: 'VERIFIED' | 'UNVERIFIED';
  documentType?: IdDocumentType;
  maskedDocumentNumber?: string;
  issuingCountry?: string;
  verifiedAt?: number;
  isVerifiedRegistry: true;
  updatedByUid: string;
}

export interface AdminUserBackupInput {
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
  demoBalance: number;
  liveBalance: number;
  activeMode: AccountMode;
  ledgerUpdatedAt?: number;
  depositedMethodIds?: string[];
  /** Client/cloud-sync guard only; never written to Firestore document fields. */
  hasLiveDebitActivity?: boolean;
}

export interface CloudAdminUserBackupPayload {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  country: string;
  phone?: string;
  dateOfBirth?: string;
  kycStatus: KycStatus;
  demoBalance: number;
  liveBalance: number;
  activeMode: AccountMode;
  accountCreatedAt: number;
  documentType?: IdDocumentType;
  maskedDocumentNumber?: string;
  issuingCountry?: string;
  submittedAt?: number;
  ledgerUpdatedAt?: number;
  depositedMethodIds?: string[];
  isAdminBackup: true;
  updatedByUid: string;
}

export type WalletRequestKind = 'DEPOSIT' | 'WITHDRAWAL';

export interface AdminWalletRequestBackupInput {
  id: string;
  requestKind: WalletRequestKind;
  userId: string;
  userName: string;
  userEmail: string;
  methodId?: string;
  network: string;
  addressOrWallet: string;
  txHash?: string;
  promoCode?: string;
  bonusPercent?: number;
  bonusAmount?: number;
  amount: number;
  status: RequestStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewNote?: string;
}

export interface CloudWalletRequestBackupPayload {
  id: string;
  requestKind: WalletRequestKind;
  userId: string;
  userName: string;
  userEmail: string;
  methodId?: string;
  network: string;
  addressOrWallet: string;
  txHash?: string;
  promoCode?: string;
  bonusPercent?: number;
  bonusAmount?: number;
  amount: number;
  status: RequestStatus;
  requestCreatedAt: number;
  reviewedAt?: number;
  reviewNote?: string;
  isAdminBackup: true;
  updatedByUid: string;
}

export interface CloudRestoredWalletRequest {
  id: string;
  requestKind: WalletRequestKind;
  userId: string;
  userName: string;
  userEmail: string;
  methodId?: string;
  network: string;
  addressOrWallet: string;
  txHash?: string;
  promoCode?: string;
  bonusPercent?: number;
  bonusAmount?: number;
  amount: number;
  status: RequestStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewNote?: string;
}

export function toWalletRequestBackupInputs(params: {
  deposits: CryptoDepositRequest[];
  withdrawals: CryptoWithdrawalRequest[];
}): AdminWalletRequestBackupInput[] {
  const deposits: AdminWalletRequestBackupInput[] = params.deposits.map((d) => ({
    id: d.id,
    requestKind: 'DEPOSIT',
    userId: d.userId,
    userName: d.userName,
    userEmail: d.userEmail,
    methodId: d.methodId,
    network: d.network,
    addressOrWallet: d.walletAddress,
    txHash: d.txHash,
    promoCode: d.promoCode,
    bonusPercent: d.bonusPercent,
    bonusAmount: d.bonusAmount,
    amount: d.amount,
    status: d.status,
    createdAt: d.createdAt,
    reviewedAt: d.reviewedAt,
    reviewNote: d.reviewNote,
  }));
  const withdrawals: AdminWalletRequestBackupInput[] = params.withdrawals.map((w) => ({
    id: w.id,
    requestKind: 'WITHDRAWAL',
    userId: w.userId,
    userName: w.userName,
    userEmail: w.userEmail,
    methodId: w.methodId,
    network: w.network,
    addressOrWallet: w.destinationAddress,
    amount: w.amount,
    status: w.status,
    createdAt: w.createdAt,
    reviewedAt: w.reviewedAt,
    reviewNote: w.reviewNote,
  }));
  return [...deposits, ...withdrawals].sort((a, b) => b.createdAt - a.createdAt);
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

export function sanitizePaymentMethodForCloud(
  method: PaymentMethodConfig,
  uid: string,
  sortOrder = 0
): CloudPaymentMethodPayload | null {
  if (!ID_PATTERN.test(method.id)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const label = clampString(method.label, 60);
  const networkName = clampString(method.networkName, 80, 'Payment Channel');
  const address = clampString(method.address, 180);
  if (label.length < 2 || networkName.length < 2 || address.length < 4) return null;

  const minAmountNum = Number(method.minAmount);
  const minAmount =
    Number.isFinite(minAmountNum) && minAmountNum >= 1 && minAmountNum <= 10000
      ? Math.round(minAmountNum * 100) / 100
      : 10;

  const confirmations = clampString(method.confirmations, 100, 'Manual verification');
  const kind: PaymentMethodKind =
    method.kind === 'TRC20' || method.kind === 'BEP20' || method.kind === 'CUSTOM'
      ? method.kind
      : 'CUSTOM';

  const payload: CloudPaymentMethodPayload = {
    id: method.id,
    label,
    networkName,
    address,
    minAmount,
    confirmations: confirmations.length >= 2 ? confirmations : 'Manual verification',
    enabled: method.enabled !== false,
    allowDeposit: method.allowDeposit !== false,
    allowWithdraw: method.allowWithdraw !== false,
    kind,
    hasCustomScanner: Boolean(method.hasCustomScanner),
    category: inferPaymentMethodCategory(method),
    popular: Boolean(method.popular),
    sortOrder: Math.max(0, Math.min(1000, Math.round(sortOrder))),
    isPublicCatalog: true,
    updatedByUid: cleanUid,
  };

  if (
    typeof method.scannerUpdatedAt === 'number' &&
    Number.isFinite(method.scannerUpdatedAt) &&
    method.scannerUpdatedAt >= 0
  ) {
    payload.scannerUpdatedAt = Math.floor(method.scannerUpdatedAt);
  }
  if (typeof method.iconKey === 'string' && method.iconKey.trim().length > 0) {
    payload.iconKey = method.iconKey.trim().slice(0, 40);
  }

  return payload;
}

export function sanitizeWalletRequestBackupForCloud(
  req: AdminWalletRequestBackupInput,
  uid: string
): CloudWalletRequestBackupPayload | null {
  if (!REQUEST_ID_PATTERN.test(req.id)) return null;
  if (!USER_ID_PATTERN.test(req.userId)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const userName = clampString(req.userName, 80, 'Trader');
  const userEmail = clampString(req.userEmail, 160);
  const network = clampString(req.network, 80);
  const addressOrWallet = clampString(req.addressOrWallet, 180);
  if (userName.length < 1 || userEmail.length < 3 || network.length < 1) return null;

  const amountNum = Number(req.amount);
  if (!Number.isFinite(amountNum) || amountNum < 1 || amountNum > 100000) return null;

  const requestKind: WalletRequestKind =
    req.requestKind === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT';
  const status: RequestStatus =
    req.status === 'APPROVED' || req.status === 'REJECTED' ? req.status : 'PENDING';

  const payload: CloudWalletRequestBackupPayload = {
    id: req.id,
    requestKind,
    userId: req.userId,
    userName,
    userEmail,
    network,
    addressOrWallet,
    amount: Math.round(amountNum * 100) / 100,
    status,
    requestCreatedAt:
      typeof req.createdAt === 'number' && Number.isFinite(req.createdAt) && req.createdAt >= 0
        ? Math.floor(req.createdAt)
        : Date.now(),
    isAdminBackup: true,
    updatedByUid: cleanUid,
  };

  if (typeof req.methodId === 'string' && req.methodId.trim().length > 0) {
    payload.methodId = req.methodId.trim().slice(0, 40);
  }
  if (typeof req.txHash === 'string' && req.txHash.trim().length > 0) {
    payload.txHash = req.txHash.trim().slice(0, 160);
  }
  const promoCode = normalizePromoCode(req.promoCode);
  if (isValidPromoCodeFormat(promoCode)) {
    payload.promoCode = promoCode;
  }
  if (
    typeof req.bonusPercent === 'number' &&
    Number.isFinite(req.bonusPercent) &&
    req.bonusPercent >= 0 &&
    req.bonusPercent <= 500
  ) {
    payload.bonusPercent = Math.round(req.bonusPercent * 100) / 100;
  }
  if (
    typeof req.bonusAmount === 'number' &&
    Number.isFinite(req.bonusAmount) &&
    req.bonusAmount >= 0 &&
    req.bonusAmount <= 500000
  ) {
    payload.bonusAmount = Math.round(req.bonusAmount * 100) / 100;
  }
  if (
    typeof req.reviewedAt === 'number' &&
    Number.isFinite(req.reviewedAt) &&
    req.reviewedAt >= 0
  ) {
    payload.reviewedAt = Math.floor(req.reviewedAt);
  }
  const note = clampString(req.reviewNote, 200);
  if (note.length > 0) {
    payload.reviewNote = note;
  }

  return payload;
}

export function cloudWalletRequestDocToItem(
  raw: Record<string, unknown>
): CloudRestoredWalletRequest | null {
  const id = typeof raw.id === 'string' && REQUEST_ID_PATTERN.test(raw.id) ? raw.id : '';
  const userId =
    typeof raw.userId === 'string' && USER_ID_PATTERN.test(raw.userId) ? raw.userId : '';
  if (!id || !userId) return null;

  const requestKind: WalletRequestKind | null =
    raw.requestKind === 'DEPOSIT' || raw.requestKind === 'WITHDRAWAL' ? raw.requestKind : null;
  if (!requestKind) return null;

  const status: RequestStatus =
    raw.status === 'APPROVED' || raw.status === 'REJECTED' ? raw.status : 'PENDING';
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000) return null;

  const userName = clampString(raw.userName, 80, 'Trader');
  const userEmail = clampString(raw.userEmail, 160);
  const network = clampString(raw.network, 80);
  if (userName.length < 1 || userEmail.length < 3 || network.length < 1) return null;

  const promoCode = normalizePromoCode(raw.promoCode);
  const bonusPercentRaw = Number(raw.bonusPercent);
  const bonusAmountRaw = Number(raw.bonusAmount);

  return {
    id,
    requestKind,
    userId,
    userName,
    userEmail,
    methodId:
      typeof raw.methodId === 'string' && raw.methodId.trim().length > 0
        ? raw.methodId.trim().slice(0, 40)
        : undefined,
    network,
    addressOrWallet: clampString(raw.addressOrWallet, 180),
    txHash:
      typeof raw.txHash === 'string' && raw.txHash.trim().length > 0
        ? raw.txHash.trim().slice(0, 160)
        : undefined,
    promoCode: isValidPromoCodeFormat(promoCode) ? promoCode : undefined,
    bonusPercent:
      Number.isFinite(bonusPercentRaw) && bonusPercentRaw >= 0 && bonusPercentRaw <= 500
        ? Math.round(bonusPercentRaw * 100) / 100
        : undefined,
    bonusAmount:
      Number.isFinite(bonusAmountRaw) && bonusAmountRaw >= 0 && bonusAmountRaw <= 500000
        ? Math.round(bonusAmountRaw * 100) / 100
        : undefined,
    amount: Math.round(amount * 100) / 100,
    status,
    createdAt:
      typeof raw.requestCreatedAt === 'number' &&
      Number.isFinite(raw.requestCreatedAt) &&
      raw.requestCreatedAt >= 0
        ? Math.floor(raw.requestCreatedAt)
        : Date.now(),
    reviewedAt:
      typeof raw.reviewedAt === 'number' && Number.isFinite(raw.reviewedAt) && raw.reviewedAt >= 0
        ? Math.floor(raw.reviewedAt)
        : undefined,
    reviewNote:
      typeof raw.reviewNote === 'string' && raw.reviewNote.trim().length > 0
        ? raw.reviewNote.trim().slice(0, 200)
        : undefined,
  };
}

export function sanitizePlatformSettingsForCloud(params: {
  payouts: AssetPayoutMap;
  otcControls: OtcControlMap;
  uid: string;
}): CloudPlatformSettingsPayload | null {
  const cleanUid = clampString(params.uid, 128);
  if (!cleanUid) return null;

  const payouts: AssetPayoutMap = { ...DEFAULT_ASSET_PAYOUTS };
  for (const sym of Object.keys(ASSET_MAP) as AssetSymbol[]) {
    const rawVal = params.payouts[sym];
    if (isValidPayoutPercent(rawVal)) {
      payouts[sym] = Math.round(rawVal);
    }
  }

  const otcControls = Object.fromEntries(
    OTC_SYMBOLS.map((sym: OtcSymbol) => {
      const src = params.otcControls[sym] ?? DEFAULT_OTC_CONTROLS[sym];
      return [
        sym,
        {
          symbol: sym,
          enabled: typeof src.enabled === 'boolean' ? src.enabled : true,
          controlMode: isValidOtcControlMode(src.controlMode) ? src.controlMode : 'NEUTRAL',
          biasStrength:
            typeof src.biasStrength === 'number' &&
            Number.isFinite(src.biasStrength) &&
            src.biasStrength >= 1 &&
            src.biasStrength <= 5
              ? Math.round(src.biasStrength)
              : 4,
          marketPattern: isValidOtcMarketPattern(src.marketPattern)
            ? src.marketPattern
            : 'AUTO_MIXED',
          smoothnessMode: isValidOtcSmoothnessMode(src.smoothnessMode)
            ? src.smoothnessMode
            : 'ULTRA_SLOW',
          candleSizeMode: isValidOtcCandleSizeMode(src.candleSizeMode)
            ? src.candleSizeMode
            : 'MEDIUM',
        },
      ];
    })
  ) as OtcControlMap;

  return {
    payouts,
    otcControls,
    isPublicCatalog: true,
    updatedByUid: cleanUid,
  };
}

export function sanitizeKycRegistryForCloud(params: {
  emailHash: string;
  kycStatus: 'VERIFIED' | 'UNVERIFIED';
  documentType?: unknown;
  maskedDocumentNumber?: unknown;
  issuingCountry?: unknown;
  verifiedAt?: number;
  uid: string;
}): CloudKycRegistryPayload | null {
  const cleanHash = params.emailHash.trim().toLowerCase();
  if (!SHA256_HEX_PATTERN.test(cleanHash)) return null;
  const cleanUid = clampString(params.uid, 128);
  if (!cleanUid) return null;

  const payload: CloudKycRegistryPayload = {
    emailHash: cleanHash,
    kycStatus: params.kycStatus === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED',
    verifiedAt:
      typeof params.verifiedAt === 'number' && Number.isFinite(params.verifiedAt) && params.verifiedAt >= 0
        ? Math.floor(params.verifiedAt)
        : Date.now(),
    isVerifiedRegistry: true,
    updatedByUid: cleanUid,
  };

  if (isValidIdDocumentType(params.documentType)) {
    payload.documentType = params.documentType;
  }
  const masked = clampString(params.maskedDocumentNumber, 30);
  if (masked.length > 0) {
    payload.maskedDocumentNumber = masked;
  }
  const country = clampString(params.issuingCountry, 60);
  if (country.length > 0) {
    payload.issuingCountry = country;
  }

  return payload;
}

export function sanitizeAdminUserBackupForCloud(
  trader: AdminUserBackupInput,
  uid: string
): CloudAdminUserBackupPayload | null {
  if (!USER_ID_PATTERN.test(trader.id)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const fullName = clampString(trader.fullName, 80);
  const email = clampString(trader.email, 160);
  const passwordHash = clampString(trader.passwordHash, 220);
  const country = clampString(trader.country, 60, 'United States');

  if (fullName.length < 2 || email.length < 3 || passwordHash.length < 10) {
    return null;
  }

  const kycStatus: KycStatus =
    trader.kycStatus === 'VERIFIED' || trader.kycStatus === 'PENDING_REVIEW'
      ? trader.kycStatus
      : 'UNVERIFIED';

  const payload: CloudAdminUserBackupPayload = {
    id: trader.id,
    fullName,
    email,
    passwordHash,
    country,
    kycStatus,
    demoBalance:
      typeof trader.demoBalance === 'number' && Number.isFinite(trader.demoBalance) && trader.demoBalance >= 0
        ? Math.round(trader.demoBalance * 100) / 100
        : 10000,
    liveBalance:
      typeof trader.liveBalance === 'number' && Number.isFinite(trader.liveBalance) && trader.liveBalance >= 0
        ? Math.round(trader.liveBalance * 100) / 100
        : 0,
    activeMode: isValidAccountMode(trader.activeMode) ? trader.activeMode : 'DEMO',
    accountCreatedAt:
      typeof trader.createdAt === 'number' && Number.isFinite(trader.createdAt) && trader.createdAt >= 0
        ? Math.floor(trader.createdAt)
        : Date.now(),
    isAdminBackup: true,
    updatedByUid: cleanUid,
  };

  const phone = clampString(trader.phone, 40);
  if (phone.length > 0) payload.phone = phone;

  const dob = clampString(trader.dateOfBirth, 20);
  if (dob.length > 0) payload.dateOfBirth = dob;

  if (trader.kycSubmission) {
    if (isValidIdDocumentType(trader.kycSubmission.documentType)) {
      payload.documentType = trader.kycSubmission.documentType;
    }
    const masked = clampString(trader.kycSubmission.maskedDocumentNumber, 30);
    if (masked.length > 0) payload.maskedDocumentNumber = masked;
    const issuingCountry = clampString(trader.kycSubmission.issuingCountry, 60);
    if (issuingCountry.length > 0) payload.issuingCountry = issuingCountry;
    if (
      typeof trader.kycSubmission.submittedAt === 'number' &&
      Number.isFinite(trader.kycSubmission.submittedAt) &&
      trader.kycSubmission.submittedAt >= 0
    ) {
      payload.submittedAt = Math.floor(trader.kycSubmission.submittedAt);
    }
  }

  if (
    typeof trader.ledgerUpdatedAt === 'number' &&
    Number.isFinite(trader.ledgerUpdatedAt) &&
    trader.ledgerUpdatedAt >= 0
  ) {
    payload.ledgerUpdatedAt = Math.floor(trader.ledgerUpdatedAt);
  }
  if (Array.isArray(trader.depositedMethodIds)) {
    const cleanMethods = Array.from(
      new Set(
        trader.depositedMethodIds
          .filter((m): m is string => typeof m === 'string' && ID_PATTERN.test(m.trim()))
          .map((m) => m.trim().slice(0, 40))
      )
    ).slice(0, 20);
    if (cleanMethods.length > 0) {
      payload.depositedMethodIds = cleanMethods;
    }
  }

  return payload;
}

export function cloudMethodDocToConfig(
  raw: Record<string, unknown>
): (PaymentMethodConfig & { sortOrder?: number }) | null {
  const id = typeof raw.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : '';
  const label = clampString(raw.label, 60);
  const address = clampString(raw.address, 180);
  if (!id || label.length < 2 || address.length < 4) return null;

  const defaultMeta = DEFAULT_PAYMENT_METHODS.find((m) => m.id === id);
  const kind: PaymentMethodKind =
    raw.kind === 'TRC20' || raw.kind === 'BEP20' || raw.kind === 'CUSTOM'
      ? raw.kind
      : defaultMeta?.kind ?? 'CUSTOM';

  const cat: PaymentMethodCategory | undefined =
    raw.category === 'E_PAY' || raw.category === 'BANKS' || raw.category === 'CRYPTO'
      ? raw.category
      : defaultMeta?.category;

  const minRaw = Number(raw.minAmount);
  const minAmount =
    Number.isFinite(minRaw) && minRaw >= 1 && minRaw <= 10000
      ? Math.round(minRaw * 100) / 100
      : defaultMeta?.minAmount ?? 10;

  const item: PaymentMethodConfig & { sortOrder?: number } = {
    id,
    label,
    networkName: clampString(raw.networkName, 80, defaultMeta?.networkName ?? 'Payment Network'),
    address,
    minAmount,
    confirmations: clampString(
      raw.confirmations,
      100,
      defaultMeta?.confirmations ?? 'Manual verification'
    ),
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    allowDeposit: typeof raw.allowDeposit === 'boolean' ? raw.allowDeposit : true,
    allowWithdraw: typeof raw.allowWithdraw === 'boolean' ? raw.allowWithdraw : true,
    kind,
    hasCustomScanner: Boolean(raw.hasCustomScanner),
    scannerUpdatedAt:
      typeof raw.scannerUpdatedAt === 'number' && Number.isFinite(raw.scannerUpdatedAt)
        ? raw.scannerUpdatedAt
        : undefined,
    category: cat,
    popular: typeof raw.popular === 'boolean' ? raw.popular : defaultMeta?.popular,
    iconKey:
      typeof raw.iconKey === 'string' && raw.iconKey.trim()
        ? raw.iconKey.trim().slice(0, 40)
        : defaultMeta?.iconKey,
    sortOrder:
      typeof raw.sortOrder === 'number' && Number.isFinite(raw.sortOrder)
        ? raw.sortOrder
        : undefined,
  };
  item.category = inferPaymentMethodCategory(item);
  return item;
}

export function mergePaymentMethodsWithCloud(params: {
  localMethods: PaymentMethodConfig[];
  cloudMethods: Array<PaymentMethodConfig & { sortOrder?: number }>;
  hasLocalPaymentEdits: boolean;
}): PaymentMethodConfig[] {
  const { localMethods, cloudMethods, hasLocalPaymentEdits } = params;
  if (cloudMethods.length === 0) {
    return localMethods.map((m) => ({ ...m }));
  }

  const orderedCloud = [...cloudMethods].sort((a, b) => {
    const sa = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
    const sb = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
    return sa - sb;
  });

  if (hasLocalPaymentEdits) {
    // Keep active local modifications while backfilling any custom Cloud channels absent locally
    const localIds = new Set(localMethods.map((m) => m.id));
    const extras = orderedCloud
      .filter((cm) => !localIds.has(cm.id))
      .map(({ sortOrder: _omit, ...rest }) => rest);
    return [...localMethods.map((m) => ({ ...m })), ...extras];
  }

  const cloudMap = new Map<string, PaymentMethodConfig>();
  for (const raw of orderedCloud) {
    const { sortOrder: _omit, ...clean } = raw;
    cloudMap.set(clean.id, clean);
  }

  const merged: PaymentMethodConfig[] = [];
  const seenIds = new Set<string>();

  for (const local of localMethods) {
    const cloudMatch = cloudMap.get(local.id);
    if (cloudMatch) {
      merged.push({
        ...local,
        ...cloudMatch,
        hasCustomScanner: local.hasCustomScanner || cloudMatch.hasCustomScanner,
        scannerUpdatedAt: local.scannerUpdatedAt ?? cloudMatch.scannerUpdatedAt,
      });
    } else {
      merged.push({ ...local });
    }
    seenIds.add(local.id);
  }

  for (const raw of orderedCloud) {
    if (!seenIds.has(raw.id)) {
      const { sortOrder: _omit, ...clean } = raw;
      merged.push(clean);
      seenIds.add(raw.id);
    }
  }

  return merged;
}

export function isSamePaymentMethodCatalogData(
  a: PaymentMethodConfig,
  b: PaymentMethodConfig
): boolean {
  return (
    a.id === b.id &&
    a.label === b.label &&
    a.networkName === b.networkName &&
    a.address === b.address &&
    a.minAmount === b.minAmount &&
    a.confirmations === b.confirmations &&
    a.enabled === b.enabled &&
    a.allowDeposit === b.allowDeposit &&
    a.allowWithdraw === b.allowWithdraw &&
    a.kind === b.kind &&
    inferPaymentMethodCategory(a) === inferPaymentMethodCategory(b) &&
    Boolean(a.popular) === Boolean(b.popular)
  );
}

export interface CloudAdminNotificationPayload {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  sentAt: number;
  isPublicNotification: true;
  updatedByUid: string;
}

export function sanitizeNotificationForCloud(
  notif: AdminBroadcastNotification,
  uid: string
): CloudAdminNotificationPayload | null {
  if (!REQUEST_ID_PATTERN.test(notif.id)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const title = clampString(notif.title, 90);
  const message = clampString(notif.message, 600);
  if (title.length < 2 || message.length < 3) return null;

  const category: NotificationCategory = isValidNotificationCategory(notif.category)
    ? notif.category
    : 'INFO';

  return {
    id: notif.id,
    title,
    message,
    category,
    sentAt:
      typeof notif.createdAt === 'number' && Number.isFinite(notif.createdAt) && notif.createdAt >= 0
        ? Math.floor(notif.createdAt)
        : Date.now(),
    isPublicNotification: true,
    updatedByUid: cleanUid,
  };
}

export function cloudNotificationDocToItem(
  raw: Record<string, unknown>
): AdminBroadcastNotification | null {
  const id = typeof raw.id === 'string' && REQUEST_ID_PATTERN.test(raw.id) ? raw.id : '';
  if (!id) return null;
  const title = clampString(raw.title, 90);
  const message = clampString(raw.message, 600);
  if (title.length < 2 || message.length < 3) return null;

  const category: NotificationCategory = isValidNotificationCategory(raw.category)
    ? raw.category
    : 'INFO';
  const createdAt =
    typeof raw.sentAt === 'number' && Number.isFinite(raw.sentAt) && raw.sentAt >= 0
      ? Math.floor(raw.sentAt)
      : Date.now();

  return {
    id,
    title,
    message,
    category,
    createdAt,
  };
}

export interface CloudBonusCodePayload {
  id: string;
  code: string;
  bonusPercent: number;
  minDeposit: number;
  enabled: boolean;
  codeCreatedAt: number;
  codeUpdatedAt: number;
  isPublicPromo: true;
  updatedByUid: string;
}

export function sanitizeBonusCodeForCloud(
  promo: BonusPromoCode,
  uid: string
): CloudBonusCodePayload | null {
  if (!REQUEST_ID_PATTERN.test(promo.id)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const code = normalizePromoCode(promo.code);
  if (!isValidPromoCodeFormat(code)) return null;

  const pct = Number(promo.bonusPercent);
  if (!Number.isFinite(pct) || pct < 1 || pct > 500) return null;

  const minDep = Number(promo.minDeposit);
  const safeMinDep =
    Number.isFinite(minDep) && minDep >= 1 && minDep <= 100000
      ? Math.round(minDep * 100) / 100
      : 1;

  const now = Date.now();
  return {
    id: promo.id,
    code,
    bonusPercent: Math.round(pct * 100) / 100,
    minDeposit: safeMinDep,
    enabled: promo.enabled !== false,
    codeCreatedAt:
      typeof promo.createdAt === 'number' && Number.isFinite(promo.createdAt) && promo.createdAt >= 0
        ? Math.floor(promo.createdAt)
        : now,
    codeUpdatedAt:
      typeof promo.updatedAt === 'number' && Number.isFinite(promo.updatedAt) && promo.updatedAt >= 0
        ? Math.floor(promo.updatedAt)
        : now,
    isPublicPromo: true,
    updatedByUid: cleanUid,
  };
}

export function cloudBonusCodeDocToItem(
  raw: Record<string, unknown>
): BonusPromoCode | null {
  const id = typeof raw.id === 'string' && REQUEST_ID_PATTERN.test(raw.id) ? raw.id : '';
  if (!id) return null;

  const code = normalizePromoCode(raw.code);
  if (!isValidPromoCodeFormat(code)) return null;

  const pct = Number(raw.bonusPercent);
  if (!Number.isFinite(pct) || pct < 1 || pct > 500) return null;

  const minDep = Number(raw.minDeposit);
  const safeMinDep =
    Number.isFinite(minDep) && minDep >= 1 && minDep <= 100000
      ? Math.round(minDep * 100) / 100
      : 1;

  const now = Date.now();
  const createdAt =
    typeof raw.codeCreatedAt === 'number' && Number.isFinite(raw.codeCreatedAt) && raw.codeCreatedAt >= 0
      ? Math.floor(raw.codeCreatedAt)
      : now;
  const updatedAt =
    typeof raw.codeUpdatedAt === 'number' && Number.isFinite(raw.codeUpdatedAt) && raw.codeUpdatedAt >= 0
      ? Math.floor(raw.codeUpdatedAt)
      : createdAt;

  return {
    id,
    code,
    bonusPercent: Math.round(pct * 100) / 100,
    minDeposit: safeMinDep,
    enabled: raw.enabled !== false,
    createdAt,
    updatedAt,
  };
}

export interface CloudAffiliateProgramConfigPayload {
  enabled: boolean;
  defaultModel: AffiliateCommissionModel;
  subAffiliatePercent: number;
  minPayout: number;
  weeklyPayoutDay: string;
  autoApprovePartners: boolean;
  isPublicCatalog: true;
  updatedByUid: string;
}

export function sanitizeAffiliateProgramConfigForCloud(
  settings: AffiliateProgramSettings,
  uid: string
): CloudAffiliateProgramConfigPayload | null {
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const defaultModel: AffiliateCommissionModel =
    settings.defaultModel === 'REVSHARE' || settings.defaultModel === 'TURNOVER'
      ? settings.defaultModel
      : 'HYBRID';

  const subRaw = Number(settings.subAffiliatePercent);
  const subAffiliatePercent =
    Number.isFinite(subRaw) && subRaw >= 0 && subRaw <= 50
      ? Math.round(subRaw * 100) / 100
      : DEFAULT_AFFILIATE_PROGRAM_SETTINGS.subAffiliatePercent;

  const minRaw = Number(settings.minPayout);
  const minPayout =
    Number.isFinite(minRaw) && minRaw >= 1 && minRaw <= 10000
      ? Math.round(minRaw * 100) / 100
      : DEFAULT_AFFILIATE_PROGRAM_SETTINGS.minPayout;

  const weeklyPayoutDay = clampString(
    settings.weeklyPayoutDay,
    40,
    DEFAULT_AFFILIATE_PROGRAM_SETTINGS.weeklyPayoutDay
  );

  return {
    enabled: settings.enabled !== false,
    defaultModel,
    subAffiliatePercent,
    minPayout,
    weeklyPayoutDay: weeklyPayoutDay.length >= 2 ? weeklyPayoutDay : 'Every Tuesday',
    autoApprovePartners: settings.autoApprovePartners !== false,
    isPublicCatalog: true,
    updatedByUid: cleanUid,
  };
}

export function cloudAffiliateProgramConfigDocToItem(
  raw: Record<string, unknown>
): AffiliateProgramSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const defaultModel: AffiliateCommissionModel =
    raw.defaultModel === 'REVSHARE' || raw.defaultModel === 'TURNOVER'
      ? raw.defaultModel
      : 'HYBRID';

  const subRaw = Number(raw.subAffiliatePercent);
  const minRaw = Number(raw.minPayout);

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    defaultModel,
    subAffiliatePercent:
      Number.isFinite(subRaw) && subRaw >= 0 && subRaw <= 50
        ? Math.round(subRaw * 100) / 100
        : DEFAULT_AFFILIATE_PROGRAM_SETTINGS.subAffiliatePercent,
    minPayout:
      Number.isFinite(minRaw) && minRaw >= 1 && minRaw <= 10000
        ? Math.round(minRaw * 100) / 100
        : DEFAULT_AFFILIATE_PROGRAM_SETTINGS.minPayout,
    weeklyPayoutDay: clampString(
      raw.weeklyPayoutDay,
      40,
      DEFAULT_AFFILIATE_PROGRAM_SETTINGS.weeklyPayoutDay
    ),
    autoApprovePartners:
      typeof raw.autoApprovePartners === 'boolean' ? raw.autoApprovePartners : true,
  };
}

export interface CloudAdminAffiliateBackupPayload {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  partnerCode: string;
  status: AffiliatePartnerStatus;
  commissionModel: AffiliateCommissionModel;
  level: number;
  customRevSharePercent?: number | null;
  customTurnoverPercent?: number | null;
  parentPartnerId?: string;
  parentPartnerCode?: string;
  clicksCount: number;
  registrationsCount: number;
  ftdCount: number;
  totalDepositsAmount: number;
  totalTurnoverAmount: number;
  revShareEarned: number;
  turnoverEarned: number;
  subAffiliateEarned: number;
  manualAdjustment: number;
  totalWithdrawn: number;
  pendingWithdrawal: number;
  partnerCreatedAt: number;
  isAdminBackup: true;
  updatedByUid: string;
}

export function sanitizeAdminAffiliateForCloud(
  partner: AffiliatePartner,
  uid: string
): CloudAdminAffiliateBackupPayload | null {
  if (!USER_ID_PATTERN.test(partner.id)) return null;
  if (!USER_ID_PATTERN.test(partner.userId)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const fullName = clampString(partner.fullName, 80, 'Partner');
  const email = clampString(partner.email, 160);
  const partnerCode = normalizePartnerCode(partner.partnerCode);
  if (fullName.length < 1 || email.length < 3 || !isValidPartnerCode(partnerCode)) return null;

  const status: AffiliatePartnerStatus =
    partner.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
  const commissionModel: AffiliateCommissionModel =
    partner.commissionModel === 'REVSHARE' || partner.commissionModel === 'TURNOVER'
      ? partner.commissionModel
      : 'HYBRID';
  const levelNum = Math.round(Number(partner.level) || 1);
  const level = Math.max(1, Math.min(7, levelNum));

  const payload: CloudAdminAffiliateBackupPayload = {
    id: partner.id,
    userId: partner.userId,
    fullName,
    email,
    partnerCode,
    status,
    commissionModel,
    level,
    customRevSharePercent:
      typeof partner.customRevSharePercent === 'number' &&
      Number.isFinite(partner.customRevSharePercent) &&
      partner.customRevSharePercent >= 0 &&
      partner.customRevSharePercent <= 95
        ? Math.round(partner.customRevSharePercent * 100) / 100
        : null,
    customTurnoverPercent:
      typeof partner.customTurnoverPercent === 'number' &&
      Number.isFinite(partner.customTurnoverPercent) &&
      partner.customTurnoverPercent >= 0 &&
      partner.customTurnoverPercent <= 15
        ? Math.round(partner.customTurnoverPercent * 100) / 100
        : null,
    clicksCount: Math.max(0, Math.floor(Number(partner.clicksCount) || 0)),
    registrationsCount: Math.max(0, Math.floor(Number(partner.registrationsCount) || 0)),
    ftdCount: Math.max(0, Math.floor(Number(partner.ftdCount) || 0)),
    totalDepositsAmount: Math.max(0, Math.round((Number(partner.totalDepositsAmount) || 0) * 100) / 100),
    totalTurnoverAmount: Math.max(0, Math.round((Number(partner.totalTurnoverAmount) || 0) * 100) / 100),
    revShareEarned: Math.round((Number(partner.revShareEarned) || 0) * 100) / 100,
    turnoverEarned: Math.max(0, Math.round((Number(partner.turnoverEarned) || 0) * 100) / 100),
    subAffiliateEarned: Math.max(0, Math.round((Number(partner.subAffiliateEarned) || 0) * 100) / 100),
    manualAdjustment: Math.round((Number(partner.manualAdjustment) || 0) * 100) / 100,
    totalWithdrawn: Math.max(0, Math.round((Number(partner.totalWithdrawn) || 0) * 100) / 100),
    pendingWithdrawal: Math.max(0, Math.round((Number(partner.pendingWithdrawal) || 0) * 100) / 100),
    partnerCreatedAt:
      typeof partner.createdAt === 'number' && Number.isFinite(partner.createdAt) && partner.createdAt >= 0
        ? Math.floor(partner.createdAt)
        : Date.now(),
    isAdminBackup: true,
    updatedByUid: cleanUid,
  };

  if (typeof partner.parentPartnerId === 'string' && partner.parentPartnerId.trim().length > 0) {
    payload.parentPartnerId = partner.parentPartnerId.trim().slice(0, 64);
  }
  const parentCode = normalizePartnerCode(partner.parentPartnerCode);
  if (isValidPartnerCode(parentCode)) {
    payload.parentPartnerCode = parentCode;
  }

  return payload;
}

export function cloudAdminAffiliateDocToItem(
  raw: Record<string, unknown>
): AffiliatePartner | null {
  const id = typeof raw.id === 'string' && USER_ID_PATTERN.test(raw.id) ? raw.id : '';
  const userId = typeof raw.userId === 'string' && USER_ID_PATTERN.test(raw.userId) ? raw.userId : '';
  const partnerCode = normalizePartnerCode(raw.partnerCode);
  const fullName = clampString(raw.fullName, 80, 'Partner');
  const email = clampString(raw.email, 160);
  if (!id || !userId || !isValidPartnerCode(partnerCode) || email.length < 3) return null;

  const status: AffiliatePartnerStatus =
    raw.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
  const commissionModel: AffiliateCommissionModel =
    raw.commissionModel === 'REVSHARE' || raw.commissionModel === 'TURNOVER'
      ? raw.commissionModel
      : 'HYBRID';
  const level = Math.max(1, Math.min(7, Math.round(Number(raw.level) || 1)));
  const createdAt =
    typeof raw.partnerCreatedAt === 'number' &&
    Number.isFinite(raw.partnerCreatedAt) &&
    raw.partnerCreatedAt >= 0
      ? Math.floor(raw.partnerCreatedAt)
      : Date.now();

  return {
    id,
    userId,
    fullName,
    email,
    partnerCode,
    status,
    commissionModel,
    level,
    customRevSharePercent:
      typeof raw.customRevSharePercent === 'number' &&
      Number.isFinite(raw.customRevSharePercent) &&
      raw.customRevSharePercent >= 0 &&
      raw.customRevSharePercent <= 95
        ? Math.round(raw.customRevSharePercent * 100) / 100
        : null,
    customTurnoverPercent:
      typeof raw.customTurnoverPercent === 'number' &&
      Number.isFinite(raw.customTurnoverPercent) &&
      raw.customTurnoverPercent >= 0 &&
      raw.customTurnoverPercent <= 15
        ? Math.round(raw.customTurnoverPercent * 100) / 100
        : null,
    parentPartnerId:
      typeof raw.parentPartnerId === 'string' && raw.parentPartnerId.trim().length > 0
        ? raw.parentPartnerId.trim().slice(0, 64)
        : null,
    parentPartnerCode:
      typeof raw.parentPartnerCode === 'string' && isValidPartnerCode(normalizePartnerCode(raw.parentPartnerCode))
        ? normalizePartnerCode(raw.parentPartnerCode)
        : null,
    clicksCount: Math.max(0, Math.floor(Number(raw.clicksCount) || 0)),
    registrationsCount: Math.max(0, Math.floor(Number(raw.registrationsCount) || 0)),
    ftdCount: Math.max(0, Math.floor(Number(raw.ftdCount) || 0)),
    totalDepositsAmount: Math.max(0, Math.round((Number(raw.totalDepositsAmount) || 0) * 100) / 100),
    totalTurnoverAmount: Math.max(0, Math.round((Number(raw.totalTurnoverAmount) || 0) * 100) / 100),
    revShareEarned: Math.round((Number(raw.revShareEarned) || 0) * 100) / 100,
    turnoverEarned: Math.max(0, Math.round((Number(raw.turnoverEarned) || 0) * 100) / 100),
    subAffiliateEarned: Math.max(0, Math.round((Number(raw.subAffiliateEarned) || 0) * 100) / 100),
    manualAdjustment: Math.round((Number(raw.manualAdjustment) || 0) * 100) / 100,
    totalWithdrawn: Math.max(0, Math.round((Number(raw.totalWithdrawn) || 0) * 100) / 100),
    pendingWithdrawal: Math.max(0, Math.round((Number(raw.pendingWithdrawal) || 0) * 100) / 100),
    campaigns: [],
    createdAt,
    updatedAt: createdAt,
  };
}

export interface CloudAdminAffiliatePayoutBackupPayload {
  id: string;
  partnerId: string;
  userId: string;
  partnerName: string;
  partnerEmail: string;
  partnerCode: string;
  methodId: string;
  network: string;
  destinationAddress: string;
  amount: number;
  status: AffiliatePayoutStatus;
  requestCreatedAt: number;
  reviewedAt?: number;
  reviewNote?: string;
  isAdminBackup: true;
  updatedByUid: string;
}

export function sanitizeAdminAffiliatePayoutForCloud(
  payout: AffiliatePayoutRequest,
  uid: string
): CloudAdminAffiliatePayoutBackupPayload | null {
  if (!REQUEST_ID_PATTERN.test(payout.id)) return null;
  if (!USER_ID_PATTERN.test(payout.partnerId)) return null;
  if (!USER_ID_PATTERN.test(payout.userId)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const partnerName = clampString(payout.partnerName, 80, 'Partner');
  const partnerEmail = clampString(payout.partnerEmail, 160);
  const partnerCode = normalizePartnerCode(payout.partnerCode);
  const methodId = clampString(payout.methodId, 40);
  const network = clampString(payout.network, 80);
  const destinationAddress = clampString(payout.destinationAddress, 180);
  if (
    partnerName.length < 1 ||
    partnerEmail.length < 3 ||
    !isValidPartnerCode(partnerCode) ||
    methodId.length < 1 ||
    network.length < 1 ||
    destinationAddress.length < 3
  ) {
    return null;
  }

  const amount = Number(payout.amount);
  if (!Number.isFinite(amount) || amount < 1 || amount > 500000) return null;

  const status: AffiliatePayoutStatus =
    payout.status === 'APPROVED' || payout.status === 'REJECTED' ? payout.status : 'PENDING';

  const payload: CloudAdminAffiliatePayoutBackupPayload = {
    id: payout.id,
    partnerId: payout.partnerId,
    userId: payout.userId,
    partnerName,
    partnerEmail,
    partnerCode,
    methodId,
    network,
    destinationAddress,
    amount: Math.round(amount * 100) / 100,
    status,
    requestCreatedAt:
      typeof payout.createdAt === 'number' && Number.isFinite(payout.createdAt) && payout.createdAt >= 0
        ? Math.floor(payout.createdAt)
        : Date.now(),
    isAdminBackup: true,
    updatedByUid: cleanUid,
  };

  if (typeof payout.reviewedAt === 'number' && Number.isFinite(payout.reviewedAt) && payout.reviewedAt >= 0) {
    payload.reviewedAt = Math.floor(payout.reviewedAt);
  }
  const note = clampString(payout.reviewNote, 200);
  if (note.length > 0) {
    payload.reviewNote = note;
  }

  return payload;
}

export function cloudAdminAffiliatePayoutDocToItem(
  raw: Record<string, unknown>
): AffiliatePayoutRequest | null {
  const id = typeof raw.id === 'string' && REQUEST_ID_PATTERN.test(raw.id) ? raw.id : '';
  const partnerId = typeof raw.partnerId === 'string' && USER_ID_PATTERN.test(raw.partnerId) ? raw.partnerId : '';
  const userId = typeof raw.userId === 'string' && USER_ID_PATTERN.test(raw.userId) ? raw.userId : '';
  const partnerCode = normalizePartnerCode(raw.partnerCode);
  const amount = Number(raw.amount);
  if (!id || !partnerId || !userId || !isValidPartnerCode(partnerCode) || !Number.isFinite(amount) || amount < 1) {
    return null;
  }

  const status: AffiliatePayoutStatus =
    raw.status === 'APPROVED' || raw.status === 'REJECTED' ? raw.status : 'PENDING';

  return {
    id,
    partnerId,
    userId,
    partnerName: clampString(raw.partnerName, 80, 'Partner'),
    partnerEmail: clampString(raw.partnerEmail, 160),
    partnerCode,
    methodId: clampString(raw.methodId, 40),
    network: clampString(raw.network, 80),
    destinationAddress: clampString(raw.destinationAddress, 180),
    amount: Math.round(amount * 100) / 100,
    status,
    createdAt:
      typeof raw.requestCreatedAt === 'number' &&
      Number.isFinite(raw.requestCreatedAt) &&
      raw.requestCreatedAt >= 0
        ? Math.floor(raw.requestCreatedAt)
        : Date.now(),
    reviewedAt:
      typeof raw.reviewedAt === 'number' && Number.isFinite(raw.reviewedAt) && raw.reviewedAt >= 0
        ? Math.floor(raw.reviewedAt)
        : undefined,
    reviewNote:
      typeof raw.reviewNote === 'string' && raw.reviewNote.trim().length > 0
        ? raw.reviewNote.trim().slice(0, 200)
        : undefined,
  };
}

export interface CloudAdminAffiliateAttributionBackupPayload {
  traderUserId: string;
  traderNameMasked: string;
  traderEmailMasked: string;
  partnerId: string;
  partnerCode: string;
  campaignId?: string;
  campaignSlug?: string;
  registeredAt: number;
  ftdTriggered: boolean;
  ftdAt?: number;
  totalDeposited: number;
  liveTradesCount: number;
  liveTurnover: number;
  commissionGenerated: number;
  isAdminBackup: true;
  updatedByUid: string;
}

export function sanitizeAdminAffiliateAttributionForCloud(
  attr: AffiliateReferralAttribution,
  uid: string
): CloudAdminAffiliateAttributionBackupPayload | null {
  if (!USER_ID_PATTERN.test(attr.traderUserId)) return null;
  if (!USER_ID_PATTERN.test(attr.partnerId)) return null;
  const cleanUid = clampString(uid, 128);
  if (!cleanUid) return null;

  const partnerCode = normalizePartnerCode(attr.partnerCode);
  const traderNameMasked = clampString(attr.traderNameMasked, 80, 'Trader');
  const traderEmailMasked = clampString(attr.traderEmailMasked, 160, '***');
  if (!isValidPartnerCode(partnerCode) || traderNameMasked.length < 1 || traderEmailMasked.length < 3) {
    return null;
  }

  const payload: CloudAdminAffiliateAttributionBackupPayload = {
    traderUserId: attr.traderUserId,
    traderNameMasked,
    traderEmailMasked,
    partnerId: attr.partnerId,
    partnerCode,
    registeredAt:
      typeof attr.registeredAt === 'number' && Number.isFinite(attr.registeredAt) && attr.registeredAt >= 0
        ? Math.floor(attr.registeredAt)
        : Date.now(),
    ftdTriggered: Boolean(attr.ftdTriggered),
    totalDeposited: Math.max(0, Math.round((Number(attr.totalDeposited) || 0) * 100) / 100),
    liveTradesCount: Math.max(0, Math.floor(Number(attr.liveTradesCount) || 0)),
    liveTurnover: Math.max(0, Math.round((Number(attr.liveTurnover) || 0) * 100) / 100),
    commissionGenerated: Math.round((Number(attr.commissionGenerated) || 0) * 100) / 100,
    isAdminBackup: true,
    updatedByUid: cleanUid,
  };

  if (typeof attr.campaignId === 'string' && attr.campaignId.trim().length > 0) {
    payload.campaignId = attr.campaignId.trim().slice(0, 64);
  }
  const slug = normalizeCampaignSlug(attr.campaignSlug);
  if (slug.length > 0) {
    payload.campaignSlug = slug.slice(0, 40);
  }
  if (typeof attr.ftdAt === 'number' && Number.isFinite(attr.ftdAt) && attr.ftdAt >= 0) {
    payload.ftdAt = Math.floor(attr.ftdAt);
  }

  return payload;
}

export function cloudAdminAffiliateAttributionDocToItem(
  raw: Record<string, unknown>
): AffiliateReferralAttribution | null {
  const traderUserId =
    typeof raw.traderUserId === 'string' && USER_ID_PATTERN.test(raw.traderUserId)
      ? raw.traderUserId
      : '';
  const partnerId =
    typeof raw.partnerId === 'string' && USER_ID_PATTERN.test(raw.partnerId)
      ? raw.partnerId
      : '';
  const partnerCode = normalizePartnerCode(raw.partnerCode);
  if (!traderUserId || !partnerId || !isValidPartnerCode(partnerCode)) return null;

  return {
    traderUserId,
    traderNameMasked: clampString(raw.traderNameMasked, 80, 'Trader'),
    traderEmailMasked: clampString(raw.traderEmailMasked, 160, '***'),
    partnerId,
    partnerCode,
    campaignId:
      typeof raw.campaignId === 'string' && raw.campaignId.trim().length > 0
        ? raw.campaignId.trim().slice(0, 64)
        : undefined,
    campaignSlug:
      typeof raw.campaignSlug === 'string' && normalizeCampaignSlug(raw.campaignSlug).length > 0
        ? normalizeCampaignSlug(raw.campaignSlug)
        : undefined,
    registeredAt:
      typeof raw.registeredAt === 'number' &&
      Number.isFinite(raw.registeredAt) &&
      raw.registeredAt >= 0
        ? Math.floor(raw.registeredAt)
        : Date.now(),
    ftdTriggered: Boolean(raw.ftdTriggered),
    ftdAt:
      typeof raw.ftdAt === 'number' && Number.isFinite(raw.ftdAt) && raw.ftdAt >= 0
        ? Math.floor(raw.ftdAt)
        : undefined,
    totalDeposited: Math.max(0, Math.round((Number(raw.totalDeposited) || 0) * 100) / 100),
    liveTradesCount: Math.max(0, Math.floor(Number(raw.liveTradesCount) || 0)),
    liveTurnover: Math.max(0, Math.round((Number(raw.liveTurnover) || 0) * 100) / 100),
    commissionGenerated: Math.round((Number(raw.commissionGenerated) || 0) * 100) / 100,
  };
}

export interface UserAccountCloudInput {
  uid: string;
  email: string;
  fullName: string;
  demoBalance: number;
  liveBalance: number;
  activeMode: AccountMode;
  ledgerUpdatedAt?: number;
  depositedMethodIds?: string[];
  /** Client/cloud-sync guard only; never written to Firestore document fields. */
  allowZeroLiveOverwrite?: boolean;
}

export interface CloudUserAccountPayload {
  uid: string;
  email: string;
  fullName: string;
  demoBalance: number;
  liveBalance: number;
  activeMode: AccountMode;
  ledgerUpdatedAt: number;
  depositedMethodIds?: string[];
  isUserAccount: true;
  updatedByUid: string;
}

export interface CloudRestoredUserAccount {
  uid: string;
  email: string;
  fullName: string;
  demoBalance: number;
  liveBalance: number;
  activeMode: AccountMode;
  ledgerUpdatedAt: number;
  depositedMethodIds: string[];
}

export function sanitizeUserAccountForCloud(
  input: UserAccountCloudInput,
  authUid: string
): CloudUserAccountPayload | null {
  const cleanAuthUid = clampString(authUid, 128);
  const cleanUid = clampString(input.uid, 128);
  if (!cleanAuthUid || !cleanUid || cleanAuthUid !== cleanUid) return null;
  if (!FIREBASE_UID_PATTERN.test(cleanUid)) return null;

  const email = clampString(input.email, 160).toLowerCase();
  const fullName = clampString(input.fullName, 80);
  if (email.length < 3 || !email.includes('@') || fullName.length < 2) return null;

  const demoRaw = Number(input.demoBalance);
  const liveRaw = Number(input.liveBalance);
  const demoBalance =
    Number.isFinite(demoRaw) && demoRaw >= 0 && demoRaw <= 100000000
      ? Math.round(demoRaw * 100) / 100
      : 10000;
  const liveBalance =
    Number.isFinite(liveRaw) && liveRaw >= 0 && liveRaw <= 100000000
      ? Math.round(liveRaw * 100) / 100
      : 0;
  const ledgerUpdatedAt =
    typeof input.ledgerUpdatedAt === 'number' &&
    Number.isFinite(input.ledgerUpdatedAt) &&
    input.ledgerUpdatedAt >= 0
      ? Math.floor(input.ledgerUpdatedAt)
      : Date.now();

  const payload: CloudUserAccountPayload = {
    uid: cleanUid,
    email,
    fullName,
    demoBalance,
    liveBalance,
    activeMode: isValidAccountMode(input.activeMode) ? input.activeMode : 'DEMO',
    ledgerUpdatedAt,
    isUserAccount: true,
    updatedByUid: cleanAuthUid,
  };

  if (Array.isArray(input.depositedMethodIds)) {
    const cleanMethods = Array.from(
      new Set(
        input.depositedMethodIds
          .filter((m): m is string => typeof m === 'string' && ID_PATTERN.test(m.trim()))
          .map((m) => m.trim().slice(0, 40))
      )
    ).slice(0, 20);
    if (cleanMethods.length > 0) {
      payload.depositedMethodIds = cleanMethods;
    }
  }

  return payload;
}

export function cloudUserAccountDocToItem(
  raw: Record<string, unknown>
): CloudRestoredUserAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const uid = clampString(raw.uid, 128);
  const email = clampString(raw.email, 160).toLowerCase();
  const fullName = clampString(raw.fullName, 80);
  if (!uid || !FIREBASE_UID_PATTERN.test(uid) || email.length < 3 || fullName.length < 1) {
    return null;
  }

  const demoRaw = Number(raw.demoBalance);
  const liveRaw = Number(raw.liveBalance);
  const demoBalance =
    Number.isFinite(demoRaw) && demoRaw >= 0 ? Math.round(demoRaw * 100) / 100 : 10000;
  const liveBalance =
    Number.isFinite(liveRaw) && liveRaw >= 0 ? Math.round(liveRaw * 100) / 100 : 0;
  const ledgerUpdatedAt =
    typeof raw.ledgerUpdatedAt === 'number' &&
    Number.isFinite(raw.ledgerUpdatedAt) &&
    raw.ledgerUpdatedAt >= 0
      ? Math.floor(raw.ledgerUpdatedAt)
      : 0;

  return {
    uid,
    email,
    fullName,
    demoBalance,
    liveBalance,
    activeMode: isValidAccountMode(raw.activeMode) ? raw.activeMode : 'DEMO',
    ledgerUpdatedAt,
    depositedMethodIds: Array.isArray(raw.depositedMethodIds)
      ? raw.depositedMethodIds.filter((m): m is string => typeof m === 'string')
      : [],
  };
}


