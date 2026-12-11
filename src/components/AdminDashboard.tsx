import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Award,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileCheck2,
  Handshake,
  ImagePlus,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  Megaphone,
  Percent,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Tag,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  ASSETS,
  ASSET_MAP,
  DEFAULT_ASSET_PAYOUTS,
  DEFAULT_OTC_CONTROLS,
  OTC_SYMBOLS,
  formatAssetPrice,
  formatCurrency,
  inferPaymentMethodCategory,
  type AdminBroadcastNotification,
  type AssetPayoutMap,
  type AssetSymbol,
  type BonusPromoCode,
  type CryptoDepositRequest,
  type CryptoWithdrawalRequest,
  type NotificationCategory,
  type OtcCandleSizeMode,
  type OtcControlMap,
  type OtcControlMode,
  type OtcLiveExposure,
  type OtcMarketPattern,
  type OtcSmoothnessMode,
  type OtcSymbol,
  type PaymentMethodCategory,
  type PaymentMethodConfig,
} from '../shared/trading';
import {
  DOCUMENT_TYPE_LABELS,
  filterAdminTraders,
  type AdminTraderSummary,
} from '../shared/auth';
import {
  DEFAULT_OTP_SECURITY_SETTINGS,
  formatEmailDollarAmount,
  type EmailOutboxEntry,
  type EmailTransportStatus,
  type OtpSecuritySettings,
} from '../shared/emailAlerts';
import {
  AFFILIATE_TIERS,
  DEFAULT_AFFILIATE_PROGRAM_SETTINGS,
  type AffiliateCommissionModel,
  type AffiliatePartner,
  type AffiliatePartnerStatus,
  type AffiliatePayoutRequest,
  type AffiliateProgramSettings,
  type AffiliateReferralAttribution,
} from '../shared/affiliate';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type AdminUserBackupInput,
  type AdminWalletRequestBackupInput,
} from '../shared/firestorePayload';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  FirebasePopupAuthError,
  buildFirebaseAuthorizedDomainsUrl,
} from '../shared/firebaseAuthHelpers';
import {
  deleteBonusCodeFromCloud,
  deleteNotificationFromCloud,
  deletePaymentMethodFromCloud,
  loadAdminUsersFromCloud,
  loadAffiliateAttributionsFromCloud,
  loadAffiliatePayoutsFromCloud,
  loadAffiliateProgramConfigFromCloud,
  loadAffiliatesFromCloud,
  loadBonusCodesFromCloud,
  loadNotificationsFromCloud,
  loadPaymentMethodsFromCloud,
  loadPlatformSettingsFromCloud,
  loadUserAccountsFromCloud,
  loadWalletRequestsFromCloud,
  saveAffiliateProgramConfigToCloud,
  saveBonusCodeToCloud,
  saveKycRegistryToCloud,
  saveNotificationToCloud,
  savePaymentMethodToCloud,
  savePlatformSettingsToCloud,
  signInAdminWithGoogle,
  signOutAdminFirebase,
  subscribeFirebaseAdminAuth,
  syncAdminUsersToCloud,
  syncAllAffiliateAttributionsToCloud,
  syncAllAffiliatePayoutsToCloud,
  syncAllAffiliatesToCloud,
  syncAllBonusCodesToCloud,
  syncAllNotificationsToCloud,
  syncAllPaymentMethodsToCloud,
  syncWalletRequestsToCloud,
} from '../utils/firebaseConfigStore';
import { Logo } from './Logo';
import { CurrencyPairBadge } from './CurrencyPairBadge';
import { hasExternalApiBase, parseApiResponse, resolveApiUrl } from '../utils/apiClient';

interface PlatformVolumeStats {
  totalPlatformVolume: number;
  liveTradingVolume: number;
  demoTradingVolume: number;
  totalTradesCount: number;
  totalApprovedDeposits: number;
  totalApprovedWithdrawals: number;
  pendingDepositsCount: number;
  pendingDepositsAmount: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmount: number;
  registeredUsersCount: number;
}

interface AdminAffiliatePartnerRow extends AffiliatePartner {
  effectiveRates: {
    level: number;
    tierName: string;
    revSharePercent: number;
    turnoverPercent: number;
  };
  earnings: {
    grossCommission: number;
    availableBalance: number;
  };
  subAffiliatesCount: number;
}

interface AdminAffiliateOverviewData {
  settings: AffiliateProgramSettings;
  partners: AdminAffiliatePartnerRow[];
  payouts: AffiliatePayoutRequest[];
  attributions: AffiliateReferralAttribution[];
  summary: {
    totalPartners: number;
    activePartners: number;
    totalClicks: number;
    totalRegistrations: number;
    totalFtds: number;
    totalGrossCommissions: number;
    pendingPayoutsCount: number;
    pendingPayoutsAmount: number;
  };
}

interface AdminDashboardProps {
  userSessionToken?: string | null;
  onBackToTrade: () => void;
  onPayoutsUpdated: (payouts: AssetPayoutMap) => void;
  onOtcControlsUpdated?: (controls: OtcControlMap) => void;
  onPaymentMethodsUpdated: (methods: PaymentMethodConfig[]) => void;
  onNotificationsUpdated?: (notifications: AdminBroadcastNotification[]) => void;
  onOtpSettingsUpdated?: (settings: OtpSecuritySettings) => void;
  onWalletUpdated: () => Promise<void>;
}

type AdminTab =
  | 'deposits'
  | 'withdrawals'
  | 'traders'
  | 'affiliates'
  | 'otc'
  | 'methods'
  | 'payouts'
  | 'bonuses'
  | 'notifications'
  | 'emails';

interface MethodDraft {
  label: string;
  networkName: string;
  address: string;
  minAmount: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.readAsDataURL(file);
  });
}

function formatMethodLabel(network: string): string {
  return network === 'TRC20' || network === 'BEP20' ? `USDT (${network})` : network;
}

const ADMIN_TAB_UNLOCKED_KEY = 'ot_admin_tab_unlocked';
const DEFAULT_IDLE_LOCK_MS = 10 * 60 * 1000;

function markAdminTabUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      window.sessionStorage.setItem(ADMIN_TAB_UNLOCKED_KEY, '1');
    } else {
      window.sessionStorage.removeItem(ADMIN_TAB_UNLOCKED_KEY);
    }
  } catch {
    // Ignore storage access failures in restricted environments
  }
}

function isAdminTabMarkedUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(ADMIN_TAB_UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

let activeUserSessionToken: string | null = null;

function adminFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (activeUserSessionToken && !headers.has('X-User-Authorization')) {
    headers.set('X-User-Authorization', `Bearer ${activeUserSessionToken}`);
  }
  return fetch(resolveApiUrl(path), {
    ...init,
    headers,
    credentials: hasExternalApiBase() ? 'include' : 'same-origin',
  });
}

async function readAdminJson<T>(res: Response, fallbackError: string): Promise<T> {
  const parsed = await parseApiResponse<T>(res, fallbackError);
  if (!parsed.ok || !parsed.data) {
    throw new Error(parsed.error ?? fallbackError);
  }
  return parsed.data;
}

