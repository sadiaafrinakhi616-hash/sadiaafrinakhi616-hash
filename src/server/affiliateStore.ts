import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  AFFILIATE_TIERS,
  DEFAULT_AFFILIATE_PROGRAM_SETTINGS,
  calculateLiveTradeAffiliateCommission,
  calculatePartnerEarningsSummary,
  getAffiliateTierForFtds,
  getEffectivePartnerRates,
  getNextAffiliateTier,
  getTierForLevel,
  isValidPartnerCode,
  maskTraderDisplayName,
  maskTraderEmail,
  normalizeCampaignSlug,
  normalizePartnerCode,
  type AffiliateCampaignLink,
  type AffiliateCampaignTarget,
  type AffiliateCommissionModel,
  type AffiliateLedgerEvent,
  type AffiliatePartner,
  type AffiliatePartnerStatus,
  type AffiliatePayoutRequest,
  type AffiliateProgramSettings,
  type AffiliateReferralAttribution,
  type AffiliateSubPartnerSummary,
} from '../shared/affiliate.ts';
import {
  atomicWriteJsonFile,
  preserveCorruptFileIfPresent,
  readJsonWithBackup,
} from './diskStorage.ts';
import { resolveServerDataDir } from './dataDir.ts';
import { fetchCloudAffiliateProgramConfigRest } from './firestoreRestHydrate.ts';

export interface AffiliateStoreData {
  settings: AffiliateProgramSettings;
  hasLocalSettingsEdits?: boolean;
  partners: AffiliatePartner[];
  attributions: AffiliateReferralAttribution[];
  payouts: AffiliatePayoutRequest[];
  ledgerEvents: AffiliateLedgerEvent[];
}

export interface AffiliatePartnerSummaryItem extends AffiliatePartner {
  effectiveRates: ReturnType<typeof getEffectivePartnerRates>;
  earnings: ReturnType<typeof calculatePartnerEarningsSummary>;
  subAffiliatesCount: number;
}

function getDataDir(): string {
  return resolveServerDataDir();
}

function getAffiliateFile(): string {
  return path.resolve(getDataDir(), 'affiliate-data.json');
}

function defaultAffiliateData(): AffiliateStoreData {
  return {
    settings: { ...DEFAULT_AFFILIATE_PROGRAM_SETTINGS },
    hasLocalSettingsEdits: false,
    partners: [],
    attributions: [],
    payouts: [],
    ledgerEvents: [],
  };
}

let cachedData: AffiliateStoreData | null = null;
let cachedDir: string | null = null;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sanitizeAffiliateData(raw: Partial<AffiliateStoreData>): AffiliateStoreData {
  const def = defaultAffiliateData();
  const s = raw.settings ?? def.settings;
  const subRaw = Number(s.subAffiliatePercent);
  const minRaw = Number(s.minPayout);

  const settings: AffiliateProgramSettings = {
    enabled: typeof s.enabled === 'boolean' ? s.enabled : def.settings.enabled,
    defaultModel:
      s.defaultModel === 'REVSHARE' || s.defaultModel === 'TURNOVER' ? s.defaultModel : 'HYBRID',
    subAffiliatePercent:
      Number.isFinite(subRaw) && subRaw >= 0 && subRaw <= 50
        ? round2(subRaw)
        : def.settings.subAffiliatePercent,
    minPayout:
      Number.isFinite(minRaw) && minRaw >= 1 && minRaw <= 10000
        ? round2(minRaw)
        : def.settings.minPayout,
    weeklyPayoutDay:
      typeof s.weeklyPayoutDay === 'string' && s.weeklyPayoutDay.trim().length >= 2
        ? s.weeklyPayoutDay.trim().slice(0, 40)
        : def.settings.weeklyPayoutDay,
    autoApprovePartners:
      typeof s.autoApprovePartners === 'boolean'
        ? s.autoApprovePartners
        : def.settings.autoApprovePartners,
  };

  const partners: AffiliatePartner[] = Array.isArray(raw.partners)
    ? raw.partners
        .filter((p): p is AffiliatePartner => Boolean(p && typeof p.id === 'string' && p.userId))
        .map((p) => ({
          id: p.id,
          userId: p.userId,
          fullName: String(p.fullName || 'Partner').slice(0, 80),
          email: String(p.email || '').trim().toLowerCase(),
          partnerCode: normalizePartnerCode(p.partnerCode) || `QX_${p.id.slice(0, 6).toUpperCase()}`,
          status: p.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
          commissionModel:
            p.commissionModel === 'REVSHARE' || p.commissionModel === 'TURNOVER'
              ? p.commissionModel
              : 'HYBRID',
          level: Math.max(1, Math.min(7, Math.round(Number(p.level) || 1))),
          customRevSharePercent:
            typeof p.customRevSharePercent === 'number' && Number.isFinite(p.customRevSharePercent)
              ? round2(p.customRevSharePercent)
              : null,
          customTurnoverPercent:
            typeof p.customTurnoverPercent === 'number' && Number.isFinite(p.customTurnoverPercent)
              ? round2(p.customTurnoverPercent)
              : null,
          parentPartnerId: typeof p.parentPartnerId === 'string' ? p.parentPartnerId : null,
          parentPartnerCode: p.parentPartnerCode ? normalizePartnerCode(p.parentPartnerCode) : null,
          clicksCount: Math.max(0, Math.floor(Number(p.clicksCount) || 0)),
          registrationsCount: Math.max(0, Math.floor(Number(p.registrationsCount) || 0)),
          ftdCount: Math.max(0, Math.floor(Number(p.ftdCount) || 0)),
          totalDepositsAmount: Math.max(0, round2(Number(p.totalDepositsAmount) || 0)),
          totalTurnoverAmount: Math.max(0, round2(Number(p.totalTurnoverAmount) || 0)),
          revShareEarned: round2(Number(p.revShareEarned) || 0),
          turnoverEarned: Math.max(0, round2(Number(p.turnoverEarned) || 0)),
          subAffiliateEarned: Math.max(0, round2(Number(p.subAffiliateEarned) || 0)),
          manualAdjustment: round2(Number(p.manualAdjustment) || 0),
          totalWithdrawn: Math.max(0, round2(Number(p.totalWithdrawn) || 0)),
          pendingWithdrawal: Math.max(0, round2(Number(p.pendingWithdrawal) || 0)),
          campaigns: Array.isArray(p.campaigns) ? p.campaigns.slice(0, 50) : [],
          createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
          updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
        }))
    : [];

  const attributions: AffiliateReferralAttribution[] = Array.isArray(raw.attributions)
    ? raw.attributions.filter((a) => Boolean(a && a.traderUserId && a.partnerId))
    : [];

  const payouts: AffiliatePayoutRequest[] = Array.isArray(raw.payouts)
    ? raw.payouts.filter((p) => Boolean(p && p.id && p.partnerId))
    : [];

  const ledgerEvents: AffiliateLedgerEvent[] = Array.isArray(raw.ledgerEvents)
    ? raw.ledgerEvents.slice(0, 600)
    : [];

  return {
    settings,
    hasLocalSettingsEdits: Boolean(raw.hasLocalSettingsEdits),
    partners,
    attributions,
    payouts,
    ledgerEvents,
  };
}

