export type AffiliateCommissionModel = 'REVSHARE' | 'TURNOVER' | 'HYBRID';
export type AffiliatePartnerStatus = 'ACTIVE' | 'SUSPENDED';
export type AffiliateCampaignTarget = 'REGISTER' | 'DEMO' | 'HOME';
export type AffiliatePayoutStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AffiliateTierConfig {
  level: number;
  name: string;
  minFtds: number;
  revSharePercent: number;
  turnoverPercent: number;
}

export const AFFILIATE_TIERS: readonly AffiliateTierConfig[] = [
  { level: 1, name: 'Starter', minFtds: 0, revSharePercent: 50, turnoverPercent: 2.0 },
  { level: 2, name: 'Junior', minFtds: 5, revSharePercent: 55, turnoverPercent: 2.5 },
  { level: 3, name: 'Pro', minFtds: 15, revSharePercent: 60, turnoverPercent: 3.0 },
  { level: 4, name: 'Expert', minFtds: 35, revSharePercent: 65, turnoverPercent: 3.5 },
  { level: 5, name: 'Master', minFtds: 75, revSharePercent: 70, turnoverPercent: 4.0 },
  { level: 6, name: 'VIP', minFtds: 150, revSharePercent: 75, turnoverPercent: 4.5 },
  { level: 7, name: 'Elite', minFtds: 300, revSharePercent: 80, turnoverPercent: 5.0 },
];

export interface AffiliateProgramSettings {
  enabled: boolean;
  defaultModel: AffiliateCommissionModel;
  subAffiliatePercent: number;
  minPayout: number;
  weeklyPayoutDay: string;
  autoApprovePartners: boolean;
}

export const DEFAULT_AFFILIATE_PROGRAM_SETTINGS: AffiliateProgramSettings = {
  enabled: true,
  defaultModel: 'HYBRID',
  subAffiliatePercent: 5,
  minPayout: 10,
  weeklyPayoutDay: 'Every Tuesday',
  autoApprovePartners: true,
};

export interface AffiliateCampaignLink {
  id: string;
  partnerId: string;
  name: string;
  slug: string;
  target: AffiliateCampaignTarget;
  promoCode?: string;
  clicks: number;
  registrations: number;
  ftds: number;
  createdAt: number;
}

export interface AffiliatePartner {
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
  parentPartnerId?: string | null;
  parentPartnerCode?: string | null;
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
  campaigns: AffiliateCampaignLink[];
  createdAt: number;
  updatedAt: number;
}

export interface AffiliateReferralAttribution {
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
}

export interface AffiliatePayoutRequest {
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
  createdAt: number;
  reviewedAt?: number;
  reviewNote?: string;
}

export interface AffiliateSubPartnerSummary {
  id: string;
  fullName: string;
  partnerCode: string;
  level: number;
  ftdCount: number;
  totalEarned: number;
  parentCommissionEarned: number;
  createdAt: number;
}

export interface AffiliateLedgerEvent {
  id: string;
  partnerId: string;
  kind:
    | 'CLICK'
    | 'SIGNUP'
    | 'FTD'
    | 'DEPOSIT'
    | 'TRADE_COMMISSION'
    | 'SUB_AFFILIATE'
    | 'MANUAL_ADJUSTMENT'
    | 'PAYOUT_REQUEST'
    | 'PAYOUT_APPROVED'
    | 'PAYOUT_REJECTED';
  description: string;
  amount: number;
  timestamp: number;
}

export function normalizePartnerCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

export function isValidPartnerCode(code: string): boolean {
  return /^[A-Z0-9_-]{3,24}$/.test(code);
}

export function normalizeCampaignSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function getTierForLevel(level: number): AffiliateTierConfig {
  const clamped = Math.max(1, Math.min(AFFILIATE_TIERS.length, Math.round(level)));
  return AFFILIATE_TIERS[clamped - 1] ?? AFFILIATE_TIERS[0];
}

export function getAffiliateTierForFtds(ftdCount: number): AffiliateTierConfig {
  const clean = Math.max(0, Math.floor(Number(ftdCount) || 0));
  let matched = AFFILIATE_TIERS[0];
  for (const tier of AFFILIATE_TIERS) {
    if (clean >= tier.minFtds) {
      matched = tier;
    }
  }
  return matched;
}

export function getNextAffiliateTier(currentLevel: number): AffiliateTierConfig | null {
  const idx = Math.max(1, Math.min(AFFILIATE_TIERS.length, Math.round(currentLevel)));
  return AFFILIATE_TIERS[idx] ?? null;
}

export function getEffectivePartnerRates(partner: {
  level: number;
  commissionModel: AffiliateCommissionModel;
  customRevSharePercent?: number | null;
  customTurnoverPercent?: number | null;
}): {
  level: number;
  tierName: string;
  revSharePercent: number;
  turnoverPercent: number;
} {
  const tier = getTierForLevel(partner.level);
  const customRev =
    typeof partner.customRevSharePercent === 'number' &&
    Number.isFinite(partner.customRevSharePercent) &&
    partner.customRevSharePercent >= 0 &&
    partner.customRevSharePercent <= 95
      ? Math.round(partner.customRevSharePercent * 100) / 100
      : null;
  const customTurn =
    typeof partner.customTurnoverPercent === 'number' &&
    Number.isFinite(partner.customTurnoverPercent) &&
    partner.customTurnoverPercent >= 0 &&
    partner.customTurnoverPercent <= 15
      ? Math.round(partner.customTurnoverPercent * 100) / 100
      : null;

  const baseRev = customRev ?? tier.revSharePercent;
  const baseTurn = customTurn ?? tier.turnoverPercent;

  return {
    level: tier.level,
    tierName: tier.name,
    revSharePercent: partner.commissionModel === 'TURNOVER' ? 0 : baseRev,
    turnoverPercent: partner.commissionModel === 'REVSHARE' ? 0 : baseTurn,
  };
}

