import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ASSET_MAP,
  DEMO_REFILL_TARGET,
  calculateDemoRefillAmount,
  calculateDepositBonus,
  calculatePayout,
  evaluateFloatingOutcome,
  getDepositedMethodIds,
  isForexMarketOpenUtc,
  isOtcSymbol,
  isRealMarketSymbol,
  isValidAccountMode,
  isValidAssetSymbol,
  isValidExpiration,
  validateDepositForMethod,
  validateTradeOrder,
  validateWithdrawalForMethod,
  type AccountMode,
  type AccountState,
  type ActiveTrade,
  type AssetSymbol,
  type ClosedTrade,
  type OtcSymbol,
  type Timeframe,
  type WalletTransaction,
} from '../shared/trading.ts';
import {
  buildLiveDailyLeaderboard,
  type LiveTraderParticipant,
} from '../shared/leaderboard.ts';
import { resolveLedgerSettlementPrice, roundToDecimals } from '../shared/otcEngine.ts';
import { type Candle } from '../utils/candles.ts';
import {
  canonicalizeEmail,
  isOwnerAdminEmail,
  validateKycPayload,
  validateLoginInput,
  validateSignupInput,
} from '../shared/auth.ts';
import {
  applyKycRegistryToUser,
  createRememberToken,
  createSessionToken,
  createUser,
  findOrCreateGoogleUser,
  findUserByEmail,
  findUserById,
  getAllUsers,
  hasRealLiveDebitOrTradeActivity,
  mergeCloudUserAccountIntoLocal,
  readKycFileForUser,
  restoreOrMergeCloudTraders,
  saveKycDocumentsForUser,
  saveUsersToDisk,
  toPublicUserProfile,
  touchUserLedger,
  verifyPassword,
  verifyRememberToken,
  verifySessionToken,
  verifySignedTokenPayload,
  type CloudTraderImportItem,
  type StoredUser,
  type UserAccountData,
  type WalletLedger,
} from './authStore.ts';
import {
  toWalletRequestBackupInputs,
  type CloudRestoredUserAccount,
  type CloudRestoredWalletRequest,
} from '../shared/firestorePayload.ts';
import {
  getAdminEmailOutbox,
  getEmailTransportStatus,
  issueLoginOtpChallenge,
  issueWithdrawOtpChallenge,
  resendLoginOtpChallenge,
  sendCompleteWithdrawEmail,
  sendDepositCompleteEmail,
  sendPendingWithdrawEmail,
  verifyLoginOtpChallenge,
  verifyWithdrawOtpChallenge,
} from './emailService.ts';
import {
  fetchCloudAdminUsersWithMetadataRest,
  fetchCloudBonusCodesRest,
  fetchCloudNotificationsRest,
  fetchCloudPaymentMethodsRest,
  fetchCloudPlatformSettingsRest,
  fetchCloudUserAccountWithIdTokenRest,
  fetchCloudWalletRequestsWithMetadataRest,
  lookupCloudKycRegistryRest,
} from './firestoreRestHydrate.ts';
import {
  atomicWriteJsonFile,
  preserveCorruptFileIfPresent,
  readJsonWithBackup,
} from './diskStorage.ts';
import { resolveFirebaseConfigPath, resolveServerDataDir } from './dataDir.ts';
import {
  buildCookieHeader,
  isAllowedCorsOrigin,
  isHttpsRequest,
  isSameOriginMutation,
  parseCookies,
} from './httpSecurity.ts';
import {
  addAdminNotification,
  addPaymentMethod,
  applyCloudPaymentMethods,
  applyCloudPlatformSettings,
  claimInitialAdminPasscode,
  computePlatformStats,
  createAdminToken,
  createDepositRequest,
  createWithdrawalRequest,
  deleteAdminNotification,
  deleteBonusCode,
  deletePaymentMethod,
  findBonusCodeByCode,
  findDepositByTxHash,
  getAdminCloudExportTraderById,
  getAdminCloudExportTraders,
  getAdminCloudExportWalletRequests,
  getAdminPasscodeStatus,
  getAdminRegisteredTraders,
  getAllAdminRequests,
  getAssetPayout,
  getAssetPayouts,
  getBonusCodes,
  getCloudSyncFlags,
  getOtcControl,
  getOtcControls,
  getOtpSecuritySettings,
  getPaymentMethods,
  getPublicNotifications,
  getRequestsForUser,
  isMarketEnabled,
  markCloudSynced,
  mergeCloudBonusCodes,
  mergeCloudNotifications,
  readPaymentScannerFile,
  reconcileMissingApprovedDepositBalances,
  resolvePaymentMethod,
  restoreOrMergeCloudWalletRequests,
  reviewDepositRequest,
  reviewTraderKyc,
  reviewWithdrawalRequest,
  revokeAdminToken,
  updateAllOtcControls,
  updateAssetPayouts,
  updateBonusCode,
  updateOtcControl,
  updateOtpSecuritySettings,
  updatePaymentMethod,
  upsertBonusCode,
  verifyAdminPasscode,
  verifyAdminToken,
} from './platformStore.ts';
import {
  ADMIN_SESSION_IDLE_TTL_MS,
  checkAdminLoginRateLimit,
  clearAdminLoginFailures,
  extractAdminClientKey,
  recordAdminLoginFailure,
} from './adminSecurity.ts';
import {
  applyExternalOtcTicks,
  broadcastExternalMarketUpdate,
  getAdminOtcExposures,
  getCombinedMarketTickers,
  getEngineCandles,
  initializeMarketBooks,
  latestMarketPrices,
  refreshLiveFxAnchors,
  regenerateOtcCandleBooks,
  stepSimulatedMarkets,
  subscribeMarketStream,
} from './marketEngine.ts';
import {
  getOtcExternalFeedStatus,
  parseExternalQuotesPayload,
  pollExternalOtcFeed,
  recordExternalOtcTick,
  verifyIngestApiKey,
} from './otcExternalFeed.ts';
import {
  getRealForexCandles,
  getRealForexLivePrice,
  initializeRealForexEngine,
  pollRealForexMarkets,
} from './realForexEngine.ts';
import {
  adminPromoteUserToPartner,
  adminUpdatePartner,
  attributeTraderSignup,
  createCampaignLink,
  enrollOrGetPartnerForUser,
  findPartnerByUserId,
  getAdminAffiliateOverview,
  getAffiliateCloudExport,
  getPartnerDashboardData,
  getPublicAffiliateProgramOverview,
  hydrateAffiliateProgramSettingsFromCloud,
  recordLiveTradeAffiliateSettlement,
  recordReferredTraderDeposit,
  requestPartnerPayout,
  restoreOrMergeCloudAffiliates,
  reviewAffiliatePayoutRequest,
  trackReferralClick,
  updateAffiliateProgramSettings,
} from './affiliateStore.ts';
import type {
  AffiliatePartner,
  AffiliatePayoutRequest,
  AffiliateProgramSettings,
  AffiliateReferralAttribution,
} from '../shared/affiliate.ts';

interface PersistedData extends UserAccountData {
  pendingDemoTrade: boolean;
}

export interface BrokerAppContext {
  app: express.Express;
  stepMarketsOnly: () => void;
  settleTradesOnly: () => Promise<void>;
  pollExternalOtc: () => Promise<void>;
  pollRealForex: () => Promise<void>;
  refreshFxAnchors: () => Promise<void>;
}

export function normalizeServerlessApiPath(rawUrl: string): string {
  const [rawPath = '/', rawQuery = ''] = rawUrl.split('?');
  const cleanedPath = rawPath.replace(/\/{2,}/g, '/');
  let normalizedPath = cleanedPath;

  const fnPrefix = '/.netlify/functions/api';
  if (normalizedPath === fnPrefix || normalizedPath === `${fnPrefix}/`) {
    normalizedPath = '/api';
  } else if (normalizedPath.startsWith(`${fnPrefix}/`)) {
    const rest = normalizedPath.slice(fnPrefix.length);
    normalizedPath = rest === '/api' || rest.startsWith('/api/') ? rest : `/api${rest}`;
  } else if (normalizedPath !== '/api' && !normalizedPath.startsWith('/api/')) {
    normalizedPath = normalizedPath === '/' ? '/api' : `/api${normalizedPath.startsWith('/') ? '' : '/'}${normalizedPath}`;
  }

  return rawQuery ? `${normalizedPath}?${rawQuery}` : normalizedPath;
}

function getDataDir(): string {
  return resolveServerDataDir();
}

function getStateFile(): string {
  return path.resolve(getDataDir(), 'trading-state.json');
}

function createInitialPersistedData(): PersistedData {
  const now = Date.now();
  return {
    activeMode: 'DEMO',
    demo: {
      balance: 9650,
      activeTrades: [],
      closedTrades: [
        {
          id: 'tr-seed-closed-1',
          symbol: 'EURUSD_OTC',
          pair: 'EUR/USD (OTC)',
          direction: 'UP',
          amount: 500,
          payoutPercent: ASSET_MAP.EURUSD_OTC.payoutPercent,
          entryPrice: 1.09125,
          closePrice: 1.09102,
          openedAt: now - 120_000,
          expiresAt: now - 90_000,
          settledAt: now - 90_000,
          durationSeconds: 30,
          outcome: 'LOST',
          profitLoss: -500,
          totalReturn: 0,
        },
      ],
      transactions: [
        {
          id: 'tx-seed-4',
          type: 'TRADE_LOSS',
          amount: -500,
          balanceAfter: 9650,
          methodOrAsset: 'EUR/USD (OTC) (UP)',
          status: 'COMPLETED',
          timestamp: now - 90_000,
          note: 'Expired out of the money (-$500.00)',
        },
        {
          id: 'tx-seed-3',
          type: 'WITHDRAWAL',
          amount: -100,
          balanceAfter: 10150,
          methodOrAsset: 'USDT (TRC-20)',
          status: 'COMPLETED',
          timestamp: now - 600_000,
          note: 'Withdrawal to TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
        },
        {
          id: 'tx-seed-2',
          type: 'DEPOSIT',
          amount: 250,
          balanceAfter: 10250,
          methodOrAsset: 'USDT (TRC-20)',
          status: 'COMPLETED',
          timestamp: now - 1200_000,
          note: 'Instant deposit via USDT (TRC-20)',
        },
        {
          id: 'tx-init-1',
          type: 'DEPOSIT',
          amount: 10000,
          balanceAfter: 10000,
          methodOrAsset: 'Demo Practice Account',
          status: 'COMPLETED',
          timestamp: now - 3600_000,
          note: 'Opening demo account funding',
        },
      ],
    },
    live: {
      balance: 0,
      activeTrades: [],
      closedTrades: [],
      transactions: [],
    },
    pendingDemoTrade: true,
  };
}

function loadState(): PersistedData {
  try {
    const dataDir = getDataDir();
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const parsed = readJsonWithBackup<Record<string, unknown>>(getStateFile());
    if (parsed) {
      if (parsed.demo && typeof parsed.demo === 'object' && parsed.live && typeof parsed.live === 'object') {
        const demo = parsed.demo as Partial<WalletLedger>;
        const live = parsed.live as Partial<WalletLedger>;
        return {
          activeMode: isValidAccountMode(parsed.activeMode) ? parsed.activeMode : 'DEMO',
          ledgerUpdatedAt:
            typeof parsed.ledgerUpdatedAt === 'number' &&
            Number.isFinite(parsed.ledgerUpdatedAt) &&
            parsed.ledgerUpdatedAt >= 0
              ? parsed.ledgerUpdatedAt
              : undefined,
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
          pendingDemoTrade: Boolean(parsed.pendingDemoTrade),
        };
      }
      if (
        typeof parsed.balance === 'number' &&
        Array.isArray(parsed.activeTrades) &&
        Array.isArray(parsed.closedTrades) &&
        Array.isArray(parsed.transactions)
      ) {
        return {
          activeMode: 'DEMO',
          demo: {
            balance: parsed.balance,
            activeTrades: parsed.activeTrades as ActiveTrade[],
            closedTrades: parsed.closedTrades as ClosedTrade[],
            transactions: parsed.transactions as WalletTransaction[],
          },
          live: {
            balance: 0,
            activeTrades: [],
            closedTrades: [],
            transactions: [],
          },
          pendingDemoTrade: Boolean(parsed.pendingDemoTrade),
        };
      }
    }
  } catch (err) {
    console.error('Failed to read persisted trading state:', err);
  }
  preserveCorruptFileIfPresent(getStateFile());
  const initial = createInitialPersistedData();
  saveState(initial);
  return initial;
}