export function getAffiliateData(): AffiliateStoreData {
  const activeDir = getDataDir();
  if (cachedData && cachedDir === activeDir) {
    return cachedData;
  }

  const file = getAffiliateFile();
  if (fs.existsSync(file) || fs.existsSync(`${file}.bak`)) {
    const parsed = readJsonWithBackup<Partial<AffiliateStoreData>>(file);
    if (parsed) {
      cachedData = sanitizeAffiliateData(parsed);
      cachedDir = activeDir;
      return cachedData;
    }
    preserveCorruptFileIfPresent(file);
  }

  cachedData = defaultAffiliateData();
  cachedDir = activeDir;
  saveAffiliateData(cachedData);
  return cachedData;
}

export function saveAffiliateData(data: AffiliateStoreData): void {
  const file = getAffiliateFile();
  atomicWriteJsonFile(file, data);
  cachedData = data;
  cachedDir = getDataDir();
}

function appendLedgerEvent(
  data: AffiliateStoreData,
  event: Omit<AffiliateLedgerEvent, 'id' | 'timestamp'> & { timestamp?: number }
): void {
  data.ledgerEvents.unshift({
    id: `affevt_${crypto.randomBytes(6).toString('hex')}`,
    partnerId: event.partnerId,
    kind: event.kind,
    description: event.description.slice(0, 180),
    amount: round2(event.amount),
    timestamp: event.timestamp ?? Date.now(),
  });
  if (data.ledgerEvents.length > 600) {
    data.ledgerEvents = data.ledgerEvents.slice(0, 600);
  }
}

export async function hydrateAffiliateProgramSettingsFromCloud(): Promise<{
  hydrated: boolean;
}> {
  const data = getAffiliateData();
  if (data.hasLocalSettingsEdits) {
    return { hydrated: false };
  }
  const cloudSettings = await fetchCloudAffiliateProgramConfigRest();
  if (!cloudSettings) {
    return { hydrated: false };
  }
  data.settings = { ...cloudSettings };
  saveAffiliateData(data);
  return { hydrated: true };
}

export function getPublicAffiliateProgramOverview() {
  const data = getAffiliateData();
  return {
    settings: { ...data.settings },
    tiers: AFFILIATE_TIERS,
  };
}

export function findPartnerByUserId(userId: string): AffiliatePartner | null {
  const data = getAffiliateData();
  return data.partners.find((p) => p.userId === userId) ?? null;
}

export function findPartnerByCode(partnerCode: string): AffiliatePartner | null {
  const norm = normalizePartnerCode(partnerCode);
  if (!norm) return null;
  const data = getAffiliateData();
  return data.partners.find((p) => p.partnerCode === norm) ?? null;
}