export function calculatePartnerEarningsSummary(partner: {
  revShareEarned: number;
  turnoverEarned: number;
  subAffiliateEarned: number;
  manualAdjustment: number;
  totalWithdrawn: number;
  pendingWithdrawal: number;
}): {
  grossCommission: number;
  availableBalance: number;
} {
  const rawNet =
    (Number(partner.revShareEarned) || 0) +
    (Number(partner.turnoverEarned) || 0) +
    (Number(partner.subAffiliateEarned) || 0) +
    (Number(partner.manualAdjustment) || 0);
  const grossCommission = Math.round(Math.max(0, rawNet) * 100) / 100;
  const deducted =
    Math.max(0, Number(partner.totalWithdrawn) || 0) +
    Math.max(0, Number(partner.pendingWithdrawal) || 0);
  const availableBalance = Math.round(Math.max(0, rawNet - deducted) * 100) / 100;
  return { grossCommission, availableBalance };
}

export function calculateLiveTradeAffiliateCommission(params: {
  amount: number;
  outcome: 'WON' | 'LOST' | 'TIE';
  profitLoss: number;
  commissionModel: AffiliateCommissionModel;
  revSharePercent: number;
  turnoverPercent: number;
  subAffiliatePercent: number;
  hasParentPartner: boolean;
}): {
  revShareDelta: number;
  turnoverDelta: number;
  totalPartnerDelta: number;
  subAffiliateDelta: number;
} {
  const stake = Math.max(0, Number(params.amount) || 0);
  if (stake <= 0) {
    return { revShareDelta: 0, turnoverDelta: 0, totalPartnerDelta: 0, subAffiliateDelta: 0 };
  }

  let turnoverDelta = 0;
  if (params.commissionModel === 'TURNOVER' || params.commissionModel === 'HYBRID') {
    turnoverDelta = Math.round(stake * (params.turnoverPercent / 100) * 100) / 100;
  }

  let revShareDelta = 0;
  if (params.commissionModel === 'REVSHARE' || params.commissionModel === 'HYBRID') {
    // Broker net: +stake when trader loses, -profitLoss when trader wins, 0 on tie.
    const brokerNet =
      params.outcome === 'LOST'
        ? stake
        : params.outcome === 'WON'
          ? -Math.max(0, Number(params.profitLoss) || 0)
          : 0;
    revShareDelta = Math.round(brokerNet * (params.revSharePercent / 100) * 100) / 100;
  }

  const totalPartnerDelta = Math.round((revShareDelta + turnoverDelta) * 100) / 100;
  const subAffiliateDelta =
    params.hasParentPartner && totalPartnerDelta > 0 && params.subAffiliatePercent > 0
      ? Math.round(totalPartnerDelta * (params.subAffiliatePercent / 100) * 100) / 100
      : 0;

  return {
    revShareDelta,
    turnoverDelta,
    totalPartnerDelta,
    subAffiliateDelta,
  };
}

export function buildAffiliateReferralUrl(params: {
  origin: string;
  partnerCode: string;
  target?: AffiliateCampaignTarget;
  campaignSlug?: string;
  promoCode?: string;
}): string {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const code = normalizePartnerCode(params.partnerCode);
  const query = new URLSearchParams();
  query.set('ref', code);
  if (params.campaignSlug) {
    query.set('cmp', normalizeCampaignSlug(params.campaignSlug));
  }
  if (params.target === 'DEMO') {
    query.set('demo', '1');
  } else if (params.target === 'REGISTER') {
    query.set('mode', 'signup');
  }
  if (params.promoCode) {
    query.set('promo', params.promoCode.trim().toUpperCase());
  }
  return `${cleanOrigin}/?${query.toString()}`;
}

export function buildSubAffiliateInviteUrl(origin: string, partnerCode: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/affiliate?sub=${encodeURIComponent(normalizePartnerCode(partnerCode))}`;
}

export function maskTraderDisplayName(fullName: string): string {
  const clean = fullName.trim();
  if (!clean) return 'Trader';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) {
    return clean.length <= 2 ? `${clean[0]}*` : `${clean.slice(0, 2)}${'*'.repeat(Math.min(4, clean.length - 2))}`;
  }
  return `${parts[0]} ${parts[1][0]?.toUpperCase() ?? ''}.`;
}

export function maskTraderEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 1) return '***';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

export function extractReferralParamsFromLocation(
  pathname: string,
  search: string
): { partnerCode: string; campaignSlug: string; subAffiliateCode: string } {
  const params = new URLSearchParams(search);
  let partnerCode = normalizePartnerCode(params.get('ref'));
  if (!partnerCode) {
    const pathMatch = /^\/r\/([^/]+)\/?$/i.exec(pathname.trim());
    if (pathMatch?.[1]) {
      partnerCode = normalizePartnerCode(decodeURIComponent(pathMatch[1]));
    }
  }
  const campaignSlug = normalizeCampaignSlug(params.get('cmp'));
  const subAffiliateCode = normalizePartnerCode(params.get('sub'));
  return { partnerCode, campaignSlug, subAffiliateCode };
}