function fireAdminLogoutBeacon(bearerToken?: string | null): void {
  markAdminTabUnlocked(false);
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  void adminFetch('/api/admin/logout', {
    method: 'POST',
    headers,
    keepalive: true,
  }).catch(() => {
    // Ignore transient network errors during unload/unmount
  });
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  userSessionToken,
  onBackToTrade,
  onPayoutsUpdated,
  onOtcControlsUpdated,
  onPaymentMethodsUpdated,
  onNotificationsUpdated,
  onOtpSettingsUpdated,
  onWalletUpdated,
}) => {
  activeUserSessionToken = userSessionToken ?? null;
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;
  const [idleTimeoutMs, setIdleTimeoutMs] = useState<number>(DEFAULT_IDLE_LOCK_MS);
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState(false);

  // Auth form state
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>('deposits');
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [loadingData, setLoadingData] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const [stats, setStats] = useState<PlatformVolumeStats | null>(null);
  const [deposits, setDeposits] = useState<CryptoDepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<CryptoWithdrawalRequest[]>([]);
  const [traders, setTraders] = useState<AdminTraderSummary[]>([]);
  const [traderSearch, setTraderSearch] = useState('');
  const [inspectingTrader, setInspectingTrader] = useState<AdminTraderSummary | null>(null);
  const [kycPreviewUrls, setKycPreviewUrls] = useState<{
    front?: string;
    back?: string;
  }>({});

  // Payment methods & scanner state
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>([]);
  const [methodDrafts, setMethodDrafts] = useState<Record<string, MethodDraft>>({});
  const [methodBusyId, setMethodBusyId] = useState<string | null>(null);
  const [methodCategoryFilter, setMethodCategoryFilter] = useState<'ALL' | 'POPULAR' | PaymentMethodCategory>('ALL');
  const [methodSearch, setMethodSearch] = useState('');

  // Add payment method state
  const [newLabel, setNewLabel] = useState('');
  const [newNetworkName, setNewNetworkName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newMinAmount, setNewMinAmount] = useState('10');
  const [newCategory, setNewCategory] = useState<PaymentMethodCategory>('CRYPTO');
  const [newPopular, setNewPopular] = useState(false);
  const [newAllowDeposit, setNewAllowDeposit] = useState(true);
  const [newAllowWithdraw, setNewAllowWithdraw] = useState(true);
  const [newScannerDataUrl, setNewScannerDataUrl] = useState<string | null>(null);
  const [creatingMethod, setCreatingMethod] = useState(false);

  // Market payout percentages state
  const [payoutDraft, setPayoutDraft] = useState<Record<AssetSymbol, string>>(
    () =>
      Object.fromEntries(
        ASSETS.map((a) => [a.symbol, String(DEFAULT_ASSET_PAYOUTS[a.symbol])])
      ) as Record<AssetSymbol, string>
  );
  const [bulkPayout, setBulkPayout] = useState('88');
  const [savingPayouts, setSavingPayouts] = useState(false);

  // OTC market controls state
  const [otcControls, setOtcControls] = useState<OtcControlMap>({ ...DEFAULT_OTC_CONTROLS });
  const [otcExposures, setOtcExposures] = useState<OtcLiveExposure[]>([]);
  const [otcBusySymbol, setOtcBusySymbol] = useState<OtcSymbol | null>(null);

  // Broadcast notifications state
  const [notifications, setNotifications] = useState<AdminBroadcastNotification[]>([]);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifCategory, setNotifCategory] = useState<NotificationCategory>('INFO');
  const [sendingNotif, setSendingNotif] = useState(false);

  // Deposit bonus promo codes state
  const [bonusCodes, setBonusCodes] = useState<BonusPromoCode[]>([]);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoPercentInput, setPromoPercentInput] = useState('50');
  const [promoMinDepositInput, setPromoMinDepositInput] = useState('10');
  const [savingBonusCode, setSavingBonusCode] = useState(false);

  // Email & OTP Outbox state
  const [emailStatus, setEmailStatus] = useState<EmailTransportStatus | null>(null);
  const [emailOutbox, setEmailOutbox] = useState<EmailOutboxEntry[]>([]);
  const [refreshingEmails, setRefreshingEmails] = useState(false);
  const [otpSettings, setOtpSettings] = useState<OtpSecuritySettings>({
    ...DEFAULT_OTP_SECURITY_SETTINGS,
  });
  const [savingOtpSettings, setSavingOtpSettings] = useState(false);

  // Affiliate Partner System management state
  const [affiliateData, setAffiliateData] = useState<AdminAffiliateOverviewData | null>(null);
  const [affEnabled, setAffEnabled] = useState<boolean>(DEFAULT_AFFILIATE_PROGRAM_SETTINGS.enabled);
  const [affAutoApprove, setAffAutoApprove] = useState<boolean>(
    DEFAULT_AFFILIATE_PROGRAM_SETTINGS.autoApprovePartners
  );
  const [affDefaultModel, setAffDefaultModel] = useState<AffiliateCommissionModel>(
    DEFAULT_AFFILIATE_PROGRAM_SETTINGS.defaultModel
  );
  const [affSubPercent, setAffSubPercent] = useState<string>(
    String(DEFAULT_AFFILIATE_PROGRAM_SETTINGS.subAffiliatePercent)
  );
  const [affMinPayout, setAffMinPayout] = useState<string>(
    String(DEFAULT_AFFILIATE_PROGRAM_SETTINGS.minPayout)
  );
  const [affPayoutDay, setAffPayoutDay] = useState<string>(
    DEFAULT_AFFILIATE_PROGRAM_SETTINGS.weeklyPayoutDay
  );
  const [savingAffSettings, setSavingAffSettings] = useState(false);
  const [promoteUserId, setPromoteUserId] = useState('');
  const [promoteCode, setPromoteCode] = useState('');
  const [promoteLevel, setPromoteLevel] = useState('1');
  const [promoteModel, setPromoteModel] = useState<AffiliateCommissionModel>('HYBRID');
  const [promotingPartner, setPromotingPartner] = useState(false);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [inspectingPartnerId, setInspectingPartnerId] = useState<string | null>(null);
  const [editingPartner, setEditingPartner] = useState<AdminAffiliatePartnerRow | null>(null);
  const [editPartnerStatus, setEditPartnerStatus] = useState<AffiliatePartnerStatus>('ACTIVE');
  const [editPartnerLevel, setEditPartnerLevel] = useState('1');
  const [editPartnerModel, setEditPartnerModel] = useState<AffiliateCommissionModel>('HYBRID');
  const [editPartnerCode, setEditPartnerCode] = useState('');
  const [editCustomRev, setEditCustomRev] = useState('');
  const [editCustomTurn, setEditCustomTurn] = useState('');
  const [editManualDelta, setEditManualDelta] = useState('');
  const [editManualNote, setEditManualNote] = useState('');
  const [savingPartnerEdit, setSavingPartnerEdit] = useState(false);

  // Firebase Cloud Firestore Sync state
  const [cloudUser, setCloudUser] = useState<FirebaseUser | null>(null);
  const [isCloudAdmin, setIsCloudAdmin] = useState(false);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<number | null>(null);
  const [unauthorizedDomainInfo, setUnauthorizedDomainInfo] = useState<{
    host: string;
    authorizedDomainsUrl: string;
  } | null>(null);
  const [copiedDomainHost, setCopiedDomainHost] = useState(false);
  const [failedScannerIds, setFailedScannerIds] = useState<Record<string, boolean>>({});
  const autoSyncedCloudSessionRef = useRef(false);
  const cloudSyncBusyRef = useRef(false);
  const hasCheckedStatusRef = useRef(false);

  const onBackToTradeRef = useRef(onBackToTrade);
  onBackToTradeRef.current = onBackToTrade;
  const onWalletUpdatedRef = useRef(onWalletUpdated);
  onWalletUpdatedRef.current = onWalletUpdated;
  const onPayoutsUpdatedRef = useRef(onPayoutsUpdated);
  onPayoutsUpdatedRef.current = onPayoutsUpdated;
  const onOtcControlsUpdatedRef = useRef(onOtcControlsUpdated);
  onOtcControlsUpdatedRef.current = onOtcControlsUpdated;
  const onPaymentMethodsUpdatedRef = useRef(onPaymentMethodsUpdated);
  onPaymentMethodsUpdatedRef.current = onPaymentMethodsUpdated;
  const onNotificationsUpdatedRef = useRef(onNotificationsUpdated);
  onNotificationsUpdatedRef.current = onNotificationsUpdated;
  const onOtpSettingsUpdatedRef = useRef(onOtpSettingsUpdated);
  onOtpSettingsUpdatedRef.current = onOtpSettingsUpdated;

  const payoutsFromDraft = useCallback(
    (draft: Record<AssetSymbol, string>): AssetPayoutMap =>
      Object.fromEntries(
        ASSETS.map((a) => [a.symbol, Number(draft[a.symbol]) || a.payoutPercent])
      ) as AssetPayoutMap,
    []
  );

  const syncPayoutInputs = useCallback((payouts: AssetPayoutMap) => {
    setPayoutDraft(
      Object.fromEntries(
        ASSETS.map((a) => [a.symbol, String(payouts[a.symbol] ?? a.payoutPercent)])
      ) as Record<AssetSymbol, string>
    );
  }, []);

  const syncMethodDrafts = useCallback(
    (methods: PaymentMethodConfig[], syncedMethodIds?: string[]) => {
      setPaymentMethods(methods);
      const syncedSet = syncedMethodIds ? new Set(syncedMethodIds) : null;
      setMethodDrafts((prevDrafts) => {
        const nextDrafts: Record<string, MethodDraft> = {};
        for (const m of methods) {
          const prev = prevDrafts[m.id];
          const shouldOverwrite = !prev || (syncedSet !== null && syncedSet.has(m.id));
          if (shouldOverwrite) {
            nextDrafts[m.id] = {
              label: m.label,
              networkName: m.networkName,
              address: m.address,
              minAmount: String(m.minAmount),
            };
          } else {
            nextDrafts[m.id] = prev;
          }
        }
        return nextDrafts;
      });
    },
    []
  );

  const applyAffiliateOverview = useCallback((overview: AdminAffiliateOverviewData) => {
    setAffiliateData(overview);
    setAffEnabled(overview.settings.enabled);
    setAffAutoApprove(overview.settings.autoApprovePartners);
    setAffDefaultModel(overview.settings.defaultModel);
    setAffSubPercent(String(overview.settings.subAffiliatePercent));
    setAffMinPayout(String(overview.settings.minPayout));
    setAffPayoutDay(overview.settings.weeklyPayoutDay);
  }, []);

  const clearSensitiveDashboardState = useCallback(() => {
    setAdminToken(null);
    adminTokenRef.current = null;
    autoSyncedCloudSessionRef.current = false;
    setPasscode('');
    setConfirmPasscode('');
    setDeposits([]);
    setWithdrawals([]);
    setTraders([]);
    setNotifications([]);
    setBonusCodes([]);
    setEmailStatus(null);
    setEmailOutbox([]);
    setOtpSettings({ ...DEFAULT_OTP_SECURITY_SETTINGS });
    setAffiliateData(null);
    setInspectingPartnerId(null);
    setEditingPartner(null);
    setStats(null);
    setActionMsg(null);
    setActionErr(null);
    setUnauthorizedDomainInfo(null);
    setInspectingTrader(null);
    setKycPreviewUrls((prev) => {
      if (prev.front) URL.revokeObjectURL(prev.front);
      if (prev.back) URL.revokeObjectURL(prev.back);
      return {};
    });
  }, []);

  useEffect(() => {
    const unsub = subscribeFirebaseAdminAuth(({ user, isAdmin }) => {
      setCloudUser(user);
      setIsCloudAdmin(isAdmin);
      if (isAdmin) {
        setUnauthorizedDomainInfo(null);
      } else {
        autoSyncedCloudSessionRef.current = false;
      }
    });
    return unsub;
  }, []);

  const checkAdminStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const tabMarked = isAdminTabMarkedUnlocked();
      if (!tabMarked && !adminTokenRef.current) {
        // Fresh entry or new tab: revoke any leftover admin session on the server first.
        await adminFetch('/api/admin/logout', {
          method: 'POST',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        }).catch(() => undefined);
      }
      if (adminTokenRef.current) {
        return;
      }
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (tabMarked) {
        headers['X-Admin-Tab-Unlocked'] = '1';
      }
      const res = await adminFetch('/api/admin/status', { headers });
      if (res.status === 403) {
        markAdminTabUnlocked(false);
        clearSensitiveDashboardState();
        onBackToTradeRef.current();
        return;
      }
      const parsed = await parseApiResponse<{
        configured?: boolean;
        authenticated?: boolean;
        idleTimeoutMs?: number;
        adminToken?: string;
      }>(res, 'Unable to verify admin backend status.');
      if (adminTokenRef.current) {
        return;
      }
      if (parsed.ok && parsed.data) {
        const data = parsed.data;
        setConfigured(Boolean(data.configured));
        if (typeof data.idleTimeoutMs === 'number' && data.idleTimeoutMs > 0) {
          setIdleTimeoutMs(data.idleTimeoutMs);
        }
        if (tabMarked && data.authenticated && data.adminToken) {
          adminTokenRef.current = data.adminToken;
          setAdminToken(data.adminToken);
          setLockNotice(null);
        } else {
          markAdminTabUnlocked(false);
          clearSensitiveDashboardState();
        }
      } else if (parsed.isBackendUnavailable) {
        setAuthError(
          'Admin API server is not connected on this static host. Configure VITE_API_BASE_URL in Netlify (or proxy /api/* in netlify.toml) to connect your backend server.'
        );
      }
    } catch {
      // Leave status screen interactive
    } finally {
      setStatusLoading(false);
    }
  }, [clearSensitiveDashboardState]);

  useEffect(() => {
    if (hasCheckedStatusRef.current) return;
    hasCheckedStatusRef.current = true;
    void checkAdminStatus();
  }, [checkAdminStatus]);

  const loadOverview = useCallback(
    async (token: string) => {
      setLoadingData(true);
      setActionErr(null);
      try {
        const res = await adminFetch('/api/admin/overview', {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        if (res.status === 403) {
          markAdminTabUnlocked(false);
          clearSensitiveDashboardState();
          onBackToTradeRef.current();
          return;
        }
        if (res.status === 401) {
          markAdminTabUnlocked(false);
          clearSensitiveDashboardState();
          setLockNotice('Admin session locked or expired. Enter your passcode again.');
          return;
        }
        const data = await readAdminJson<{
          error?: string;
          volumeStats?: PlatformVolumeStats;
          deposits?: CryptoDepositRequest[];
          withdrawals?: CryptoWithdrawalRequest[];
          payouts?: AssetPayoutMap;
          otcControls?: OtcControlMap;
          otcExposures?: OtcLiveExposure[];
          paymentMethods?: PaymentMethodConfig[];
          traders?: AdminTraderSummary[];
          notifications?: AdminBroadcastNotification[];
          bonusCodes?: BonusPromoCode[];
          affiliates?: AdminAffiliateOverviewData;
          emailStatus?: EmailTransportStatus;
          emailOutbox?: EmailOutboxEntry[];
          otpSettings?: OtpSecuritySettings;
        }>(res, 'Failed to load admin overview.');
        if (data.volumeStats) setStats(data.volumeStats);
        if (data.deposits) setDeposits(data.deposits);
        if (data.withdrawals) setWithdrawals(data.withdrawals);
        if (data.traders) setTraders(data.traders);
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
          onNotificationsUpdatedRef.current?.(data.notifications);
        }
        if (Array.isArray(data.bonusCodes)) {
          setBonusCodes(data.bonusCodes);
        }
        if (data.affiliates) {
          applyAffiliateOverview(data.affiliates);
        }
        if (data.emailStatus) setEmailStatus(data.emailStatus);
        if (Array.isArray(data.emailOutbox)) setEmailOutbox(data.emailOutbox);
        if (data.otpSettings) {
          setOtpSettings(data.otpSettings);
          onOtpSettingsUpdatedRef.current?.(data.otpSettings);
        }
        if (data.payouts) {
          syncPayoutInputs(data.payouts);
          onPayoutsUpdatedRef.current(data.payouts);
        }
        if (data.otcControls) {
          setOtcControls(data.otcControls);
          onOtcControlsUpdatedRef.current?.(data.otcControls);
        }
        if (data.otcExposures) {
          setOtcExposures(data.otcExposures);
        }
        if (data.paymentMethods) {
          syncMethodDrafts(data.paymentMethods, data.paymentMethods.map((m) => m.id));
          onPaymentMethodsUpdatedRef.current(data.paymentMethods);
        }
      } catch (err) {
        setActionErr(err instanceof Error ? err.message : 'Unable to load dashboard data.');
      } finally {
        setLoadingData(false);
      }
    },
    [applyAffiliateOverview, clearSensitiveDashboardState, syncMethodDrafts, syncPayoutInputs]
  );

  const handleRefreshEmailOutbox = useCallback(async () => {
    if (!adminToken) return;
    setRefreshingEmails(true);
    try {
      const res = await adminFetch('/api/admin/email-outbox', {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (res.status === 401) {
        markAdminTabUnlocked(false);
        clearSensitiveDashboardState();
        setLockNotice('Admin session locked or expired. Enter your passcode again.');
        return;
      }
      const parsed = await parseApiResponse<{
        emailStatus?: EmailTransportStatus;
        emailOutbox?: EmailOutboxEntry[];
        otpSettings?: OtpSecuritySettings;
      }>(res, 'Failed to refresh email outbox.');
      if (!parsed.ok || !parsed.data) return;
      const data = parsed.data;
      if (data.emailStatus) setEmailStatus(data.emailStatus);
      if (Array.isArray(data.emailOutbox)) setEmailOutbox(data.emailOutbox);
      if (data.otpSettings) {
        setOtpSettings(data.otpSettings);
        onOtpSettingsUpdatedRef.current?.(data.otpSettings);
      }
    } finally {
      setRefreshingEmails(false);
    }
  }, [adminToken, clearSensitiveDashboardState]);

  const handleToggleOtpSetting = async (
    key: 'loginOtpEnabled' | 'withdrawOtpEnabled'
  ) => {
    if (!adminToken || savingOtpSettings) return;
    setSavingOtpSettings(true);
    setActionMsg(null);
    setActionErr(null);
    const nextValue = !otpSettings[key];
    try {
      const res = await adminFetch('/api/admin/otp-settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ [key]: nextValue }),
      });
      if (res.status === 401) {
        markAdminTabUnlocked(false);
        clearSensitiveDashboardState();
        setLockNotice('Admin session locked or expired. Enter your passcode again.');
        return;
      }
      const data = await readAdminJson<{
        error?: string;
        otpSettings?: OtpSecuritySettings;
      }>(res, 'Failed to update Gmail OTP settings.');
      if (data.otpSettings) {
        setOtpSettings(data.otpSettings);
        onOtpSettingsUpdatedRef.current?.(data.otpSettings);
        const label = key === 'loginOtpEnabled' ? 'Login Gmail OTP' : 'Withdrawal Gmail OTP';
        setActionMsg(
          `${label} is now ${data.otpSettings[key] ? 'ON (6-digit Gmail OTP required)' : 'OFF (Direct access without OTP)'}.`
        );
      }
    } catch (err) {
      setActionErr(
        err instanceof Error ? err.message : 'Unable to update Gmail OTP setting.'
      );
    } finally {
      setSavingOtpSettings(false);
    }
  };

  const markServerCloudSynced = useCallback(
    async (token: string, scope: { payment?: boolean; settings?: boolean }) => {
      await adminFetch('/api/admin/cloud-sync/mark-synced', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(scope),
      }).catch(() => undefined);
    },
    []
  );

  const fetchServerCloudExport = useCallback(async (token: string) => {
    const res = await adminFetch('/api/admin/cloud-sync/export', {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    return readAdminJson<{
      paymentMethods: PaymentMethodConfig[];
      payouts: AssetPayoutMap;
      otcControls: OtcControlMap;
      traders: AdminUserBackupInput[];
      walletRequests: AdminWalletRequestBackupInput[];
      notifications: AdminBroadcastNotification[];
      bonusCodes: BonusPromoCode[];
      affiliateProgramSettings: AffiliateProgramSettings;
      affiliatePartners: AffiliatePartner[];
      affiliatePayouts: AffiliatePayoutRequest[];
      affiliateAttributions: AffiliateReferralAttribution[];
      hasLocalPaymentEdits: boolean;
      hasLocalSettingsEdits: boolean;
    }>(res, 'Failed to export local platform catalog for cloud sync.');
  }, []);

  const runBidirectionalCloudSync = useCallback(
    async (token: string, silent = false) => {
      if (!isCloudAdmin || cloudSyncBusyRef.current) return;
      cloudSyncBusyRef.current = true;
      setCloudSyncBusy(true);
      if (!silent) {
        setActionErr(null);
      }
      try {
        const [
          cloudMethods,
          cloudSettings,
          cloudTraders,
          cloudUserAccounts,
          cloudWalletRequests,
          cloudNotifications,
          cloudBonusCodes,
          cloudAffiliateConfig,
          cloudAffiliates,
          cloudAffiliatePayouts,
          cloudAffiliateAttributions,
        ] = await Promise.all([
          loadPaymentMethodsFromCloud(),
          loadPlatformSettingsFromCloud(),
          loadAdminUsersFromCloud(),
          loadUserAccountsFromCloud().catch(() => []),
          loadWalletRequestsFromCloud(),
          loadNotificationsFromCloud(),
          loadBonusCodesFromCloud(),
          loadAffiliateProgramConfigFromCloud(),
          loadAffiliatesFromCloud(),
          loadAffiliatePayoutsFromCloud(),
          loadAffiliateAttributionsFromCloud(),
        ]);

        const importRes = await adminFetch('/api/admin/cloud-sync/import', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            paymentMethods: cloudMethods,
            payouts: cloudSettings?.payouts,
            otcControls: cloudSettings?.otcControls,
            traders: cloudTraders,
            userAccounts: cloudUserAccounts,
            walletRequests: cloudWalletRequests,
            notifications: cloudNotifications,
            bonusCodes: cloudBonusCodes,
            affiliateProgramSettings: cloudAffiliateConfig,
            affiliatePartners: cloudAffiliates,
            affiliatePayouts: cloudAffiliatePayouts,
            affiliateAttributions: cloudAffiliateAttributions,
          }),
        });
        const importData = await readAdminJson<{
          paymentMethods?: PaymentMethodConfig[];
          payouts?: AssetPayoutMap;
          otcControls?: OtcControlMap;
          traders?: AdminTraderSummary[];
          deposits?: CryptoDepositRequest[];
          withdrawals?: CryptoWithdrawalRequest[];
          notifications?: AdminBroadcastNotification[];
          bonusCodes?: BonusPromoCode[];
          affiliates?: AdminAffiliateOverviewData;
          volumeStats?: PlatformVolumeStats;
        }>(importRes, 'Failed to merge Cloud Firestore data with local server.');

        const exported = await fetchServerCloudExport(token);
        await Promise.all([
          syncAllPaymentMethodsToCloud(exported.paymentMethods),
          savePlatformSettingsToCloud(exported.payouts, exported.otcControls),
          syncAdminUsersToCloud(exported.traders),
          syncWalletRequestsToCloud(exported.walletRequests ?? []),
          syncAllNotificationsToCloud(exported.notifications ?? []),
          syncAllBonusCodesToCloud(exported.bonusCodes ?? []),
          saveAffiliateProgramConfigToCloud(exported.affiliateProgramSettings),
          syncAllAffiliatesToCloud(exported.affiliatePartners ?? []),
          syncAllAffiliatePayoutsToCloud(exported.affiliatePayouts ?? []),
          syncAllAffiliateAttributionsToCloud(exported.affiliateAttributions ?? []),
        ]);

        // Ensure every VERIFIED user is also recorded in public-lookup kycRegistry
        for (const t of exported.traders) {
          if (t.kycStatus === 'VERIFIED') {
            await saveKycRegistryToCloud({
              email: t.email,
              kycStatus: 'VERIFIED',
              documentType: t.kycSubmission?.documentType,
              maskedDocumentNumber: t.kycSubmission?.maskedDocumentNumber,
              issuingCountry: t.kycSubmission?.issuingCountry,
            });
          }
        }

        await markServerCloudSynced(token, { payment: true, settings: true });
        if (importData.paymentMethods) {
          syncMethodDrafts(
            importData.paymentMethods,
            importData.paymentMethods.map((m) => m.id)
          );
          onPaymentMethodsUpdatedRef.current(importData.paymentMethods);
        }
        if (importData.payouts) {
          syncPayoutInputs(importData.payouts);
          onPayoutsUpdatedRef.current(importData.payouts);
        }
        if (importData.otcControls) {
          setOtcControls(importData.otcControls);
          onOtcControlsUpdatedRef.current?.(importData.otcControls);
        }
        if (importData.traders) {
          setTraders(importData.traders);
        }
        if (importData.deposits) {
          setDeposits(importData.deposits);
        }
        if (importData.withdrawals) {
          setWithdrawals(importData.withdrawals);
        }
        if (Array.isArray(importData.notifications)) {
          setNotifications(importData.notifications);
          onNotificationsUpdatedRef.current?.(importData.notifications);
        }
        if (Array.isArray(importData.bonusCodes)) {
          setBonusCodes(importData.bonusCodes);
        }
        if (importData.affiliates) {
          applyAffiliateOverview(importData.affiliates);
        }
        if (importData.volumeStats) {
          setStats(importData.volumeStats);
        }
        setCloudLastSyncedAt(Date.now());
        await onWalletUpdatedRef.current();
        if (!silent) {
          setActionMsg(
            'Cloud Firestore sync completed — balances, deposits, withdrawals, affiliates, payment channels, and verified accounts are safely backed up.'
          );
        }
      } catch (err) {
        if (!silent) {
          setActionErr(
            err instanceof Error ? err.message : 'Unable to sync data with Cloud Firestore.'
          );
        }
      } finally {
        cloudSyncBusyRef.current = false;
        setCloudSyncBusy(false);
      }
    },
    [
      applyAffiliateOverview,
      fetchServerCloudExport,
      isCloudAdmin,
      markServerCloudSynced,
      syncMethodDrafts,
      syncPayoutInputs,
    ]
  );

  const handleConnectGoogleCloudSync = async () => {
    setActionErr(null);
    setActionMsg(null);
    setUnauthorizedDomainInfo(null);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      if (err instanceof FirebasePopupAuthError && err.isUnauthorizedDomain) {
        setUnauthorizedDomainInfo({
          host: err.host,
          authorizedDomainsUrl: err.authorizedDomainsUrl,
        });
        setActionErr(err.message);
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to connect Google Cloud Sync.';
      if (message.toLowerCase().includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setUnauthorizedDomainInfo({
          host,
          authorizedDomainsUrl: buildFirebaseAuthorizedDomainsUrl(firebaseConfig.projectId),
        });
      }
      setActionErr(message);
    }
  };

  const handleCopyUnauthorizedHost = async () => {
    if (!unauthorizedDomainInfo) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomainInfo.host);
      setCopiedDomainHost(true);
      window.setTimeout(() => setCopiedDomainHost(false), 2000);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  };

  const handleDisconnectGoogleCloudSync = async () => {
    await signOutAdminFirebase().catch(() => undefined);
    setUnauthorizedDomainInfo(null);
    setActionMsg('Disconnected Google Cloud Sync session.');
  };

  const handleSendBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || sendingNotif) return;
    setSendingNotif(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch('/api/admin/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          title: notifTitle,
          message: notifMessage,
          category: notifCategory,
        }),
      });
      const data = await readAdminJson<{
        error?: string;
        notification?: AdminBroadcastNotification;
        notifications?: AdminBroadcastNotification[];
      }>(res, 'Failed to broadcast notification.');
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        onNotificationsUpdatedRef.current?.(data.notifications);
      }
      if (isCloudAdmin && data.notification) {
        await saveNotificationToCloud(data.notification);
        setCloudLastSyncedAt(Date.now());
      }
      setNotifTitle('');
      setNotifMessage('');
      setNotifCategory('INFO');
      setActionMsg('Notification broadcast sent to all desktop & mobile users.');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to send notification.');
    } finally {
      setSendingNotif(false);
    }
  };

  const handleDeleteBroadcastNotification = async (notifId: string) => {
    if (!adminToken) return;
    setActionBusyId(notifId);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/notifications/${encodeURIComponent(notifId)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const data = await readAdminJson<{
        error?: string;
        notifications?: AdminBroadcastNotification[];
      }>(res, 'Failed to remove notification.');
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        onNotificationsUpdatedRef.current?.(data.notifications);
      }
      if (isCloudAdmin) {
        await deleteNotificationFromCloud(notifId);
        setCloudLastSyncedAt(Date.now());
      }
      setActionMsg('Notification removed from user feeds.');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to remove notification.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveBonusCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingBonusCode) return;
    setSavingBonusCode(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch('/api/admin/bonus-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          code: promoCodeInput,
          bonusPercent: Number(promoPercentInput),
          minDeposit: Number(promoMinDepositInput) || 1,
          enabled: true,
        }),
      });
      const data = await readAdminJson<{
        error?: string;
        bonusCode?: BonusPromoCode;
        bonusCodes?: BonusPromoCode[];
        updatedExisting?: boolean;
      }>(res, 'Failed to save bonus promo code.');
      if (!data.bonusCode) {
        throw new Error(data.error ?? 'Failed to save bonus promo code.');
      }
      if (Array.isArray(data.bonusCodes)) {
        setBonusCodes(data.bonusCodes);
      }
      if (isCloudAdmin) {
        await saveBonusCodeToCloud(data.bonusCode);
        setCloudLastSyncedAt(Date.now());
      }
      setPromoCodeInput('');
      setActionMsg(
        data.updatedExisting
          ? `Updated promo code ${data.bonusCode.code} (+${data.bonusCode.bonusPercent}% bonus on deposits).`
          : `Created promo code ${data.bonusCode.code} (+${data.bonusCode.bonusPercent}% bonus on all deposit methods).`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to save bonus promo code.');
    } finally {
      setSavingBonusCode(false);
    }
  };

  const handleToggleBonusCode = async (item: BonusPromoCode) => {
    if (!adminToken) return;
    setActionBusyId(item.id);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/bonus-codes/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      const data = await readAdminJson<{
        error?: string;
        bonusCode?: BonusPromoCode;
        bonusCodes?: BonusPromoCode[];
      }>(res, 'Failed to update promo code status.');
      if (!data.bonusCode) {
        throw new Error(data.error ?? 'Failed to update promo code status.');
      }
      if (Array.isArray(data.bonusCodes)) {
        setBonusCodes(data.bonusCodes);
      }
      if (isCloudAdmin) {
        await saveBonusCodeToCloud(data.bonusCode);
        setCloudLastSyncedAt(Date.now());
      }
      setActionMsg(
        data.bonusCode.enabled
          ? `Promo code ${data.bonusCode.code} is now ACTIVE.`
          : `Promo code ${data.bonusCode.code} has been PAUSED.`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to toggle promo code.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteBonusCode = async (item: BonusPromoCode) => {
    if (!adminToken) return;
    setActionBusyId(item.id);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/bonus-codes/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const data = await readAdminJson<{
        error?: string;
        bonusCodes?: BonusPromoCode[];
      }>(res, 'Failed to delete promo code.');
      if (Array.isArray(data.bonusCodes)) {
        setBonusCodes(data.bonusCodes);
      }
      if (isCloudAdmin) {
        await deleteBonusCodeFromCloud(item.id);
        setCloudLastSyncedAt(Date.now());
      }
      setActionMsg(`Deleted promo code ${item.code}.`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to delete promo code.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveAffiliateSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingAffSettings) return;
    setSavingAffSettings(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch('/api/admin/affiliates/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          enabled: affEnabled,
          autoApprovePartners: affAutoApprove,
          defaultModel: affDefaultModel,
          subAffiliatePercent: Number(affSubPercent),
          minPayout: Number(affMinPayout),
          weeklyPayoutDay: affPayoutDay,
        }),
      });
      const data = await readAdminJson<{
        error?: string;
        settings?: AffiliateProgramSettings;
        affiliates?: AdminAffiliateOverviewData;
      }>(res, 'Failed to update affiliate program settings.');
      if (!data.affiliates) {
        throw new Error(data.error ?? 'Failed to update affiliate program settings.');
      }
      applyAffiliateOverview(data.affiliates);
      if (isCloudAdmin && data.settings) {
        await saveAffiliateProgramConfigToCloud(data.settings);
        setCloudLastSyncedAt(Date.now());
      }
      setActionMsg('Affiliate program commission rules saved.');
    } catch (err) {
      setActionErr(
        err instanceof Error ? err.message : 'Unable to save affiliate program settings.'
      );
    } finally {
      setSavingAffSettings(false);
    }
  };

  const handlePromoteTraderToPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || promotingPartner || !promoteUserId) return;
    setPromotingPartner(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch('/api/admin/affiliates/promote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          userId: promoteUserId,
          partnerCode: promoteCode.trim() || undefined,
          level: Number(promoteLevel) || 1,
          commissionModel: promoteModel,
        }),
      });
      const data = await readAdminJson<{
        error?: string;
        partner?: AffiliatePartner;
        affiliates?: AdminAffiliateOverviewData;
      }>(res, 'Failed to promote trader to partner.');
      if (!data.affiliates) {
        throw new Error(data.error ?? 'Failed to promote trader to partner.');
      }
      applyAffiliateOverview(data.affiliates);
      if (isCloudAdmin && data.partner) {
        await syncAllAffiliatesToCloud([data.partner]);
        setCloudLastSyncedAt(Date.now());
      }
      setPromoteUserId('');
      setPromoteCode('');
      setPromoteLevel('1');
      setActionMsg(
        `Partner ${data.partner?.partnerCode ?? ''} is active on ${promoteModel} (Level ${promoteLevel}).`
      );
    } catch (err) {
      setActionErr(
        err instanceof Error ? err.message : 'Unable to promote trader to affiliate partner.'
      );
    } finally {
      setPromotingPartner(false);
    }
  };

  const openEditPartnerModal = (partner: AdminAffiliatePartnerRow) => {
    setEditingPartner(partner);
    setEditPartnerStatus(partner.status);
    setEditPartnerLevel(String(partner.level));
    setEditPartnerModel(partner.commissionModel);
    setEditPartnerCode(partner.partnerCode);
    setEditCustomRev(
      typeof partner.customRevSharePercent === 'number'
        ? String(partner.customRevSharePercent)
        : ''
    );
    setEditCustomTurn(
      typeof partner.customTurnoverPercent === 'number'
        ? String(partner.customTurnoverPercent)
        : ''
    );
    setEditManualDelta('');
    setEditManualNote('');
  };

  const handleSavePartnerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editingPartner || savingPartnerEdit) return;
    setSavingPartnerEdit(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const payload: Record<string, unknown> = {
        status: editPartnerStatus,
        level: Number(editPartnerLevel) || 1,
        commissionModel: editPartnerModel,
        partnerCode: editPartnerCode.trim(),
        customRevSharePercent: editCustomRev.trim() === '' ? null : Number(editCustomRev),
        customTurnoverPercent: editCustomTurn.trim() === '' ? null : Number(editCustomTurn),
      };
      const deltaNum = Number(editManualDelta);
      if (editManualDelta.trim() !== '' && Number.isFinite(deltaNum) && deltaNum !== 0) {
        payload.manualAdjustmentDelta = deltaNum;
        payload.adjustmentNote = editManualNote.trim() || 'Admin balance adjustment';
      }

      const res = await adminFetch(`/api/admin/affiliates/${encodeURIComponent(editingPartner.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const data = await readAdminJson<{
        error?: string;
        partner?: AffiliatePartner;
        affiliates?: AdminAffiliateOverviewData;
      }>(res, 'Failed to update partner account.');
      if (!data.affiliates) {
        throw new Error(data.error ?? 'Failed to update partner account.');
      }
      applyAffiliateOverview(data.affiliates);
      if (isCloudAdmin && data.partner) {
        await syncAllAffiliatesToCloud([data.partner]);
        setCloudLastSyncedAt(Date.now());
      }
      setEditingPartner(null);
      setActionMsg(`Updated affiliate partner ${data.partner?.partnerCode ?? ''}.`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to update partner account.');
    } finally {
      setSavingPartnerEdit(false);
    }
  };

  const handleReviewAffiliatePayout = async (
    payoutId: string,
    action: 'approve' | 'reject'
  ) => {
    if (!adminToken) return;
    setActionBusyId(payoutId);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(
        `/api/admin/affiliates/payouts/${encodeURIComponent(payoutId)}/${action}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({}),
        }
      );
      const data = await readAdminJson<{
        error?: string;
        payout?: AffiliatePayoutRequest;
        affiliates?: AdminAffiliateOverviewData;
      }>(res, `Failed to ${action} affiliate payout.`);
      if (!data.affiliates) {
        throw new Error(data.error ?? `Failed to ${action} affiliate payout.`);
      }
      applyAffiliateOverview(data.affiliates);
      if (isCloudAdmin) {
        const tasks: Promise<unknown>[] = [];
        if (data.payout) {
          tasks.push(syncAllAffiliatePayoutsToCloud([data.payout]));
        }
        const partnerRow = data.payout
          ? data.affiliates.partners.find((p) => p.id === data.payout?.partnerId)
          : undefined;
        if (partnerRow) {
          tasks.push(syncAllAffiliatesToCloud([partnerRow]));
        }
        if (tasks.length > 0) {
          await Promise.all(tasks);
          setCloudLastSyncedAt(Date.now());
        }
      }
      setActionMsg(
        action === 'approve'
          ? 'Partner commission payout approved.'
          : 'Partner payout rejected and returned to partner balance.'
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Affiliate payout action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReviewTraderKyc = async (
    traderId: string,
    decision: 'VERIFIED' | 'UNVERIFIED'
  ) => {
    if (!adminToken) return;
    setActionBusyId(traderId);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/traders/${traderId}/kyc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ decision }),
      });
      const data = await readAdminJson<{
        error?: string;
        trader?: AdminTraderSummary;
        traders?: AdminTraderSummary[];
      }>(res, 'Failed to update KYC status.');
      if (data.traders) setTraders(data.traders);
      if (data.trader && inspectingTrader?.id === traderId) {
        setInspectingTrader(data.trader);
      }
      if (isCloudAdmin && data.trader) {
        await saveKycRegistryToCloud({
          email: data.trader.email,
          kycStatus: decision,
          documentType: data.trader.kycSubmission?.documentType,
          maskedDocumentNumber: data.trader.kycSubmission?.maskedDocumentNumber,
          issuingCountry: data.trader.kycSubmission?.issuingCountry,
        });
        const exported = await fetchServerCloudExport(adminToken);
        const match = exported.traders.find((u) => u.id === traderId);
        if (match) {
          await syncAdminUsersToCloud([match]);
        }
        setCloudLastSyncedAt(Date.now());
      }
      setActionMsg(
        decision === 'VERIFIED'
          ? isCloudAdmin
            ? 'Trader KYC verification approved & permanently backed up to Cloud.'
            : 'Trader KYC approved locally. Connect Google Cloud Sync to make it permanent across updates.'
          : 'Trader KYC status reset to unverified.'
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'KYC review failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const closeKycInspector = useCallback(() => {
    setKycPreviewUrls((prev) => {
      if (prev.front) URL.revokeObjectURL(prev.front);
      if (prev.back) URL.revokeObjectURL(prev.back);
      return {};
    });
    setInspectingTrader(null);
  }, []);

  const handleInspectTrader = async (trader: AdminTraderSummary) => {
    closeKycInspector();
    setInspectingTrader(trader);
    if (!adminToken || !trader.kycSubmission) return;
    try {
      const loadSlot = async (slot: 'front' | 'back') => {
        const res = await adminFetch(`/api/admin/traders/${trader.id}/kyc-file/${slot}`, {
          headers: {
            Authorization: `Bearer ${adminToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        if (!res.ok) return undefined;
        const blob = await res.blob();
        return URL.createObjectURL(blob);
      };
      const [front, back] = await Promise.all([loadSlot('front'), loadSlot('back')]);
      setKycPreviewUrls({ front, back });
    } catch {
      // Preview load failure leaves image placeholder
    }
  };

  useEffect(() => {
    if (adminToken) {
      void loadOverview(adminToken);
    }
  }, [adminToken, loadOverview]);

  useEffect(() => {
    if (adminToken && isCloudAdmin && !autoSyncedCloudSessionRef.current) {
      autoSyncedCloudSessionRef.current = true;
      void runBidirectionalCloudSync(adminToken, true);
    }
  }, [adminToken, isCloudAdmin, runBidirectionalCloudSync]);

  // Live refresh of OTC exposure & active trade volumes while viewing OTC Control tab
  useEffect(() => {
    if (!adminToken || activeTab !== 'otc') return;
    const refreshOtc = async () => {
      try {
        const res = await adminFetch('/api/admin/otc-controls', {
          headers: {
            Authorization: `Bearer ${adminToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        const parsed = await parseApiResponse<{
          otcControls?: OtcControlMap;
          otcExposures?: OtcLiveExposure[];
        }>(res, 'Failed to refresh OTC controls.');
        if (!parsed.ok || !parsed.data) return;
        const data = parsed.data;
        if (data.otcControls) setOtcControls(data.otcControls);
        if (data.otcExposures) setOtcExposures(data.otcExposures);
      } catch {
        // Ignore transient poll errors
      }
    };
    void refreshOtc();
    const timer = window.setInterval(() => void refreshOtc(), 2000);
    return () => clearInterval(timer);
  }, [adminToken, activeTab]);

  const handlePatchOtcControl = async (
    symbol: OtcSymbol,
    payload: {
      enabled?: boolean;
      controlMode?: OtcControlMode;
      biasStrength?: number;
      marketPattern?: OtcMarketPattern;
      smoothnessMode?: OtcSmoothnessMode;
      candleSizeMode?: OtcCandleSizeMode;
    },
    msg: string
  ) => {
    if (!adminToken) return;
    setOtcBusySymbol(symbol);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/otc-controls/${symbol}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const data = await readAdminJson<{
        error?: string;
        otcControls?: OtcControlMap;
        otcExposures?: OtcLiveExposure[];
      }>(res, 'Failed to update OTC market setting.');
      if (!data.otcControls) {
        throw new Error(data.error ?? 'Failed to update OTC market setting.');
      }
      setOtcControls(data.otcControls);
      if (data.otcExposures) setOtcExposures(data.otcExposures);
      onOtcControlsUpdatedRef.current?.(data.otcControls);
      if (isCloudAdmin) {
        await savePlatformSettingsToCloud(payoutsFromDraft(payoutDraft), data.otcControls);
        await markServerCloudSynced(adminToken, { settings: true });
        setCloudLastSyncedAt(Date.now());
      }
      await onWalletUpdated();
      setActionMsg(msg);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to update OTC control.');
    } finally {
      setOtcBusySymbol(null);
    }
  };

  const handlePatchAllOtcControls = async (
    payload: {
      controlMode?: OtcControlMode;
      smoothnessMode?: OtcSmoothnessMode;
      candleSizeMode?: OtcCandleSizeMode;
    },
    msg: string
  ) => {
    if (!adminToken) return;
    setOtcBusySymbol('EURUSD_OTC');
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch('/api/admin/otc-controls-all', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const data = await readAdminJson<{
        error?: string;
        otcControls?: OtcControlMap;
        otcExposures?: OtcLiveExposure[];
      }>(res, 'Failed to update all OTC markets.');
      if (!data.otcControls) {
        throw new Error(data.error ?? 'Failed to update all OTC markets.');
      }
      setOtcControls(data.otcControls);
      if (data.otcExposures) setOtcExposures(data.otcExposures);
      onOtcControlsUpdatedRef.current?.(data.otcControls);
      if (isCloudAdmin) {
        await savePlatformSettingsToCloud(payoutsFromDraft(payoutDraft), data.otcControls);
        await markServerCloudSynced(adminToken, { settings: true });
        setCloudLastSyncedAt(Date.now());
      }
      await onWalletUpdated();
      setActionMsg(msg);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to update OTC presets.');
    } finally {
      setOtcBusySymbol(null);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await adminFetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ passcode, confirmPasscode }),
      });
      if (res.status === 403) {
        markAdminTabUnlocked(false);
        clearSensitiveDashboardState();
        onBackToTradeRef.current();
        return;
      }
      const json = await readAdminJson<{
        error?: string;
        adminToken?: string;
        idleTimeoutMs?: number;
      }>(res, 'Failed to set admin passcode.');
      if (!json.adminToken) {
        throw new Error(json.error ?? 'Failed to set admin passcode.');
      }
      if (typeof json.idleTimeoutMs === 'number' && json.idleTimeoutMs > 0) {
        setIdleTimeoutMs(json.idleTimeoutMs);
      }
      markAdminTabUnlocked(true);
      setConfigured(true);
      setPasscode('');
      setConfirmPasscode('');
      setLockNotice(null);
      adminTokenRef.current = json.adminToken;
      setAdminToken(json.adminToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to configure admin access.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await adminFetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ passcode }),
      });
      if (res.status === 403) {
        markAdminTabUnlocked(false);
        clearSensitiveDashboardState();
        onBackToTradeRef.current();
        return;
      }
      const json = await readAdminJson<{
        error?: string;
        adminToken?: string;
        idleTimeoutMs?: number;
      }>(res, 'Invalid admin passcode.');
      if (!json.adminToken) {
        throw new Error(json.error ?? 'Invalid admin passcode.');
      }
      if (typeof json.idleTimeoutMs === 'number' && json.idleTimeoutMs > 0) {
        setIdleTimeoutMs(json.idleTimeoutMs);
      }
      markAdminTabUnlocked(true);
      setPasscode('');
      setLockNotice(null);
      adminTokenRef.current = json.adminToken;
      setAdminToken(json.adminToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin sign-in failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLockAdmin = useCallback(
    async (notice = 'Admin panel locked. Enter your passcode to unlock.') => {
      const currentToken = adminTokenRef.current;
      markAdminTabUnlocked(false);
      clearSensitiveDashboardState();
      setLockNotice(notice);
      try {
        const headers: Record<string, string> = {
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (currentToken) {
          headers.Authorization = `Bearer ${currentToken}`;
        }
        await adminFetch('/api/admin/logout', {
          method: 'POST',
          headers,
          keepalive: true,
        });
      } catch {
        // Ignore network errors on lock
      }
    },
    [clearSensitiveDashboardState]
  );

  const handleExitToTrade = useCallback(async () => {
    await handleLockAdmin('Admin panel locked automatically when you exited.');
    onBackToTrade();
  }, [handleLockAdmin, onBackToTrade]);

  // Auto-lock on component unmount (browser Back/Forward or route switch away from /admin).
  useEffect(() => {
    return () => {
      if (adminTokenRef.current || isAdminTabMarkedUnlocked()) {
        fireAdminLogoutBeacon(adminTokenRef.current);
      }
    };
  }, []);

  // Auto-lock after inactivity inside the admin panel.
  useEffect(() => {
    if (!adminToken) return;
    let timer = window.setTimeout(() => {
      void handleLockAdmin('Admin session locked automatically due to inactivity.');
    }, idleTimeoutMs);

    const resetIdleTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void handleLockAdmin('Admin session locked automatically due to inactivity.');
      }, idleTimeoutMs);
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, resetIdleTimer, { passive: true });
    }
    return () => {
      window.clearTimeout(timer);
      for (const ev of events) {
        window.removeEventListener(ev, resetIdleTimer);
      }
    };
  }, [adminToken, handleLockAdmin, idleTimeoutMs]);

  const handleReviewDeposit = async (id: string, action: 'approve' | 'reject') => {
    if (!adminToken) return;
    setActionBusyId(id);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/deposits/${id}/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({}),
      });
      const data = await readAdminJson<{
        error?: string;
        request?: CryptoDepositRequest;
        volumeStats?: PlatformVolumeStats;
        deposits?: CryptoDepositRequest[];
        traders?: AdminTraderSummary[];
        affiliates?: AdminAffiliateOverviewData;
        exportTrader?: AdminUserBackupInput | null;
        exportWalletRequest?: AdminWalletRequestBackupInput | null;
        emailNotification?: { deliveryMode?: string } | null;
        emailOutbox?: EmailOutboxEntry[];
      }>(res, `Failed to ${action} deposit.`);
      if (data.volumeStats) setStats(data.volumeStats);
      if (data.deposits) setDeposits(data.deposits);
      if (data.traders) setTraders(data.traders);
      if (data.affiliates) applyAffiliateOverview(data.affiliates);
      if (Array.isArray(data.emailOutbox)) setEmailOutbox(data.emailOutbox);
      if (isCloudAdmin) {
        const cloudTasks: Promise<unknown>[] = [];
        if (data.exportWalletRequest) {
          cloudTasks.push(syncWalletRequestsToCloud([data.exportWalletRequest]));
        }
        if (data.exportTrader) {
          cloudTasks.push(syncAdminUsersToCloud([data.exportTrader]));
        }
        if (data.affiliates) {
          cloudTasks.push(syncAllAffiliatesToCloud(data.affiliates.partners));
          cloudTasks.push(syncAllAffiliateAttributionsToCloud(data.affiliates.attributions));
        }
        if (cloudTasks.length > 0) {
          await Promise.all(cloudTasks);
          setCloudLastSyncedAt(Date.now());
        }
      }
      await onWalletUpdated();
      if (action === 'approve') {
        const totalCredited = data.request
          ? Math.round((data.request.amount + (data.request.bonusAmount ?? 0)) * 100) / 100
          : 0;
        const amtText = data.request ? formatEmailDollarAmount(totalCredited) : '';
        const emailSuffix =
          data.emailNotification?.deliveryMode === 'SENT'
            ? `"${amtText} deposit complete" email sent to user Gmail.`
            : `"${amtText} deposit complete" email logged in Email & OTP Alerts.`;
        setActionMsg(`Deposit approved & credited to Live Balance. ${emailSuffix}`);
      } else {
        setActionMsg('Deposit request rejected.');
      }
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Deposit action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReviewWithdrawal = async (id: string, action: 'approve' | 'reject') => {
    if (!adminToken) return;
    setActionBusyId(id);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/withdrawals/${id}/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({}),
      });
      const data = await readAdminJson<{
        error?: string;
        request?: CryptoWithdrawalRequest;
        volumeStats?: PlatformVolumeStats;
        withdrawals?: CryptoWithdrawalRequest[];
        traders?: AdminTraderSummary[];
        exportTrader?: AdminUserBackupInput | null;
        exportWalletRequest?: AdminWalletRequestBackupInput | null;
        emailNotification?: { deliveryMode?: string } | null;
        emailOutbox?: EmailOutboxEntry[];
      }>(res, `Failed to ${action} withdrawal.`);
      if (data.volumeStats) setStats(data.volumeStats);
      if (data.withdrawals) setWithdrawals(data.withdrawals);
      if (data.traders) setTraders(data.traders);
      if (Array.isArray(data.emailOutbox)) setEmailOutbox(data.emailOutbox);
      if (isCloudAdmin) {
        const cloudTasks: Promise<unknown>[] = [];
        if (data.exportWalletRequest) {
          cloudTasks.push(syncWalletRequestsToCloud([data.exportWalletRequest]));
        }
        if (data.exportTrader) {
          cloudTasks.push(syncAdminUsersToCloud([data.exportTrader]));
        }
        if (cloudTasks.length > 0) {
          await Promise.all(cloudTasks);
          setCloudLastSyncedAt(Date.now());
        }
      }
      await onWalletUpdated();
      if (action === 'approve') {
        const emailSuffix =
          data.emailNotification?.deliveryMode === 'SENT'
            ? '"Complete Withdraw" email sent to user Gmail.'
            : '"Complete Withdraw" email logged in Email & OTP Alerts.';
        setActionMsg(`Withdrawal approved for payout. ${emailSuffix}`);
      } else {
        setActionMsg('Withdrawal rejected and funds refunded to user Live Balance.');
      }
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Withdrawal action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const patchPaymentMethod = async (
    id: string,
    payload: Record<string, unknown>,
    successMessage: string,
    syncEditedMethodDraft = false
  ) => {
    if (!adminToken) return;
    setMethodBusyId(id);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/payment-methods/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const data = await readAdminJson<{
        error?: string;
        paymentMethods?: PaymentMethodConfig[];
      }>(res, 'Failed to update payment method.');
      if (!data.paymentMethods) {
        throw new Error(data.error ?? 'Failed to update payment method.');
      }
      syncMethodDrafts(data.paymentMethods, syncEditedMethodDraft ? [id] : []);
      onPaymentMethodsUpdatedRef.current(data.paymentMethods);
      if (isCloudAdmin) {
        const idx = data.paymentMethods.findIndex((m) => m.id === id);
        if (idx >= 0) {
          await savePaymentMethodToCloud(data.paymentMethods[idx], idx);
          await markServerCloudSynced(adminToken, { payment: true });
          setCloudLastSyncedAt(Date.now());
        }
      }
      await onWalletUpdated();
      setActionMsg(
        isCloudAdmin
          ? `${successMessage} (Synced to Cloud)`
          : `${successMessage} Click "Connect Google Cloud Sync" to keep changes across updates.`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to update payment method.');
    } finally {
      setMethodBusyId(null);
    }
  };

  const handleSaveMethodDetails = async (method: PaymentMethodConfig) => {
    const draft = methodDrafts[method.id];
    if (!draft) return;
    await patchPaymentMethod(
      method.id,
      {
        label: draft.label,
        networkName: draft.networkName,
        address: draft.address,
        minAmount: Number(draft.minAmount),
      },
      `${draft.label} details and deposit address saved permanently.`,
      true
    );
  };

  const isMethodDraftDirty = (method: PaymentMethodConfig): boolean => {
    const draft = methodDrafts[method.id];
    if (!draft) return false;
    return (
      draft.label.trim() !== method.label ||
      draft.networkName.trim() !== method.networkName ||
      draft.address.trim() !== method.address ||
      Number(draft.minAmount) !== method.minAmount
    );
  };

  const handleSaveAllDirtyMethods = async () => {
    if (!adminToken) return;
    const dirty = paymentMethods.filter((m) => isMethodDraftDirty(m));
    if (dirty.length === 0) return;
    setMethodBusyId('ALL');
    setActionMsg(null);
    setActionErr(null);
    try {
      let latestMethods = paymentMethods;
      const savedIds: string[] = [];
      for (const method of dirty) {
        const draft = methodDrafts[method.id];
        if (!draft) continue;
        const res = await adminFetch(`/api/admin/payment-methods/${method.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            label: draft.label,
            networkName: draft.networkName,
            address: draft.address,
            minAmount: Number(draft.minAmount),
          }),
        });
        const data = await readAdminJson<{
          error?: string;
          paymentMethods?: PaymentMethodConfig[];
        }>(res, `Failed to save ${method.label}.`);
        if (!data.paymentMethods) {
          throw new Error(data.error ?? `Failed to save ${method.label}.`);
        }
        latestMethods = data.paymentMethods;
        savedIds.push(method.id);
      }
      syncMethodDrafts(latestMethods, savedIds);
      onPaymentMethodsUpdatedRef.current(latestMethods);
      if (isCloudAdmin) {
        await syncAllPaymentMethodsToCloud(latestMethods);
        await markServerCloudSynced(adminToken, { payment: true });
        setCloudLastSyncedAt(Date.now());
      }
      await onWalletUpdated();
      setActionMsg(
        isCloudAdmin
          ? `Saved & synced updated deposit addresses for ${savedIds.length} payment method(s) to Cloud.`
          : `Saved updated deposit addresses for ${savedIds.length} payment method(s). Connect Google Cloud Sync to keep them across updates.`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to save all modified methods.');
    } finally {
      setMethodBusyId(null);
    }
  };

  const handleUploadMethodScanner = async (method: PaymentMethodConfig, file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setFailedScannerIds((prev) => ({ ...prev, [method.id]: false }));
      await patchPaymentMethod(
        method.id,
        { scannerDataUrl: dataUrl },
        `Custom QR scanner uploaded for ${method.label}.`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Could not read scanner image.');
    }
  };

  const handleCreatePaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setCreatingMethod(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch('/api/admin/payment-methods', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          label: newLabel,
          networkName: newNetworkName || 'Custom Payment Channel',
          address: newAddress,
          minAmount: Number(newMinAmount) || 10,
          category: newCategory,
          popular: newPopular,
          enabled: true,
          allowDeposit: newAllowDeposit,
          allowWithdraw: newAllowWithdraw,
          scannerDataUrl: newScannerDataUrl ?? undefined,
        }),
      });
      const data = await readAdminJson<{
        error?: string;
        method?: PaymentMethodConfig;
        paymentMethods?: PaymentMethodConfig[];
      }>(res, 'Failed to add payment method.');
      if (!data.paymentMethods) {
        throw new Error(data.error ?? 'Failed to add payment method.');
      }
      syncMethodDrafts(data.paymentMethods, data.method ? [data.method.id] : []);
      onPaymentMethodsUpdatedRef.current(data.paymentMethods);
      if (isCloudAdmin && data.method) {
        await savePaymentMethodToCloud(data.method, data.paymentMethods.length - 1);
        await markServerCloudSynced(adminToken, { payment: true });
        setCloudLastSyncedAt(Date.now());
      }
      await onWalletUpdated();
      setNewLabel('');
      setNewNetworkName('');
      setNewAddress('');
      setNewMinAmount('10');
      setNewCategory('CRYPTO');
      setNewPopular(false);
      setNewAllowDeposit(true);
      setNewAllowWithdraw(true);
      setNewScannerDataUrl(null);
      setMethodCategoryFilter('ALL');
      setMethodSearch('');
      setActionMsg(
        isCloudAdmin
          ? `Added & synced new payment method "${data.method?.label ?? 'Custom'}" to Cloud.`
          : `Added new payment method "${data.method?.label ?? 'Custom'}". Connect Google Cloud Sync to keep it across updates.`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to create payment method.');
    } finally {
      setCreatingMethod(false);
    }
  };

  const handleDeletePaymentMethod = async (method: PaymentMethodConfig) => {
    if (!adminToken) return;
    setMethodBusyId(method.id);
    setActionMsg(null);
    setActionErr(null);
    try {
      const res = await adminFetch(`/api/admin/payment-methods/${method.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const data = await readAdminJson<{
        error?: string;
        paymentMethods?: PaymentMethodConfig[];
      }>(res, 'Failed to delete payment method.');
      if (!data.paymentMethods) {
        throw new Error(data.error ?? 'Failed to delete payment method.');
      }
      syncMethodDrafts(data.paymentMethods);
      onPaymentMethodsUpdatedRef.current(data.paymentMethods);
      if (isCloudAdmin && method.kind === 'CUSTOM') {
        await deletePaymentMethodFromCloud(method.id);
        await markServerCloudSynced(adminToken, { payment: true });
        setCloudLastSyncedAt(Date.now());
      }
      await onWalletUpdated();
      setActionMsg(`Removed payment method "${method.label}".`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Could not delete payment method.');
    } finally {
      setMethodBusyId(null);
    }
  };

  const handleApplyBulkPayout = () => {
    const val = Math.max(10, Math.min(99, Math.round(Number(bulkPayout) || 88)));
    const strVal = String(val);
    setBulkPayout(strVal);
    setPayoutDraft(
      Object.fromEntries(ASSETS.map((a) => [a.symbol, strVal])) as Record<AssetSymbol, string>
    );
  };

  const handleSavePayouts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingPayouts(true);
    setActionMsg(null);
    setActionErr(null);
    try {
      const payload = Object.fromEntries(
        ASSETS.map((a) => [a.symbol, Number(payoutDraft[a.symbol])])
      ) as Record<AssetSymbol, number>;
      const res = await adminFetch('/api/admin/payouts', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ payouts: payload }),
      });
      const data = await readAdminJson<{ error?: string; payouts?: AssetPayoutMap }>(
        res,
        'Failed to update payouts.'
      );
      if (!data.payouts) {
        throw new Error(data.error ?? 'Failed to update payouts.');
      }
      syncPayoutInputs(data.payouts);
      onPayoutsUpdatedRef.current(data.payouts);
      if (isCloudAdmin) {
        await savePlatformSettingsToCloud(data.payouts, otcControls);
        await markServerCloudSynced(adminToken, { settings: true });
        setCloudLastSyncedAt(Date.now());
      }
      await onWalletUpdated();
      setActionMsg(
        isCloudAdmin
          ? 'All market payout percentages updated & synced to Cloud.'
          : 'All market payout percentages updated across the platform.'
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Could not update asset payouts.');
    } finally {
      setSavingPayouts(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#0b0e11] text-[#f1f5f9] flex flex-col">
        <header className="h-14 bg-[#151a21] border-b border-white/[0.08] px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 border-l border-white/[0.1] pl-3">
              Admin Panel
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleExitToTrade()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Terminal</span>
          </button>
        </header>

        <div className="flex-1 flex items-center justify-center p-4">
          <div
            data-testid="admin-auth-card"
            className="w-full max-w-md bg-[#151a21] border border-white/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col gap-5"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#00c853]/15 border border-[#00c853]/35 flex items-center justify-center text-[#00c853]">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1
                  className="text-xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {statusLoading
                    ? 'Checking Admin Access...'
                    : configured
                      ? 'Owner Admin Sign In'
                      : 'Claim Owner Admin Access'}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  {configured
                    ? 'Enter your platform admin passcode to unlock. Panel auto-locks on exit.'
                    : 'Set an initial owner passcode (min 8 characters) to lock and protect /admin.'}
                </p>
              </div>
            </div>

            {lockNotice && !authError && (
              <div
                data-testid="admin-lock-notice"
                className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2"
              >
                {lockNotice}
              </div>
            )}

            {!statusLoading && !configured && (
              <form onSubmit={(e) => void handleBootstrap(e)} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="admin-setup-passcode"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Create Admin Passcode
                  </label>
                  <input
                    id="admin-setup-passcode"
                    type="password"
                    required
                    minLength={8}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-setup-confirm"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Confirm Admin Passcode
                  </label>
                  <input
                    id="admin-setup-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
                  />
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  data-testid="admin-bootstrap-btn"
                  className="h-11 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-sm cursor-pointer"
                >
                  {authSubmitting ? 'Securing Admin...' : 'Set Passcode & Open Admin Panel'}
                </button>
              </form>
            )}

            {!statusLoading && configured && (
              <form onSubmit={(e) => void handleLogin(e)} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="admin-login-passcode"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Admin Passcode
                  </label>
                  <input
                    id="admin-login-passcode"
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter admin passcode"
                    className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
                  />
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  data-testid="admin-login-btn"
                  className="h-11 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-sm cursor-pointer"
                >
                  {authSubmitting ? 'Verifying...' : 'Unlock Admin Dashboard'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const visibleDeposits =
    statusFilter === 'PENDING' ? deposits.filter((d) => d.status === 'PENDING') : deposits;
  const visibleWithdrawals =
    statusFilter === 'PENDING' ? withdrawals.filter((w) => w.status === 'PENDING') : withdrawals;

  return (
    <div
      data-testid="admin-dashboard"
      className="min-h-screen bg-[#0b0e11] text-[#f1f5f9] flex flex-col"
    >
      {/* Top Bar */}
      <header className="min-h-14 py-2 sm:py-0 sm:h-14 shrink-0 bg-[#151a21] border-b border-white/[0.08] px-3 sm:px-6 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Logo />
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#00c853] border-l border-white/[0.1] pl-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin Control Center</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {isCloudAdmin ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                data-testid="admin-cloud-sync-btn"
                disabled={cloudSyncBusy}
                onClick={() => void runBidirectionalCloudSync(adminToken, false)}
                className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#00c853]/15 hover:bg-[#00c853]/25 border border-[#00c853]/35 text-xs font-semibold text-[#00c853] cursor-pointer"
                title={`Synced as ${cloudUser?.email ?? BOOTSTRAPPED_ADMIN_EMAIL}`}
              >
                <Cloud className={`w-3.5 h-3.5 ${cloudSyncBusy ? 'animate-pulse' : ''}`} />
                <span className="hidden sm:inline">
                  {cloudSyncBusy ? 'Syncing...' : 'Cloud Synced'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnectGoogleCloudSync()}
                title="Disconnect Google Cloud Sync"
                className="p-1.5 rounded-lg bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.09] text-slate-400 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="admin-cloud-sync-btn"
              onClick={() => void handleConnectGoogleCloudSync()}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <CloudOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Connect Google Cloud Sync</span>
              <span className="sm:hidden">Cloud</span>
            </button>
          )}

          <span
            data-testid="admin-autolock-badge"
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#00c853]/10 border border-[#00c853]/25 text-[11px] font-medium text-[#00c853]"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Auto-locks on exit</span>
          </span>

          <button
            type="button"
            onClick={() => void loadOverview(adminToken)}
            disabled={loadingData}
            aria-label="Refresh admin overview"
            className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.09] text-xs font-medium text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExitToTrade()}
            data-testid="admin-back-to-trade"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.09] text-xs font-medium text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Trading Terminal</span>
            <span className="sm:hidden">Trade</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLockAdmin()}
            data-testid="admin-lock-btn"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto flex flex-col gap-6">
          {/* KPI Stats Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Total Platform Volume</span>
                <Activity className="w-4 h-4 text-[#00c853]" />
              </div>
              <div
                data-testid="admin-total-volume"
                className="text-2xl font-bold font-mono tabular-nums text-white mt-2"
              >
                {formatCurrency(stats?.totalPlatformVolume ?? 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                Live: {formatCurrency(stats?.liveTradingVolume ?? 0)} ·{' '}
                {stats?.totalTradesCount ?? 0} trades
              </div>
            </div>

            <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Pending Deposits</span>
                <ArrowDownToLine className="w-4 h-4 text-amber-400" />
              </div>
              <div
                data-testid="admin-pending-deposits-count"
                className="text-2xl font-bold font-mono tabular-nums text-white mt-2"
              >
                {stats?.pendingDepositsCount ?? 0}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                Awaiting approval: {formatCurrency(stats?.pendingDepositsAmount ?? 0)}
              </div>
            </div>

            <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Pending Withdrawals</span>
                <ArrowUpFromLine className="w-4 h-4 text-[#38bdf8]" />
              </div>
              <div
                data-testid="admin-pending-withdrawals-count"
                className="text-2xl font-bold font-mono tabular-nums text-white mt-2"
              >
                {stats?.pendingWithdrawalsCount ?? 0}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                Requested: {formatCurrency(stats?.pendingWithdrawalsAmount ?? 0)}
              </div>
            </div>

            <button
              type="button"
              data-testid="admin-registered-traders-card"
              onClick={() => setActiveTab('traders')}
              className={`bg-[#151a21] border rounded-2xl p-4 sm:p-5 text-left transition-colors cursor-pointer ${
                activeTab === 'traders'
                  ? 'border-[#00c853]/65 ring-1 ring-[#00c853]/35'
                  : 'border-white/[0.08] hover:border-[#00c853]/45'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Registered Traders</span>
                <Users className="w-4 h-4 text-[#00c853]" />
              </div>
              <div
                data-testid="admin-registered-traders-count"
                className="text-2xl font-bold font-mono tabular-nums text-white mt-2"
              >
                {traders.length > 0 ? traders.length : (stats?.registeredUsersCount ?? 0)}
              </div>
              <div className="text-[11px] text-[#00c853] mt-1 font-medium">
                Click to view all trader accounts →
              </div>
            </button>
          </div>

          {!isCloudAdmin ? (
            <div
              data-testid="cloud-sync-banner"
              className="bg-amber-500/10 border border-amber-400/35 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <CloudOff className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-amber-100">
                    Connect Google Cloud Sync to Save Addresses &amp; KYC Permanently
                  </div>
                  <p className="text-[11px] text-amber-200/80 mt-0.5">
                    Sign in once with owner Google account ({BOOTSTRAPPED_ADMIN_EMAIL}) so deposit addresses, custom payment methods, and verified user accounts never reset across app updates.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="cloud-sync-banner-btn"
                onClick={() => void handleConnectGoogleCloudSync()}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b0e11] text-xs font-bold shrink-0 cursor-pointer"
              >
                Connect Google Cloud Sync
              </button>
            </div>
          ) : (
            <div
              data-testid="cloud-sync-banner"
              className="bg-[#00c853]/10 border border-[#00c853]/30 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs text-slate-200">
                <Cloud className="w-4 h-4 text-[#00c853] shrink-0" />
                <span>
                  <span className="font-semibold text-white">Cloud Database Connected</span> ({cloudUser?.email ?? BOOTSTRAPPED_ADMIN_EMAIL})
                  {cloudLastSyncedAt
                    ? ` · Synced ${new Date(cloudLastSyncedAt).toLocaleTimeString()}`
                    : ' · Auto-syncing changes'}
                </span>
              </div>
              <button
                type="button"
                disabled={cloudSyncBusy}
                data-testid="cloud-sync-banner-btn"
                onClick={() => void runBidirectionalCloudSync(adminToken, false)}
                className="px-3.5 py-1.5 rounded-lg bg-[#00c853]/20 hover:bg-[#00c853]/30 border border-[#00c853]/40 text-xs font-semibold text-[#00c853] cursor-pointer"
              >
                {cloudSyncBusy ? 'Syncing...' : 'Sync Cloud Now'}
              </button>
            </div>
          )}

          {actionMsg && (
            <div
              role="status"
              data-testid="admin-action-status"
              className="flex items-center gap-2 text-xs text-[#00c853] bg-[#00c853]/10 border border-[#00c853]/30 rounded-xl px-4 py-3"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionMsg}</span>
            </div>
          )}

          {actionErr && (
            <div
              role="alert"
              className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-xl px-4 py-3"
            >
              {actionErr}
            </div>
          )}

          {unauthorizedDomainInfo && !isCloudAdmin && (
            <div
              data-testid="firebase-domain-fix-card"
              className="bg-[#151a21] border border-amber-400/35 rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-amber-200">
                    Authorize This Netlify Domain in Firebase (One-Time Setup)
                  </div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Google Sign-In popups are blocked on new hosting domains until added to Firebase Console. Add the domain below once, then both Connect Google Cloud Sync and user Google Sign-In will work immediately.
                  </p>
                </div>
                <a
                  href={unauthorizedDomainInfo.authorizedDomainsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="open-firebase-domains-link"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b0e11] text-xs font-bold shrink-0"
                >
                  <span>Open Firebase Authorized Domains</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Domain to Add:
                  </span>
                  <code
                    data-testid="firebase-unauthorized-host"
                    className="text-xs font-mono text-white font-semibold truncate"
                  >
                    {unauthorizedDomainInfo.host}
                  </code>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="copy-firebase-domain-btn"
                    onClick={() => void handleCopyUnauthorizedHost()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-white cursor-pointer"
                  >
                    {copiedDomainHost ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#00c853]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Domain</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="retry-cloud-sync-btn"
                    onClick={() => void handleConnectGoogleCloudSync()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00c853]/15 hover:bg-[#00c853]/25 border border-[#00c853]/40 text-xs font-semibold text-[#00c853] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Connect</span>
                  </button>
                </div>
              </div>

              <ol className="text-xs text-slate-300 list-decimal list-inside space-y-1">
                <li>Click <strong>Open Firebase Authorized Domains</strong> above (Authentication → Settings → Authorized domains).</li>
                <li>Click <strong>Add domain</strong>, paste <code className="text-white font-mono">{unauthorizedDomainInfo.host}</code>, and save.</li>
                <li>Return here and click <strong>Retry Connect</strong>.</li>
              </ol>
            </div>
          )}

          {/* Navigation Tabs & Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Admin sections"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#151a21] border border-white/[0.08] rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'deposits'}
                data-testid="admin-tab-deposits"
                onClick={() => setActiveTab('deposits')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'deposits'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Deposits ({deposits.filter((d) => d.status === 'PENDING').length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'withdrawals'}
                data-testid="admin-tab-withdrawals"
                onClick={() => setActiveTab('withdrawals')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'withdrawals'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" />
                <span>Withdrawals ({withdrawals.filter((w) => w.status === 'PENDING').length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'traders'}
                data-testid="admin-tab-traders"
                onClick={() => setActiveTab('traders')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'traders'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Registered Traders ({traders.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'otc'}
                data-testid="admin-tab-otc"
                onClick={() => setActiveTab('otc')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'otc'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Activity className="w-3.5 h-3.5 text-amber-300" />
                <span>OTC Control ({OTC_SYMBOLS.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'methods'}
                data-testid="admin-tab-methods"
                onClick={() => setActiveTab('methods')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'methods'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Payment Methods & Scanner ({paymentMethods.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'payouts'}
                data-testid="admin-tab-payouts"
                onClick={() => setActiveTab('payouts')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'payouts'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>All Market Percentages</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'bonuses'}
                data-testid="admin-tab-bonuses"
                onClick={() => setActiveTab('bonuses')}
                className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'bonuses'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Tag className="w-3.5 h-3.5 text-[#00c853]" />
                <span>Bonus Codes ({bonusCodes.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'notifications'}
                data-testid="admin-tab-notifications"
                onClick={() => setActiveTab('notifications')}
                className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'notifications'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Bell className="w-3.5 h-3.5 text-[#ff5238]" />
                <span>Notifications ({notifications.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'emails'}
                data-testid="admin-tab-emails"
                onClick={() => {
                  setActiveTab('emails');
                  void handleRefreshEmailOutbox();
                }}
                className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'emails'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5 text-[#00c853]" />
                <span>Email &amp; OTP Alerts ({emailOutbox.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'affiliates'}
                data-testid="admin-tab-affiliates"
                onClick={() => setActiveTab('affiliates')}
                className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                  activeTab === 'affiliates'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Handshake className="w-3.5 h-3.5 text-[#00c853]" />
                <span>
                  Affiliates ({affiliateData?.summary.totalPartners ?? 0}
                  {(affiliateData?.summary.pendingPayoutsCount ?? 0) > 0
                    ? ` · ${affiliateData?.summary.pendingPayoutsCount} pending`
                    : ''}
                  )
                </span>
              </button>
            </div>

            {(activeTab === 'deposits' || activeTab === 'withdrawals') && (
              <div className="flex items-center gap-1 p-1 bg-[#151a21] border border-white/[0.08] rounded-xl">
                {(['PENDING', 'ALL'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      statusFilter === f
                        ? 'bg-[#00c853]/18 text-[#00c853]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f === 'PENDING' ? 'Pending Only' : 'All Requests'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Deposits Queue */}
          {activeTab === 'deposits' && (
            <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
              {visibleDeposits.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  No {statusFilter === 'PENDING' ? 'pending ' : ''}deposit requests.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[720px]">
                    <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                      <tr>
                        <th className="py-3 px-4">Trader</th>
                        <th className="py-3 px-4">Method</th>
                        <th className="py-3 px-4">TxID / Ref</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-xs">
                      {visibleDeposits.map((dep) => {
                        const busy = actionBusyId === dep.id;
                        return (
                          <tr
                            key={dep.id}
                            data-testid={`admin-deposit-row-${dep.id}`}
                            className="hover:bg-white/[0.02]"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-white">{dep.userName}</div>
                              <div className="text-[11px] text-slate-400">{dep.userEmail}</div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-200 whitespace-nowrap">
                              {formatMethodLabel(dep.network)}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-300 max-w-[220px] truncate">
                              {dep.txHash}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-bold text-[#00c853]">
                                +{formatCurrency(dep.amount)}
                              </div>
                              {(dep.bonusAmount ?? 0) > 0 && (
                                <div className="text-[11px] font-semibold text-amber-300 mt-0.5">
                                  +{formatCurrency(dep.bonusAmount!)} ({dep.bonusPercent}% · {dep.promoCode})
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                  dep.status === 'APPROVED'
                                    ? 'bg-[#00c853]/15 text-[#00c853]'
                                    : dep.status === 'REJECTED'
                                      ? 'bg-[#ff1744]/15 text-[#ff6b81]'
                                      : 'bg-amber-400/15 text-amber-300'
                                }`}
                              >
                                {dep.status === 'APPROVED' ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : dep.status === 'REJECTED' ? (
                                  <XCircle className="w-3 h-3" />
                                ) : (
                                  <Clock className="w-3 h-3" />
                                )}
                                <span>{dep.status}</span>
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              {dep.status === 'PENDING' ? (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    data-testid={`approve-deposit-${dep.id}`}
                                    onClick={() => void handleReviewDeposit(dep.id, 'approve')}
                                    className="px-3 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] font-bold cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    data-testid={`reject-deposit-${dep.id}`}
                                    onClick={() => void handleReviewDeposit(dep.id, 'reject')}
                                    className="px-3 py-1.5 rounded-lg bg-[#ff1744]/18 hover:bg-[#ff1744]/30 border border-[#ff1744]/40 disabled:opacity-50 text-[#ff6b81] font-semibold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <span className="text-slate-500">Reviewed</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Withdrawals Queue */}
          {activeTab === 'withdrawals' && (
            <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
              {visibleWithdrawals.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  No {statusFilter === 'PENDING' ? 'pending ' : ''}withdrawal requests.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[720px]">
                    <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                      <tr>
                        <th className="py-3 px-4">Trader</th>
                        <th className="py-3 px-4">Method</th>
                        <th className="py-3 px-4">Destination Address / ID</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-xs">
                      {visibleWithdrawals.map((wd) => {
                        const busy = actionBusyId === wd.id;
                        return (
                          <tr
                            key={wd.id}
                            data-testid={`admin-withdrawal-row-${wd.id}`}
                            className="hover:bg-white/[0.02]"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-white">{wd.userName}</div>
                              <div className="text-[11px] text-slate-400">{wd.userEmail}</div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-200 whitespace-nowrap">
                              {formatMethodLabel(wd.network)}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-300 max-w-[230px] truncate">
                              {wd.destinationAddress}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-white whitespace-nowrap">
                              {formatCurrency(wd.amount)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                  wd.status === 'APPROVED'
                                    ? 'bg-[#00c853]/15 text-[#00c853]'
                                    : wd.status === 'REJECTED'
                                      ? 'bg-[#ff1744]/15 text-[#ff6b81]'
                                      : 'bg-amber-400/15 text-amber-300'
                                }`}
                              >
                                {wd.status === 'APPROVED' ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : wd.status === 'REJECTED' ? (
                                  <XCircle className="w-3 h-3" />
                                ) : (
                                  <Clock className="w-3 h-3" />
                                )}
                                <span>{wd.status}</span>
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              {wd.status === 'PENDING' ? (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    data-testid={`approve-withdrawal-${wd.id}`}
                                    onClick={() => void handleReviewWithdrawal(wd.id, 'approve')}
                                    className="px-3 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] font-bold cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    data-testid={`reject-withdrawal-${wd.id}`}
                                    onClick={() => void handleReviewWithdrawal(wd.id, 'reject')}
                                    className="px-3 py-1.5 rounded-lg bg-[#ff1744]/18 hover:bg-[#ff1744]/30 border border-[#ff1744]/40 disabled:opacity-50 text-[#ff6b81] font-semibold cursor-pointer"
                                  >
                                    Reject & Refund
                                  </button>
                                </div>
                              ) : (
                                <span className="text-slate-500">Reviewed</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Payment Methods, Deposit Address & Scanner QR Management */}
          {activeTab === 'methods' && (
            <div className="flex flex-col gap-6">
              {/* Add Custom Payment Method */}
              <form
                data-testid="add-payment-method-form"
                onSubmit={(e) => void handleCreatePaymentMethod(e)}
                className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2
                      className="text-lg font-bold text-white flex items-center gap-2"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      <Plus className="w-4 h-4 text-[#00c853]" />
                      <span>Add New Deposit / Withdrawal Method</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Add any payment gateway, crypto wallet, Binance Pay, bKash/Nagad, or bank channel with a custom QR scanner image.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Method Name
                    </label>
                    <input
                      type="text"
                      required
                      data-testid="new-method-label"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder="e.g. Binance Pay"
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Network / Subtitle
                    </label>
                    <input
                      type="text"
                      data-testid="new-method-network"
                      value={newNetworkName}
                      onChange={(e) => setNewNetworkName(e.target.value)}
                      placeholder="e.g. Instant Pay ID"
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Deposit Address / Account Number
                    </label>
                    <input
                      type="text"
                      required
                      data-testid="new-method-address"
                      value={newAddress}
                      onChange={(e) => setNewAddress(e.target.value)}
                      placeholder="Wallet address, Pay ID, or number"
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs font-mono text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Minimum Amount ($)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      step="1"
                      data-testid="new-method-min"
                      value={newMinAmount}
                      onChange={(e) => setNewMinAmount(e.target.value)}
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs font-mono text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                      <span className="text-slate-400">Category:</span>
                      <select
                        data-testid="new-method-category"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value as PaymentMethodCategory)}
                        className="h-8 bg-[#0b0e11] border border-white/[0.1] rounded-lg px-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value="CRYPTO">Crypto</option>
                        <option value="E_PAY">E-Pay</option>
                        <option value="BANKS">Banks</option>
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="new-method-popular"
                        checked={newPopular}
                        onChange={(e) => setNewPopular(e.target.checked)}
                        className="rounded border-white/20 bg-[#0b0e11] text-[#00c853]"
                      />
                      <span>Popular</span>
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="new-method-allow-deposit"
                        checked={newAllowDeposit}
                        onChange={(e) => setNewAllowDeposit(e.target.checked)}
                        className="rounded border-white/20 bg-[#0b0e11] text-[#00c853]"
                      />
                      <span>Enable for Deposit</span>
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="new-method-allow-withdraw"
                        checked={newAllowWithdraw}
                        onChange={(e) => setNewAllowWithdraw(e.target.checked)}
                        className="rounded border-white/20 bg-[#0b0e11] text-[#00c853]"
                      />
                      <span>Enable for Withdrawal</span>
                    </label>

                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.1] text-xs font-medium text-slate-200 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-[#00c853]" />
                      <span>
                        {newScannerDataUrl ? 'Scanner Image Ready' : 'Upload QR Scanner (Optional)'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        data-testid="new-method-scanner-input"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          void readFileAsDataUrl(file)
                            .then((url) => setNewScannerDataUrl(url))
                            .catch((err) =>
                              setActionErr(
                                err instanceof Error ? err.message : 'Unable to read image.'
                              )
                            );
                        }}
                      />
                    </label>

                    {newScannerDataUrl && (
                      <div className="flex items-center gap-2">
                        <img
                          src={newScannerDataUrl}
                          alt="New method scanner preview"
                          className="w-9 h-9 rounded-md object-contain bg-white p-0.5"
                        />
                        <button
                          type="button"
                          onClick={() => setNewScannerDataUrl(null)}
                          className="text-[11px] text-[#ff6b81] hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={creatingMethod}
                    data-testid="create-payment-method-btn"
                    className="px-4 h-10 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{creatingMethod ? 'Adding Method...' : 'Add Payment Method'}</span>
                  </button>
                </div>
              </form>

              {/* Filter & Search Bar for Payment Methods */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All (${paymentMethods.length})` },
                      {
                        id: 'POPULAR',
                        label: `Popular (${paymentMethods.filter((m) => m.popular).length})`,
                      },
                      {
                        id: 'CRYPTO',
                        label: `Crypto (${paymentMethods.filter((m) => inferPaymentMethodCategory(m) === 'CRYPTO').length})`,
                      },
                      {
                        id: 'E_PAY',
                        label: `E-Pay (${paymentMethods.filter((m) => inferPaymentMethodCategory(m) === 'E_PAY').length})`,
                      },
                      {
                        id: 'BANKS',
                        label: `Banks (${paymentMethods.filter((m) => inferPaymentMethodCategory(m) === 'BANKS').length})`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMethodCategoryFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        methodCategoryFilter === f.id
                          ? 'bg-[#00c853]/15 border-[#00c853]/45 text-[#00c853]'
                          : 'bg-[#151a21] border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={methodSearch}
                    onChange={(e) => setMethodSearch(e.target.value)}
                    placeholder="Filter payment methods..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#151a21] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00c853]/50"
                  />
                </div>
              </div>

              {/* Save-All Banner whenever 1+ deposit addresses have unsaved changes */}
              {(() => {
                const dirtyCount = paymentMethods.filter((m) => isMethodDraftDirty(m)).length;
                if (dirtyCount === 0) return null;
                return (
                  <div
                    data-testid="unsaved-methods-banner"
                    className="bg-amber-500/12 border border-amber-400/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <span className="text-xs font-semibold text-amber-200">
                      You have unsaved deposit address edits on {dirtyCount}{' '}
                      {dirtyCount === 1 ? 'method' : 'methods'}. Save so changes stay permanently after refresh.
                    </span>
                    <button
                      type="button"
                      disabled={methodBusyId !== null}
                      data-testid="save-all-methods-btn"
                      onClick={() => void handleSaveAllDirtyMethods()}
                      className="px-4 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] text-xs font-bold cursor-pointer"
                    >
                      {methodBusyId === 'ALL'
                        ? 'Saving All...'
                        : `Save All Changes (${dirtyCount})`}
                    </button>
                  </div>
                );
              })()}

              {/* Existing Payment Methods List */}
              <div className="flex flex-col gap-4">
                {paymentMethods
                  .filter((method) => {
                    if (methodCategoryFilter === 'POPULAR' && !method.popular) return false;
                    if (
                      methodCategoryFilter !== 'ALL' &&
                      methodCategoryFilter !== 'POPULAR' &&
                      inferPaymentMethodCategory(method) !== methodCategoryFilter
                    ) {
                      return false;
                    }
                    if (methodSearch.trim()) {
                      const q = methodSearch.trim().toLowerCase();
                      return (
                        method.label.toLowerCase().includes(q) ||
                        method.networkName.toLowerCase().includes(q) ||
                        method.id.toLowerCase().includes(q)
                      );
                    }
                    return true;
                  })
                  .map((method) => {
                  const draft = methodDrafts[method.id] ?? {
                    label: method.label,
                    networkName: method.networkName,
                    address: method.address,
                    minAmount: String(method.minAmount),
                  };
                  const busy = methodBusyId === method.id || methodBusyId === 'ALL';
                  const isDirty = isMethodDraftDirty(method);

                  return (
                    <div
                      key={method.id}
                      data-testid={`admin-method-card-${method.id}`}
                      className={`bg-[#151a21] border rounded-2xl p-5 flex flex-col gap-4 transition-colors ${
                        isDirty
                          ? 'border-amber-400/55'
                          : method.enabled
                            ? 'border-white/[0.09]'
                            : 'border-white/[0.05] opacity-80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-base font-bold text-white truncate">
                            {method.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              method.enabled
                                ? 'bg-[#00c853]/15 text-[#00c853]'
                                : 'bg-slate-700/60 text-slate-400'
                            }`}
                          >
                            {method.enabled ? 'ACTIVE' : 'OFF'}
                          </span>
                          {isDirty && (
                            <span
                              data-testid={`dirty-badge-${method.id}`}
                              className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/20 text-amber-300"
                            >
                              Unsaved
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            data-testid={`toggle-method-enabled-${method.id}`}
                            onClick={() =>
                              void patchPaymentMethod(
                                method.id,
                                { enabled: !method.enabled },
                                `${method.label} turned ${!method.enabled ? 'ON' : 'OFF'}.`
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                              method.enabled
                                ? 'bg-[#00c853]/15 border-[#00c853]/45 text-[#00c853]'
                                : 'bg-[#ff1744]/12 border-[#ff1744]/35 text-[#ff6b81]'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{method.enabled ? 'Method ON' : 'Method OFF'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            data-testid={`toggle-method-deposit-${method.id}`}
                            onClick={() =>
                              void patchPaymentMethod(
                                method.id,
                                { allowDeposit: !method.allowDeposit },
                                `${method.label} deposits turned ${!method.allowDeposit ? 'ON' : 'OFF'}.`
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                              method.allowDeposit
                                ? 'bg-white/[0.08] border-white/[0.15] text-white'
                                : 'bg-[#0b0e11] border-white/[0.08] text-slate-400'
                            }`}
                          >
                            Deposit: {method.allowDeposit ? 'ON' : 'OFF'}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            data-testid={`toggle-method-withdraw-${method.id}`}
                            onClick={() =>
                              void patchPaymentMethod(
                                method.id,
                                { allowWithdraw: !method.allowWithdraw },
                                `${method.label} withdrawals turned ${!method.allowWithdraw ? 'ON' : 'OFF'}.`
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                              method.allowWithdraw
                                ? 'bg-white/[0.08] border-white/[0.15] text-white'
                                : 'bg-[#0b0e11] border-white/[0.08] text-slate-400'
                            }`}
                          >
                            Withdraw: {method.allowWithdraw ? 'ON' : 'OFF'}
                          </button>

                          {method.kind === 'CUSTOM' && (
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`delete-method-${method.id}`}
                              onClick={() => void handleDeletePaymentMethod(method)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#ff1744]/15 hover:bg-[#ff1744]/25 border border-[#ff1744]/35 text-xs font-semibold text-[#ff6b81] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-4 items-start">
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveMethodDetails(method);
                          }}
                          className="flex flex-col gap-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                Method Title
                              </label>
                              <input
                                type="text"
                                data-testid={`edit-method-label-${method.id}`}
                                value={draft.label}
                                onChange={(e) =>
                                  setMethodDrafts((prev) => ({
                                    ...prev,
                                    [method.id]: { ...draft, label: e.target.value },
                                  }))
                                }
                                className="w-full h-9 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs text-white focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                Network / Channel Info
                              </label>
                              <input
                                type="text"
                                data-testid={`edit-method-network-${method.id}`}
                                value={draft.networkName}
                                onChange={(e) =>
                                  setMethodDrafts((prev) => ({
                                    ...prev,
                                    [method.id]: { ...draft, networkName: e.target.value },
                                  }))
                                }
                                className="w-full h-9 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs text-white focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                Min Deposit / Withdraw ($)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={10000}
                                data-testid={`edit-method-min-${method.id}`}
                                value={draft.minAmount}
                                onChange={(e) =>
                                  setMethodDrafts((prev) => ({
                                    ...prev,
                                    [method.id]: { ...draft, minAmount: e.target.value },
                                  }))
                                }
                                className="w-full h-9 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs font-mono text-white focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                            <div className="flex-1">
                              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                Deposit Wallet Address / Receiving ID
                              </label>
                              <input
                                type="text"
                                data-testid={`edit-method-address-${method.id}`}
                                value={draft.address}
                                onChange={(e) =>
                                  setMethodDrafts((prev) => ({
                                    ...prev,
                                    [method.id]: { ...draft, address: e.target.value },
                                  }))
                                }
                                className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-lg px-3 text-xs font-mono text-white focus:outline-none"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={busy}
                              data-testid={`save-method-${method.id}`}
                              className={`h-10 px-4 rounded-lg disabled:opacity-50 text-xs font-bold shrink-0 cursor-pointer ${
                                isDirty
                                  ? 'bg-[#00e676] hover:bg-[#19f085] text-[#04140a] ring-2 ring-[#00c853]/40'
                                  : 'bg-[#00c853] hover:bg-[#00db5b] text-[#04140a]'
                              }`}
                            >
                              {busy ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </form>

                        {/* Scanner QR Upload Panel */}
                        <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-3 flex items-center gap-3">
                          <div className="w-16 h-16 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            {method.hasCustomScanner && !failedScannerIds[method.id] ? (
                              <img
                                src={resolveApiUrl(
                                  `/api/payment-methods/${method.id}/scanner?v=${method.scannerUpdatedAt ?? 1}`
                                )}
                                alt={`${method.label} uploaded scanner`}
                                data-testid={`admin-scanner-preview-${method.id}`}
                                onError={() =>
                                  setFailedScannerIds((prev) => ({ ...prev, [method.id]: true }))
                                }
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <QrCode className="w-8 h-8 text-[#0b0e11]" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                            <div className="text-[11px] font-semibold text-white">
                              {method.hasCustomScanner ? 'Custom Scanner Active' : 'Auto-Generated QR'}
                            </div>
                            <label className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white cursor-pointer">
                              <ImagePlus className="w-3 h-3 text-[#00c853]" />
                              <span>{method.hasCustomScanner ? 'Change Scanner' : 'Upload Scanner'}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                data-testid={`upload-scanner-${method.id}`}
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  void handleUploadMethodScanner(method, file);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {method.hasCustomScanner && (
                              <button
                                type="button"
                                disabled={busy}
                                data-testid={`clear-scanner-${method.id}`}
                                onClick={() =>
                                  void patchPaymentMethod(
                                    method.id,
                                    { clearScanner: true },
                                    `Removed custom scanner for ${method.label}; reverted to auto QR.`
                                  )
                                }
                                className="text-[11px] text-[#ff6b81] hover:underline text-left cursor-pointer"
                              >
                                Use Auto QR Instead
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* OTC Markets Control */}
          {activeTab === 'otc' && (
            <div data-testid="admin-otc-section" className="flex flex-col gap-5">
              <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-4">
                <div>
                  <h2
                    className="text-lg font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    OTC Markets, 3 Control Modes, Smoothness &amp; Candle Size ({OTC_SYMBOLS.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Choose between <span className="text-[#00c853] font-semibold">Simple Mode</span> (smooth, natural market behavior regardless of UP/DOWN trades),{' '}
                    <span className="text-amber-300 font-semibold">Up/Down Move</span> (if $500 is on UP and $200 on DOWN, market moves DOWN so majority loses), or{' '}
                    <span className="text-sky-300 font-semibold">Manual Force UP / DOWN</span>.
                  </p>
                </div>

                {/* Global 3-Mode Control Bar (Applies to All OTC Markets) */}
                {(() => {
                  const activeModes = new Set(
                    OTC_SYMBOLS.map((sym) => (otcControls[sym] ?? DEFAULT_OTC_CONTROLS[sym]).controlMode)
                  );
                  const allSimple = activeModes.size === 1 && activeModes.has('NEUTRAL');
                  const allUpDownMove = activeModes.size === 1 && activeModes.has('AUTO_MINOR_SIDE');
                  const allForceUp = activeModes.size === 1 && activeModes.has('FORCE_UP');
                  const allForceDown = activeModes.size === 1 && activeModes.has('FORCE_DOWN');
                  return (
                    <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          All Markets Mode (3 Modes)
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {allSimple
                            ? 'Active: Simple Mode (Smooth & Fair)'
                            : allUpDownMove
                              ? 'Active: Up/Down Move (Minor Side Wins)'
                              : allForceUp
                                ? 'Active: Manual Force UP ↑'
                                : allForceDown
                                  ? 'Active: Manual Force DOWN ↓'
                                  : 'Active: Custom Per-Pair Modes'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          disabled={otcBusySymbol !== null}
                          data-testid="otc-all-mode-NEUTRAL"
                          onClick={() =>
                            void handlePatchAllOtcControls(
                              { controlMode: 'NEUTRAL' },
                              'All OTC markets set to Simple Mode (smooth natural behavior).'
                            )
                          }
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            allSimple
                              ? 'bg-[#00c853]/15 border-[#00c853]/60 text-white'
                              : 'bg-[#151a21] border-white/[0.08] text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#00c853]">1. Simple Mode</span>
                            {allSimple && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#00c853]/20 text-[#00c853]">
                                ON
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1">
                            Smooth natural candles. Live &amp; Demo UP/DOWN trades settle fairly without steering.
                          </p>
                        </button>

                        <button
                          type="button"
                          disabled={otcBusySymbol !== null}
                          data-testid="otc-all-mode-AUTO_MINOR_SIDE"
                          onClick={() =>
                            void handlePatchAllOtcControls(
                              { controlMode: 'AUTO_MINOR_SIDE' },
                              'All OTC markets set to Up/Down Move (larger Live volume loses).'
                            )
                          }
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            allUpDownMove
                              ? 'bg-amber-500/15 border-amber-400/60 text-white'
                              : 'bg-[#151a21] border-white/[0.08] text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-300">2. Up/Down Move</span>
                            {allUpDownMove && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                ON
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1">
                            Example: $500 UP vs $200 DOWN moves DOWN so the larger UP side loses.
                          </p>
                        </button>

                        <div
                          className={`p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                            allForceUp || allForceDown
                              ? 'bg-sky-500/12 border-sky-400/55'
                              : 'bg-[#151a21] border-white/[0.08]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-sky-300">3. Manual Force ↑ / ↓</span>
                            {(allForceUp || allForceDown) && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                                {allForceUp ? 'UP ↑' : 'DOWN ↓'}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={otcBusySymbol !== null}
                              data-testid="otc-all-mode-FORCE_UP"
                              onClick={() =>
                                void handlePatchAllOtcControls(
                                  { controlMode: 'FORCE_UP' },
                                  'All OTC markets forced UP ↑.'
                                )
                              }
                              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                allForceUp
                                  ? 'bg-[#00c853]/25 border-[#00c853] text-[#00c853]'
                                  : 'bg-[#0b0e11] border-white/[0.1] text-slate-200 hover:border-[#00c853]/60'
                              }`}
                            >
                              Force UP ↑
                            </button>
                            <button
                              type="button"
                              disabled={otcBusySymbol !== null}
                              data-testid="otc-all-mode-FORCE_DOWN"
                              onClick={() =>
                                void handlePatchAllOtcControls(
                                  { controlMode: 'FORCE_DOWN' },
                                  'All OTC markets forced DOWN ↓.'
                                )
                              }
                              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                allForceDown
                                  ? 'bg-[#ff1744]/25 border-[#ff1744] text-[#ff6b81]'
                                  : 'bg-[#0b0e11] border-white/[0.1] text-slate-200 hover:border-[#ff1744]/60'
                              }`}
                            >
                              Force DOWN ↓
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Global Apply-All Smooth Move & Candle Size Bar */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      All Markets Speed &amp; Smoothness:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'ULTRA_SLOW', label: 'Ultra Slow' },
                          { id: 'SMOOTH', label: 'Smooth' },
                          { id: 'NORMAL', label: 'Normal' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={`all-smooth-${opt.id}`}
                          type="button"
                          disabled={otcBusySymbol !== null}
                          data-testid={`otc-all-smooth-${opt.id}`}
                          onClick={() =>
                            void handlePatchAllOtcControls(
                              { smoothnessMode: opt.id },
                              `All OTC markets speed set to "${opt.label}".`
                            )
                          }
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#151a21] hover:bg-sky-500/20 border border-white/[0.1] hover:border-sky-400/50 text-slate-200 cursor-pointer transition-colors"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      All Markets Candle Size:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'SMALL', label: 'Small' },
                          { id: 'MEDIUM', label: 'Medium' },
                          { id: 'REALISTIC', label: 'Realistic' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={`all-size-${opt.id}`}
                          type="button"
                          disabled={otcBusySymbol !== null}
                          data-testid={`otc-all-size-${opt.id}`}
                          onClick={() =>
                            void handlePatchAllOtcControls(
                              { candleSizeMode: opt.id },
                              `All OTC candle bodies set to "${opt.label}" (compact wicks, zero mega-bars).`
                            )
                          }
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#151a21] hover:bg-emerald-500/20 border border-white/[0.1] hover:border-emerald-400/50 text-slate-200 cursor-pointer transition-colors"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {OTC_SYMBOLS.map((sym) => {
                  const asset = ASSET_MAP[sym];
                  const ctrl = otcControls[sym] ?? DEFAULT_OTC_CONTROLS[sym];
                  const exposure = otcExposures.find((e) => e.symbol === sym);
                  const busy = otcBusySymbol === sym;
                  const upVol = exposure?.upVolume ?? 0;
                  const downVol = exposure?.downVolume ?? 0;
                  const totalVol = upVol + downVol;
                  const upShare = totalVol > 0 ? Math.round((upVol / totalVol) * 100) : 50;
                  const currentPattern = ctrl.marketPattern ?? 'AUTO_MIXED';
                  const activePhase = exposure?.activePattern ?? 'RANGING';

                  return (
                    <div
                      key={sym}
                      data-testid={`admin-otc-card-${sym}`}
                      className={`bg-[#151a21] border rounded-2xl p-5 flex flex-col gap-4 ${
                        ctrl.enabled ? 'border-white/[0.09]' : 'border-white/[0.05] opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <CurrencyPairBadge base={asset.base} quote={asset.quote} />
                          <div>
                            <div className="text-sm font-bold text-white flex items-center gap-2">
                              <span>{asset.pair}</span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  ctrl.enabled
                                    ? 'bg-[#00c853]/15 text-[#00c853]'
                                    : 'bg-slate-700/60 text-slate-400'
                                }`}
                              >
                                {ctrl.enabled ? 'LIVE 24/7' : 'PAUSED'}
                              </span>
                            </div>
                            <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5 flex items-center gap-2">
                              <span>
                                Spot:{' '}
                                <span className="text-white font-semibold">
                                  {formatAssetPrice(exposure?.price ?? asset.basePrice, sym)}
                                </span>
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className="text-[11px] font-sans text-sky-300 font-medium">
                                Phase: {activePhase}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`toggle-otc-enabled-${sym}`}
                          onClick={() =>
                            void handlePatchOtcControl(
                              sym,
                              { enabled: !ctrl.enabled },
                              `${asset.pair} turned ${!ctrl.enabled ? 'ON' : 'OFF'}.`
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                            ctrl.enabled
                              ? 'bg-[#00c853]/15 border-[#00c853]/45 text-[#00c853]'
                              : 'bg-[#ff1744]/12 border-[#ff1744]/35 text-[#ff6b81]'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{ctrl.enabled ? 'Market ON' : 'Market OFF'}</span>
                        </button>
                      </div>

                      {/* Live Exposure Meter */}
                      <div className="bg-[#0b0e11] border border-white/[0.07] rounded-xl p-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-[#00c853] font-semibold">
                            UP: {formatCurrency(upVol)} ({exposure?.upCount ?? 0})
                          </span>
                          <span className="text-[#ff6b81] font-semibold">
                            DOWN: {formatCurrency(downVol)} ({exposure?.downCount ?? 0})
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#1c232d] overflow-hidden flex">
                          <div
                            className="bg-[#00c853] transition-all"
                            style={{ width: `${upShare}%` }}
                          />
                          <div
                            className="bg-[#ff1744] transition-all"
                            style={{ width: `${100 - upShare}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">
                            {exposure?.reason ?? 'Waiting for OTC positions'}
                          </span>
                          <span
                            className={`font-semibold ${
                              exposure?.effectiveBias === 'UP'
                                ? 'text-[#00c853]'
                                : exposure?.effectiveBias === 'DOWN'
                                  ? 'text-[#ff6b81]'
                                  : 'text-slate-400'
                            }`}
                          >
                            {exposure?.effectiveBias === 'UP'
                              ? 'Steering UP ↑'
                              : exposure?.effectiveBias === 'DOWN'
                                ? 'Steering DOWN ↓'
                                : 'Balanced'}
                          </span>
                        </div>
                      </div>

                      {/* Market Pattern Selector */}
                      <div className="flex flex-col gap-2">
                        <div className="text-[11px] font-medium text-slate-400">
                          Market Pattern (Trend &amp; Structure)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                          {(
                            [
                              { id: 'AUTO_MIXED', label: 'Auto Mixed' },
                              { id: 'UPTREND', label: 'Uptrend' },
                              { id: 'DOWNTREND', label: 'Downtrend' },
                              { id: 'RANGING', label: 'Ranging' },
                              { id: 'SIDEWAYS', label: 'Sideways' },
                            ] as const
                          ).map((opt) => {
                            const active = currentPattern === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={busy}
                                data-testid={`otc-pattern-${sym}-${opt.id}`}
                                onClick={() =>
                                  void handlePatchOtcControl(
                                    sym,
                                    { marketPattern: opt.id },
                                    `${asset.pair} pattern set to "${opt.label}".`
                                  )
                                }
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-sky-500/20 border-sky-400/55 text-sky-300'
                                    : 'bg-[#0b0e11] border-white/[0.08] text-slate-300 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Price Control Mode (3 Modes) */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-slate-400">
                            Price Control Mode (3 Modes)
                          </span>
                          <span className="text-[10.5px] font-semibold text-slate-300">
                            {ctrl.controlMode === 'NEUTRAL'
                              ? 'Simple Mode (Fair)'
                              : ctrl.controlMode === 'AUTO_MINOR_SIDE'
                                ? 'Up/Down Move (Minor Wins)'
                                : ctrl.controlMode === 'FORCE_UP'
                                  ? 'Manual Force UP ↑'
                                  : 'Manual Force DOWN ↓'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {(
                            [
                              {
                                id: 'NEUTRAL',
                                label: 'Simple Mode',
                                activeCls: 'bg-[#00c853]/18 border-[#00c853]/60 text-[#00c853]',
                              },
                              {
                                id: 'AUTO_MINOR_SIDE',
                                label: 'Up/Down Move',
                                activeCls: 'bg-amber-500/18 border-amber-400/60 text-amber-300',
                              },
                              {
                                id: 'FORCE_UP',
                                label: 'Force UP ↑',
                                activeCls: 'bg-[#00c853]/18 border-[#00c853]/60 text-[#00c853]',
                              },
                              {
                                id: 'FORCE_DOWN',
                                label: 'Force DOWN ↓',
                                activeCls: 'bg-[#ff1744]/18 border-[#ff1744]/60 text-[#ff6b81]',
                              },
                            ] as const
                          ).map((opt) => {
                            const active = ctrl.controlMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={busy}
                                data-testid={`otc-mode-${sym}-${opt.id}`}
                                onClick={() =>
                                  void handlePatchOtcControl(
                                    sym,
                                    { controlMode: opt.id },
                                    `${asset.pair} mode set to "${opt.label}".`
                                  )
                                }
                                className={`px-2 py-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? opt.activeCls
                                    : 'bg-[#0b0e11] border-white/[0.08] text-slate-300 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Smooth Move Pace & Candle Body Size */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="flex flex-col gap-1.5">
                          <span className="text-[11px] font-medium text-slate-400">
                            Smooth Move Pace
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { id: 'ULTRA_SLOW', label: 'Ultra Slow' },
                                { id: 'SMOOTH', label: 'Smooth' },
                                { id: 'NORMAL', label: 'Normal' },
                              ] as const
                            ).map((opt) => {
                              const active = (ctrl.smoothnessMode ?? 'ULTRA_SLOW') === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={busy}
                                  data-testid={`otc-smooth-${sym}-${opt.id}`}
                                  onClick={() =>
                                    void handlePatchOtcControl(
                                      sym,
                                      { smoothnessMode: opt.id },
                                      `${asset.pair} move speed set to "${opt.label}".`
                                    )
                                  }
                                  className={`px-1.5 py-1.5 rounded-lg text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-sky-500/20 border-sky-400/55 text-sky-300'
                                      : 'bg-[#0b0e11] border-white/[0.08] text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <span className="text-[11px] font-medium text-slate-400">
                            Candle Size Profile
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { id: 'SMALL', label: 'Small' },
                                { id: 'MEDIUM', label: 'Medium' },
                                { id: 'REALISTIC', label: 'Realistic' },
                              ] as const
                            ).map((opt) => {
                              const active = (ctrl.candleSizeMode ?? 'MEDIUM') === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={busy}
                                  data-testid={`otc-size-${sym}-${opt.id}`}
                                  onClick={() =>
                                    void handlePatchOtcControl(
                                      sym,
                                      { candleSizeMode: opt.id },
                                      `${asset.pair} candle body profile set to "${opt.label}".`
                                    )
                                  }
                                  className={`px-1.5 py-1.5 rounded-lg text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-300'
                                      : 'bg-[#0b0e11] border-white/[0.08] text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Bias Strength */}
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-[11px] font-medium text-slate-400">
                          Steering Strength:
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              disabled={busy}
                              data-testid={`otc-strength-${sym}-${lvl}`}
                              onClick={() =>
                                void handlePatchOtcControl(
                                  sym,
                                  { biasStrength: lvl },
                                  `${asset.pair} steering strength set to Level ${lvl}.`
                                )
                              }
                              className={`w-7 h-7 rounded-md text-xs font-mono font-bold border cursor-pointer ${
                                ctrl.biasStrength === lvl
                                  ? 'bg-[#00c853] border-[#00c853] text-[#04140a]'
                                  : 'bg-[#0b0e11] border-white/[0.09] text-slate-300 hover:text-white'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* All Market Percentages */}
          {activeTab === 'payouts' && (
            <form
              onSubmit={(e) => void handleSavePayouts(e)}
              className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2
                    className="text-lg font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    All Market Payout Percentages
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Edit payout return percentages (10% – 99%) individually per market or apply a single rate across all markets.
                  </p>
                </div>

                {/* Quick Apply to All Markets */}
                <div className="flex items-center gap-2 bg-[#0b0e11] border border-white/[0.08] rounded-xl px-3 py-2">
                  <span className="text-xs text-slate-300 whitespace-nowrap">All Markets:</span>
                  <div className="flex items-center bg-[#151a21] border border-white/[0.1] rounded-lg px-2.5 h-8 w-20">
                    <input
                      type="number"
                      min={10}
                      max={99}
                      step={1}
                      data-testid="bulk-payout-input"
                      value={bulkPayout}
                      onChange={(e) => setBulkPayout(e.target.value)}
                      className="w-full bg-transparent text-xs font-mono tabular-nums font-bold text-[#00c853] focus:outline-none text-right"
                    />
                    <Percent className="w-3 h-3 text-slate-400 ml-1 shrink-0" />
                  </div>
                  <button
                    type="button"
                    data-testid="apply-bulk-payout-btn"
                    onClick={handleApplyBulkPayout}
                    className="px-2.5 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    Apply to All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {ASSETS.map((asset) => {
                  const sym = asset.symbol as AssetSymbol;
                  const val = payoutDraft[sym] ?? String(asset.payoutPercent);
                  return (
                    <div
                      key={sym}
                      className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CurrencyPairBadge base={asset.base} quote={asset.quote} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">{asset.pair}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {asset.category} · {asset.name}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center bg-[#151a21] border border-white/[0.1] focus-within:border-[#00c853]/60 rounded-lg px-3 h-10 w-24">
                          <input
                            type="number"
                            min={10}
                            max={99}
                            step={1}
                            aria-label={`${asset.pair} payout percentage`}
                            data-testid={`payout-input-${sym}`}
                            value={val}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setPayoutDraft((prev) => ({
                                ...prev,
                                [sym]: nextVal,
                              }));
                            }}
                            className="w-full bg-transparent text-sm font-mono tabular-nums font-bold text-[#00c853] focus:outline-none text-right"
                          />
                          <Percent className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPayouts}
                  data-testid="save-payouts-btn"
                  className="px-5 h-11 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-sm cursor-pointer"
                >
                  {savingPayouts ? 'Saving Market Percentages...' : 'Save All Market Percentages'}
                </button>
              </div>
            </form>
          )}

          {/* Registered Traders Directory */}
          {activeTab === 'traders' && (
            <div
              data-testid="admin-traders-section"
              className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="p-4 sm:p-5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    className="text-lg font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Registered Trader Accounts ({traders.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Every signed-up user account, email, live & demo balance, trading activity, and KYC verification status.
                  </p>
                </div>

                <div className="flex items-center bg-[#0b0e11] border border-white/[0.09] focus-within:border-[#00c853]/60 rounded-xl px-3 h-10 w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={traderSearch}
                    onChange={(e) => setTraderSearch(e.target.value)}
                    data-testid="admin-traders-search"
                    placeholder="Search name, Gmail, country..."
                    className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              {(() => {
                const visibleTraders = filterAdminTraders(traders, traderSearch);
                if (visibleTraders.length === 0) {
                  return (
                    <div className="p-10 text-center text-sm text-slate-400">
                      No registered trader accounts match your search.
                    </div>
                  );
                }

                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                        <tr>
                          <th className="py-3 px-3">Trader</th>
                          <th className="py-3 px-3">Email &amp; Contact</th>
                          <th className="py-3 px-3 text-right">Balances</th>
                          <th className="py-3 px-3">Activity</th>
                          <th className="py-3 px-3">KYC Status</th>
                          <th className="py-3 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05] text-xs">
                        {visibleTraders.map((trader) => {
                          const busy = actionBusyId === trader.id;
                          return (
                            <tr
                              key={trader.id}
                              data-testid={`admin-trader-row-${trader.id}`}
                              className="hover:bg-white/[0.02]"
                            >
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-semibold text-white">{trader.fullName}</div>
                                <div
                                  title={`${trader.country} · ${trader.id}`}
                                  className="text-[11px] text-slate-400"
                                >
                                  {trader.country} ·{' '}
                                  <span className="font-mono">
                                    {trader.id.length > 10 ? `${trader.id.slice(0, 8)}…` : trader.id}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 max-w-[220px]">
                                <div
                                  title={trader.email}
                                  className="font-mono text-slate-200 truncate"
                                >
                                  {trader.email}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono truncate">
                                  {trader.phone || 'No phone'}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="font-bold text-[#00c853]">
                                  Live: {formatCurrency(trader.liveBalance)}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Demo: {formatCurrency(trader.demoBalance)}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono tabular-nums text-slate-200">
                                  {trader.totalTradesCount} trades ({trader.activeMode})
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Joined {new Date(trader.createdAt).toLocaleDateString()}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    trader.kycStatus === 'VERIFIED'
                                      ? 'bg-[#00c853]/15 text-[#00c853]'
                                      : trader.kycStatus === 'PENDING_REVIEW'
                                        ? 'bg-amber-400/15 text-amber-300'
                                        : 'bg-slate-700/60 text-slate-300'
                                  }`}
                                >
                                  {trader.kycStatus === 'VERIFIED' ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                  ) : trader.kycStatus === 'PENDING_REVIEW' ? (
                                    <Clock className="w-3 h-3" />
                                  ) : (
                                    <FileCheck2 className="w-3 h-3" />
                                  )}
                                  <span>{trader.kycStatus}</span>
                                </span>
                                {trader.kycSubmission && (
                                  <div className="text-[11px] text-slate-400 mt-0.5">
                                    {DOCUMENT_TYPE_LABELS[trader.kycSubmission.documentType]} ·{' '}
                                    {trader.kycSubmission.maskedDocumentNumber}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {trader.kycSubmission && (
                                    <button
                                      type="button"
                                      data-testid={`inspect-trader-${trader.id}`}
                                      onClick={() => void handleInspectTrader(trader)}
                                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>ID Docs</span>
                                    </button>
                                  )}
                                  {trader.kycStatus === 'PENDING_REVIEW' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        data-testid={`verify-trader-kyc-${trader.id}`}
                                        onClick={() =>
                                          void handleReviewTraderKyc(trader.id, 'VERIFIED')
                                        }
                                        className="px-2.5 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] font-bold cursor-pointer"
                                      >
                                        Verify
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        data-testid={`reject-trader-kyc-${trader.id}`}
                                        onClick={() =>
                                          void handleReviewTraderKyc(trader.id, 'UNVERIFIED')
                                        }
                                        className="px-2.5 py-1.5 rounded-lg bg-[#ff1744]/18 hover:bg-[#ff1744]/30 border border-[#ff1744]/40 disabled:opacity-50 text-[#ff6b81] font-semibold cursor-pointer"
                                      >
                                        Reject
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Deposit Bonus Promo Codes Management */}
          {activeTab === 'bonuses' && (
            <div
              data-testid="admin-bonuses-section"
              className="grid grid-cols-1 lg:grid-cols-5 gap-5"
            >
              {/* Create / Update Bonus Code Form */}
              <form
                onSubmit={(e) => void handleSaveBonusCode(e)}
                className="lg:col-span-2 bg-[#151a21] border border-white/[0.08] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 self-start"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#00c853]/15 border border-[#00c853]/35 flex items-center justify-center shrink-0">
                    <Tag className="w-5 h-5 text-[#00c853]" />
                  </div>
                  <div>
                    <h2
                      className="text-base sm:text-lg font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Create Deposit Bonus Code
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      Every user who enters this promo code receives the exact bonus percentage on top of any deposit method (Crypto, E-Pay, or Bank).
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-bonus-code"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5"
                  >
                    Promo Code
                  </label>
                  <input
                    id="admin-bonus-code"
                    data-testid="admin-bonus-code-input"
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. VIP50 or BONUS100"
                    className="w-full h-10 rounded-xl bg-[#0b0e11] border border-white/[0.1] focus:border-[#00c853] px-3 text-sm font-mono uppercase text-white placeholder:text-slate-500 placeholder:normal-case outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-bonus-percent"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5"
                  >
                    Bonus Percentage (%)
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex items-center bg-[#0b0e11] border border-white/[0.1] focus-within:border-[#00c853] rounded-xl px-3 h-10">
                      <input
                        id="admin-bonus-percent"
                        data-testid="admin-bonus-percent-input"
                        type="number"
                        required
                        min={1}
                        max={500}
                        step="1"
                        value={promoPercentInput}
                        onChange={(e) => setPromoPercentInput(e.target.value)}
                        className="w-full bg-transparent text-sm font-mono tabular-nums font-bold text-[#00c853] outline-none"
                      />
                      <Percent className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
                    </div>
                    {[20, 50, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setPromoPercentInput(String(pct))}
                        className={`px-2.5 h-10 rounded-xl border text-xs font-mono font-bold cursor-pointer ${
                          promoPercentInput === String(pct)
                            ? 'bg-[#00c853]/20 border-[#00c853]/60 text-[#00c853]'
                            : 'bg-[#0b0e11] border-white/[0.08] text-slate-300 hover:text-white'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-bonus-min"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5"
                  >
                    Minimum Deposit ($)
                  </label>
                  <div className="flex items-center bg-[#0b0e11] border border-white/[0.1] focus-within:border-[#00c853] rounded-xl px-3 h-10">
                    <span className="text-sm font-mono text-slate-400 mr-1.5">$</span>
                    <input
                      id="admin-bonus-min"
                      data-testid="admin-bonus-min-input"
                      type="number"
                      required
                      min={1}
                      max={100000}
                      step="1"
                      value={promoMinDepositInput}
                      onChange={(e) => setPromoMinDepositInput(e.target.value)}
                      className="w-full bg-transparent text-sm font-mono tabular-nums font-semibold text-white outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingBonusCode}
                  data-testid="save-bonus-code-btn"
                  className="w-full h-11 rounded-xl bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingBonusCode ? 'Saving Code...' : 'Save Bonus Promo Code'}</span>
                </button>
              </form>

              {/* Active Bonus Codes List */}
              <div className="lg:col-span-3 bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
                <div className="p-4 sm:p-5 border-b border-white/[0.07] flex items-center justify-between gap-3">
                  <div>
                    <h3
                      className="text-base sm:text-lg font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Deposit Bonus Codes ({bonusCodes.length})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Share active codes with traders. Pause or delete any promo code anytime.
                    </p>
                  </div>
                </div>

                {bonusCodes.length === 0 ? (
                  <div
                    data-testid="admin-bonuses-empty"
                    className="p-10 text-center text-sm text-slate-400"
                  >
                    No bonus promo codes created yet. Create a code like VIP50 or BONUS100 on the left.
                  </div>
                ) : (
                  <div data-testid="admin-bonuses-list" className="divide-y divide-white/[0.06]">
                    {bonusCodes.map((item) => {
                      const busy = actionBusyId === item.id;
                      return (
                        <div
                          key={item.id}
                          data-testid={`admin-bonus-row-${item.id}`}
                          className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]"
                        >
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg bg-[#0b0e11] border border-white/[0.1] font-mono text-sm font-bold text-white">
                                {item.code}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#00c853]/18 border border-[#00c853]/35 text-[#00e676] text-xs font-bold font-mono tabular-nums">
                                +{item.bonusPercent}% BONUS
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                  item.enabled
                                    ? 'bg-[#00c853]/15 text-[#00c853]'
                                    : 'bg-slate-700/60 text-slate-300'
                                }`}
                              >
                                {item.enabled ? 'ACTIVE' : 'PAUSED'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              Min Deposit: {formatCurrency(item.minDeposit)} · All Payment Methods
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`toggle-bonus-code-${item.id}`}
                              onClick={() => void handleToggleBonusCode(item)}
                              aria-label={`${item.enabled ? 'Pause' : 'Activate'} bonus code ${item.code}`}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                item.enabled
                                  ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/35 text-amber-200'
                                  : 'bg-[#00c853]/15 hover:bg-[#00c853]/25 border-[#00c853]/40 text-[#00c853]'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span>{item.enabled ? 'Pause' : 'Activate'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`delete-bonus-code-${item.id}`}
                              onClick={() => void handleDeleteBonusCode(item)}
                              aria-label={`Delete bonus code ${item.code}`}
                              className="p-2 rounded-lg bg-[#ff1744]/15 hover:bg-[#ff1744]/30 border border-[#ff1744]/35 text-[#ff6b81] disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Broadcast Notification Message Center (Desktop & Phone) */}
          {activeTab === 'notifications' && (
            <div
              data-testid="admin-notifications-section"
              className="grid grid-cols-1 lg:grid-cols-5 gap-5"
            >
              {/* Composer */}
              <form
                onSubmit={handleSendBroadcastNotification}
                className="lg:col-span-2 bg-[#151a21] border border-white/[0.08] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 self-start"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#ff5238]/15 border border-[#ff5238]/35 flex items-center justify-center shrink-0">
                    <Megaphone className="w-5 h-5 text-[#ff5238]" />
                  </div>
                  <div>
                    <h2
                      className="text-base sm:text-lg font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Send Notification to All Users
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      Broadcast alerts immediately appear inside every trader&apos;s Notification Bell on Desktop &amp; Phone.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Priority / Category
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'INFO',
                          label: 'Info',
                          activeCls:
                            'bg-sky-500/20 border-sky-400/60 text-sky-200',
                        },
                        {
                          id: 'IMPORTANT',
                          label: 'Important',
                          activeCls:
                            'bg-[#ff5238]/20 border-[#ff5238]/60 text-rose-200',
                        },
                        {
                          id: 'PROMO',
                          label: 'Promo',
                          activeCls:
                            'bg-[#00c853]/20 border-[#00c853]/60 text-emerald-200',
                        },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        data-testid={`notif-category-${cat.id}`}
                        onClick={() => setNotifCategory(cat.id)}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          notifCategory === cat.id
                            ? cat.activeCls
                            : 'bg-[#0b0e11] border-white/[0.08] text-slate-400 hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-notif-title"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5"
                  >
                    Notification Title
                  </label>
                  <input
                    id="admin-notif-title"
                    data-testid="admin-notif-title-input"
                    type="text"
                    required
                    minLength={2}
                    maxLength={90}
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="e.g. Fast Deposit & Bonus Active"
                    className="w-full h-10 rounded-xl bg-[#0b0e11] border border-white/[0.1] focus:border-[#00c853] px-3 text-sm text-white placeholder:text-slate-500 outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="admin-notif-message"
                      className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Message Body
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {notifMessage.length}/600
                    </span>
                  </div>
                  <textarea
                    id="admin-notif-message"
                    data-testid="admin-notif-message-input"
                    required
                    minLength={3}
                    maxLength={600}
                    rows={4}
                    value={notifMessage}
                    onChange={(e) => setNotifMessage(e.target.value)}
                    placeholder="Write announcement for all traders..."
                    className="w-full rounded-xl bg-[#0b0e11] border border-white/[0.1] focus:border-[#00c853] p-3 text-sm text-white placeholder:text-slate-500 outline-none resize-y min-h-[104px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sendingNotif}
                  data-testid="send-admin-notification-btn"
                  className="w-full h-11 rounded-xl bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {sendingNotif ? 'Broadcasting...' : 'Send Notification to All Users'}
                  </span>
                </button>
              </form>

              {/* Broadcast History */}
              <div className="lg:col-span-3 bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
                <div className="p-4 sm:p-5 border-b border-white/[0.07] flex items-center justify-between gap-3">
                  <div>
                    <h3
                      className="text-base sm:text-lg font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Active User Broadcasts ({notifications.length})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Every notification below is live for all desktop &amp; phone accounts.
                    </p>
                  </div>
                </div>

                {notifications.length === 0 ? (
                  <div
                    data-testid="admin-notifications-empty"
                    className="p-10 text-center text-sm text-slate-400"
                  >
                    No broadcast messages sent yet. Use the form to push your first notification to all traders.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {notifications.map((item) => {
                      const catCls =
                        item.category === 'IMPORTANT'
                          ? 'bg-[#ff5238]/18 text-[#ff6b81] border-[#ff5238]/35'
                          : item.category === 'PROMO'
                            ? 'bg-[#00c853]/18 text-[#00e676] border-[#00c853]/35'
                            : 'bg-sky-500/15 text-sky-300 border-sky-400/30';
                      return (
                        <div
                          key={item.id}
                          data-testid={`admin-notif-row-${item.id}`}
                          className="p-4 sm:p-5 flex flex-col gap-2 hover:bg-white/[0.02]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${catCls}`}
                              >
                                {item.category}
                              </span>
                              <span className="text-sm font-bold text-white">
                                {item.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-slate-400 font-mono">
                                {new Date(item.createdAt).toLocaleString()}
                              </span>
                              <button
                                type="button"
                                disabled={actionBusyId === item.id}
                                data-testid={`delete-admin-notif-${item.id}`}
                                onClick={() => void handleDeleteBroadcastNotification(item.id)}
                                title="Remove notification"
                                className="p-1.5 rounded-lg bg-[#ff1744]/15 hover:bg-[#ff1744]/30 border border-[#ff1744]/35 text-[#ff6b81] disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {item.message}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Email & OTP Alerts Outbox */}
          {activeTab === 'emails' && (
            <div
              data-testid="admin-emails-section"
              className="flex flex-col gap-5"
            >
              {/* Gmail OTP Security Controls */}
              <div
                data-testid="admin-otp-controls-card"
                className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="w-5 h-5 text-[#00c853] shrink-0 mt-0.5" />
                    <div>
                      <h2
                        className="text-base font-bold text-white"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Gmail OTP Verification Controls
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                        Turn Gmail OTP ON or OFF anytime. When OFF, users sign in and submit withdrawals directly without needing a Gmail OTP code or SMTP secrets.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-sky-400 shrink-0" />
                        <span className="text-sm font-bold text-white">Login Gmail OTP</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {otpSettings.loginOtpEnabled
                          ? 'ON — Users must verify a 6-digit Gmail OTP after password login.'
                          : 'OFF — Users sign in directly with email and password.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={otpSettings.loginOtpEnabled}
                      disabled={savingOtpSettings}
                      data-testid="toggle-login-otp-btn"
                      onClick={() => void handleToggleOtpSetting('loginOtpEnabled')}
                      className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                        otpSettings.loginOtpEnabled
                          ? 'bg-[#00c853]/15 border-[#00c853]/40 text-[#00c853]'
                          : 'bg-white/[0.04] border-white/[0.12] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{otpSettings.loginOtpEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>

                  <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <ArrowUpFromLine className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-sm font-bold text-white">Withdrawal Gmail OTP</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {otpSettings.withdrawOtpEnabled
                          ? 'ON — Users must verify a 6-digit Gmail OTP before withdrawing.'
                          : 'OFF — Users submit withdrawal requests directly without OTP.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={otpSettings.withdrawOtpEnabled}
                      disabled={savingOtpSettings}
                      data-testid="toggle-withdraw-otp-btn"
                      onClick={() => void handleToggleOtpSetting('withdrawOtpEnabled')}
                      className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                        otpSettings.withdrawOtpEnabled
                          ? 'bg-[#00c853]/15 border-[#00c853]/40 text-[#00c853]'
                          : 'bg-white/[0.04] border-white/[0.12] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{otpSettings.withdrawOtpEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div
                className={`border rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 ${
                  emailStatus?.configured
                    ? 'bg-[#00c853]/10 border-[#00c853]/30'
                    : 'bg-amber-500/10 border-amber-400/35'
                }`}
              >
                <div className="flex items-start gap-3">
                  <MailCheck
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      emailStatus?.configured ? 'text-[#00c853]' : 'text-amber-300'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {emailStatus?.configured
                        ? `Live Email Delivery Active (${emailStatus.provider === 'GMAIL_SMTP' ? 'Gmail SMTP' : emailStatus.provider === 'RESEND' ? 'Resend API' : 'Custom SMTP'})`
                        : 'Email Preview Mode Active (Live Gmail Secrets Not Configured Yet)'}
                    </div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {emailStatus?.configured
                        ? `All Login OTP, Withdraw OTP, Deposit Complete, Pending Withdraw, and Complete Withdraw emails are delivered from ${emailStatus.senderAddress ?? 'configured sender'}.`
                        : 'To deliver real emails to user Gmail inboxes, add GMAIL_USER and a Gmail App Password as GMAIL_APP_PASSWORD (or RESEND_API_KEY) in Netlify Environment Variables (with Functions scope, then redeploy) or AI Studio Secrets. Until configured, generated OTPs appear safely below for testing.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={refreshingEmails}
                  data-testid="refresh-email-outbox-btn"
                  onClick={() => void handleRefreshEmailOutbox()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.1] text-xs font-semibold text-white cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingEmails ? 'animate-spin' : ''}`} />
                  <span>{refreshingEmails ? 'Refreshing...' : 'Refresh Outbox'}</span>
                </button>
              </div>

              <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-white/[0.07] flex items-center justify-between gap-3">
                  <div>
                    <h2
                      className="text-lg font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Recent OTP &amp; Transaction Email Alerts ({emailOutbox.length})
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Logs every Login OTP, Withdrawal OTP, Deposit Complete, Pending Withdraw, and Complete Withdraw email dispatch.
                    </p>
                  </div>
                </div>

                {emailOutbox.length === 0 ? (
                  <div
                    data-testid="admin-emails-empty"
                    className="p-10 text-center text-sm text-slate-400"
                  >
                    No OTP or transaction emails dispatched yet. Try logging in, requesting a withdrawal, or approving a deposit/withdrawal.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {emailOutbox.map((entry) => {
                      const kindLabel =
                        entry.kind === 'LOGIN_OTP'
                          ? 'Login OTP'
                          : entry.kind === 'WITHDRAW_OTP'
                            ? 'Withdraw OTP'
                            : entry.kind === 'DEPOSIT_COMPLETE'
                              ? 'Deposit Complete'
                              : entry.kind === 'PENDING_WITHDRAW'
                                ? 'Pending Withdraw'
                                : 'Complete Withdraw';
                      const statusCls =
                        entry.deliveryMode === 'SENT'
                          ? 'bg-[#00c853]/15 text-[#00c853]'
                          : entry.deliveryMode === 'FAILED'
                            ? 'bg-[#ff1744]/15 text-[#ff6b81]'
                            : 'bg-amber-400/15 text-amber-300';
                      return (
                        <div
                          key={entry.id}
                          data-testid={`email-outbox-row-${entry.id}`}
                          className="p-4 sm:p-5 flex flex-col gap-2 hover:bg-white/[0.02]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-white text-[11px] font-bold">
                                {kindLabel}
                              </span>
                              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusCls}`}>
                                {entry.deliveryMode === 'SENT'
                                  ? `SENT (${entry.provider})`
                                  : entry.deliveryMode === 'FAILED'
                                    ? 'FAILED'
                                    : 'PREVIEW ONLY'}
                              </span>
                              <span className="text-xs font-mono text-slate-300">
                                To: {entry.to}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {new Date(entry.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-white">{entry.subject}</div>
                          <pre className="text-xs text-slate-300 bg-[#0b0e11] border border-white/[0.06] rounded-xl p-3 whitespace-pre-wrap font-sans leading-relaxed">
                            {entry.messagePreview}
                          </pre>
                          {entry.errorMessage && (
                            <div className="text-xs text-[#ff6b81]">
                              Delivery Error: {entry.errorMessage}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Affiliate Partners Management */}
          {activeTab === 'affiliates' && (
            <div data-testid="admin-affiliates-section" className="flex flex-col gap-5">
              {/* Affiliate Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Active Partners</div>
                  <div
                    data-testid="admin-aff-total-partners"
                    className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5"
                  >
                    {affiliateData?.summary.totalPartners ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                    {affiliateData?.summary.activePartners ?? 0} active · {affDefaultModel} default
                  </div>
                </div>

                <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Referred FTDs</div>
                  <div
                    data-testid="admin-aff-total-ftds"
                    className="text-2xl font-bold font-mono tabular-nums text-[#00c853] mt-1.5"
                  >
                    {affiliateData?.summary.totalFtds ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                    {affiliateData?.summary.totalClicks ?? 0} clicks ·{' '}
                    {affiliateData?.summary.totalRegistrations ?? 0} signups
                  </div>
                </div>

                <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Total Commissions</div>
                  <div
                    data-testid="admin-aff-total-commissions"
                    className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5"
                  >
                    {formatCurrency(affiliateData?.summary.totalGrossCommissions ?? 0)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                    Sub-affiliate bonus: {affSubPercent}%
                  </div>
                </div>

                <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Partner Payout Queue</div>
                  <div
                    data-testid="admin-aff-pending-payouts"
                    className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1.5"
                  >
                    {affiliateData?.summary.pendingPayoutsCount ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                    Awaiting payout: {formatCurrency(affiliateData?.summary.pendingPayoutsAmount ?? 0)}
                  </div>
                </div>
              </div>

              {/* Program Rules + Promote Registered Trader */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <form
                  onSubmit={(e) => void handleSaveAffiliateSettings(e)}
                  className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 flex flex-col gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2
                        className="text-base font-bold text-white"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Program Rules &amp; Commission Engine
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Configure global defaults for RevShare (up to 80%), Turnover (up to 5%), and Sub-Affiliate payouts.
                      </p>
                    </div>
                    <Award className="w-5 h-5 text-[#00c853] shrink-0" />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center justify-between gap-2 bg-[#0b0e11] border border-white/[0.08] rounded-xl px-3.5 py-2.5 cursor-pointer">
                      <span className="text-xs font-semibold text-slate-200">
                        Affiliate Program Enabled
                      </span>
                      <input
                        type="checkbox"
                        checked={affEnabled}
                        data-testid="admin-aff-enabled-toggle"
                        onChange={(e) => setAffEnabled(e.target.checked)}
                        className="w-4 h-4 accent-[#00c853]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 bg-[#0b0e11] border border-white/[0.08] rounded-xl px-3.5 py-2.5 cursor-pointer">
                      <span className="text-xs font-semibold text-slate-200">
                        Auto-Approve Signups
                      </span>
                      <input
                        type="checkbox"
                        checked={affAutoApprove}
                        data-testid="admin-aff-autoapprove-toggle"
                        onChange={(e) => setAffAutoApprove(e.target.checked)}
                        className="w-4 h-4 accent-[#00c853]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Default Commission Model
                      </label>
                      <select
                        value={affDefaultModel}
                        data-testid="admin-aff-default-model"
                        onChange={(e) =>
                          setAffDefaultModel(e.target.value as AffiliateCommissionModel)
                        }
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                      >
                        <option value="HYBRID">Hybrid (RevShare + Turnover)</option>
                        <option value="REVSHARE">RevShare Only</option>
                        <option value="TURNOVER">Turnover Only</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Payout Schedule
                      </label>
                      <input
                        type="text"
                        value={affPayoutDay}
                        data-testid="admin-aff-payout-day"
                        onChange={(e) => setAffPayoutDay(e.target.value)}
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Sub-Affiliate Share (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={affSubPercent}
                        data-testid="admin-aff-sub-percent"
                        onChange={(e) => setAffSubPercent(e.target.value)}
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Minimum Payout ($)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        step="1"
                        value={affMinPayout}
                        data-testid="admin-aff-min-payout"
                        onChange={(e) => setAffMinPayout(e.target.value)}
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono text-white outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingAffSettings}
                    data-testid="admin-aff-save-settings-btn"
                    className="h-10 rounded-xl bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] text-xs font-bold cursor-pointer"
                  >
                    {savingAffSettings ? 'Saving Settings...' : 'Save Affiliate Program Rules'}
                  </button>
                </form>

                {/* Promote Registered Trader to Partner */}
                <form
                  onSubmit={(e) => void handlePromoteTraderToPartner(e)}
                  className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 flex flex-col gap-4"
                >
                  <div>
                    <h2
                      className="text-base font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Promote Trader to Affiliate Partner
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Assign a partner code, VIP starting level (1–7), and commission model to any registered trader.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Select Registered Trader
                      </label>
                      <select
                        required
                        value={promoteUserId}
                        data-testid="admin-aff-promote-select"
                        onChange={(e) => setPromoteUserId(e.target.value)}
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                      >
                        <option value="">Choose a trader account...</option>
                        {traders.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.fullName} ({t.email})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Partner Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={promoteCode}
                        data-testid="admin-aff-promote-code"
                        onChange={(e) => setPromoteCode(e.target.value.toUpperCase())}
                        placeholder="Auto-generate if empty"
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono uppercase text-white placeholder:normal-case placeholder:text-slate-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Starting Tier Level (1–7)
                      </label>
                      <select
                        value={promoteLevel}
                        data-testid="admin-aff-promote-level"
                        onChange={(e) => setPromoteLevel(e.target.value)}
                        className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                      >
                        {AFFILIATE_TIERS.map((tier) => (
                          <option key={tier.level} value={String(tier.level)}>
                            L{tier.level} {tier.name} ({tier.revSharePercent}% Rev / {tier.turnoverPercent}% Turn)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        Commission Model
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['HYBRID', 'REVSHARE', 'TURNOVER'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPromoteModel(m)}
                            className={`h-9 rounded-xl border text-xs font-semibold cursor-pointer ${
                              promoteModel === m
                                ? 'bg-[#00c853]/18 border-[#00c853]/60 text-[#00c853]'
                                : 'bg-[#0b0e11] border-white/[0.08] text-slate-300'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={promotingPartner || !promoteUserId}
                    data-testid="admin-aff-promote-btn"
                    className="h-10 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-45 text-white text-xs font-bold cursor-pointer mt-auto"
                  >
                    {promotingPartner ? 'Activating Partner...' : 'Activate / Update Partner'}
                  </button>
                </form>
              </div>

              {/* Affiliate Payout Requests Queue */}
              <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-white/[0.07] flex items-center justify-between gap-3">
                  <div>
                    <h3
                      className="text-base font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Affiliate Commission Payout Requests ({affiliateData?.payouts.length ?? 0})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Approve or reject partner commission payout requests across enabled channels.
                    </p>
                  </div>
                </div>

                {!affiliateData || affiliateData.payouts.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No affiliate commission payout requests submitted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[720px]">
                      <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                        <tr>
                          <th className="py-3 px-4">Partner</th>
                          <th className="py-3 px-4">Channel &amp; Destination</th>
                          <th className="py-3 px-4 text-right">Amount</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05] text-xs">
                        {affiliateData.payouts.map((pay) => {
                          const busy = actionBusyId === pay.id;
                          return (
                            <tr
                              key={pay.id}
                              data-testid={`admin-aff-payout-row-${pay.id}`}
                              className="hover:bg-white/[0.02]"
                            >
                              <td className="py-3 px-4">
                                <div className="font-semibold text-white">
                                  {pay.partnerName}{' '}
                                  <span className="font-mono text-[#00c853]">
                                    ({pay.partnerCode})
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400">{pay.partnerEmail}</div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="text-slate-200 font-medium">{pay.network}</div>
                                <div className="text-[11px] font-mono text-slate-400 max-w-[240px] truncate">
                                  {pay.destinationAddress}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-white">
                                {formatCurrency(pay.amount)}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    pay.status === 'APPROVED'
                                      ? 'bg-[#00c853]/15 text-[#00c853]'
                                      : pay.status === 'REJECTED'
                                        ? 'bg-[#ff1744]/15 text-[#ff6b81]'
                                        : 'bg-amber-400/15 text-amber-300'
                                  }`}
                                >
                                  {pay.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                {pay.status === 'PENDING' ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      data-testid={`admin-aff-approve-payout-${pay.id}`}
                                      onClick={() =>
                                        void handleReviewAffiliatePayout(pay.id, 'approve')
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] font-bold cursor-pointer"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      data-testid={`admin-aff-reject-payout-${pay.id}`}
                                      onClick={() =>
                                        void handleReviewAffiliatePayout(pay.id, 'reject')
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-[#ff1744]/15 hover:bg-[#ff1744]/25 border border-[#ff1744]/35 disabled:opacity-50 text-[#ff6b81] font-semibold cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-500">
                                    {pay.reviewedAt
                                      ? new Date(pay.reviewedAt).toLocaleDateString()
                                      : 'Reviewed'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Affiliate Partners Directory */}
              <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3
                      className="text-base font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Affiliate Partners Directory ({affiliateData?.partners.length ?? 0})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Adjust tier levels, custom RevShare/Turnover overrides, manual bonuses, or inspect referred traders.
                    </p>
                  </div>
                  <div className="flex items-center bg-[#0b0e11] border border-white/[0.09] focus-within:border-[#00c853]/60 rounded-xl px-3 h-9 w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={partnerSearch}
                      data-testid="admin-aff-search"
                      onChange={(e) => setPartnerSearch(e.target.value)}
                      placeholder="Search partner name or code..."
                      className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                </div>

                {(() => {
                  const q = partnerSearch.trim().toLowerCase();
                  const filtered = (affiliateData?.partners ?? []).filter((p) => {
                    if (!q) return true;
                    return (
                      p.fullName.toLowerCase().includes(q) ||
                      p.email.toLowerCase().includes(q) ||
                      p.partnerCode.toLowerCase().includes(q)
                    );
                  });

                  if (filtered.length === 0) {
                    return (
                      <div className="p-8 text-center text-xs text-slate-400">
                        No affiliate partners found. Promote a trader above or sign up via /affiliate.
                      </div>
                    );
                  }

                  return (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[820px]">
                        <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                          <tr>
                            <th className="py-3 px-4">Partner &amp; Code</th>
                            <th className="py-3 px-4">Tier &amp; Rates</th>
                            <th className="py-3 px-4 text-right">Funnel</th>
                            <th className="py-3 px-4 text-right">Earnings &amp; Balance</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05] text-xs">
                          {filtered.map((partner) => (
                            <tr
                              key={partner.id}
                              data-testid={`admin-aff-partner-row-${partner.id}`}
                              className="hover:bg-white/[0.02]"
                            >
                              <td className="py-3 px-4">
                                <div className="font-semibold text-white">{partner.fullName}</div>
                                <div className="text-[11px] text-slate-400 font-mono">
                                  <span className="text-[#00c853] font-bold">
                                    {partner.partnerCode}
                                  </span>{' '}
                                  · {partner.email}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="text-white font-semibold">
                                  L{partner.effectiveRates.level} {partner.effectiveRates.tierName} (
                                  {partner.commissionModel})
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                                  Rev {partner.effectiveRates.revSharePercent}% · Turn{' '}
                                  {partner.effectiveRates.turnoverPercent}%
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums">
                                <div className="text-white font-semibold">
                                  {partner.ftdCount} FTDs
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {partner.clicksCount} clicks · {partner.registrationsCount} reg
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums">
                                <div className="font-bold text-[#00c853]">
                                  Avail: {formatCurrency(partner.earnings.availableBalance)}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Total: {formatCurrency(partner.earnings.grossCommission)}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    partner.status === 'ACTIVE'
                                      ? 'bg-[#00c853]/15 text-[#00c853]'
                                      : 'bg-[#ff1744]/15 text-[#ff6b81]'
                                  }`}
                                >
                                  {partner.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    data-testid={`admin-aff-edit-${partner.id}`}
                                    onClick={() => openEditPartnerModal(partner)}
                                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold cursor-pointer"
                                  >
                                    Edit / Bonus
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectingPartnerId((prev) =>
                                        prev === partner.id ? null : partner.id
                                      )
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                      inspectingPartnerId === partner.id
                                        ? 'bg-[#00c853]/15 border-[#00c853]/45 text-[#00c853]'
                                        : 'bg-[#0b0e11] border-white/[0.09] text-slate-300 hover:text-white'
                                    }`}
                                  >
                                    Referrals
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>

              {/* Referred Traders Attribution Log */}
              <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3
                      className="text-base font-bold text-white"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Referred Traders &amp; FTD Attributions (
                      {
                        (affiliateData?.attributions ?? []).filter((a) =>
                          inspectingPartnerId ? a.partnerId === inspectingPartnerId : true
                        ).length
                      }
                      )
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Live attribution from referral links (?ref=) through first-time deposits and settled Live volume.
                    </p>
                  </div>
                  {inspectingPartnerId && (
                    <button
                      type="button"
                      onClick={() => setInspectingPartnerId(null)}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.08] text-xs font-semibold text-white cursor-pointer"
                    >
                      Show All Partners
                    </button>
                  )}
                </div>

                {(() => {
                  const rows = (affiliateData?.attributions ?? []).filter((a) =>
                    inspectingPartnerId ? a.partnerId === inspectingPartnerId : true
                  );
                  if (rows.length === 0) {
                    return (
                      <div className="p-8 text-center text-xs text-slate-400">
                        No referred trader attributions recorded yet.
                      </div>
                    );
                  }
                  return (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[760px]">
                        <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                          <tr>
                            <th className="py-3 px-4">Referred Trader</th>
                            <th className="py-3 px-4">Partner / Campaign</th>
                            <th className="py-3 px-4">FTD Status</th>
                            <th className="py-3 px-4 text-right">Deposited</th>
                            <th className="py-3 px-4 text-right">Live Turnover</th>
                            <th className="py-3 px-4 text-right">Partner Commission</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05] text-xs">
                          {rows.map((attr) => (
                            <tr key={attr.traderUserId} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-white">
                                  {attr.traderNameMasked}
                                </div>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {attr.traderEmailMasked}
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono">
                                <span className="text-[#00c853] font-bold">{attr.partnerCode}</span>
                                {attr.campaignSlug ? (
                                  <span className="text-slate-400"> · {attr.campaignSlug}</span>
                                ) : null}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    attr.ftdTriggered
                                      ? 'bg-[#00c853]/15 text-[#00c853]'
                                      : 'bg-slate-700/60 text-slate-300'
                                  }`}
                                >
                                  {attr.ftdTriggered ? 'FTD Qualified' : 'Registered'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                                {formatCurrency(attr.totalDeposited)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                                {formatCurrency(attr.liveTurnover)} ({attr.liveTradesCount})
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#00c853]">
                                {formatCurrency(attr.commissionGenerated)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit Affiliate Partner Modal */}
      {editingPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setEditingPartner(null)}
            aria-hidden="true"
          />
          <form
            role="dialog"
            aria-modal="true"
            data-testid="admin-aff-edit-modal"
            onSubmit={(e) => void handleSavePartnerEdit(e)}
            className="relative z-10 w-full max-w-lg bg-[#151a21] border border-white/[0.1] rounded-2xl shadow-2xl p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  Edit Partner — {editingPartner.fullName}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  {editingPartner.email} · Avail:{' '}
                  {formatCurrency(editingPartner.earnings.availableBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPartner(null)}
                aria-label="Close partner editor"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Partner Code
                </label>
                <input
                  type="text"
                  required
                  value={editPartnerCode}
                  data-testid="admin-aff-edit-code"
                  onChange={(e) => setEditPartnerCode(e.target.value.toUpperCase())}
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono uppercase text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Account Status
                </label>
                <select
                  value={editPartnerStatus}
                  data-testid="admin-aff-edit-status"
                  onChange={(e) =>
                    setEditPartnerStatus(e.target.value as AffiliatePartnerStatus)
                  }
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Commission Model
                </label>
                <select
                  value={editPartnerModel}
                  data-testid="admin-aff-edit-model"
                  onChange={(e) =>
                    setEditPartnerModel(e.target.value as AffiliateCommissionModel)
                  }
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                >
                  <option value="HYBRID">HYBRID</option>
                  <option value="REVSHARE">REVSHARE</option>
                  <option value="TURNOVER">TURNOVER</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Tier Level (1–7)
                </label>
                <select
                  value={editPartnerLevel}
                  data-testid="admin-aff-edit-level"
                  onChange={(e) => setEditPartnerLevel(e.target.value)}
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white outline-none"
                >
                  {AFFILIATE_TIERS.map((tier) => (
                    <option key={tier.level} value={String(tier.level)}>
                      L{tier.level} {tier.name} ({tier.revSharePercent}% / {tier.turnoverPercent}%)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Custom RevShare % (blank = tier)
                </label>
                <input
                  type="number"
                  min={0}
                  max={95}
                  step="0.5"
                  value={editCustomRev}
                  data-testid="admin-aff-edit-custom-rev"
                  onChange={(e) => setEditCustomRev(e.target.value)}
                  placeholder="Use tier rate"
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono text-white placeholder:text-slate-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Custom Turnover % (blank = tier)
                </label>
                <input
                  type="number"
                  min={0}
                  max={15}
                  step="0.1"
                  value={editCustomTurn}
                  data-testid="admin-aff-edit-custom-turn"
                  onChange={(e) => setEditCustomTurn(e.target.value)}
                  placeholder="Use tier rate"
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono text-white placeholder:text-slate-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Manual Bonus / Adjustment ($ +/-)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={editManualDelta}
                  data-testid="admin-aff-edit-delta"
                  onChange={(e) => setEditManualDelta(e.target.value)}
                  placeholder="e.g. 50 or -20"
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs font-mono text-white placeholder:text-slate-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Adjustment Note
                </label>
                <input
                  type="text"
                  value={editManualNote}
                  data-testid="admin-aff-edit-note"
                  onChange={(e) => setEditManualNote(e.target.value)}
                  placeholder="Bonus credit reason"
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3 text-xs text-white placeholder:text-slate-500 outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={() => setEditingPartner(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPartnerEdit}
                data-testid="admin-aff-save-partner-btn"
                className="px-4 py-2 rounded-xl bg-[#00c853] hover:bg-[#00e676] disabled:opacity-50 text-[#04140a] text-xs font-bold cursor-pointer"
              >
                {savingPartnerEdit ? 'Saving...' : 'Save Partner Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KYC Document Inspection Modal */}
      {inspectingTrader && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={closeKycInspector}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            data-testid="admin-kyc-inspector-modal"
            className="relative z-10 w-full max-w-2xl bg-[#151a21] border border-white/[0.1] rounded-2xl shadow-2xl p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">
                  {inspectingTrader.fullName} — Account & ID Verification
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 font-mono">
                  {inspectingTrader.email} · {inspectingTrader.country}
                </p>
              </div>
              <button
                type="button"
                onClick={closeKycInspector}
                aria-label="Close trader inspector"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspectingTrader.kycSubmission && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-3 flex flex-col gap-2">
                  <div className="text-xs font-semibold text-slate-300">ID Front Photo</div>
                  {kycPreviewUrls.front ? (
                    <img
                      src={kycPreviewUrls.front}
                      alt="ID Front"
                      className="w-full h-44 object-contain rounded-lg bg-black/40"
                    />
                  ) : (
                    <div className="w-full h-44 rounded-lg bg-black/40 flex items-center justify-center text-xs text-slate-500">
                      Loading front ID photo...
                    </div>
                  )}
                </div>
                <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-3 flex flex-col gap-2">
                  <div className="text-xs font-semibold text-slate-300">ID Back Photo</div>
                  {kycPreviewUrls.back ? (
                    <img
                      src={kycPreviewUrls.back}
                      alt="ID Back"
                      className="w-full h-44 object-contain rounded-lg bg-black/40"
                    />
                  ) : (
                    <div className="w-full h-44 rounded-lg bg-black/40 flex items-center justify-center text-xs text-slate-500">
                      Loading back ID photo...
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
              {inspectingTrader.kycStatus !== 'VERIFIED' && (
                <button
                  type="button"
                  onClick={() => void handleReviewTraderKyc(inspectingTrader.id, 'VERIFIED')}
                  className="px-4 py-2 rounded-xl bg-[#00c853] hover:bg-[#00db5b] text-[#04140a] text-xs font-bold cursor-pointer"
                >
                  Approve KYC Verification
                </button>
              )}
              {inspectingTrader.kycStatus !== 'UNVERIFIED' && (
                <button
                  type="button"
                  onClick={() => void handleReviewTraderKyc(inspectingTrader.id, 'UNVERIFIED')}
                  className="px-4 py-2 rounded-xl bg-[#ff1744]/18 hover:bg-[#ff1744]/30 border border-[#ff1744]/40 text-[#ff6b81] text-xs font-semibold cursor-pointer"
                >
                  Set Unverified
                </button>
              )}
              <button
                type="button"
                onClick={closeKycInspector}
                className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