function generateUniquePartnerCode(data: AffiliateStoreData, seedName: string): string {
  const prefix =
    normalizePartnerCode(seedName.replace(/\s+/g, '')).slice(0, 4) || 'PART';
  for (let i = 0; i < 20; i++) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const candidate = normalizePartnerCode(`${prefix}${suffix}`);
    if (isValidPartnerCode(candidate) && !data.partners.some((p) => p.partnerCode === candidate)) {
      return candidate;
    }
  }
  return `PART${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export function enrollOrGetPartnerForUser(params: {
  userId: string;
  fullName: string;
  email: string;
  desiredCode?: string;
  parentPartnerCode?: string;
  commissionModel?: AffiliateCommissionModel;
}): { ok: true; partner: AffiliatePartner; created: boolean } | { ok: false; error: string } {
  const data = getAffiliateData();
  const existing = data.partners.find((p) => p.userId === params.userId);

  if (existing) {
    if (typeof params.desiredCode === 'string' && params.desiredCode.trim().length > 0) {
      const normalized = normalizePartnerCode(params.desiredCode);
      if (!isValidPartnerCode(normalized)) {
        return {
          ok: false,
          error: 'Partner code must be 3–24 characters using A-Z, 0-9, _ or -.',
        };
      }
      const collision = data.partners.find(
        (p) => p.id !== existing.id && p.partnerCode === normalized
      );
      if (collision) {
        return { ok: false, error: 'That partner referral code is already taken.' };
      }
      existing.partnerCode = normalized;
      existing.updatedAt = Date.now();
      for (const attr of data.attributions) {
        if (attr.partnerId === existing.id) {
          attr.partnerCode = normalized;
        }
      }
      saveAffiliateData(data);
    }
    return { ok: true, partner: existing, created: false };
  }

  if (!data.settings.enabled) {
    return { ok: false, error: 'Partner program enrollment is currently paused by admin.' };
  }

  let finalCode = '';
  if (typeof params.desiredCode === 'string' && params.desiredCode.trim().length > 0) {
    finalCode = normalizePartnerCode(params.desiredCode);
    if (!isValidPartnerCode(finalCode)) {
      return {
        ok: false,
        error: 'Partner code must be 3–24 characters using A-Z, 0-9, _ or -.',
      };
    }
    if (data.partners.some((p) => p.partnerCode === finalCode)) {
      return { ok: false, error: 'That partner referral code is already in use.' };
    }
  } else {
    finalCode = generateUniquePartnerCode(data, params.fullName);
  }

  let parentPartnerId: string | null = null;
  let parentPartnerCode: string | null = null;
  if (params.parentPartnerCode) {
    const parentNorm = normalizePartnerCode(params.parentPartnerCode);
    const parent = data.partners.find(
      (p) => p.partnerCode === parentNorm && p.userId !== params.userId && p.status === 'ACTIVE'
    );
    if (parent) {
      parentPartnerId = parent.id;
      parentPartnerCode = parent.partnerCode;
    }
  }

  const now = Date.now();
  const partnerId = `part_${crypto.randomBytes(6).toString('hex')}`;
  const defaultCampaign: AffiliateCampaignLink = {
    id: `cmp_${crypto.randomBytes(5).toString('hex')}`,
    partnerId,
    name: 'Main Partner Link',
    slug: 'main',
    target: 'REGISTER',
    clicks: 0,
    registrations: 0,
    ftds: 0,
    createdAt: now,
  };

  const status: AffiliatePartnerStatus = data.settings.autoApprovePartners ? 'ACTIVE' : 'SUSPENDED';
  const model: AffiliateCommissionModel =
    params.commissionModel === 'REVSHARE' ||
    params.commissionModel === 'TURNOVER' ||
    params.commissionModel === 'HYBRID'
      ? params.commissionModel
      : data.settings.defaultModel;

  const partner: AffiliatePartner = {
    id: partnerId,
    userId: params.userId,
    fullName: params.fullName.trim().slice(0, 80) || 'Partner',
    email: params.email.trim().toLowerCase(),
    partnerCode: finalCode,
    status,
    commissionModel: model,
    level: 1,
    customRevSharePercent: null,
    customTurnoverPercent: null,
    parentPartnerId,
    parentPartnerCode,
    clicksCount: 0,
    registrationsCount: 0,
    ftdCount: 0,
    totalDepositsAmount: 0,
    totalTurnoverAmount: 0,
    revShareEarned: 0,
    turnoverEarned: 0,
    subAffiliateEarned: 0,
    manualAdjustment: 0,
    totalWithdrawn: 0,
    pendingWithdrawal: 0,
    campaigns: [defaultCampaign],
    createdAt: now,
    updatedAt: now,
  };

  data.partners.unshift(partner);
  appendLedgerEvent(data, {
    partnerId: partner.id,
    kind: 'SIGNUP',
    description: `Partner account activated (${partner.partnerCode})`,
    amount: 0,
    timestamp: now,
  });
  saveAffiliateData(data);

  return { ok: true, partner, created: true };
}

export function createCampaignLink(
  partnerId: string,
  input: {
    name: string;
    slug?: string;
    target?: AffiliateCampaignTarget;
    promoCode?: string;
  }
): { ok: true; campaign: AffiliateCampaignLink } | { ok: false; error: string } {
  const data = getAffiliateData();
  const partner = data.partners.find((p) => p.id === partnerId);
  if (!partner) return { ok: false, error: 'Partner account not found.' };

  const cleanName = typeof input.name === 'string' ? input.name.trim().slice(0, 60) : '';
  if (cleanName.length < 2) {
    return { ok: false, error: 'Campaign name must be at least 2 characters.' };
  }

  if (partner.campaigns.length >= 50) {
    return { ok: false, error: 'Maximum of 50 tracking campaigns reached.' };
  }

  let slug = normalizeCampaignSlug(input.slug || cleanName);
  if (slug.length < 2) {
    slug = `cmp-${crypto.randomBytes(2).toString('hex')}`;
  }
  if (partner.campaigns.some((c) => c.slug === slug)) {
    slug = `${slug.slice(0, 24)}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const target: AffiliateCampaignTarget =
    input.target === 'DEMO' || input.target === 'HOME' ? input.target : 'REGISTER';
  const promoCode =
    typeof input.promoCode === 'string' && input.promoCode.trim().length > 0
      ? normalizePartnerCode(input.promoCode)
      : undefined;

  const campaign: AffiliateCampaignLink = {
    id: `cmp_${crypto.randomBytes(5).toString('hex')}`,
    partnerId: partner.id,
    name: cleanName,
    slug,
    target,
    promoCode,
    clicks: 0,
    registrations: 0,
    ftds: 0,
    createdAt: Date.now(),
  };

  partner.campaigns.unshift(campaign);
  partner.updatedAt = Date.now();
  saveAffiliateData(data);

  return { ok: true, campaign };
}