function saveState(data: PersistedData): void {
  try {
    const dataDir = getDataDir();
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    atomicWriteJsonFile(getStateFile(), data);
  } catch (err) {
    console.error('Failed to persist trading state:', err);
  }
}

export async function createBrokerApp(
  options: { serverless?: boolean } = {}
): Promise<BrokerAppContext> {
  const isServerless = Boolean(options.serverless);
  const store: PersistedData = loadState();

  function getAllPlatformLiveActiveTrades(): ActiveTrade[] {
    const all: ActiveTrade[] = [...store.live.activeTrades];
    for (const u of getAllUsers()) {
      all.push(...u.account.live.activeTrades);
    }
    return all;
  }

  function getLedger(target: UserAccountData, mode: AccountMode = target.activeMode): WalletLedger {
    return mode === 'LIVE' ? target.live : target.demo;
  }

  function computePlatformLiveLeaderboard(
    target: UserAccountData,
    userLabel: string,
    nowMs: number
  ) {
    const registeredUsers = getAllUsers();
    const matchedUser = registeredUsers.find((u) => u.account === target) ?? null;

    const participants: LiveTraderParticipant[] = registeredUsers.map((u) => ({
      id: u.id,
      traderName: u.fullName,
      country: u.country || 'BD',
      liveClosedTrades: u.account.live.closedTrades,
      isCurrentUser: matchedUser ? u.id === matchedUser.id : false,
    }));

    if (!matchedUser) {
      participants.push({
        id: 'guest-live',
        traderName: userLabel,
        country: 'BD',
        liveClosedTrades: target.live.closedTrades,
        isCurrentUser: true,
      });
    } else if (store.live.closedTrades.length > 0) {
      participants.push({
        id: 'guest-live',
        traderName: '#97112216',
        country: 'BD',
        liveClosedTrades: store.live.closedTrades,
        isCurrentUser: false,
      });
    }

    return buildLiveDailyLeaderboard(participants, nowMs);
  }

  function toAccountState(target: UserAccountData = store, userLabel = 'You (Active Trader)'): AccountState {
    const activeMode = target.activeMode;
    const ledger = getLedger(target, activeMode);
    const nowMs = Date.now();
    const dailyBoard = computePlatformLiveLeaderboard(target, userLabel, nowMs);
    return {
      accountMode: activeMode,
      balance: Math.round(ledger.balance * 100) / 100,
      demoBalance: Math.round(target.demo.balance * 100) / 100,
      liveBalance: Math.round(target.live.balance * 100) / 100,
      activeTrades: ledger.activeTrades,
      closedTrades: ledger.closedTrades,
      transactions: ledger.transactions,
      leaderboard: dailyBoard.entries,
      leaderboardResetAt: dailyBoard.resetAtMs,
      payouts: getAssetPayouts(),
      otcControls: getOtcControls(),
      paymentMethods: getPaymentMethods(),
      serverTime: nowMs,
    };
  }

  async function getAuthoritativePrice(
    symbol: AssetSymbol,
    clientHint?: number,
    forceFreshReal = false
  ): Promise<number> {
    const decimals = ASSET_MAP[symbol]?.decimals ?? 4;
    if (isRealMarketSymbol(symbol)) {
      const liveReal = await getRealForexLivePrice(symbol, forceFreshReal);
      if (typeof liveReal === 'number' && Number.isFinite(liveReal) && liveReal > 0) {
        latestMarketPrices[symbol] = liveReal;
        return roundToDecimals(liveReal, decimals);
      }
    }
    const cached = latestMarketPrices[symbol];
    if (typeof cached === 'number' && Number.isFinite(cached) && cached > 0) {
      return roundToDecimals(cached, decimals);
    }
    if (typeof clientHint === 'number' && Number.isFinite(clientHint) && clientHint > 0) {
      return roundToDecimals(clientHint, decimals);
    }
    return ASSET_MAP[symbol]?.basePrice ?? 1;
  }

  async function settleExpiredTradesForLedger(
    ledger: WalletLedger,
    accountMode: AccountMode,
    clientPrices?: Partial<Record<AssetSymbol, number>>,
    userId?: string
  ): Promise<boolean> {
    const now = Date.now();
    const expired = ledger.activeTrades.filter((t) => t.expiresAt <= now);
    if (expired.length === 0) return false;

    const platformLiveSnapshot = accountMode === 'LIVE' ? getAllPlatformLiveActiveTrades() : [];
    const symbolsToFetch = Array.from(new Set(expired.map((t) => t.symbol)));
    const resolvedPrices: Record<string, number> = {};
    await Promise.all(
      symbolsToFetch.map(async (sym) => {
        if (!isValidAssetSymbol(sym)) {
          resolvedPrices[sym as string] =
            clientPrices?.[sym] ?? expired.find((t) => t.symbol === sym)?.entryPrice ?? 1;
          return;
        }
        const decimals = ASSET_MAP[sym].decimals;
        const basePrice = await getAuthoritativePrice(sym, clientPrices?.[sym], isRealMarketSymbol(sym));
        if (!isOtcSymbol(sym)) {
          resolvedPrices[sym] = roundToDecimals(basePrice, decimals);
          latestMarketPrices[sym] = resolvedPrices[sym];
          return;
        }
        const symExpired = expired.filter((t) => t.symbol === sym);
        const symLiveActive = platformLiveSnapshot.filter((t) => t.symbol === sym);
        const settledPrice = resolveLedgerSettlementPrice({
          accountMode,
          symbol: sym,
          livePrice: basePrice,
          expiringTrades: symExpired,
          allLiveActiveTrades: symLiveActive.length > 0 ? symLiveActive : symExpired,
          control: getOtcControl(sym),
        });
        resolvedPrices[sym] = roundToDecimals(settledPrice, decimals);
      })
    );

    const remainingActive: ActiveTrade[] = [];
    const newlyClosed: ClosedTrade[] = [];
    const newTransactions: WalletTransaction[] = [];

    for (const trade of ledger.activeTrades) {
      if (trade.expiresAt > now) {
        remainingActive.push(trade);
        continue;
      }
      const closePrice = resolvedPrices[trade.symbol] ?? latestMarketPrices[trade.symbol] ?? trade.entryPrice;
      const outcomeResult = evaluateFloatingOutcome(
        trade.direction,
        trade.entryPrice,
        closePrice,
        trade.amount,
        trade.payoutPercent
      );

      ledger.balance = Math.round((ledger.balance + outcomeResult.totalReturn) * 100) / 100;

      const closed: ClosedTrade = {
        ...trade,
        closePrice,
        settledAt: now,
        outcome: outcomeResult.outcome,
        profitLoss: outcomeResult.profitLoss,
        totalReturn: outcomeResult.totalReturn,
      };
      newlyClosed.push(closed);
      if (accountMode === 'LIVE' && userId) {
        recordLiveTradeAffiliateSettlement({
          traderUserId: userId,
          amount: closed.amount,
          outcome: closed.outcome,
          profitLoss: closed.profitLoss,
          pair: closed.pair,
        });
      }

      const txType =
        outcomeResult.outcome === 'WON'
          ? 'TRADE_WIN'
          : outcomeResult.outcome === 'TIE'
            ? 'TRADE_TIE'
            : 'TRADE_LOSS';
      newTransactions.push({
        id: `tx-${crypto.randomUUID()}`,
        type: txType,
        amount: outcomeResult.outcome === 'LOST' ? -trade.amount : outcomeResult.totalReturn,
        balanceAfter: ledger.balance,
        methodOrAsset: `${trade.pair} (${trade.direction})`,
        status: 'COMPLETED',
        timestamp: now,
        note:
          outcomeResult.outcome === 'WON'
            ? `Won +$${outcomeResult.profitLoss.toFixed(2)} payout`
            : outcomeResult.outcome === 'TIE'
              ? 'Tie refund returned to balance'
              : `Expired out of the money (-$${trade.amount.toFixed(2)})`,
      });
    }

    ledger.activeTrades = remainingActive;
    ledger.closedTrades = [...newlyClosed.reverse(), ...ledger.closedTrades].slice(0, 200);
    ledger.transactions = [...newTransactions.reverse(), ...ledger.transactions].slice(0, 200);
    return true;
  }

  async function settleExpiredTradesForAccount(
    target: UserAccountData,
    persist: () => void,
    clientPrices?: Partial<Record<AssetSymbol, number>>,
    userId?: string
  ): Promise<boolean> {
    const demoChanged = await settleExpiredTradesForLedger(target.demo, 'DEMO', clientPrices);
    const liveChanged = await settleExpiredTradesForLedger(target.live, 'LIVE', clientPrices, userId);
    if (demoChanged || liveChanged) {
      if (liveChanged || target.live.balance > 0 || hasRealLiveDebitOrTradeActivity(target)) {
        touchUserLedger(target);
      }
      persist();
      return true;
    }
    return false;
  }

  async function settleExpiredTrades(clientPrices?: Partial<Record<AssetSymbol, number>>): Promise<void> {
    await settleExpiredTradesForAccount(store, () => saveState(store), clientPrices);
    let usersDirty = false;
    for (const user of getAllUsers()) {
      const changed = await settleExpiredTradesForAccount(
        user.account,
        () => {
          usersDirty = true;
        },
        clientPrices,
        user.id
      );
      if (changed) usersDirty = true;
    }
    if (usersDirty) saveUsersToDisk();
  }

  const CORS_ALLOWED_ORIGINS = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  function checkRequestSameOriginMutation(req: express.Request): boolean {
    return isSameOriginMutation({
      method: req.method,
      headers: req.headers,
      appUrl: process.env.APP_URL,
      extraAllowedOrigins: CORS_ALLOWED_ORIGINS,
    });
  }

  function checkRequestIsHttps(req: express.Request): boolean {
    return isHttpsRequest({
      secure: req.secure,
      headers: req.headers,
    });
  }

  function resolveSessionUser(req: express.Request): {
    user: StoredUser | null;
    viaRememberCookie: boolean;
    hasValidSessionCookie: boolean;
  } {
    const userAuthHeader = req.headers['x-user-authorization'];
    if (typeof userAuthHeader === 'string' && userAuthHeader.startsWith('Bearer ')) {
      const token = userAuthHeader.slice(7).trim();
      const userId = verifySessionToken(token);
      if (userId) {
        const matched = findUserById(userId) ?? null;
        return { user: matched, viaRememberCookie: false, hasValidSessionCookie: Boolean(matched) };
      }
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const userId = verifySessionToken(token);
      if (userId) {
        const matched = findUserById(userId) ?? null;
        return { user: matched, viaRememberCookie: false, hasValidSessionCookie: Boolean(matched) };
      }
    }

    const cookies = parseCookies(req.headers.cookie);
    if (!checkRequestSameOriginMutation(req)) {
      return { user: null, viaRememberCookie: false, hasValidSessionCookie: false };
    }

    const sessionToken = cookies.ot_session;
    if (sessionToken) {
      const userId = verifySessionToken(sessionToken);
      if (userId) {
        const matched = findUserById(userId) ?? null;
        if (matched) {
          return { user: matched, viaRememberCookie: false, hasValidSessionCookie: true };
        }
      }
    }

    const rememberToken = cookies.ot_remember;
    if (rememberToken) {
      const userId = verifyRememberToken(rememberToken);
      if (userId) {
        const matched = findUserById(userId) ?? null;
        if (matched) {
          return { user: matched, viaRememberCookie: true, hasValidSessionCookie: false };
        }
      }
    }

    return { user: null, viaRememberCookie: false, hasValidSessionCookie: false };
  }

  function resolveAdminOwnerSession(req: express.Request): StoredUser | null {
    const { user } = resolveSessionUser(req);
    if (!user || !isOwnerAdminEmail(user.email)) {
      return null;
    }
    return user;
  }

  function setUserAuthCookies(
    req: express.Request,
    res: express.Response,
    sessionToken: string,
    rememberToken?: string
  ): void {
    const isHttps = checkRequestIsHttps(req);
    res.append(
      'Set-Cookie',
      buildCookieHeader({
        name: 'ot_session',
        value: sessionToken,
        isHttps,
        maxAgeSeconds: 7 * 24 * 60 * 60,
      })
    );
    if (rememberToken) {
      res.append(
        'Set-Cookie',
        buildCookieHeader({
          name: 'ot_remember',
          value: rememberToken,
          isHttps,
          maxAgeSeconds: 90 * 24 * 60 * 60,
        })
      );
    }
  }

  function clearUserAuthCookies(req: express.Request, res: express.Response): void {
    const isHttps = checkRequestIsHttps(req);
    res.append(
      'Set-Cookie',
      buildCookieHeader({
        name: 'ot_session',
        value: '',
        isHttps,
        maxAgeSeconds: 0,
      })
    );
    res.append(
      'Set-Cookie',
      buildCookieHeader({
        name: 'ot_remember',
        value: '',
        isHttps,
        maxAgeSeconds: 0,
      })
    );
  }

  function setAdminSessionCookie(req: express.Request, res: express.Response, token: string): void {
    const isHttps = checkRequestIsHttps(req);
    res.append(
      'Set-Cookie',
      buildCookieHeader({
        name: 'ot_admin',
        value: token,
        isHttps,
      })
    );
  }

  function clearAdminSessionCookie(req: express.Request, res: express.Response): void {
    const isHttps = checkRequestIsHttps(req);
    res.append(
      'Set-Cookie',
      buildCookieHeader({
        name: 'ot_admin',
        value: '',
        isHttps,
        maxAgeSeconds: 0,
      })
    );
  }

  function getActiveAccountContext(req: express.Request): {
    user: StoredUser | null;
    account: UserAccountData;
    ledger: WalletLedger;
    persist: () => void;
    label: string;
    viaRememberCookie: boolean;
  } {
    const resolved = resolveSessionUser(req);
    if (resolved.user) {
      return {
        user: resolved.user,
        account: resolved.user.account,
        ledger: getLedger(resolved.user.account),
        persist: () => saveUsersToDisk(),
        label: resolved.user.fullName,
        viaRememberCookie: resolved.viaRememberCookie,
      };
    }
    return {
      user: null,
      account: store,
      ledger: getLedger(store),
      persist: () => saveState(store),
      label: 'You (Guest Trader)',
      viaRememberCookie: false,
    };
  }

  let cloudHydrationPromise: Promise<void> | null = null;
  let cloudHydratedOnce = false;
  let cloudAdminHydratedOnce = false;
  let lastCloudHydrationAt = 0;
  let lastCloudAdminHydrationAt = 0;
  const kycRegistryCheckTimestamps = new Map<string, number>();

  async function hydratePlatformFromCloud(force = false): Promise<void> {
    const now = Date.now();
    const publicFresh = !force && cloudHydratedOnce && now - lastCloudHydrationAt < 60_000;
    const adminFresh =
      !force &&
      (cloudAdminHydratedOnce
        ? now - lastCloudAdminHydrationAt < 60_000
        : now - lastCloudAdminHydrationAt < 5_000);
    if (publicFresh && adminFresh) {
      return;
    }
    if (cloudHydrationPromise) {
      await cloudHydrationPromise;
      return;
    }

    cloudHydrationPromise = (async () => {
      try {
        const [
          cloudMethods,
          cloudSettings,
          cloudNotifications,
          cloudBonusCodes,
          affiliateHydrate,
          cloudAdminUsers,
          cloudWalletRequests,
        ] = await Promise.all([
          publicFresh ? Promise.resolve(null) : fetchCloudPaymentMethodsRest().catch(() => null),
          publicFresh ? Promise.resolve(null) : fetchCloudPlatformSettingsRest().catch(() => null),
          publicFresh ? Promise.resolve(null) : fetchCloudNotificationsRest().catch(() => null),
          publicFresh ? Promise.resolve(null) : fetchCloudBonusCodesRest().catch(() => null),
          publicFresh
            ? Promise.resolve({ hydrated: false })
            : hydrateAffiliateProgramSettingsFromCloud().catch(() => ({ hydrated: false })),
          adminFresh ? Promise.resolve(null) : fetchCloudAdminUsersWithMetadataRest().catch(() => null),
          adminFresh ? Promise.resolve(null) : fetchCloudWalletRequestsWithMetadataRest().catch(() => null),
        ]);
        if (cloudMethods !== null) {
          applyCloudPaymentMethods(cloudMethods);
          cloudHydratedOnce = true;
        }
        if (cloudSettings !== null) {
          applyCloudPlatformSettings(cloudSettings);
          cloudHydratedOnce = true;
        }
        if (cloudNotifications !== null) {
          mergeCloudNotifications(cloudNotifications);
          cloudHydratedOnce = true;
        }
        if (cloudBonusCodes !== null) {
          mergeCloudBonusCodes(cloudBonusCodes);
          cloudHydratedOnce = true;
        }
        if (affiliateHydrate.hydrated) {
          cloudHydratedOnce = true;
        }
        if (cloudAdminUsers !== null) {
          if (cloudAdminUsers.length > 0) {
            restoreOrMergeCloudTraders(cloudAdminUsers);
          }
          cloudAdminHydratedOnce = true;
        }
        if (cloudWalletRequests !== null) {
          if (cloudWalletRequests.length > 0) {
            restoreOrMergeCloudWalletRequests(cloudWalletRequests, store, () => saveState(store));
          }
          cloudAdminHydratedOnce = true;
        }
        reconcileMissingApprovedDepositBalances(store, () => saveState(store));
        if (!publicFresh) {
          lastCloudHydrationAt = Date.now();
        }
        if (!adminFresh) {
          lastCloudAdminHydrationAt = Date.now();
        }
      } catch {
        // Non-fatal: continue with disk defaults if Firestore REST is unreachable
      } finally {
        cloudHydrationPromise = null;
      }
    })();

    await cloudHydrationPromise;
  }

  async function syncUserKycFromCloudIfNeeded(
    user: StoredUser,
    force = false
  ): Promise<void> {
    if (user.kycStatus === 'VERIFIED') return;
    const key = canonicalizeEmail(user.email);
    const now = Date.now();
    const prevCheck = kycRegistryCheckTimestamps.get(key) ?? 0;
    if (!force && now - prevCheck < 20_000) {
      return;
    }
    kycRegistryCheckTimestamps.set(key, now);
    try {
      const registry = await lookupCloudKycRegistryRest(user.email);
      applyKycRegistryToUser(user, registry);
    } catch {
      // Non-fatal lookup failure
    }
  }

  const app = express();
  app.set('trust proxy', 1);

  if (isServerless) {
    app.use((req, _res, next) => {
      req.url = normalizeServerlessApiPath(req.url || '/');
      next();
    });
  }

  if (CORS_ALLOWED_ORIGINS.length > 0) {
    app.use('/api', (req, res, next) => {
      const reqOrigin = typeof req.headers.origin === 'string'
        ? req.headers.origin.trim().replace(/\/+$/, '')
        : '';
      if (reqOrigin && isAllowedCorsOrigin(reqOrigin, CORS_ALLOWED_ORIGINS)) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-User-Authorization, X-Requested-With, X-Admin-Tab-Unlocked'
        );
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  app.use('/api/profile/verify', express.json({ limit: '24mb' }));
  app.use('/api/admin/payment-methods', express.json({ limit: '8mb' }));
  app.use('/api/admin/cloud-sync', express.json({ limit: '4mb' }));
  app.use((req, res, next) => {
    if (
      req.path === '/api/profile/verify' ||
      req.path.startsWith('/api/admin/payment-methods') ||
      req.path.startsWith('/api/admin/cloud-sync')
    ) {
      next();
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  // Restore saved OTC candle books BEFORE syncing anchors so saved OTC pairs stay identical on restart
  initializeMarketBooks();

  const initBoot = Promise.all([
    hydratePlatformFromCloud(true).catch(() => {}),
    refreshLiveFxAnchors().catch(() => {}),
    initializeRealForexEngine().catch(() => {}),
    pollExternalOtcFeed(applyExternalOtcTicks).catch(() => {}),
  ]);
  if (isServerless) {
    await Promise.race([
      initBoot,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
  } else {
    await initBoot;
  }
  reconcileMissingApprovedDepositBalances(store, () => saveState(store));

  let lastLazyStepMs = 0;
  function maybeLazyStepMarkets(): void {
    if (!isServerless) return;
    const now = Date.now();
    if (now - lastLazyStepMs >= 800) {
      lastLazyStepMs = now;
      stepSimulatedMarkets(getAllPlatformLiveActiveTrades);
    }
  }

  const stepMarketsOnly = (): void => {
    stepSimulatedMarkets(getAllPlatformLiveActiveTrades);
  };

  const settleTradesOnly = async (): Promise<void> => {
    await settleExpiredTrades();
  };

  const pollExternalOtc = async (): Promise<void> => {
    await pollExternalOtcFeed(applyExternalOtcTicks);
  };

  const pollRealForex = async (): Promise<void> => {
    await pollRealForexMarkets(broadcastExternalMarketUpdate);
  };

  const refreshFxAnchors = async (): Promise<void> => {
    await refreshLiveFxAnchors();
  };

  // Auth & Profile Routes
  app.get('/api/auth/me', async (req, res) => {
    maybeLazyStepMarkets();
    await hydratePlatformFromCloud();
    const ctx = getActiveAccountContext(req);
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, undefined, ctx.user?.id);
    if (ctx.user) {
      await syncUserKycFromCloudIfNeeded(ctx.user, false);
    }
    let freshToken: string | undefined;
    if (ctx.user) {
      freshToken = createSessionToken(ctx.user.id);
      if (ctx.viaRememberCookie) {
        setUserAuthCookies(req, res, freshToken, createRememberToken(ctx.user.id));
      } else {
        setUserAuthCookies(req, res, freshToken);
      }
    }
    res.json({
      authenticated: Boolean(ctx.user),
      token: freshToken,
      user: ctx.user ? toPublicUserProfile(ctx.user) : null,
      state: toAccountState(ctx.account, ctx.label),
      otpSettings: getOtpSecuritySettings(),
    });
  });

  app.post('/api/auth/signup', async (req, res) => {
    const {
      fullName,
      email,
      password,
      confirmPassword,
      country,
      rememberMe,
      referralCode,
      campaignSlug,
    } = req.body ?? {};
    const validation = validateSignupInput({
      fullName: typeof fullName === 'string' ? fullName : '',
      email: typeof email === 'string' ? email : '',
      password: typeof password === 'string' ? password : '',
      confirmPassword: typeof confirmPassword === 'string' ? confirmPassword : '',
      country: typeof country === 'string' ? country : undefined,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }
    if (findUserByEmail(email)) {
      res.status(409).json({
        error:
          'An account with this Gmail/email already exists. You cannot create a second account — please log in instead.',
        code: 'EMAIL_EXISTS',
        canonicalEmail: canonicalizeEmail(email),
      });
      return;
    }

    const user = createUser({
      fullName,
      email,
      password,
      country: typeof country === 'string' ? country : undefined,
    });
    const cookies = parseCookies(req.headers.cookie);
    const effectiveRef =
      typeof referralCode === 'string' && referralCode.trim()
        ? referralCode
        : cookies.ot_ref;
    const effectiveCmp =
      typeof campaignSlug === 'string' && campaignSlug.trim()
        ? campaignSlug
        : cookies.ot_cmp;
    if (effectiveRef) {
      attributeTraderSignup({
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        partnerCode: effectiveRef,
        campaignSlug: effectiveCmp,
      });
    }
    await syncUserKycFromCloudIfNeeded(user, true);
    const token = createSessionToken(user.id);
    const rememberToken = rememberMe !== false ? createRememberToken(user.id) : undefined;
    setUserAuthCookies(req, res, token, rememberToken);
    res.status(201).json({
      token,
      user: toPublicUserProfile(user),
      state: toAccountState(user.account, user.fullName),
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password, rememberMe } = req.body ?? {};
    const validation = validateLoginInput({
      email: typeof email === 'string' ? email : '',
      password: typeof password === 'string' ? password : '',
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }
    await hydratePlatformFromCloud();
    const user = findUserByEmail(email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!getOtpSecuritySettings().loginOtpEnabled) {
      await Promise.all([
        settleExpiredTradesForAccount(user.account, () => saveUsersToDisk(), undefined, user.id),
        syncUserKycFromCloudIfNeeded(user, true),
      ]);
      const token = createSessionToken(user.id);
      const rememberToken = rememberMe !== false ? createRememberToken(user.id) : undefined;
      setUserAuthCookies(req, res, token, rememberToken);
      res.json({
        otpRequired: false,
        token,
        user: toPublicUserProfile(user),
        state: toAccountState(user.account, user.fullName),
      });
      return;
    }

    const otpPrompt = await issueLoginOtpChallenge({
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      rememberMe: rememberMe !== false,
    });
    res.json({
      otpRequired: true,
      ...otpPrompt,
    });
  });

  app.post('/api/auth/login/resend-otp', async (req, res) => {
    const { challengeToken } = req.body ?? {};
    if (typeof challengeToken !== 'string' || !challengeToken.trim()) {
      res.status(400).json({ error: 'Missing login verification session.' });
      return;
    }
    const parsed = verifySignedTokenPayload(challengeToken);
    const uid = parsed && typeof parsed.uid === 'string' ? parsed.uid : '';
    const user = uid ? findUserById(uid) : undefined;
    const resent = await resendLoginOtpChallenge({
      challengeToken,
      fullName: user?.fullName ?? 'Trader',
      email: user?.email,
    });
    if (!resent.ok) {
      if (resent.retryAfterSeconds) {
        res.setHeader('Retry-After', String(resent.retryAfterSeconds));
      }
      res.status(resent.status).json({ error: resent.error });
      return;
    }
    res.json({
      otpRequired: true,
      ...resent.prompt,
    });
  });

  app.post('/api/auth/login/verify-otp', async (req, res) => {
    const { challengeToken, otpCode } = req.body ?? {};
    if (typeof challengeToken !== 'string' || !challengeToken.trim()) {
      res.status(400).json({ error: 'Missing login verification session.' });
      return;
    }
    const check = verifyLoginOtpChallenge({ challengeToken, otpCode });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    const user = findUserById(check.userId);
    if (!user) {
      res.status(404).json({ error: 'Trader account was not found.' });
      return;
    }

    await Promise.all([
      settleExpiredTradesForAccount(user.account, () => saveUsersToDisk(), undefined, user.id),
      syncUserKycFromCloudIfNeeded(user, true),
    ]);
    const token = createSessionToken(user.id);
    const rememberToken = check.rememberMe ? createRememberToken(user.id) : undefined;
    setUserAuthCookies(req, res, token, rememberToken);
    res.json({
      token,
      user: toPublicUserProfile(user),
      state: toAccountState(user.account, user.fullName),
    });
  });

  app.post('/api/auth/google', async (req, res) => {
    const { idToken, rememberMe, referralCode, campaignSlug } = req.body ?? {};
    if (typeof idToken !== 'string' || idToken.trim().length < 20) {
      res.status(400).json({ error: 'Missing Google sign-in token.' });
      return;
    }

    try {
      const cfgPath = resolveFirebaseConfigPath();
      const cfgRaw = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : '{}';
      const cfg = JSON.parse(cfgRaw) as { apiKey?: string };
      if (!cfg.apiKey) {
        res.status(503).json({ error: 'Google sign-in is not configured.' });
        return;
      }

      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: idToken.trim() }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'Google authentication could not be verified.' });
        return;
      }
      const verifyJson = (await verifyRes.json()) as {
        users?: Array<{
          localId?: string;
          email?: string;
          emailVerified?: boolean;
          displayName?: string;
        }>;
      };
      const verifiedUser = verifyJson.users?.[0];
      if (!verifiedUser?.email || !verifiedUser.emailVerified) {
        res.status(401).json({ error: 'Verified Gmail address is required for Google sign-in.' });
        return;
      }

      await hydratePlatformFromCloud();
      const user = findOrCreateGoogleUser({
        email: verifiedUser.email,
        fullName: verifiedUser.displayName,
      });
      if (Date.now() - user.createdAt < 60_000) {
        const cookies = parseCookies(req.headers.cookie);
        const effectiveRef =
          typeof referralCode === 'string' && referralCode.trim()
            ? referralCode
            : cookies.ot_ref;
        const effectiveCmp =
          typeof campaignSlug === 'string' && campaignSlug.trim()
            ? campaignSlug
            : cookies.ot_cmp;
        if (effectiveRef) {
          attributeTraderSignup({
            userId: user.id,
            fullName: user.fullName,
            email: user.email,
            partnerCode: effectiveRef,
            campaignSlug: effectiveCmp,
          });
        }
      }

      if (verifiedUser.localId) {
        const cloudUserAccount = await fetchCloudUserAccountWithIdTokenRest(
          verifiedUser.localId,
          idToken.trim()
        ).catch(() => null);
        if (cloudUserAccount) {
          mergeCloudUserAccountIntoLocal(user, cloudUserAccount);
        }
      }

      await Promise.all([
        settleExpiredTradesForAccount(user.account, () => saveUsersToDisk(), undefined, user.id),
        syncUserKycFromCloudIfNeeded(user, true),
      ]);
      reconcileMissingApprovedDepositBalances(store, () => saveState(store));
      const token = createSessionToken(user.id);
      const rememberToken = rememberMe !== false ? createRememberToken(user.id) : undefined;
      setUserAuthCookies(req, res, token, rememberToken);
      res.json({
        token,
        user: toPublicUserProfile(user),
        state: toAccountState(user.account, user.fullName),
      });
    } catch {
      res.status(500).json({ error: 'Unable to complete Google sign-in right now.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearUserAuthCookies(req, res);
    res.json({
      ok: true,
      state: toAccountState(store, 'You (Guest Trader)'),
    });
  });

  app.patch('/api/profile', (req, res) => {
    const { user } = resolveSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to update your profile.' });
      return;
    }
    const { fullName, country, phone, dateOfBirth } = req.body ?? {};
    if (typeof fullName === 'string' && fullName.trim().length >= 2) {
      user.fullName = fullName.trim().slice(0, 80);
    } else {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (typeof country === 'string' && country.trim().length >= 2) {
      user.country = country.trim().slice(0, 60);
    }
    if (typeof phone === 'string') {
      user.phone = phone.trim().slice(0, 28);
    }
    if (typeof dateOfBirth === 'string') {
      user.dateOfBirth = dateOfBirth.trim().slice(0, 20);
    }
    saveUsersToDisk();
    res.json({ user: toPublicUserProfile(user) });
  });

  app.post('/api/profile/verify', (req, res) => {
    const { user } = resolveSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to submit verification documents.' });
      return;
    }
    if (user.kycStatus === 'VERIFIED') {
      res.status(409).json({
        error: 'Your account is already verified and locked in VERIFIED status.',
        user: toPublicUserProfile(user),
      });
      return;
    }
    const parsed = validateKycPayload(req.body ?? {});
    if (!parsed.valid) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    try {
      const updatedUser = saveKycDocumentsForUser(user, {
        documentType: parsed.documentType,
        documentNumber: parsed.documentNumber,
        issuingCountry: parsed.issuingCountry,
        front: parsed.front,
        back: parsed.back,
      });
      res.status(201).json({ user: updatedUser });
    } catch {
      res.status(500).json({ error: 'Unable to save verification documents.' });
    }
  });

  app.get('/api/profile/kyc-file/:slot', (req, res) => {
    const { user } = resolveSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const slot = req.params.slot;
    if (slot !== 'front' && slot !== 'back' && slot !== 'document') {
      res.status(400).json({ error: 'Invalid document slot.' });
      return;
    }
    const file = readKycFileForUser(user, slot);
    if (!file) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.buffer);
  });

  app.get('/api/state', async (req, res) => {
    maybeLazyStepMarkets();
    const ctx = getActiveAccountContext(req);
    if (!ctx.user && store.pendingDemoTrade) {
      store.pendingDemoTrade = false;
      const entryPrice = await getAuthoritativePrice('EURUSD_OTC');
      const openedAt = Date.now();
      const amount = 100;
      if (store.demo.balance >= amount) {
        store.demo.balance = Math.round((store.demo.balance - amount) * 100) / 100;
        store.demo.activeTrades = [
          {
            id: `tr-${crypto.randomUUID()}`,
            symbol: 'EURUSD_OTC',
            pair: ASSET_MAP.EURUSD_OTC.pair,
            direction: 'UP',
            amount,
            payoutPercent: ASSET_MAP.EURUSD_OTC.payoutPercent,
            entryPrice,
            openedAt,
            expiresAt: openedAt + 30_000,
            durationSeconds: 30,
          },
          ...store.demo.activeTrades,
        ];
      }
      saveState(store);
    }
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, undefined, ctx.user?.id);
    res.json(toAccountState(ctx.account, ctx.label));
  });

  app.get('/api/leaderboard', async (req, res) => {
    const ctx = getActiveAccountContext(req);
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, undefined, ctx.user?.id);
    const nowMs = Date.now();
    const dailyBoard = computePlatformLiveLeaderboard(ctx.account, ctx.label, nowMs);
    res.json({
      leaderboard: dailyBoard.entries,
      resetAtMs: dailyBoard.resetAtMs,
      periodStartMs: dailyBoard.periodStartMs,
      serverTime: nowMs,
    });
  });

  app.post('/api/account/mode', async (req, res) => {
    const ctx = getActiveAccountContext(req);
    const { mode } = req.body ?? {};
    if (!isValidAccountMode(mode)) {
      res.status(400).json({ error: 'Account mode must be DEMO or LIVE.' });
      return;
    }
    ctx.account.activeMode = mode;
    if (ctx.account.live.balance > 0 || hasRealLiveDebitOrTradeActivity(ctx.account)) {
      touchUserLedger(ctx.account);
    }
    ctx.persist();
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, undefined, ctx.user?.id);
    res.json({
      accountMode: mode,
      state: toAccountState(ctx.account, ctx.label),
    });
  });

  app.post('/api/account/demo-refill', async (req, res) => {
    const ctx = getActiveAccountContext(req);
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, undefined, ctx.user?.id);
    const refillAmount = calculateDemoRefillAmount(ctx.account.demo.balance);
    if (refillAmount <= 0) {
      res.json({
        refilled: 0,
        state: toAccountState(ctx.account, ctx.label),
      });
      return;
    }

    ctx.account.demo.balance = DEMO_REFILL_TARGET;
    const tx: WalletTransaction = {
      id: `tx-${crypto.randomUUID()}`,
      type: 'DEPOSIT',
      amount: refillAmount,
      balanceAfter: ctx.account.demo.balance,
      methodOrAsset: 'Demo Account Refill',
      status: 'COMPLETED',
      timestamp: Date.now(),
      note: 'Virtual demo balance replenished to $10,000.00',
    };
    ctx.account.demo.transactions = [tx, ...ctx.account.demo.transactions].slice(0, 200);
    if (ctx.account.live.balance > 0 || hasRealLiveDebitOrTradeActivity(ctx.account)) {
      touchUserLedger(ctx.account);
    }
    ctx.persist();
    res.json({
      refilled: refillAmount,
      state: toAccountState(ctx.account, ctx.label),
    });
  });

  app.get('/api/notifications', async (_req, res) => {
    await hydratePlatformFromCloud();
    res.json({
      notifications: getPublicNotifications(),
      serverTime: Date.now(),
    });
  });

  app.get('/api/market/tickers', (_req, res) => {
    maybeLazyStepMarkets();
    res.json({
      tickers: getCombinedMarketTickers(),
      otcControls: getOtcControls(),
      otcFeedMode: getOtcExternalFeedStatus().mode,
      forexMarketStatus: isForexMarketOpenUtc(),
      notifications: getPublicNotifications(),
      serverTime: Date.now(),
    });
  });

  app.post('/api/otc/external-tick', (req, res) => {
    const expectedKey = process.env.QUOTEX_OTC_API_KEY?.trim();
    if (!expectedKey) {
      res.status(503).json({
        error:
          'External OTC ingest requires QUOTEX_OTC_API_KEY configured in server environment secrets.',
      });
      return;
    }

    const authHeader = req.headers.authorization;
    const headerKey =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : typeof req.headers['x-api-key'] === 'string'
          ? req.headers['x-api-key'].trim()
          : undefined;

    if (!verifyIngestApiKey(headerKey, expectedKey)) {
      res.status(401).json({ error: 'Invalid or missing Quotex OTC API key.' });
      return;
    }

    const parsed = parseExternalQuotesPayload(req.body);
    const entries = Object.entries(parsed) as Array<[OtcSymbol, number]>;
    if (entries.length === 0) {
      res.status(400).json({
        error: 'Provide at least one valid OTC symbol and positive price (e.g. { "symbol": "EURUSD_OTC", "price": 1.09221 }).',
      });
      return;
    }

    const ts =
      typeof req.body?.timestamp === 'number' && Number.isFinite(req.body.timestamp)
        ? req.body.timestamp > 1e12
          ? req.body.timestamp
          : req.body.timestamp * 1000
        : Date.now();

    const accepted: Partial<Record<OtcSymbol, number>> = {};
    for (const [sym, price] of entries) {
      const saved = recordExternalOtcTick(sym, price, 'push_ingest', ts);
      if (saved !== null) accepted[sym] = saved;
    }

    applyExternalOtcTicks(accepted, ts);
    res.json({
      ok: true,
      updatedCount: Object.keys(accepted).length,
      ticks: accepted,
      serverTime: Date.now(),
    });
  });

  app.get('/api/market/stream', (req, res) => {
    if (isServerless) {
      res.status(204).end();
      return;
    }
    const symbolParam = req.query.symbol;
    const intervalParam = req.query.interval as Timeframe | undefined;
    const activeSymbol: AssetSymbol | null = isValidAssetSymbol(symbolParam) ? symbolParam : null;
    const activeInterval: Timeframe =
      intervalParam === '15s' || intervalParam === '1m' || intervalParam === '5m'
        ? intervalParam
        : '1m';

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const unsubscribe = subscribeMarketStream((payload) => {
      const data: {
        tickers: typeof payload.tickers;
        bar?: Candle;
        symbol?: AssetSymbol;
        serverTime: number;
      } = {
        tickers: payload.tickers,
        serverTime: payload.serverTime,
      };
      if (activeSymbol && payload.bars[activeSymbol]) {
        data.symbol = activeSymbol;
        data.bar = payload.bars[activeSymbol]![activeInterval];
      }
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    });

    req.on('close', () => {
      unsubscribe();
      res.end();
    });
  });

  app.get('/api/market/klines', async (req, res) => {
    maybeLazyStepMarkets();
    const symbolParam = req.query.symbol;
    const intervalParam = req.query.interval as Timeframe | undefined;

    if (!isValidAssetSymbol(symbolParam)) {
      res.status(400).json({ error: 'Invalid symbol parameter.' });
      return;
    }

    const interval: Timeframe =
      intervalParam === '15s' || intervalParam === '1m' || intervalParam === '5m'
        ? intervalParam
        : '1m';

    const forexMarketStatus = isForexMarketOpenUtc();

    if (isRealMarketSymbol(symbolParam)) {
      const candles = await getRealForexCandles(symbolParam, interval);
      res.json({
        symbol: symbolParam,
        interval,
        source: 'live_fx',
        forexMarketStatus,
        candles,
        serverTime: Date.now(),
      });
      return;
    }

    const candles = getEngineCandles(symbolParam, interval);
    res.json({
      symbol: symbolParam,
      interval,
      source: 'otc',
      forexMarketStatus,
      candles,
      serverTime: Date.now(),
    });
  });

  app.post('/api/trades', async (req, res) => {
    maybeLazyStepMarkets();
    const ctx = getActiveAccountContext(req);
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, undefined, ctx.user?.id);

    const { symbol, direction, amount, durationSeconds, entryPrice } = req.body ?? {};
    const parsedAmount = typeof amount === 'number' ? Math.round(amount * 100) / 100 : Number.NaN;
    const parsedEntry = typeof entryPrice === 'number' ? entryPrice : Number.NaN;
    const marketEnabled = isValidAssetSymbol(symbol) ? isMarketEnabled(symbol) : true;
    const fxStatus = isForexMarketOpenUtc();

    const validation = validateTradeOrder({
      symbol,
      direction,
      amount: parsedAmount,
      durationSeconds,
      entryPrice: parsedEntry,
      balance: ctx.ledger.balance,
      marketEnabled,
      forexMarketOpen: fxStatus.open,
    });

    if (
      !validation.valid ||
      !isValidAssetSymbol(symbol) ||
      (direction !== 'UP' && direction !== 'DOWN') ||
      !isValidExpiration(durationSeconds)
    ) {
      res.status(400).json({ error: validation.valid ? 'Invalid order parameters.' : validation.error });
      return;
    }

    const asset = ASSET_MAP[symbol];
    const payoutPercent = getAssetPayout(symbol);
    const authoritativeEntry = await getAuthoritativePrice(symbol, parsedEntry, isRealMarketSymbol(symbol));
    const openedAt = Date.now();
    const trade: ActiveTrade = {
      id: `tr-${crypto.randomUUID()}`,
      symbol,
      pair: asset.pair,
      direction,
      amount: parsedAmount,
      payoutPercent,
      entryPrice: authoritativeEntry,
      openedAt,
      expiresAt: openedAt + durationSeconds * 1000,
      durationSeconds,
    };

    ctx.ledger.balance = Math.round((ctx.ledger.balance - parsedAmount) * 100) / 100;
    ctx.ledger.activeTrades = [trade, ...ctx.ledger.activeTrades];
    if (
      ctx.account.activeMode === 'LIVE' ||
      ctx.account.live.balance > 0 ||
      hasRealLiveDebitOrTradeActivity(ctx.account)
    ) {
      touchUserLedger(ctx.account);
    }
    ctx.persist();

    const payout = calculatePayout(parsedAmount, payoutPercent);
    res.status(201).json({
      trade,
      payout,
      state: toAccountState(ctx.account, ctx.label),
    });
  });

  app.post('/api/trades/settle', async (req, res) => {
    maybeLazyStepMarkets();
    const ctx = getActiveAccountContext(req);
    const clientPrices = req.body?.prices as Partial<Record<AssetSymbol, number>> | undefined;
    await settleExpiredTradesForAccount(ctx.account, ctx.persist, clientPrices, ctx.user?.id);
    res.json(toAccountState(ctx.account, ctx.label));
  });

  app.get('/api/config/payouts', async (_req, res) => {
    await hydratePlatformFromCloud();
    res.json({ payouts: getAssetPayouts() });
  });

  app.get('/api/config/otc-controls', async (_req, res) => {
    await hydratePlatformFromCloud();
    res.json({ otcControls: getOtcControls() });
  });

  app.get('/api/config/payment-methods', async (_req, res) => {
    await hydratePlatformFromCloud();
    res.json({ paymentMethods: getPaymentMethods() });
  });

  app.get('/api/payment-methods/:id/scanner', (req, res) => {
    const file = readPaymentScannerFile(req.params.id);
    if (!file) {
      res.status(404).json({ error: 'Scanner QR image not found.' });
      return;
    }
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.send(file.buffer);
  });

  app.get('/api/wallet/requests', (req, res) => {
    const ctx = getActiveAccountContext(req);
    const userId = ctx.user?.id ?? 'guest';
    res.json(getRequestsForUser(userId));
  });

  app.get('/api/bonus-codes/validate', async (req, res) => {
    await hydratePlatformFromCloud();
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const amountRaw = req.query.amount !== undefined ? Number(req.query.amount) : 100;
    if (!rawCode.trim()) {
      res.status(400).json({ valid: false, error: 'Enter a promo code.' });
      return;
    }
    const found = findBonusCodeByCode(rawCode);
    if (!found) {
      res.status(404).json({ valid: false, error: 'Invalid promo code.' });
      return;
    }
    const calc = calculateDepositBonus(amountRaw, found);
    if (!calc.ok) {
      res.status(400).json({ valid: false, error: calc.error });
      return;
    }
    res.json({
      valid: true,
      code: calc.code,
      bonusPercent: calc.bonusPercent,
      minDeposit: calc.minDeposit,
      bonusAmount: calc.bonusAmount,
      totalAmount: calc.totalAmount,
    });
  });

  app.post('/api/wallet/deposit', async (req, res) => {
    const ctx = getActiveAccountContext(req);
    const { amount, methodId, network, txHash, promoCode } = req.body ?? {};
    const parsedAmount = typeof amount === 'number' ? amount : Number(amount);

    const method = resolvePaymentMethod(methodId, network);
    if (!method) {
      res.status(400).json({ error: 'Selected deposit payment method was not found.' });
      return;
    }

    const validation = validateDepositForMethod({
      method,
      amount: parsedAmount,
      txHash,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (findDepositByTxHash(validation.normalizedTxHash)) {
      res.status(409).json({
        error: 'This Transaction Hash / Reference ID has already been submitted for verification.',
      });
      return;
    }

    let appliedPromo:
      | { promoCode: string; bonusPercent: number; bonusAmount: number }
      | undefined;
    if (typeof promoCode === 'string' && promoCode.trim().length > 0) {
      await hydratePlatformFromCloud();
      const promoRecord = findBonusCodeByCode(promoCode);
      if (!promoRecord) {
        res.status(400).json({ error: 'Invalid promo code.' });
        return;
      }
      const bonusCalc = calculateDepositBonus(validation.normalizedAmount, promoRecord);
      if (!bonusCalc.ok) {
        res.status(400).json({ error: bonusCalc.error });
        return;
      }
      appliedPromo = {
        promoCode: bonusCalc.code,
        bonusPercent: bonusCalc.bonusPercent,
        bonusAmount: bonusCalc.bonusAmount,
      };
    }

    const networkDisplay = method.kind === 'CUSTOM' ? method.label : method.kind;
    const depositReq = createDepositRequest({
      userId: ctx.user?.id ?? 'guest',
      userName: ctx.user?.fullName ?? 'Guest Trader',
      userEmail: ctx.user?.email ?? 'guest@optiontrading.app',
      methodId: method.id,
      network: networkDisplay,
      walletAddress: method.address,
      amount: validation.normalizedAmount,
      txHash: validation.normalizedTxHash,
      promoCode: appliedPromo?.promoCode,
      bonusPercent: appliedPromo?.bonusPercent,
      bonusAmount: appliedPromo?.bonusAmount,
    });

    const totalDisplayAmount = appliedPromo
      ? Math.round((validation.normalizedAmount + appliedPromo.bonusAmount) * 100) / 100
      : validation.normalizedAmount;

    const tx: WalletTransaction = {
      id: `tx-${crypto.randomUUID()}`,
      type: 'DEPOSIT',
      amount: totalDisplayAmount,
      balanceAfter: ctx.account.live.balance,
      methodOrAsset: method.label,
      status: 'PENDING',
      timestamp: depositReq.createdAt,
      note: appliedPromo
        ? `Pending verification ($${validation.normalizedAmount.toFixed(2)} + $${appliedPromo.bonusAmount.toFixed(2)} bonus · ${appliedPromo.promoCode}) · TxID ${depositReq.txHash.slice(0, 14)}...`
        : `Pending verification · TxID ${depositReq.txHash.slice(0, 14)}...`,
      txHash: depositReq.txHash,
      network: depositReq.network,
      requestId: depositReq.id,
    };
    ctx.account.live.transactions = [tx, ...ctx.account.live.transactions].slice(0, 200);
    touchUserLedger(ctx.account);
    ctx.persist();

    res.status(201).json({
      request: depositReq,
      transaction: tx,
      state: toAccountState(ctx.account, ctx.label),
    });
  });

  app.post('/api/wallet/withdraw/request-otp', async (req, res) => {
    const ctx = getActiveAccountContext(req);
    if (!ctx.user) {
      res.status(401).json({
        error: 'Please log in with your Gmail account before requesting a withdrawal OTP.',
      });
      return;
    }
    const { amount, methodId, network, destinationAddress } = req.body ?? {};
    const parsedAmount = typeof amount === 'number' ? amount : Number(amount);

    const method = resolvePaymentMethod(methodId, network);
    if (!method) {
      res.status(400).json({ error: 'Selected withdrawal payment method was not found.' });
      return;
    }

    const depositedMethodIds = getDepositedMethodIds(
      getPaymentMethods(),
      getRequestsForUser(ctx.user.id).deposits,
      ctx.account.live.transactions
    );
    if (!depositedMethodIds.includes(method.id)) {
      res.status(403).json({
        error: `Withdrawals are only available for methods you have deposited with. Please deposit via ${method.label} first.`,
      });
      return;
    }

    const validation = validateWithdrawalForMethod({
      method,
      amount: parsedAmount,
      destinationAddress,
      liveBalance: ctx.account.live.balance,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (!getOtpSecuritySettings().withdrawOtpEnabled) {
      res.json({
        otpRequired: false,
      });
      return;
    }

    const prompt = await issueWithdrawOtpChallenge({
      userId: ctx.user.id,
      fullName: ctx.user.fullName,
      email: ctx.user.email,
      methodId: method.id,
      methodLabel: method.label,
      amount: validation.normalizedAmount,
      destinationAddress: validation.normalizedAddress,
    });

    res.json({
      otpRequired: true,
      ...prompt,
    });
  });

  app.post('/api/wallet/withdraw', async (req, res) => {
    const ctx = getActiveAccountContext(req);
    if (!ctx.user) {
      res.status(401).json({
        error: 'Please log in with your Gmail account to verify your withdrawal OTP.',
      });
      return;
    }
    const {
      amount,
      methodId,
      network,
      destinationAddress,
      otpChallengeToken,
      otpCode,
    } = req.body ?? {};
    const parsedAmount = typeof amount === 'number' ? amount : Number(amount);

    const method = resolvePaymentMethod(methodId, network);
    if (!method) {
      res.status(400).json({ error: 'Selected withdrawal payment method was not found.' });
      return;
    }

    const userId = ctx.user.id;
    const depositedMethodIds = getDepositedMethodIds(
      getPaymentMethods(),
      getRequestsForUser(userId).deposits,
      ctx.account.live.transactions
    );
    if (!depositedMethodIds.includes(method.id)) {
      res.status(403).json({
        error: `Withdrawals are only available for methods you have deposited with. Please deposit via ${method.label} first.`,
      });
      return;
    }

    const validation = validateWithdrawalForMethod({
      method,
      amount: parsedAmount,
      destinationAddress,
      liveBalance: ctx.account.live.balance,
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (getOtpSecuritySettings().withdrawOtpEnabled) {
      const otpCheck = verifyWithdrawOtpChallenge({
        challengeToken: typeof otpChallengeToken === 'string' ? otpChallengeToken : '',
        otpCode,
        userId: ctx.user.id,
        methodId: method.id,
        amount: validation.normalizedAmount,
        destinationAddress: validation.normalizedAddress,
      });
      if (!otpCheck.ok) {
        res.status(otpCheck.status).json({ error: otpCheck.error });
        return;
      }
    }

    ctx.account.live.balance =
      Math.round((ctx.account.live.balance - validation.normalizedAmount) * 100) / 100;

    const networkDisplay = method.kind === 'CUSTOM' ? method.label : method.kind;
    const withdrawalReq = createWithdrawalRequest({
      userId: ctx.user.id,
      userName: ctx.user.fullName,
      userEmail: ctx.user.email,
      methodId: method.id,
      network: networkDisplay,
      destinationAddress: validation.normalizedAddress,
      amount: validation.normalizedAmount,
    });

    const tx: WalletTransaction = {
      id: `tx-${crypto.randomUUID()}`,
      type: 'WITHDRAWAL',
      amount: -validation.normalizedAmount,
      balanceAfter: ctx.account.live.balance,
      methodOrAsset: method.label,
      status: 'PENDING',
      timestamp: withdrawalReq.createdAt,
      note: `Pending payout to ${validation.normalizedAddress}`,
      network: withdrawalReq.network,
      requestId: withdrawalReq.id,
    };
    ctx.account.live.transactions = [tx, ...ctx.account.live.transactions].slice(0, 200);
    touchUserLedger(ctx.account);
    ctx.persist();

    const emailNotification = await sendPendingWithdrawEmail({
      email: ctx.user.email,
      fullName: ctx.user.fullName,
      amount: validation.normalizedAmount,
      methodLabel: method.label,
      destinationAddress: validation.normalizedAddress,
      liveBalance: ctx.account.live.balance,
    });

    res.status(201).json({
      request: withdrawalReq,
      transaction: tx,
      state: toAccountState(ctx.account, ctx.label),
      emailNotification,
    });
  });

  // Protected Admin Panel API routes
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  const extractAdminBearer = (req: express.Request): string | undefined => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) return token;
    }
    return undefined;
  };

  const resolveAdminAuth = (
    req: express.Request,
    options: { touch?: boolean } = { touch: true }
  ): boolean => {
    const bearer = extractAdminBearer(req);
    if (bearer && verifyAdminToken(bearer, options)) {
      return true;
    }
    const cookies = parseCookies(req.headers.cookie);
    if (!cookies.ot_admin) return false;
    if (!checkRequestSameOriginMutation(req)) return false;
    return verifyAdminToken(cookies.ot_admin, options);
  };

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    if (!resolveAdminOwnerSession(req)) {
      clearAdminSessionCookie(req, res);
      res.status(403).json({
        error: 'Admin panel access is restricted to shifatfx86@gmail.com.',
        code: 'OWNER_ADMIN_REQUIRED',
      });
      return;
    }
    if (!resolveAdminAuth(req, { touch: true })) {
      clearAdminSessionCookie(req, res);
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    next();
  };

  app.get('/api/admin/status', (req, res) => {
    if (!resolveAdminOwnerSession(req)) {
      clearAdminSessionCookie(req, res);
      res.status(403).json({
        error: 'Admin panel access is restricted to shifatfx86@gmail.com.',
        code: 'OWNER_ADMIN_REQUIRED',
      });
      return;
    }
    const status = getAdminPasscodeStatus();
    const existingBearer = extractAdminBearer(req);
    const hasTabUnlockHeader =
      String(req.headers['x-admin-tab-unlocked'] ?? '').trim() === '1' ||
      Boolean(existingBearer);
    const authenticated =
      status.configured && hasTabUnlockHeader && resolveAdminAuth(req, { touch: true });
    let adminToken: string | undefined;
    if (authenticated) {
      const cookies = parseCookies(req.headers.cookie);
      const validBearer =
        existingBearer && verifyAdminToken(existingBearer, { touch: false })
          ? existingBearer
          : undefined;
      const validCookie =
        cookies.ot_admin && verifyAdminToken(cookies.ot_admin, { touch: false })
          ? cookies.ot_admin
          : undefined;
      adminToken = validBearer ?? validCookie ?? createAdminToken();
      setAdminSessionCookie(req, res, adminToken);
    }
    res.json({
      configured: status.configured,
      source: status.source,
      authenticated,
      idleTimeoutMs: ADMIN_SESSION_IDLE_TTL_MS,
      adminToken,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    if (!checkRequestSameOriginMutation(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    if (!resolveAdminOwnerSession(req)) {
      clearAdminSessionCookie(req, res);
      res.status(403).json({
        error: 'Admin panel access is restricted to shifatfx86@gmail.com.',
        code: 'OWNER_ADMIN_REQUIRED',
      });
      return;
    }
    const status = getAdminPasscodeStatus();
    if (status.configured) {
      res.status(409).json({
        error: 'Admin passcode is already configured. Please sign in with your passcode.',
      });
      return;
    }
    const { passcode, confirmPasscode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.trim().length < 8) {
      res.status(400).json({ error: 'Admin passcode must be at least 8 characters.' });
      return;
    }
    if (passcode !== confirmPasscode) {
      res.status(400).json({ error: 'Passcodes do not match.' });
      return;
    }
    const claimed = claimInitialAdminPasscode(passcode);
    if (!claimed) {
      res.status(409).json({ error: 'Admin passcode is already claimed.' });
      return;
    }
    const adminToken = createAdminToken();
    setAdminSessionCookie(req, res, adminToken);
    res.status(201).json({
      adminToken,
      idleTimeoutMs: ADMIN_SESSION_IDLE_TTL_MS,
    });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!checkRequestSameOriginMutation(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    if (!resolveAdminOwnerSession(req)) {
      clearAdminSessionCookie(req, res);
      res.status(403).json({
        error: 'Admin panel access is restricted to shifatfx86@gmail.com.',
        code: 'OWNER_ADMIN_REQUIRED',
      });
      return;
    }
    const status = getAdminPasscodeStatus();
    if (!status.configured) {
      res.status(400).json({ error: 'Admin passcode is not configured yet.' });
      return;
    }
    const clientKey = extractAdminClientKey({ ip: req.ip, headers: req.headers });
    const rateCheck = checkAdminLoginRateLimit(clientKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({ error: rateCheck.error });
      return;
    }
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.length === 0) {
      res.status(400).json({ error: 'Enter the admin passcode.' });
      return;
    }
    if (!verifyAdminPasscode(passcode)) {
      const failure = recordAdminLoginFailure(clientKey);
      if (failure.locked) {
        if (failure.retryAfterSeconds) {
          res.setHeader('Retry-After', String(failure.retryAfterSeconds));
        }
        res.status(429).json({
          error: 'Too many incorrect passcode attempts. Admin login locked for 15 minutes.',
        });
        return;
      }
      res.status(401).json({
        error: `Invalid admin passcode. ${failure.attemptsRemaining} attempt(s) remaining before temporary lock.`,
      });
      return;
    }
    clearAdminLoginFailures(clientKey);
    const adminToken = createAdminToken();
    setAdminSessionCookie(req, res, adminToken);
    res.json({
      adminToken,
      idleTimeoutMs: ADMIN_SESSION_IDLE_TTL_MS,
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    if (!checkRequestSameOriginMutation(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const bearer = extractAdminBearer(req);
    const cookies = parseCookies(req.headers.cookie);
    if (bearer) revokeAdminToken(bearer);
    if (cookies.ot_admin) revokeAdminToken(cookies.ot_admin);
    clearAdminSessionCookie(req, res);
    res.json({ ok: true, locked: true });
  });

  // Affiliate Partner Routes
  app.get('/api/affiliate/program', async (_req, res) => {
    await hydratePlatformFromCloud();
    res.json(getPublicAffiliateProgramOverview());
  });

  app.post('/api/affiliate/track-click', (req, res) => {
    const partnerCode = typeof req.body?.partnerCode === 'string' ? req.body.partnerCode : '';
    const campaignSlug = typeof req.body?.campaignSlug === 'string' ? req.body.campaignSlug : undefined;
    const tracked = trackReferralClick(partnerCode, campaignSlug);
    if (tracked.ok && tracked.partnerCode) {
      const isHttps = checkRequestIsHttps(req);
      const maxAgeSeconds = 30 * 24 * 60 * 60;
      res.append(
        'Set-Cookie',
        buildCookieHeader({
          name: 'ot_ref',
          value: tracked.partnerCode,
          isHttps,
          maxAgeSeconds,
        })
      );
      if (campaignSlug && campaignSlug.trim()) {
        res.append(
          'Set-Cookie',
          buildCookieHeader({
            name: 'ot_cmp',
            value: campaignSlug.trim().slice(0, 32),
            isHttps,
            maxAgeSeconds,
          })
        );
      }
    }
    res.json(tracked);
  });

  const requireAuth: express.RequestHandler = (req, res, next) => {
    const resolved = resolveSessionUser(req);
    if (!resolved.user) {
      res.status(401).json({ error: 'Please sign in to access your partner account.' });
      return;
    }
    (req as express.Request & { authUser: StoredUser }).authUser = resolved.user;
    next();
  };

  app.get('/api/affiliate/me', requireAuth, async (req, res) => {
    await hydratePlatformFromCloud();
    const user = (req as express.Request & { authUser: StoredUser }).authUser;
    res.json(getPartnerDashboardData(user.id));
  });

  app.post('/api/affiliate/join', requireAuth, (req, res) => {
    const user = (req as express.Request & { authUser: StoredUser }).authUser;
    const { desiredCode, parentPartnerCode, commissionModel } = req.body ?? {};
    const cookies = parseCookies(req.headers.cookie);
    const effectiveParent =
      typeof parentPartnerCode === 'string' && parentPartnerCode.trim()
        ? parentPartnerCode
        : cookies.ot_sub;
    const result = enrollOrGetPartnerForUser({
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      desiredCode: typeof desiredCode === 'string' ? desiredCode : undefined,
      parentPartnerCode: effectiveParent,
      commissionModel,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(result.created ? 201 : 200).json({
      created: result.created,
      dashboard: getPartnerDashboardData(user.id),
    });
  });

  app.post('/api/affiliate/campaigns', requireAuth, (req, res) => {
    const user = (req as express.Request & { authUser: StoredUser }).authUser;
    const partner = findPartnerByUserId(user.id);
    if (!partner) {
      res.status(404).json({ error: 'Join the partner program first to create tracking links.' });
      return;
    }
    const { name, slug, target, promoCode } = req.body ?? {};
    const result = createCampaignLink(partner.id, {
      name: typeof name === 'string' ? name : '',
      slug: typeof slug === 'string' ? slug : undefined,
      target,
      promoCode: typeof promoCode === 'string' ? promoCode : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      campaign: result.campaign,
      dashboard: getPartnerDashboardData(user.id),
    });
  });

  app.post('/api/affiliate/payouts', requireAuth, (req, res) => {
    const user = (req as express.Request & { authUser: StoredUser }).authUser;
    const partner = findPartnerByUserId(user.id);
    if (!partner) {
      res.status(404).json({ error: 'Join the partner program first to withdraw commissions.' });
      return;
    }
    const { methodId, network, destinationAddress, amount } = req.body ?? {};
    const resolvedMethod = resolvePaymentMethod(
      typeof methodId === 'string' ? methodId : undefined,
      typeof network === 'string' ? network : undefined
    );
    if (!resolvedMethod || !resolvedMethod.enabled || !resolvedMethod.allowWithdraw) {
      res.status(400).json({ error: 'Selected payout channel is not currently enabled.' });
      return;
    }
    const parsedAmount = typeof amount === 'number' ? amount : Number(amount);
    const result = requestPartnerPayout({
      partnerId: partner.id,
      methodId: resolvedMethod.id,
      network: resolvedMethod.networkName || resolvedMethod.label,
      destinationAddress: typeof destinationAddress === 'string' ? destinationAddress : '',
      amount: parsedAmount,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      payout: result.payout,
      dashboard: getPartnerDashboardData(user.id),
    });
  });

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    await hydratePlatformFromCloud();
    const requests = getAllAdminRequests();
    const liveActiveTrades = getAllPlatformLiveActiveTrades();
    res.json({
      volumeStats: computePlatformStats(store),
      deposits: requests.deposits,
      withdrawals: requests.withdrawals,
      payouts: getAssetPayouts(),
      otcControls: getOtcControls(),
      otcExposures: getAdminOtcExposures(liveActiveTrades),
      otcFeedStatus: getOtcExternalFeedStatus(),
      paymentMethods: getPaymentMethods(),
      traders: getAdminRegisteredTraders(),
      notifications: getPublicNotifications(),
      bonusCodes: getBonusCodes(),
      affiliates: getAdminAffiliateOverview(),
      cloudSyncFlags: getCloudSyncFlags(),
      emailStatus: getEmailTransportStatus(),
      emailOutbox: getAdminEmailOutbox(),
      otpSettings: getOtpSecuritySettings(),
    });
  });

  app.get('/api/admin/bonus-codes', requireAdmin, (_req, res) => {
    res.json({ bonusCodes: getBonusCodes() });
  });

  app.post('/api/admin/bonus-codes', requireAdmin, (req, res) => {
    const result = upsertBonusCode(req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.updatedExisting ? 200 : 201).json({
      bonusCode: result.bonusCode,
      bonusCodes: result.bonusCodes,
      updatedExisting: result.updatedExisting,
    });
  });

  app.patch('/api/admin/bonus-codes/:id', requireAdmin, (req, res) => {
    const result = updateBonusCode(req.params.id, req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      bonusCode: result.bonusCode,
      bonusCodes: result.bonusCodes,
    });
  });

  app.delete('/api/admin/bonus-codes/:id', requireAdmin, (req, res) => {
    const result = deleteBonusCode(req.params.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      deletedId: req.params.id,
      bonusCodes: result.bonusCodes,
    });
  });

  app.get('/api/admin/notifications', requireAdmin, (_req, res) => {
    res.json({ notifications: getPublicNotifications() });
  });

  app.post('/api/admin/notifications', requireAdmin, (req, res) => {
    const result = addAdminNotification(req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({
      notification: result.notification,
      notifications: result.notifications,
    });
  });

  app.delete('/api/admin/notifications/:id', requireAdmin, (req, res) => {
    const result = deleteAdminNotification(req.params.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      deletedId: req.params.id,
      notifications: result.notifications,
    });
  });

  app.get('/api/admin/email-outbox', requireAdmin, (_req, res) => {
    res.json({
      emailStatus: getEmailTransportStatus(),
      emailOutbox: getAdminEmailOutbox(),
      otpSettings: getOtpSecuritySettings(),
    });
  });

  app.patch('/api/admin/otp-settings', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as {
      loginOtpEnabled?: unknown;
      withdrawOtpEnabled?: unknown;
    };
    if (
      body.loginOtpEnabled !== undefined &&
      typeof body.loginOtpEnabled !== 'boolean'
    ) {
      res.status(400).json({ error: 'loginOtpEnabled must be a boolean.' });
      return;
    }
    if (
      body.withdrawOtpEnabled !== undefined &&
      typeof body.withdrawOtpEnabled !== 'boolean'
    ) {
      res.status(400).json({ error: 'withdrawOtpEnabled must be a boolean.' });
      return;
    }
    const otpSettings = updateOtpSecuritySettings({
      loginOtpEnabled:
        typeof body.loginOtpEnabled === 'boolean' ? body.loginOtpEnabled : undefined,
      withdrawOtpEnabled:
        typeof body.withdrawOtpEnabled === 'boolean' ? body.withdrawOtpEnabled : undefined,
    });
    res.json({ otpSettings });
  });

  app.get('/api/admin/affiliates', requireAdmin, (_req, res) => {
    res.json(getAdminAffiliateOverview());
  });

  app.patch('/api/admin/affiliates/settings', requireAdmin, (req, res) => {
    const settings = updateAffiliateProgramSettings(req.body ?? {});
    res.json({
      settings,
      affiliates: getAdminAffiliateOverview(),
    });
  });

  app.post('/api/admin/affiliates/promote', requireAdmin, (req, res) => {
    const { userId, partnerCode, level, commissionModel } = req.body ?? {};
    const targetUser = typeof userId === 'string' ? findUserById(userId) : undefined;
    if (!targetUser) {
      res.status(404).json({ error: 'Registered trader account was not found.' });
      return;
    }
    const result = adminPromoteUserToPartner({
      userId: targetUser.id,
      fullName: targetUser.fullName,
      email: targetUser.email,
      partnerCode: typeof partnerCode === 'string' ? partnerCode : undefined,
      level: typeof level === 'number' ? level : undefined,
      commissionModel,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(result.created ? 201 : 200).json({
      partner: result.partner,
      affiliates: getAdminAffiliateOverview(),
    });
  });

  app.patch('/api/admin/affiliates/:id', requireAdmin, (req, res) => {
    const result = adminUpdatePartner(req.params.id, req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      partner: result.partner,
      affiliates: getAdminAffiliateOverview(),
    });
  });

  app.post('/api/admin/affiliates/payouts/:id/approve', requireAdmin, (req, res) => {
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    const result = reviewAffiliatePayoutRequest(req.params.id, 'APPROVED', note);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      payout: result.payout,
      affiliates: getAdminAffiliateOverview(),
    });
  });

  app.post('/api/admin/affiliates/payouts/:id/reject', requireAdmin, (req, res) => {
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    const result = reviewAffiliatePayoutRequest(req.params.id, 'REJECTED', note);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      payout: result.payout,
      affiliates: getAdminAffiliateOverview(),
    });
  });

  app.get('/api/admin/cloud-sync/export', requireAdmin, (_req, res) => {
    const affiliateExport = getAffiliateCloudExport();
    res.json({
      paymentMethods: getPaymentMethods(),
      payouts: getAssetPayouts(),
      otcControls: getOtcControls(),
      traders: getAdminCloudExportTraders(),
      walletRequests: getAdminCloudExportWalletRequests(),
      notifications: getPublicNotifications(),
      bonusCodes: getBonusCodes(),
      affiliateProgramSettings: affiliateExport.programSettings,
      affiliatePartners: affiliateExport.partners,
      affiliatePayouts: affiliateExport.payouts,
      affiliateAttributions: affiliateExport.attributions,
      ...getCloudSyncFlags(),
    });
  });

  app.post('/api/admin/cloud-sync/import', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as {
      paymentMethods?: unknown;
      payouts?: unknown;
      otcControls?: unknown;
      traders?: unknown;
      userAccounts?: unknown;
      walletRequests?: unknown;
      notifications?: unknown;
      bonusCodes?: unknown;
      affiliateProgramSettings?: unknown;
      affiliatePartners?: unknown;
      affiliatePayouts?: unknown;
      affiliateAttributions?: unknown;
      forceCloudOverwrite?: unknown;
      markSynced?: unknown;
    };
    const forceCloudOverwrite = body.forceCloudOverwrite === true;
    let methodsApplied = false;
    let settingsApplied = false;
    let tradersRestored = { added: 0, updated: 0 };
    let walletRequestsRestored = { added: 0, updated: 0, hydratedTransactions: 0 };

    if (Array.isArray(body.paymentMethods) && body.paymentMethods.length > 0) {
      methodsApplied = applyCloudPaymentMethods(
        body.paymentMethods as Array<import('../shared/trading.ts').PaymentMethodConfig & { sortOrder?: number }>,
        { forceCloudOverwrite }
      );
    }
    if (body.payouts || body.otcControls) {
      settingsApplied = applyCloudPlatformSettings(
        { payouts: body.payouts, otcControls: body.otcControls },
        { forceCloudOverwrite }
      );
    }
    if (Array.isArray(body.traders) && body.traders.length > 0) {
      tradersRestored = restoreOrMergeCloudTraders(body.traders as CloudTraderImportItem[]);
    }
    if (Array.isArray(body.userAccounts) && body.userAccounts.length > 0) {
      for (const ua of body.userAccounts as CloudRestoredUserAccount[]) {
        if (!ua || typeof ua.email !== 'string') continue;
        const matched = findUserByEmail(ua.email);
        if (matched) {
          mergeCloudUserAccountIntoLocal(matched, ua);
        }
      }
    }
    if (Array.isArray(body.walletRequests) && body.walletRequests.length > 0) {
      walletRequestsRestored = restoreOrMergeCloudWalletRequests(
        body.walletRequests as CloudRestoredWalletRequest[],
        store,
        () => saveState(store)
      );
    }
    reconcileMissingApprovedDepositBalances(store, () => saveState(store));
    if (Array.isArray(body.notifications) && body.notifications.length > 0) {
      mergeCloudNotifications(
        body.notifications as import('../shared/trading.ts').AdminBroadcastNotification[]
      );
    }
    if (Array.isArray(body.bonusCodes) && body.bonusCodes.length > 0) {
      mergeCloudBonusCodes(
        body.bonusCodes as import('../shared/trading.ts').BonusPromoCode[]
      );
    }
    if (
      body.affiliateProgramSettings ||
      Array.isArray(body.affiliatePartners) ||
      Array.isArray(body.affiliatePayouts) ||
      Array.isArray(body.affiliateAttributions)
    ) {
      restoreOrMergeCloudAffiliates({
        programSettings: body.affiliateProgramSettings as AffiliateProgramSettings | undefined,
        partners: Array.isArray(body.affiliatePartners)
          ? (body.affiliatePartners as AffiliatePartner[])
          : undefined,
        payouts: Array.isArray(body.affiliatePayouts)
          ? (body.affiliatePayouts as AffiliatePayoutRequest[])
          : undefined,
        attributions: Array.isArray(body.affiliateAttributions)
          ? (body.affiliateAttributions as AffiliateReferralAttribution[])
          : undefined,
        forceReplace: forceCloudOverwrite,
      });
    }
    if (body.markSynced === true) {
      markCloudSynced({ payment: true, settings: true });
    }

    const adminReqs = getAllAdminRequests();
    const affiliateExport = getAffiliateCloudExport();
    res.json({
      methodsApplied,
      settingsApplied,
      tradersRestored,
      walletRequestsRestored,
      paymentMethods: getPaymentMethods(),
      payouts: getAssetPayouts(),
      otcControls: getOtcControls(),
      traders: getAdminRegisteredTraders(),
      deposits: adminReqs.deposits,
      withdrawals: adminReqs.withdrawals,
      notifications: getPublicNotifications(),
      bonusCodes: getBonusCodes(),
      affiliates: getAdminAffiliateOverview(),
      exportTraders: getAdminCloudExportTraders(),
      exportWalletRequests: getAdminCloudExportWalletRequests(),
      exportAffiliateProgramSettings: affiliateExport.programSettings,
      exportAffiliatePartners: affiliateExport.partners,
      exportAffiliatePayouts: affiliateExport.payouts,
      exportAffiliateAttributions: affiliateExport.attributions,
      volumeStats: computePlatformStats(store),
      ...getCloudSyncFlags(),
    });
  });

  app.post('/api/admin/cloud-sync/mark-synced', requireAdmin, (req, res) => {
    const { payment, settings } = (req.body ?? {}) as {
      payment?: boolean;
      settings?: boolean;
    };
    markCloudSynced({ payment: Boolean(payment), settings: Boolean(settings) });
    res.json(getCloudSyncFlags());
  });

  app.get('/api/admin/otc-feed-status', requireAdmin, (_req, res) => {
    res.json({
      otcFeedStatus: getOtcExternalFeedStatus(),
      serverTime: Date.now(),
    });
  });

  app.get('/api/admin/otc-controls', requireAdmin, (_req, res) => {
    res.json({
      otcControls: getOtcControls(),
      otcExposures: getAdminOtcExposures(getAllPlatformLiveActiveTrades()),
      otcFeedStatus: getOtcExternalFeedStatus(),
    });
  });

  app.patch('/api/admin/otc-controls/:symbol', requireAdmin, (req, res) => {
    const result = updateOtcControl(req.params.symbol, req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (req.body?.candleSizeMode !== undefined) {
      regenerateOtcCandleBooks([result.control.symbol]);
    }
    res.json({
      control: result.control,
      otcControls: result.otcControls,
      otcExposures: getAdminOtcExposures(getAllPlatformLiveActiveTrades()),
    });
  });

  app.patch('/api/admin/otc-controls-all', requireAdmin, (req, res) => {
    const result = updateAllOtcControls(req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (req.body?.candleSizeMode !== undefined) {
      regenerateOtcCandleBooks();
    }
    res.json({
      otcControls: result.otcControls,
      otcExposures: getAdminOtcExposures(getAllPlatformLiveActiveTrades()),
    });
  });

  app.get('/api/admin/traders', requireAdmin, (_req, res) => {
    res.json({ traders: getAdminRegisteredTraders() });
  });

  app.post('/api/admin/traders/:id/kyc', requireAdmin, (req, res) => {
    const decision = req.body?.decision;
    if (decision !== 'VERIFIED' && decision !== 'UNVERIFIED') {
      res.status(400).json({ error: 'Decision must be VERIFIED or UNVERIFIED.' });
      return;
    }
    const result = reviewTraderKyc(req.params.id, decision);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      trader: result.trader,
      traders: result.traders,
    });
  });

  app.get('/api/admin/traders/:id/kyc-file/:slot', requireAdmin, (req, res) => {
    const targetUser = findUserById(req.params.id);
    if (!targetUser) {
      res.status(404).json({ error: 'Trader not found.' });
      return;
    }
    const slot = req.params.slot;
    if (slot !== 'front' && slot !== 'back' && slot !== 'document') {
      res.status(400).json({ error: 'Invalid document slot.' });
      return;
    }
    const file = readKycFileForUser(targetUser, slot);
    if (!file) {
      res.status(404).json({ error: 'KYC document not found.' });
      return;
    }
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.buffer);
  });

  app.post('/api/admin/deposits/:id/approve', requireAdmin, async (req, res) => {
    const result = reviewDepositRequest({
      requestId: req.params.id,
      decision: 'APPROVED',
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      guestAccount: store,
      persistGuest: () => saveState(store),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const targetUser =
      result.request.userId !== 'guest'
        ? findUserById(result.request.userId) ?? findUserByEmail(result.request.userEmail)
        : undefined;
    const liveBalance = targetUser ? targetUser.account.live.balance : store.live.balance;
    const methodLabel =
      resolvePaymentMethod(result.request.methodId, result.request.network)?.label ??
      result.request.network;
    const totalDepositedAmount =
      Math.round((result.request.amount + (result.request.bonusAmount ?? 0)) * 100) / 100;
    if (result.request.userId !== 'guest') {
      recordReferredTraderDeposit({
        traderUserId: targetUser?.id ?? result.request.userId,
        amount: result.request.amount,
      });
    }
    const emailNotification = await sendDepositCompleteEmail({
      email: result.request.userEmail,
      fullName: result.request.userName,
      amount: totalDepositedAmount,
      methodLabel,
      txHash: result.request.txHash,
      liveBalance,
    });
    const exportTrader = targetUser
      ? getAdminCloudExportTraderById(targetUser.id)
      : null;
    const exportWalletRequest = toWalletRequestBackupInputs({
      deposits: [result.request],
      withdrawals: [],
    })[0];
    res.json({
      request: result.request,
      volumeStats: computePlatformStats(store),
      deposits: getAllAdminRequests().deposits,
      traders: getAdminRegisteredTraders(),
      affiliates: getAdminAffiliateOverview(),
      exportTrader,
      exportWalletRequest,
      emailNotification,
      emailOutbox: getAdminEmailOutbox(),
    });
  });

  app.post('/api/admin/deposits/:id/reject', requireAdmin, (req, res) => {
    const result = reviewDepositRequest({
      requestId: req.params.id,
      decision: 'REJECTED',
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      guestAccount: store,
      persistGuest: () => saveState(store),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const targetRejectDepUser =
      result.request.userId !== 'guest'
        ? findUserById(result.request.userId) ?? findUserByEmail(result.request.userEmail)
        : undefined;
    const exportTrader = targetRejectDepUser
      ? getAdminCloudExportTraderById(targetRejectDepUser.id)
      : null;
    const exportWalletRequest = toWalletRequestBackupInputs({
      deposits: [result.request],
      withdrawals: [],
    })[0];
    res.json({
      request: result.request,
      volumeStats: computePlatformStats(store),
      deposits: getAllAdminRequests().deposits,
      exportTrader,
      exportWalletRequest,
    });
  });

  app.post('/api/admin/withdrawals/:id/approve', requireAdmin, async (req, res) => {
    const result = reviewWithdrawalRequest({
      requestId: req.params.id,
      decision: 'APPROVED',
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      guestAccount: store,
      persistGuest: () => saveState(store),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const methodLabel =
      resolvePaymentMethod(result.request.methodId, result.request.network)?.label ??
      result.request.network;
    const emailNotification = await sendCompleteWithdrawEmail({
      email: result.request.userEmail,
      fullName: result.request.userName,
      amount: result.request.amount,
      methodLabel,
      destinationAddress: result.request.destinationAddress,
    });
    const targetApproveWdUser =
      result.request.userId !== 'guest'
        ? findUserById(result.request.userId) ?? findUserByEmail(result.request.userEmail)
        : undefined;
    const exportTrader = targetApproveWdUser
      ? getAdminCloudExportTraderById(targetApproveWdUser.id)
      : null;
    const exportWalletRequest = toWalletRequestBackupInputs({
      deposits: [],
      withdrawals: [result.request],
    })[0];
    res.json({
      request: result.request,
      volumeStats: computePlatformStats(store),
      withdrawals: getAllAdminRequests().withdrawals,
      traders: getAdminRegisteredTraders(),
      exportTrader,
      exportWalletRequest,
      emailNotification,
      emailOutbox: getAdminEmailOutbox(),
    });
  });

  app.post('/api/admin/withdrawals/:id/reject', requireAdmin, (req, res) => {
    const result = reviewWithdrawalRequest({
      requestId: req.params.id,
      decision: 'REJECTED',
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      guestAccount: store,
      persistGuest: () => saveState(store),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const targetRejectWdUser =
      result.request.userId !== 'guest'
        ? findUserById(result.request.userId) ?? findUserByEmail(result.request.userEmail)
        : undefined;
    const exportTrader = targetRejectWdUser
      ? getAdminCloudExportTraderById(targetRejectWdUser.id)
      : null;
    const exportWalletRequest = toWalletRequestBackupInputs({
      deposits: [],
      withdrawals: [result.request],
    })[0];
    res.json({
      request: result.request,
      volumeStats: computePlatformStats(store),
      withdrawals: getAllAdminRequests().withdrawals,
      traders: getAdminRegisteredTraders(),
      exportTrader,
      exportWalletRequest,
    });
  });

  app.patch('/api/admin/payouts', requireAdmin, (req, res) => {
    const result = updateAssetPayouts(req.body?.payouts ?? req.body ?? {});
    if (!result.valid) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ payouts: result.payouts });
  });

  app.post('/api/admin/payment-methods', requireAdmin, (req, res) => {
    const result = addPaymentMethod(req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({
      method: result.method,
      paymentMethods: result.paymentMethods,
    });
  });

  app.patch('/api/admin/payment-methods/:id', requireAdmin, (req, res) => {
    const result = updatePaymentMethod(req.params.id, req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      method: result.method,
      paymentMethods: result.paymentMethods,
    });
  });

  app.delete('/api/admin/payment-methods/:id', requireAdmin, (req, res) => {
    const result = deletePaymentMethod(req.params.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      deletedId: req.params.id,
      paymentMethods: result.paymentMethods,
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (req.path.startsWith('/api')) {
        const status =
          err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
            ? err.status
            : 500;
        const message =
          status === 413
            ? 'Request payload too large.'
            : status === 400
              ? 'Invalid request payload.'
              : 'Internal server error.';
        res.status(status).json({ error: message });
        return;
      }
      next(err);
    }
  );

  return {
    app,
    stepMarketsOnly,
    settleTradesOnly,
    pollExternalOtc,
    pollRealForex,
    refreshFxAnchors,
  };
}