export function trackReferralClick(
  partnerCode: string,
  campaignSlug?: string
): { ok: boolean; partnerCode?: string } {
  const norm = normalizePartnerCode(partnerCode);
  if (!norm) return { ok: false };
  const data = getAffiliateData();
  const partner = data.partners.find((p) => p.partnerCode === norm && p.status === 'ACTIVE');
  if (!partner) return { ok: false };

  partner.clicksCount += 1;
  partner.updatedAt = Date.now();

  const cleanSlug = normalizeCampaignSlug(campaignSlug);
  if (cleanSlug) {
    const camp = partner.campaigns.find((c) => c.slug === cleanSlug);
    if (camp) {
      camp.clicks += 1;
    }
  } else if (partner.campaigns[0]) {
    partner.campaigns[0].clicks += 1;
  }

  saveAffiliateData(data);
  return { ok: true, partnerCode: partner.partnerCode };
}

export function attributeTraderSignup(params: {
  userId: string;
  fullName: string;
  email: string;
  partnerCode?: string;
  campaignSlug?: string;
}): AffiliateReferralAttribution | null {
  const norm = normalizePartnerCode(params.partnerCode);
  if (!norm) return null;

  const data = getAffiliateData();
  if (data.attributions.some((a) => a.traderUserId === params.userId)) {
    return null;
  }

  const partner = data.partners.find((p) => p.partnerCode === norm && p.status === 'ACTIVE');
  if (!partner || partner.userId === params.userId) {
    return null;
  }

  const cleanSlug = normalizeCampaignSlug(params.campaignSlug);
  const campaign = cleanSlug
    ? partner.campaigns.find((c) => c.slug === cleanSlug)
    : partner.campaigns[0];

  const now = Date.now();
  partner.registrationsCount += 1;
  partner.updatedAt = now;
  if (campaign) {
    campaign.registrations += 1;
  }

  const attr: AffiliateReferralAttribution = {
    traderUserId: params.userId,
    traderNameMasked: maskTraderDisplayName(params.fullName),
    traderEmailMasked: maskTraderEmail(params.email),
    partnerId: partner.id,
    partnerCode: partner.partnerCode,
    campaignId: campaign?.id,
    campaignSlug: campaign?.slug,
    registeredAt: now,
    ftdTriggered: false,
    totalDeposited: 0,
    liveTradesCount: 0,
    liveTurnover: 0,
    commissionGenerated: 0,
  };

  data.attributions.unshift(attr);
  appendLedgerEvent(data, {
    partnerId: partner.id,
    kind: 'SIGNUP',
    description: `New trader registration (${attr.traderEmailMasked})`,
    amount: 0,
    timestamp: now,
  });

  saveAffiliateData(data);
  return attr;
}

export function recordReferredTraderDeposit(params: {
  traderUserId: string;
  amount: number;
}): { attributed: boolean; ftdTriggered: boolean; partnerId?: string } {
  const cleanAmount = Math.max(0, round2(Number(params.amount) || 0));
  if (cleanAmount <= 0) {
    return { attributed: false, ftdTriggered: false };
  }

  const data = getAffiliateData();
  const attr = data.attributions.find((a) => a.traderUserId === params.traderUserId);
  if (!attr) {
    return { attributed: false, ftdTriggered: false };
  }

  const partner = data.partners.find((p) => p.id === attr.partnerId);
  if (!partner) {
    return { attributed: false, ftdTriggered: false };
  }

  const now = Date.now();
  const wasFtd = attr.ftdTriggered;
  attr.totalDeposited = round2(attr.totalDeposited + cleanAmount);
  partner.totalDepositsAmount = round2(partner.totalDepositsAmount + cleanAmount);
  partner.updatedAt = now;

  let triggeredNow = false;
  if (!wasFtd) {
    triggeredNow = true;
    attr.ftdTriggered = true;
    attr.ftdAt = now;
    partner.ftdCount += 1;

    if (attr.campaignId) {
      const camp = partner.campaigns.find((c) => c.id === attr.campaignId);
      if (camp) camp.ftds += 1;
    }

    const earnedTier = getAffiliateTierForFtds(partner.ftdCount);
    if (earnedTier.level > partner.level) {
      partner.level = earnedTier.level;
    }

    appendLedgerEvent(data, {
      partnerId: partner.id,
      kind: 'FTD',
      description: `First Time Deposit ($${cleanAmount.toFixed(2)}) by ${attr.traderEmailMasked}`,
      amount: cleanAmount,
      timestamp: now,
    });
  } else {
    appendLedgerEvent(data, {
      partnerId: partner.id,
      kind: 'DEPOSIT',
      description: `Repeat deposit ($${cleanAmount.toFixed(2)}) by ${attr.traderEmailMasked}`,
      amount: cleanAmount,
      timestamp: now,
    });
  }

  saveAffiliateData(data);
  return { attributed: true, ftdTriggered: triggeredNow, partnerId: partner.id };
}

export function recordLiveTradeAffiliateSettlement(params: {
  traderUserId: string;
  amount: number;
  outcome: 'WON' | 'LOST' | 'TIE';
  profitLoss: number;
  pair: string;
}): { credited: boolean; partnerDelta: number; subAffiliateDelta: number } {
  const data = getAffiliateData();
  if (!data.settings.enabled) {
    return { credited: false, partnerDelta: 0, subAffiliateDelta: 0 };
  }

  const attr = data.attributions.find((a) => a.traderUserId === params.traderUserId);
  if (!attr) {
    return { credited: false, partnerDelta: 0, subAffiliateDelta: 0 };
  }

  const partner = data.partners.find((p) => p.id === attr.partnerId);
  if (!partner || partner.status !== 'ACTIVE') {
    return { credited: false, partnerDelta: 0, subAffiliateDelta: 0 };
  }

  const rates = getEffectivePartnerRates(partner);
  const parentPartner = partner.parentPartnerId
    ? data.partners.find((p) => p.id === partner.parentPartnerId && p.status === 'ACTIVE') ?? null
    : null;

  const calc = calculateLiveTradeAffiliateCommission({
    amount: params.amount,
    outcome: params.outcome,
    profitLoss: params.profitLoss,
    commissionModel: partner.commissionModel,
    revSharePercent: rates.revSharePercent,
    turnoverPercent: rates.turnoverPercent,
    subAffiliatePercent: data.settings.subAffiliatePercent,
    hasParentPartner: Boolean(parentPartner),
  });

  const now = Date.now();
  const stake = Math.max(0, round2(Number(params.amount) || 0));

  attr.liveTradesCount += 1;
  attr.liveTurnover = round2(attr.liveTurnover + stake);
  attr.commissionGenerated = round2(attr.commissionGenerated + calc.totalPartnerDelta);

  partner.totalTurnoverAmount = round2(partner.totalTurnoverAmount + stake);
  partner.revShareEarned = round2(partner.revShareEarned + calc.revShareDelta);
  partner.turnoverEarned = round2(Math.max(0, partner.turnoverEarned + calc.turnoverDelta));
  partner.updatedAt = now;

  appendLedgerEvent(data, {
    partnerId: partner.id,
    kind: 'TRADE_COMMISSION',
    description: `${params.pair} LIVE ${params.outcome} ($${stake.toFixed(2)}) · ${attr.traderEmailMasked}`,
    amount: calc.totalPartnerDelta,
    timestamp: now,
  });

  if (parentPartner && calc.subAffiliateDelta > 0) {
    parentPartner.subAffiliateEarned = round2(
      parentPartner.subAffiliateEarned + calc.subAffiliateDelta
    );
    parentPartner.updatedAt = now;
    appendLedgerEvent(data, {
      partnerId: parentPartner.id,
      kind: 'SUB_AFFILIATE',
      description: `Sub-affiliate ${data.settings.subAffiliatePercent}% from ${partner.partnerCode}`,
      amount: calc.subAffiliateDelta,
      timestamp: now,
    });
  }

  saveAffiliateData(data);
  return {
    credited: true,
    partnerDelta: calc.totalPartnerDelta,
    subAffiliateDelta: calc.subAffiliateDelta,
  };
}

export function requestPartnerPayout(params: {
  partnerId: string;
  methodId: string;
  network: string;
  destinationAddress: string;
  amount: number;
}): { ok: true; payout: AffiliatePayoutRequest } | { ok: false; error: string } {
  const data = getAffiliateData();
  const partner = data.partners.find((p) => p.id === params.partnerId);
  if (!partner) {
    return { ok: false, error: 'Partner account not found.' };
  }
  if (partner.status !== 'ACTIVE') {
    return { ok: false, error: 'Partner account is currently suspended.' };
  }

  const amount = round2(Number(params.amount) || 0);
  if (!Number.isFinite(amount) || amount < data.settings.minPayout) {
    return {
      ok: false,
      error: `Minimum partner payout is $${data.settings.minPayout.toFixed(2)}.`,
    };
  }
  if (amount > 500000) {
    return { ok: false, error: 'Payout exceeds per-request limit ($500,000).' };
  }

  const dest = params.destinationAddress.trim().slice(0, 180);
  if (dest.length < 4) {
    return { ok: false, error: 'Please enter a valid payout destination address or wallet.' };
  }

  const earnings = calculatePartnerEarningsSummary(partner);
  if (amount > earnings.availableBalance) {
    return {
      ok: false,
      error: `Insufficient partner commission balance ($${earnings.availableBalance.toFixed(2)} available).`,
    };
  }

  const now = Date.now();
  const payout: AffiliatePayoutRequest = {
    id: `affpay_${crypto.randomBytes(6).toString('hex')}`,
    partnerId: partner.id,
    userId: partner.userId,
    partnerName: partner.fullName,
    partnerEmail: partner.email,
    partnerCode: partner.partnerCode,
    methodId: params.methodId.trim().slice(0, 40),
    network: params.network.trim().slice(0, 80),
    destinationAddress: dest,
    amount,
    status: 'PENDING',
    createdAt: now,
  };

  partner.pendingWithdrawal = round2(partner.pendingWithdrawal + amount);
  partner.updatedAt = now;
  data.payouts.unshift(payout);

  appendLedgerEvent(data, {
    partnerId: partner.id,
    kind: 'PAYOUT_REQUEST',
    description: `Payout requested via ${payout.network} ($${amount.toFixed(2)})`,
    amount: -amount,
    timestamp: now,
  });

  saveAffiliateData(data);
  return { ok: true, payout };
}

export function reviewAffiliatePayoutRequest(
  payoutId: string,
  decision: 'APPROVED' | 'REJECTED',
  reviewNote?: string
): { ok: true; payout: AffiliatePayoutRequest } | { ok: false; error: string } {
  const data = getAffiliateData();
  const payout = data.payouts.find((p) => p.id === payoutId);
  if (!payout) {
    return { ok: false, error: 'Partner payout request not found.' };
  }
  if (payout.status !== 'PENDING') {
    return { ok: false, error: `Payout request has already been ${payout.status.toLowerCase()}.` };
  }

  const partner = data.partners.find((p) => p.id === payout.partnerId);
  const now = Date.now();
  payout.status = decision;
  payout.reviewedAt = now;
  if (typeof reviewNote === 'string' && reviewNote.trim().length > 0) {
    payout.reviewNote = reviewNote.trim().slice(0, 200);
  }

  if (partner) {
    partner.pendingWithdrawal = round2(Math.max(0, partner.pendingWithdrawal - payout.amount));
    if (decision === 'APPROVED') {
      partner.totalWithdrawn = round2(partner.totalWithdrawn + payout.amount);
    }
    partner.updatedAt = now;

    appendLedgerEvent(data, {
      partnerId: partner.id,
      kind: decision === 'APPROVED' ? 'PAYOUT_APPROVED' : 'PAYOUT_REJECTED',
      description:
        decision === 'APPROVED'
          ? `Payout approved (${payout.network} · $${payout.amount.toFixed(2)})`
          : `Payout rejected & returned to balance ($${payout.amount.toFixed(2)})`,
      amount: decision === 'APPROVED' ? 0 : payout.amount,
      timestamp: now,
    });
  }

  saveAffiliateData(data);
  return { ok: true, payout };
}

export function getPartnerDashboardData(userId: string) {
  const data = getAffiliateData();
  const partner = data.partners.find((p) => p.userId === userId) ?? null;

  if (!partner) {
    return {
      isPartner: false,
      settings: { ...data.settings },
      tiers: AFFILIATE_TIERS,
      partner: null,
      rates: null,
      currentTier: AFFILIATE_TIERS[0],
      nextTier: AFFILIATE_TIERS[1] ?? null,
      earnings: null,
      referrals: [] as AffiliateReferralAttribution[],
      subAffiliates: [] as AffiliateSubPartnerSummary[],
      payouts: [] as AffiliatePayoutRequest[],
      recentEvents: [] as AffiliateLedgerEvent[],
    };
  }

  const rates = getEffectivePartnerRates(partner);
  const currentTier = getTierForLevel(partner.level);
  const nextTier = getNextAffiliateTier(partner.level);
  const earnings = calculatePartnerEarningsSummary(partner);
  const referrals = data.attributions
    .filter((a) => a.partnerId === partner.id)
    .sort((a, b) => b.registeredAt - a.registeredAt)
    .slice(0, 150);

  const subAffiliates: AffiliateSubPartnerSummary[] = data.partners
    .filter((child) => child.parentPartnerId === partner.id)
    .map((child) => {
      const childSummary = calculatePartnerEarningsSummary(child);
      const estParentShare = round2(
        childSummary.grossCommission * (data.settings.subAffiliatePercent / 100)
      );
      return {
        id: child.id,
        fullName: child.fullName,
        partnerCode: child.partnerCode,
        level: child.level,
        ftdCount: child.ftdCount,
        totalEarned: childSummary.grossCommission,
        parentCommissionEarned: estParentShare,
        createdAt: child.createdAt,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const payouts = data.payouts
    .filter((p) => p.partnerId === partner.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 100);

  const recentEvents = data.ledgerEvents
    .filter((ev) => ev.partnerId === partner.id)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 60);

  return {
    isPartner: true,
    settings: { ...data.settings },
    tiers: AFFILIATE_TIERS,
    partner,
    rates,
    currentTier,
    nextTier,
    earnings,
    referrals,
    subAffiliates,
    payouts,
    recentEvents,
  };
}

export function updateAffiliateProgramSettings(
  input: Partial<AffiliateProgramSettings>
): AffiliateProgramSettings {
  const data = getAffiliateData();
  const next = { ...data.settings };

  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (
    input.defaultModel === 'REVSHARE' ||
    input.defaultModel === 'TURNOVER' ||
    input.defaultModel === 'HYBRID'
  ) {
    next.defaultModel = input.defaultModel;
  }
  if (typeof input.subAffiliatePercent === 'number' && Number.isFinite(input.subAffiliatePercent)) {
    next.subAffiliatePercent = Math.max(0, Math.min(50, round2(input.subAffiliatePercent)));
  }
  if (typeof input.minPayout === 'number' && Number.isFinite(input.minPayout)) {
    next.minPayout = Math.max(1, Math.min(10000, round2(input.minPayout)));
  }
  if (typeof input.weeklyPayoutDay === 'string' && input.weeklyPayoutDay.trim().length >= 2) {
    next.weeklyPayoutDay = input.weeklyPayoutDay.trim().slice(0, 40);
  }
  if (typeof input.autoApprovePartners === 'boolean') {
    next.autoApprovePartners = input.autoApprovePartners;
  }

  data.settings = next;
  data.hasLocalSettingsEdits = true;
  saveAffiliateData(data);
  return { ...data.settings };
}

export function adminUpdatePartner(
  partnerId: string,
  input: {
    status?: AffiliatePartnerStatus;
    level?: number;
    commissionModel?: AffiliateCommissionModel;
    customRevSharePercent?: number | null;
    customTurnoverPercent?: number | null;
    manualAdjustmentDelta?: number;
    adjustmentNote?: string;
    partnerCode?: string;
  }
): { ok: true; partner: AffiliatePartner } | { ok: false; error: string } {
  const data = getAffiliateData();
  const partner = data.partners.find((p) => p.id === partnerId);
  if (!partner) return { ok: false, error: 'Affiliate partner not found.' };

  if (input.status === 'ACTIVE' || input.status === 'SUSPENDED') {
    partner.status = input.status;
  }
  if (typeof input.level === 'number' && Number.isFinite(input.level)) {
    partner.level = Math.max(1, Math.min(7, Math.round(input.level)));
  }
  if (
    input.commissionModel === 'REVSHARE' ||
    input.commissionModel === 'TURNOVER' ||
    input.commissionModel === 'HYBRID'
  ) {
    partner.commissionModel = input.commissionModel;
  }
  if (input.customRevSharePercent === null) {
    partner.customRevSharePercent = null;
  } else if (
    typeof input.customRevSharePercent === 'number' &&
    Number.isFinite(input.customRevSharePercent)
  ) {
    if (input.customRevSharePercent < 0 || input.customRevSharePercent > 95) {
      return { ok: false, error: 'Custom RevShare% must be between 0 and 95.' };
    }
    partner.customRevSharePercent = round2(input.customRevSharePercent);
  }

  if (input.customTurnoverPercent === null) {
    partner.customTurnoverPercent = null;
  } else if (
    typeof input.customTurnoverPercent === 'number' &&
    Number.isFinite(input.customTurnoverPercent)
  ) {
    if (input.customTurnoverPercent < 0 || input.customTurnoverPercent > 15) {
      return { ok: false, error: 'Custom Turnover% must be between 0 and 15.' };
    }
    partner.customTurnoverPercent = round2(input.customTurnoverPercent);
  }

  if (typeof input.partnerCode === 'string' && input.partnerCode.trim().length > 0) {
    const norm = normalizePartnerCode(input.partnerCode);
    if (!isValidPartnerCode(norm)) {
      return { ok: false, error: 'Partner code must be 3–24 characters (A-Z, 0-9, _ or -).' };
    }
    const collision = data.partners.find((p) => p.id !== partner.id && p.partnerCode === norm);
    if (collision) {
      return { ok: false, error: 'That partner code is already used by another partner.' };
    }
    partner.partnerCode = norm;
    for (const attr of data.attributions) {
      if (attr.partnerId === partner.id) {
        attr.partnerCode = norm;
      }
    }
  }

  if (
    typeof input.manualAdjustmentDelta === 'number' &&
    Number.isFinite(input.manualAdjustmentDelta) &&
    input.manualAdjustmentDelta !== 0
  ) {
    const delta = round2(input.manualAdjustmentDelta);
    if (Math.abs(delta) > 100000) {
      return { ok: false, error: 'Manual adjustment exceeds $100,000 limit.' };
    }
    partner.manualAdjustment = round2(partner.manualAdjustment + delta);
    const note =
      typeof input.adjustmentNote === 'string' && input.adjustmentNote.trim().length > 0
        ? input.adjustmentNote.trim().slice(0, 120)
        : 'Admin commission adjustment';
    appendLedgerEvent(data, {
      partnerId: partner.id,
      kind: 'MANUAL_ADJUSTMENT',
      description: `${note} (${delta >= 0 ? '+' : '-'}$${Math.abs(delta).toFixed(2)})`,
      amount: delta,
    });
  }

  partner.updatedAt = Date.now();
  saveAffiliateData(data);
  return { ok: true, partner };
}

export function adminPromoteUserToPartner(params: {
  userId: string;
  fullName: string;
  email: string;
  partnerCode?: string;
  level?: number;
  commissionModel?: AffiliateCommissionModel;
}): { ok: true; partner: AffiliatePartner; created: boolean } | { ok: false; error: string } {
  const enrolled = enrollOrGetPartnerForUser({
    userId: params.userId,
    fullName: params.fullName,
    email: params.email,
    desiredCode: params.partnerCode,
    commissionModel: params.commissionModel,
  });
  if (!enrolled.ok) return enrolled;

  const data = getAffiliateData();
  const partner = data.partners.find((p) => p.id === enrolled.partner.id);
  if (partner) {
    partner.status = 'ACTIVE';
    if (typeof params.level === 'number' && Number.isFinite(params.level)) {
      partner.level = Math.max(1, Math.min(7, Math.round(params.level)));
    }
    if (
      params.commissionModel === 'REVSHARE' ||
      params.commissionModel === 'TURNOVER' ||
      params.commissionModel === 'HYBRID'
    ) {
      partner.commissionModel = params.commissionModel;
    }
    partner.updatedAt = Date.now();
    saveAffiliateData(data);
    return { ok: true, partner, created: enrolled.created };
  }
  return enrolled;
}

export function getAdminAffiliateOverview() {
  const data = getAffiliateData();
  const subCountByParent = new Map<string, number>();
  for (const p of data.partners) {
    if (p.parentPartnerId) {
      subCountByParent.set(p.parentPartnerId, (subCountByParent.get(p.parentPartnerId) ?? 0) + 1);
    }
  }

  const partners: AffiliatePartnerSummaryItem[] = data.partners.map((p) => ({
    ...p,
    effectiveRates: getEffectivePartnerRates(p),
    earnings: calculatePartnerEarningsSummary(p),
    subAffiliatesCount: subCountByParent.get(p.id) ?? 0,
  }));

  const pendingPayouts = data.payouts.filter((p) => p.status === 'PENDING');
  const totalGrossCommissions = round2(
    partners.reduce((acc, p) => acc + p.earnings.grossCommission, 0)
  );
  const totalPendingPayoutAmount = round2(pendingPayouts.reduce((acc, p) => acc + p.amount, 0));
  const totalFtds = partners.reduce((acc, p) => acc + p.ftdCount, 0);
  const totalClicks = partners.reduce((acc, p) => acc + p.clicksCount, 0);
  const totalRegistrations = partners.reduce((acc, p) => acc + p.registrationsCount, 0);

  return {
    settings: { ...data.settings },
    tiers: AFFILIATE_TIERS,
    partners,
    payouts: data.payouts,
    attributions: data.attributions.slice(0, 300),
    summary: {
      totalPartners: partners.length,
      activePartners: partners.filter((p) => p.status === 'ACTIVE').length,
      totalClicks,
      totalRegistrations,
      totalFtds,
      totalGrossCommissions,
      pendingPayoutsCount: pendingPayouts.length,
      pendingPayoutsAmount: totalPendingPayoutAmount,
    },
  };
}

export function getAffiliateCloudExport() {
  const data = getAffiliateData();
  return {
    programSettings: { ...data.settings },
    partners: data.partners.map((p) => ({ ...p })),
    payouts: data.payouts.map((p) => ({ ...p })),
    attributions: data.attributions.map((a) => ({ ...a })),
  };
}

export function restoreOrMergeCloudAffiliates(params: {
  programSettings?: AffiliateProgramSettings | null;
  partners?: AffiliatePartner[];
  payouts?: AffiliatePayoutRequest[];
  attributions?: AffiliateReferralAttribution[];
  forceReplace?: boolean;
}): {
  restoredPartners: number;
  restoredPayouts: number;
  restoredAttributions: number;
} {
  const data = getAffiliateData();
  let restoredPartners = 0;
  let restoredPayouts = 0;
  let restoredAttributions = 0;

  if (params.programSettings && (params.forceReplace || !data.hasLocalSettingsEdits)) {
    data.settings = { ...params.programSettings };
  }

  if (Array.isArray(params.partners)) {
    const existingById = new Map(data.partners.map((p) => [p.id, p]));
    for (const incoming of params.partners) {
      const local = existingById.get(incoming.id);
      if (!local) {
        data.partners.push({
          ...incoming,
          campaigns: Array.isArray(incoming.campaigns) && incoming.campaigns.length > 0
            ? incoming.campaigns
            : [
                {
                  id: `cmp_${crypto.randomBytes(5).toString('hex')}`,
                  partnerId: incoming.id,
                  name: 'Main Partner Link',
                  slug: 'main',
                  target: 'REGISTER',
                  clicks: incoming.clicksCount,
                  registrations: incoming.registrationsCount,
                  ftds: incoming.ftdCount,
                  createdAt: incoming.createdAt,
                },
              ],
        });
        restoredPartners += 1;
      } else if (params.forceReplace) {
        const preservedCampaigns = local.campaigns;
        Object.assign(local, incoming, {
          campaigns:
            Array.isArray(incoming.campaigns) && incoming.campaigns.length > 0
              ? incoming.campaigns
              : preservedCampaigns,
        });
        restoredPartners += 1;
      }
    }
  }

  if (Array.isArray(params.payouts)) {
    const existingById = new Map(data.payouts.map((p) => [p.id, p]));
    for (const incoming of params.payouts) {
      const local = existingById.get(incoming.id);
      if (!local) {
        data.payouts.push({ ...incoming });
        restoredPayouts += 1;
      } else if (params.forceReplace || (local.status === 'PENDING' && incoming.status !== 'PENDING')) {
        Object.assign(local, incoming);
        restoredPayouts += 1;
      }
    }
    data.payouts.sort((a, b) => b.createdAt - a.createdAt);
  }

  if (Array.isArray(params.attributions)) {
    const existingByTrader = new Map(data.attributions.map((a) => [a.traderUserId, a]));
    for (const incoming of params.attributions) {
      const local = existingByTrader.get(incoming.traderUserId);
      if (!local) {
        data.attributions.push({ ...incoming });
        restoredAttributions += 1;
      } else if (params.forceReplace) {
        Object.assign(local, incoming);
        restoredAttributions += 1;
      }
    }
  }

  saveAffiliateData(data);
  return { restoredPartners, restoredPayouts, restoredAttributions };
}
