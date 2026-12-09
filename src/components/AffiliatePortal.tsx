import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Check,
  Copy,
  CreditCard,
  Link2,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { Logo } from './Logo';
import {
  AFFILIATE_TIERS,
  buildAffiliateReferralUrl,
  buildSubAffiliateInviteUrl,
  type AffiliateCampaignTarget,
  type AffiliateCommissionModel,
  type AffiliateLedgerEvent,
  type AffiliatePartner,
  type AffiliatePayoutRequest,
  type AffiliateProgramSettings,
  type AffiliateReferralAttribution,
  type AffiliateSubPartnerSummary,
  type AffiliateTierConfig,
} from '../shared/affiliate';
import type { UserProfile } from '../shared/auth';
import type { PaymentMethodConfig } from '../shared/trading';
import { parseApiResponse } from '../utils/apiClient';

export interface PartnerDashboardResponse {
  isPartner: boolean;
  settings: AffiliateProgramSettings;
  tiers: readonly AffiliateTierConfig[];
  partner: AffiliatePartner | null;
  rates: {
    level: number;
    tierName: string;
    revSharePercent: number;
    turnoverPercent: number;
  } | null;
  currentTier: AffiliateTierConfig;
  nextTier: AffiliateTierConfig | null;
  earnings: {
    grossCommission: number;
    availableBalance: number;
  } | null;
  referrals: AffiliateReferralAttribution[];
  subAffiliates: AffiliateSubPartnerSummary[];
  payouts: AffiliatePayoutRequest[];
  recentEvents: AffiliateLedgerEvent[];
}

interface AffiliatePortalProps {
  user: UserProfile | null;
  paymentMethods: PaymentMethodConfig[];
  subAffiliateCodeHint?: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onBackToApp: () => void;
  onRequireAuth: (mode: 'login' | 'signup') => void;
}

type DashboardSection =
  | 'overview'
  | 'links'
  | 'referrals'
  | 'subaffiliates'
  | 'promo'
  | 'payouts';

const CURRENCY = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AffiliatePortal: React.FC<AffiliatePortalProps> = ({
  user,
  paymentMethods,
  subAffiliateCodeHint,
  apiFetch,
  onBackToApp,
  onRequireAuth,
}) => {
  const [loading, setLoading] = useState(true);
  const [programSettings, setProgramSettings] = useState<AffiliateProgramSettings>({
    enabled: true,
    defaultModel: 'HYBRID',
    subAffiliatePercent: 5,
    minPayout: 10,
    weeklyPayoutDay: 'Every Tuesday',
    autoApprovePartners: true,
  });
  const [tiers, setTiers] = useState<readonly AffiliateTierConfig[]>(AFFILIATE_TIERS);
  const [dashboard, setDashboard] = useState<PartnerDashboardResponse | null>(null);
  const [activeSection, setActiveSection] = useState<DashboardSection>('overview');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Interactive calculator state
  const [calcFtds, setCalcFtds] = useState(25);
  const [calcAvgTurnover, setCalcAvgTurnover] = useState(1800);

  // Join form state
  const [desiredCode, setDesiredCode] = useState('');
  const [selectedModel, setSelectedModel] = useState<AffiliateCommissionModel>('HYBRID');
  const [sponsorCode, setSponsorCode] = useState(subAffiliateCodeHint || '');
  const [joining, setJoining] = useState(false);

  // Campaign creation state
  const [cmpName, setCmpName] = useState('');
  const [cmpSlug, setCmpSlug] = useState('');
  const [cmpTarget, setCmpTarget] = useState<AffiliateCampaignTarget>('REGISTER');
  const [cmpPromo, setCmpPromo] = useState('');
  const [creatingCmp, setCreatingCmp] = useState(false);

  // Referral search filter
  const [referralSearch, setReferralSearch] = useState('');

  // Payout form state
  const withdrawChannels = useMemo(
    () => paymentMethods.filter((m) => m.enabled && m.allowWithdraw),
    [paymentMethods]
  );
  const [payoutMethodId, setPayoutMethodId] = useState('');
  const [payoutAddress, setPayoutAddress] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [requestingPayout, setRequestingPayout] = useState(false);

  useEffect(() => {
    if (!payoutMethodId && withdrawChannels.length > 0) {
      setPayoutMethodId(withdrawChannels[0].id);
    }
  }, [withdrawChannels, payoutMethodId]);

  useEffect(() => {
    if (subAffiliateCodeHint && !sponsorCode) {
      setSponsorCode(subAffiliateCodeHint);
    }
  }, [subAffiliateCodeHint, sponsorCode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const progRes = await apiFetch('/api/affiliate/program');
      const progParsed = await parseApiResponse<{
        settings?: AffiliateProgramSettings;
        tiers?: AffiliateTierConfig[];
      }>(progRes, 'Failed to load partner program settings.');
      if (progParsed.ok && progParsed.data?.settings) {
        setProgramSettings(progParsed.data.settings);
        if (Array.isArray(progParsed.data.tiers) && progParsed.data.tiers.length > 0) {
          setTiers(progParsed.data.tiers);
        }
        setSelectedModel(progParsed.data.settings.defaultModel);
      }

      if (user) {
        const meRes = await apiFetch('/api/affiliate/me');
        const meParsed = await parseApiResponse<PartnerDashboardResponse>(
          meRes,
          'Failed to load partner dashboard.'
        );
        if (meParsed.ok && meParsed.data) {
          setDashboard(meParsed.data);
        } else {
          setDashboard(null);
        }
      } else {
        setDashboard(null);
      }
    } catch {
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://broker.app';

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value).catch(() => undefined);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const estimatedTier = useMemo(() => {
    let matched = tiers[0] ?? AFFILIATE_TIERS[0];
    for (const t of tiers) {
      if (calcFtds >= t.minFtds) matched = t;
    }
    return matched;
  }, [calcFtds, tiers]);

  const estimatedMonthlyEarnings = useMemo(() => {
    const netBrokerLossEstimate = calcFtds * (calcAvgTurnover * 0.14);
    const revSharePart = netBrokerLossEstimate * (estimatedTier.revSharePercent / 100);
    const turnoverPart = calcFtds * calcAvgTurnover * (estimatedTier.turnoverPercent / 100);
    return Math.round((revSharePart + turnoverPart) * 100) / 100;
  }, [calcFtds, calcAvgTurnover, estimatedTier]);

  const handleJoinProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setJoining(true);
    try {
      const res = await apiFetch('/api/affiliate/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          desiredCode: desiredCode.trim() || undefined,
          parentPartnerCode: sponsorCode.trim() || undefined,
          commissionModel: selectedModel,
        }),
      });
      const parsed = await parseApiResponse<{
        error?: string;
        dashboard?: PartnerDashboardResponse;
      }>(res, 'Could not activate partner account.');
      if (!parsed.ok || !parsed.data?.dashboard) {
        setErrorMsg(parsed.error ?? 'Could not activate partner account.');
        return;
      }
      setDashboard(parsed.data.dashboard);
      setSuccessMsg('Partner account activated. Your affiliate referral links are ready.');
      setActiveSection('overview');
    } catch {
      setErrorMsg('Network error activating partner account.');
    } finally {
      setJoining(false);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setCreatingCmp(true);
    try {
      const res = await apiFetch('/api/affiliate/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cmpName,
          slug: cmpSlug || undefined,
          target: cmpTarget,
          promoCode: cmpPromo || undefined,
        }),
      });
      const parsed = await parseApiResponse<{
        error?: string;
        dashboard?: PartnerDashboardResponse;
      }>(res, 'Failed to create tracking link.');
      if (!parsed.ok || !parsed.data?.dashboard) {
        setErrorMsg(parsed.error ?? 'Failed to create tracking link.');
        return;
      }
      setDashboard(parsed.data.dashboard);
      setCmpName('');
      setCmpSlug('');
      setCmpPromo('');
      setSuccessMsg('New campaign tracking link created.');
    } catch {
      setErrorMsg('Network error creating campaign link.');
    } finally {
      setCreatingCmp(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const chosen = withdrawChannels.find((m) => m.id === payoutMethodId) ?? withdrawChannels[0];
    if (!chosen) {
      setErrorMsg('No enabled payout method is currently available.');
      return;
    }
    const amt = Number(payoutAmount);
    if (!Number.isFinite(amt) || amt < programSettings.minPayout) {
      setErrorMsg(`Minimum payout amount is $${programSettings.minPayout.toFixed(2)}.`);
      return;
    }
    setRequestingPayout(true);
    try {
      const res = await apiFetch('/api/affiliate/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          methodId: chosen.id,
          network: chosen.networkName || chosen.label,
          destinationAddress: payoutAddress,
          amount: amt,
        }),
      });
      const parsed = await parseApiResponse<{
        error?: string;
        dashboard?: PartnerDashboardResponse;
      }>(res, 'Failed to submit partner payout request.');
      if (!parsed.ok || !parsed.data?.dashboard) {
        setErrorMsg(parsed.error ?? 'Failed to submit partner payout request.');
        return;
      }
      setDashboard(parsed.data.dashboard);
      setPayoutAmount('');
      setPayoutAddress('');
      setSuccessMsg('Commission payout request submitted for admin review.');
    } catch {
      setErrorMsg('Network error submitting payout request.');
    } finally {
      setRequestingPayout(false);
    }
  };

  const partner = dashboard?.isPartner ? dashboard.partner : null;
  const primaryReferralUrl = partner
    ? buildAffiliateReferralUrl({ origin, partnerCode: partner.partnerCode, target: 'REGISTER' })
    : '';
  const subAffiliateUrl = partner
    ? buildSubAffiliateInviteUrl(origin, partner.partnerCode)
    : '';

  const filteredReferrals = useMemo(() => {
    if (!dashboard?.referrals) return [];
    const q = referralSearch.trim().toLowerCase();
    if (!q) return dashboard.referrals;
    return dashboard.referrals.filter(
      (r) =>
        r.traderEmailMasked.toLowerCase().includes(q) ||
        r.traderNameMasked.toLowerCase().includes(q) ||
        (r.campaignSlug ?? '').toLowerCase().includes(q)
    );
  }, [dashboard?.referrals, referralSearch]);

  const ftdProgressPercent = useMemo(() => {
    if (!partner) return 0;
    if (!dashboard?.nextTier) return 100;
    const prevMin = dashboard.currentTier.minFtds;
    const target = dashboard.nextTier.minFtds;
    if (target <= prevMin) return 100;
    return Math.max(
      0,
      Math.min(100, Math.round(((partner.ftdCount - prevMin) / (target - prevMin)) * 100))
    );
  }, [partner, dashboard?.currentTier, dashboard?.nextTier]);

  return (
    <div
      data-testid="affiliate-portal"
      className="min-h-[100dvh] bg-[#0e131d] text-slate-100 flex flex-col"
    >
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-16 border-b border-white/[0.08] bg-[#0e131d]/95">
        <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onBackToApp}
            aria-label="Return to Option Trading"
            className="flex items-center cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d9bf0] rounded"
          >
            <Logo />
          </button>

          {partner ? (
            <nav aria-label="Partner Dashboard Navigation" className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-300">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'links', label: 'Tracking Links' },
                  { id: 'referrals', label: 'Referrals' },
                  { id: 'subaffiliates', label: 'Sub-Affiliates' },
                  { id: 'payouts', label: 'Payouts' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSection(tab.id)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    activeSection === tab.id
                      ? 'text-white border-[#1d9bf0]'
                      : 'border-transparent hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          ) : (
            <nav aria-label="Affiliate Program Sections" className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-300">
              <a href="#affiliate-overview" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Program
              </a>
              <a href="#affiliate-tiers" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Commission Tiers
              </a>
              <a href="#affiliate-workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                How It Works
              </a>
              <a href="#affiliate-enroll" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Get Started
              </a>
            </nav>
          )}

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="affiliate-back-btn"
              onClick={onBackToApp}
              className="h-9 px-4 rounded-lg bg-[#1c2434] hover:bg-[#242e42] border border-white/[0.08] text-xs font-semibold text-white inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Trading Terminal</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-8 py-8 flex flex-col gap-8">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 flex items-center justify-between gap-4"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-xs font-semibold text-rose-300 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-center justify-between gap-4"
          >
            <span>{successMsg}</span>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-xs font-semibold text-emerald-300 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin text-[#1d9bf0]" aria-hidden="true" />
            <span className="text-sm">Loading Partner Program...</span>
          </div>
        ) : partner && dashboard ? (
          /* ACTIVE PARTNER DASHBOARD */
          <div className="flex flex-col gap-6" data-testid="affiliate-partner-dashboard">
            {/* Partner Identity & Tier Strip */}
            <section className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>Partner Account</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Status:{' '}
                    <strong className={partner.status === 'ACTIVE' ? 'text-[#00c853]' : 'text-amber-300'}>
                      {partner.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Model: <strong className="text-slate-200">{partner.commissionModel}</strong>
                  </span>
                </div>

                <h1
                  className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {partner.fullName} · Code{' '}
                  <span className="font-mono text-[#1d9bf0]">{partner.partnerCode}</span>
                </h1>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 tabular-nums">
                  <span>
                    Level {dashboard.rates?.level ?? partner.level} ({dashboard.rates?.tierName})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>RevShare {dashboard.rates?.revSharePercent ?? 50}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Turnover {dashboard.rates?.turnoverPercent ?? 2}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Sub-Affiliate {programSettings.subAffiliatePercent}%</span>
                </div>
              </div>

              {/* Next Tier Progress + Copy Primary Link */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                <div className="min-w-[230px] rounded-lg bg-[#0e131d] border border-white/[0.08] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">
                      {dashboard.nextTier
                        ? `Next Tier: ${dashboard.nextTier.name} (${dashboard.nextTier.minFtds} FTDs)`
                        : 'Maximum Tier Reached'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-white">
                      {partner.ftdCount}
                      {dashboard.nextTier ? ` / ${dashboard.nextTier.minFtds}` : ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-[#00c853] transition-all"
                      style={{ width: `${ftdProgressPercent}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="affiliate-copy-primary-link"
                  onClick={() => handleCopy('primary-link', primaryReferralUrl)}
                  className="h-11 px-5 rounded-lg bg-[#00c853] hover:bg-[#19d666] text-[#04140a] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'primary-link' ? (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>Copied Partner Link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copy Referral Link</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* Mobile + Secondary Dashboard Section Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#151c28] border border-white/[0.08]">
              {(
                [
                  { id: 'overview', label: 'Overview', icon: BarChart3 },
                  { id: 'links', label: 'Tracking Links', icon: Link2 },
                  { id: 'referrals', label: 'Statistics & Referrals', icon: Users },
                  { id: 'subaffiliates', label: 'Sub-Affiliates', icon: Award },
                  { id: 'promo', label: 'Promo Materials', icon: Megaphone },
                  { id: 'payouts', label: 'Payouts', icon: Wallet },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`affiliate-tab-${item.id}`}
                    onClick={() => setActiveSection(item.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#1d9bf0] text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {activeSection === 'overview' && (
              <div className="flex flex-col gap-6">
                {/* 4 KPI Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-1.5">
                    <span className="text-xs text-slate-400">Available Commission</span>
                    <strong className="text-2xl font-bold font-mono tabular-nums text-[#00c853]">
                      {CURRENCY.format(dashboard.earnings?.availableBalance ?? 0)}
                    </strong>
                    <span className="text-xs text-slate-400 tabular-nums">
                      Pending {CURRENCY.format(partner.pendingWithdrawal)} · Withdrawn{' '}
                      {CURRENCY.format(partner.totalWithdrawn)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-1.5">
                    <span className="text-xs text-slate-400">Conversion Funnel</span>
                    <strong className="text-2xl font-bold font-mono tabular-nums text-white">
                      {partner.ftdCount} FTDs
                    </strong>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {partner.clicksCount} Clicks · {partner.registrationsCount} Signups
                    </span>
                  </div>

                  <div className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-1.5">
                    <span className="text-xs text-slate-400">Referred Live Volume</span>
                    <strong className="text-2xl font-bold font-mono tabular-nums text-white">
                      {CURRENCY.format(partner.totalTurnoverAmount)}
                    </strong>
                    <span className="text-xs text-slate-400 tabular-nums">
                      Total Deposits {CURRENCY.format(partner.totalDepositsAmount)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-1.5">
                    <span className="text-xs text-slate-400">Total Earned Commission</span>
                    <strong className="text-2xl font-bold font-mono tabular-nums text-[#1d9bf0]">
                      {CURRENCY.format(dashboard.earnings?.grossCommission ?? 0)}
                    </strong>
                    <span className="text-xs text-slate-400 tabular-nums">
                      RevShare {CURRENCY.format(partner.revShareEarned)} · Turnover{' '}
                      {CURRENCY.format(partner.turnoverEarned)}
                    </span>
                  </div>
                </div>

                {/* Partner Links Summary + Recent Events */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-white">Quick Share Links</h2>
                      <button
                        type="button"
                        onClick={() => setActiveSection('links')}
                        className="text-xs font-semibold text-[#1d9bf0] hover:underline cursor-pointer"
                      >
                        Manage Campaigns
                      </button>
                    </div>

                    <div className="flex flex-col gap-3">
                      <div className="rounded-lg bg-[#0e131d] border border-white/[0.08] p-3.5 flex flex-col gap-2">
                        <span className="text-xs text-slate-400">Trader Referral Registration URL</span>
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-xs font-mono text-slate-200 truncate">
                            {primaryReferralUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopy('quick-ref', primaryReferralUrl)}
                            className="px-3 py-1.5 rounded bg-[#1c2434] hover:bg-[#242e42] text-xs font-semibold text-white shrink-0 cursor-pointer"
                          >
                            {copiedKey === 'quick-ref' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>

                      <div className="rounded-lg bg-[#0e131d] border border-white/[0.08] p-3.5 flex flex-col gap-2">
                        <span className="text-xs text-slate-400">
                          Sub-Affiliate Invite URL ({programSettings.subAffiliatePercent}% secondary share)
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-xs font-mono text-slate-200 truncate">
                            {subAffiliateUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopy('quick-sub', subAffiliateUrl)}
                            className="px-3 py-1.5 rounded bg-[#1c2434] hover:bg-[#242e42] text-xs font-semibold text-white shrink-0 cursor-pointer"
                          >
                            {copiedKey === 'quick-sub' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4">
                    <h2 className="text-base font-semibold text-white">Recent Commission Activity</h2>
                    {dashboard.recentEvents.length === 0 ? (
                      <p className="text-sm text-slate-400 py-4">
                        Share your referral link to start tracking clicks, registrations, FTDs, and live trade commissions.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/[0.06] max-h-[260px] overflow-y-auto">
                        {dashboard.recentEvents.slice(0, 12).map((ev) => (
                          <div key={ev.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                            <div className="min-w-0 flex flex-col">
                              <span className="text-slate-200 truncate">{ev.description}</span>
                              <span className="text-slate-500">{formatDateTime(ev.timestamp)}</span>
                            </div>
                            <span
                              className={`font-mono tabular-nums font-semibold shrink-0 ${
                                ev.amount > 0
                                  ? 'text-[#00c853]'
                                  : ev.amount < 0
                                    ? 'text-rose-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {ev.amount === 0
                                ? ev.kind
                                : `${ev.amount > 0 ? '+' : ''}${CURRENCY.format(ev.amount)}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            )}

            {activeSection === 'links' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={(e) => void handleCreateCampaign(e)}
                  className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4"
                >
                  <h2 className="text-base font-semibold text-white">Create Tracking Link</h2>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-name" className="text-xs font-medium text-slate-300">
                      Campaign Name
                    </label>
                    <input
                      id="cmp-name"
                      type="text"
                      required
                      value={cmpName}
                      onChange={(e) => setCmpName(e.target.value)}
                      placeholder="e.g. YouTube Strategy Video"
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-slug" className="text-xs font-medium text-slate-300">
                      Custom Slug (optional)
                    </label>
                    <input
                      id="cmp-slug"
                      type="text"
                      value={cmpSlug}
                      onChange={(e) => setCmpSlug(e.target.value)}
                      placeholder="yt-strategy"
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm font-mono text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-target" className="text-xs font-medium text-slate-300">
                      Landing Destination
                    </label>
                    <select
                      id="cmp-target"
                      value={cmpTarget}
                      onChange={(e) => setCmpTarget(e.target.value as AffiliateCampaignTarget)}
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#1d9bf0]"
                    >
                      <option value="REGISTER">Registration Form (Recommended)</option>
                      <option value="DEMO">Instant Demo Chart (?demo=1)</option>
                      <option value="HOME">Broker Sign-In Page</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-promo" className="text-xs font-medium text-slate-300">
                      Attach Deposit Bonus Code (optional)
                    </label>
                    <input
                      id="cmp-promo"
                      type="text"
                      value={cmpPromo}
                      onChange={(e) => setCmpPromo(e.target.value.toUpperCase())}
                      placeholder="e.g. WELCOME50"
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm font-mono uppercase text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={creatingCmp}
                    data-testid="create-campaign-btn"
                    className="h-10 px-4 rounded-lg bg-[#1d9bf0] hover:bg-[#3aa7f3] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{creatingCmp ? 'Creating...' : 'Create Tracking Link'}</span>
                  </button>
                </form>

                <section className="lg:col-span-2 rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4">
                  <h2 className="text-base font-semibold text-white">Your Referral Campaigns</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-slate-400">
                          <th className="py-2.5 pr-3 font-medium">Campaign</th>
                          <th className="py-2.5 px-3 font-medium">Target</th>
                          <th className="py-2.5 px-3 font-medium text-right">Clicks</th>
                          <th className="py-2.5 px-3 font-medium text-right">Signups</th>
                          <th className="py-2.5 px-3 font-medium text-right">FTDs</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Link</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {partner.campaigns.map((camp) => {
                          const url = buildAffiliateReferralUrl({
                            origin,
                            partnerCode: partner.partnerCode,
                            target: camp.target,
                            campaignSlug: camp.slug,
                            promoCode: camp.promoCode,
                          });
                          return (
                            <tr key={camp.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-3">
                                <div className="font-medium text-white">{camp.name}</div>
                                <div className="font-mono text-slate-400">{camp.slug}</div>
                              </td>
                              <td className="py-3 px-3 text-slate-300">
                                {camp.target}
                                {camp.promoCode ? ` · ${camp.promoCode}` : ''}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                                {camp.clicks}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                                {camp.registrations}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-[#00c853]">
                                {camp.ftds}
                              </td>
                              <td className="py-3 pl-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(`cmp-${camp.id}`, url)}
                                  className="px-3 py-1.5 rounded bg-[#1c2434] hover:bg-[#242e42] text-white font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {copiedKey === `cmp-${camp.id}` ? 'Copied' : 'Copy URL'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {activeSection === 'referrals' && (
              <section className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Referred Traders & Statistics</h2>
                    <p className="text-xs text-slate-400">
                      Only live deposits and settled LIVE account trades generate partner commissions.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={referralSearch}
                    onChange={(e) => setReferralSearch(e.target.value)}
                    placeholder="Filter by trader or slug..."
                    aria-label="Filter referred traders"
                    className="h-9 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-[#1d9bf0] w-full sm:w-64"
                  />
                </div>

                {filteredReferrals.length === 0 ? (
                  <p className="text-sm text-slate-400 py-8 text-center">
                    No referred traders match your current filter yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-slate-400">
                          <th className="py-2.5 pr-3 font-medium">Trader</th>
                          <th className="py-2.5 px-3 font-medium">Campaign</th>
                          <th className="py-2.5 px-3 font-medium">Registered</th>
                          <th className="py-2.5 px-3 font-medium">FTD Status</th>
                          <th className="py-2.5 px-3 font-medium text-right">Deposits</th>
                          <th className="py-2.5 px-3 font-medium text-right">Live Turnover</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Your Commission</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {filteredReferrals.map((r) => (
                          <tr key={r.traderUserId} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-3">
                              <div className="font-medium text-white">{r.traderNameMasked}</div>
                              <div className="font-mono text-slate-400">{r.traderEmailMasked}</div>
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-300">
                              {r.campaignSlug || 'main'}
                            </td>
                            <td className="py-3 px-3 text-slate-300">{formatDate(r.registeredAt)}</td>
                            <td className="py-3 px-3">
                              <span className={r.ftdTriggered ? 'text-[#00c853] font-semibold' : 'text-slate-400'}>
                                {r.ftdTriggered ? 'FTD Qualified' : 'Pending Deposit'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                              {CURRENCY.format(r.totalDeposited)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                              {CURRENCY.format(r.liveTurnover)} ({r.liveTradesCount})
                            </td>
                            <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-[#00c853]">
                              {CURRENCY.format(r.commissionGenerated)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {activeSection === 'subaffiliates' && (
              <section className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Sub-Affiliate Network ({programSettings.subAffiliatePercent}% Secondary Commission)
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Invite new partners using your sub-affiliate URL and receive {programSettings.subAffiliatePercent}% of their partner earnings.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('sub-url-btn', subAffiliateUrl)}
                    className="h-10 px-4 rounded-lg bg-[#1d9bf0] hover:bg-[#3aa7f3] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedKey === 'sub-url-btn' ? 'Copied Invite URL' : 'Copy Sub-Affiliate Invite URL'}</span>
                  </button>
                </div>

                {dashboard.subAffiliates.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6">
                    No sub-affiliate partners recruited yet. Share your sub-affiliate invite link above to grow your network.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-slate-400">
                          <th className="py-2.5 pr-3 font-medium">Partner</th>
                          <th className="py-2.5 px-3 font-medium">Code</th>
                          <th className="py-2.5 px-3 font-medium">Tier Level</th>
                          <th className="py-2.5 px-3 font-medium text-right">FTDs</th>
                          <th className="py-2.5 px-3 font-medium text-right">Partner Gross</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Your Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {dashboard.subAffiliates.map((sub) => (
                          <tr key={sub.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-3 font-medium text-white">{sub.fullName}</td>
                            <td className="py-3 px-3 font-mono text-[#1d9bf0]">{sub.partnerCode}</td>
                            <td className="py-3 px-3 text-slate-300">Level {sub.level}</td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                              {sub.ftdCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                              {CURRENCY.format(sub.totalEarned)}
                            </td>
                            <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-[#00c853]">
                              {CURRENCY.format(sub.parentCommissionEarned)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {activeSection === 'promo' && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[
                  {
                    id: 'promo-1',
                    title: 'Live Trading Terminal CTA Banner',
                    copy: `Trade 24/7 OTC & Live FX pairs with up to 92% payout and instant $10,000 Demo account: ${primaryReferralUrl}`,
                  },
                  {
                    id: 'promo-2',
                    title: 'Deposit Bonus Partner Pitch',
                    copy: `Open your trading account and claim fast crypto & local e-pay deposits with zero hidden fees: ${primaryReferralUrl}`,
                  },
                  {
                    id: 'promo-3',
                    title: 'Recruit Sub-Affiliate Partners',
                    copy: `Earn up to 80% RevShare + 5% Turnover on live options volume. Join under my partner team: ${subAffiliateUrl}`,
                  },
                  {
                    id: 'promo-4',
                    title: 'Short Social Bio Link',
                    copy: `Start Binary Options Trading ($10k Free Demo) -> ${primaryReferralUrl}`,
                  },
                ].map((asset) => (
                  <div
                    key={asset.id}
                    className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-2">
                      <h3 className="text-sm font-semibold text-white">{asset.title}</h3>
                      <p className="text-xs text-slate-300 bg-[#0e131d] border border-white/[0.08] rounded-lg p-3 font-mono leading-relaxed break-all">
                        {asset.copy}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(asset.id, asset.copy)}
                      className="self-start h-9 px-4 rounded-lg bg-[#1c2434] hover:bg-[#242e42] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                    >
                      {copiedKey === asset.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#00c853]" />
                          <span>Copied Snippet</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Promo Text</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </section>
            )}

            {activeSection === 'payouts' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={(e) => void handleRequestPayout(e)}
                  className="rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4"
                >
                  <div>
                    <h2 className="text-base font-semibold text-white">Request Partner Payout</h2>
                    <p className="text-xs text-slate-400 mt-1 tabular-nums">
                      Available: <strong className="text-[#00c853]">{CURRENCY.format(dashboard.earnings?.availableBalance ?? 0)}</strong> · Min ${programSettings.minPayout} · {programSettings.weeklyPayoutDay}
                    </p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="payout-method" className="text-xs font-medium text-slate-300">
                      Payout Channel
                    </label>
                    <select
                      id="payout-method"
                      value={payoutMethodId}
                      onChange={(e) => setPayoutMethodId(e.target.value)}
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#1d9bf0]"
                    >
                      {withdrawChannels.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.label} ({ch.networkName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="payout-dest" className="text-xs font-medium text-slate-300">
                      Destination Wallet / Account
                    </label>
                    <input
                      id="payout-dest"
                      type="text"
                      required
                      value={payoutAddress}
                      onChange={(e) => setPayoutAddress(e.target.value)}
                      placeholder="Wallet address or payment ID"
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm font-mono text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="payout-amount" className="text-xs font-medium text-slate-300">
                      Amount (USD)
                    </label>
                    <input
                      id="payout-amount"
                      type="number"
                      min={programSettings.minPayout}
                      step="0.01"
                      required
                      value={payoutAmount}
                      onChange={(e) => setPayoutAmount(e.target.value)}
                      placeholder={String(programSettings.minPayout)}
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={requestingPayout || (dashboard.earnings?.availableBalance ?? 0) < programSettings.minPayout}
                    data-testid="affiliate-payout-submit"
                    className="h-10 px-4 rounded-lg bg-[#00c853] hover:bg-[#19d666] disabled:opacity-50 text-[#04140a] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4" aria-hidden="true" />
                    <span>{requestingPayout ? 'Submitting...' : 'Submit Payout Request'}</span>
                  </button>
                </form>

                <section className="lg:col-span-2 rounded-xl bg-[#151c28] border border-white/[0.08] p-5 flex flex-col gap-4">
                  <h2 className="text-base font-semibold text-white">Payout History</h2>
                  {dashboard.payouts.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">
                      No partner payout requests submitted yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-slate-400">
                            <th className="py-2.5 pr-3 font-medium">Date</th>
                            <th className="py-2.5 px-3 font-medium">Channel</th>
                            <th className="py-2.5 px-3 font-medium">Destination</th>
                            <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                            <th className="py-2.5 pl-3 font-medium text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {dashboard.payouts.map((p) => (
                            <tr key={p.id}>
                              <td className="py-3 pr-3 text-slate-300">{formatDate(p.createdAt)}</td>
                              <td className="py-3 px-3 text-white">{p.network}</td>
                              <td className="py-3 px-3 font-mono text-slate-300 truncate max-w-[180px]">
                                {p.destinationAddress}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-white">
                                {CURRENCY.format(p.amount)}
                              </td>
                              <td className="py-3 pl-3 text-right">
                                <span
                                  className={
                                    p.status === 'APPROVED'
                                      ? 'text-[#00c853] font-semibold'
                                      : p.status === 'REJECTED'
                                        ? 'text-rose-400 font-semibold'
                                        : 'text-amber-300 font-semibold'
                                  }
                                >
                                  {p.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        ) : (
          /* PUBLIC / ONBOARDING QUOTEX PARTNER PROGRAM VIEW */
          <div className="flex flex-col gap-14">
            {/* Hero + Earnings Estimator */}
            <section
              id="affiliate-overview"
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
            >
              <div className="lg:col-span-7 flex flex-col justify-between gap-6 py-2">
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>Option Trading Partner Program</span>
                    <span aria-hidden="true">·</span>
                    <span>RevShare up to 80%</span>
                    <span aria-hidden="true">·</span>
                    <span>{programSettings.weeklyPayoutDay} Payouts</span>
                  </div>

                  <h1
                    className="text-4xl sm:text-5xl font-bold tracking-tight text-white max-w-2xl"
                    style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
                  >
                    Turn Trading Traffic Into Recurring Partner Revenue
                  </h1>

                  <p className="text-base text-slate-300 max-w-xl leading-relaxed">
                    Earn 50% to 80% broker RevShare, up to 5% trading turnover commissions, and{' '}
                    {programSettings.subAffiliatePercent}% sub-affiliate overrides on live client trading activity.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  {user ? (
                    <a
                      href="#affiliate-enroll"
                      className="h-11 px-6 rounded-lg bg-[#00c853] hover:bg-[#19d666] text-[#04140a] text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <span>Activate Partner Account</span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      data-testid="affiliate-hero-signup"
                      onClick={() => onRequireAuth('signup')}
                      className="h-11 px-6 rounded-lg bg-[#00c853] hover:bg-[#19d666] text-[#04140a] text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Create Account & Become a Partner</span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Partner Commission Calculator */}
              <div className="lg:col-span-5 rounded-xl bg-[#151c28] border border-white/[0.08] p-6 flex flex-col justify-between gap-5">
                <div>
                  <h2
                    className="text-lg font-semibold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Partner Revenue Estimator
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Preview your tier unlock and monthly Hybrid payout projection.
                  </p>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="calc-ftds" className="text-slate-300">
                        Monthly First-Time Depositors (FTDs)
                      </label>
                      <span className="font-mono tabular-nums font-bold text-white">{calcFtds} FTDs</span>
                    </div>
                    <input
                      id="calc-ftds"
                      type="range"
                      min={1}
                      max={350}
                      value={calcFtds}
                      onChange={(e) => setCalcFtds(Number(e.target.value))}
                      className="accent-[#1d9bf0] cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="calc-turnover" className="text-slate-300">
                        Avg Monthly Live Turnover per Trader
                      </label>
                      <span className="font-mono tabular-nums font-bold text-white">
                        {CURRENCY.format(calcAvgTurnover)}
                      </span>
                    </div>
                    <input
                      id="calc-turnover"
                      type="range"
                      min={200}
                      max={10000}
                      step={100}
                      value={calcAvgTurnover}
                      onChange={(e) => setCalcAvgTurnover(Number(e.target.value))}
                      className="accent-[#00c853] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="rounded-lg bg-[#0e131d] border border-white/[0.08] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-400">
                      Unlocked Tier: Level {estimatedTier.level} {estimatedTier.name}
                    </div>
                    <div className="text-xs text-slate-300 tabular-nums mt-0.5">
                      {estimatedTier.revSharePercent}% RevShare · {estimatedTier.turnoverPercent}% Turnover
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">Est. Monthly</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-[#00c853]">
                      {CURRENCY.format(estimatedMonthlyEarnings)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 7-Tier Ladder Table */}
            <section id="affiliate-tiers" className="rounded-xl bg-[#151c28] border border-white/[0.08] p-6 flex flex-col gap-4">
              <div>
                <h2
                  className="text-2xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  7-Level Partner Tier Structure
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  Your partner tier automatically upgrades as qualified First-Time Depositors accumulate.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                      <th className="py-3 pr-4 font-medium">Level</th>
                      <th className="py-3 px-4 font-medium">Tier</th>
                      <th className="py-3 px-4 font-medium text-right">Minimum FTDs</th>
                      <th className="py-3 px-4 font-medium text-right">RevShare Rate</th>
                      <th className="py-3 pl-4 font-medium text-right">Turnover Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {tiers.map((t) => (
                      <tr key={t.level} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-300">
                          Level {t.level}
                        </td>
                        <td className="py-3 px-4 font-semibold text-white">{t.name}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                          {t.minFtds}+
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#00c853]">
                          {t.revSharePercent}%
                        </td>
                        <td className="py-3 pl-4 text-right font-mono tabular-nums font-semibold text-[#1d9bf0]">
                          {t.turnoverPercent.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* How It Works */}
            <section id="affiliate-workflow" className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: '01. Generate Tracking Links',
                  body: 'Create unique referral links and campaign slugs pointing to Registration or Live Demo.',
                },
                {
                  step: '02. Real-Time Attribution',
                  body: 'Referred traders bind permanently on registration and unlock tier promotions on verified live deposits.',
                },
                {
                  step: '03. Weekly Direct Payouts',
                  body: `Withdraw available partner earnings starting at $${programSettings.minPayout} using active Crypto, Bank, or E-Pay channels.`,
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl bg-[#151c28] border border-white/[0.08] p-6 flex flex-col gap-2"
                >
                  <h3 className="text-base font-semibold text-white">{item.step}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </section>

            {/* Enroll / Activate Form */}
            <section
              id="affiliate-enroll"
              className="rounded-xl bg-[#151c28] border border-white/[0.08] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8"
            >
              <div className="max-w-lg flex flex-col gap-2">
                <h2
                  className="text-2xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {user ? 'Activate Your Partner Dashboard' : 'Sign In to Activate Your Partner Link'}
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {user
                    ? `Signed in as ${user.email}. Choose your referral code and commission model to unlock instant link tracking.`
                    : 'Partner commissions and payout requests tie directly to your verified trading account.'}
                </p>
              </div>

              {user ? (
                <form
                  onSubmit={(e) => void handleJoinProgram(e)}
                  className="flex-1 max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="join-code" className="text-xs font-medium text-slate-300">
                      Desired Partner Code (optional)
                    </label>
                    <input
                      id="join-code"
                      type="text"
                      value={desiredCode}
                      onChange={(e) => setDesiredCode(e.target.value.toUpperCase())}
                      placeholder="e.g. PROTRADER"
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm font-mono uppercase text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="join-model" className="text-xs font-medium text-slate-300">
                      Commission Model
                    </label>
                    <select
                      id="join-model"
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value as AffiliateCommissionModel)}
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#1d9bf0]"
                    >
                      <option value="HYBRID">Hybrid (RevShare + Turnover)</option>
                      <option value="REVSHARE">RevShare Only (50%–80%)</option>
                      <option value="TURNOVER">Turnover Only (2%–5%)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor="join-sponsor" className="text-xs font-medium text-slate-300">
                      Sub-Affiliate Sponsor Code (optional)
                    </label>
                    <input
                      id="join-sponsor"
                      type="text"
                      value={sponsorCode}
                      onChange={(e) => setSponsorCode(e.target.value.toUpperCase())}
                      placeholder="Optional sponsor partner code"
                      className="h-10 px-3 rounded-lg bg-[#0e131d] border border-white/[0.1] text-sm font-mono uppercase text-white focus:outline-none focus:border-[#1d9bf0]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={joining || !programSettings.enabled}
                    data-testid="affiliate-join-submit"
                    className="sm:col-span-2 h-11 px-6 rounded-lg bg-[#00c853] hover:bg-[#19d666] disabled:opacity-50 text-[#04140a] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>{joining ? 'Activating...' : 'Activate Partner Account'}</span>
                  </button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-testid="affiliate-enroll-login"
                    onClick={() => onRequireAuth('login')}
                    className="h-11 px-5 rounded-lg bg-[#1c2434] hover:bg-[#242e42] border border-white/[0.08] text-sm font-semibold text-white cursor-pointer"
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    data-testid="affiliate-enroll-signup"
                    onClick={() => onRequireAuth('signup')}
                    className="h-11 px-6 rounded-lg bg-[#00c853] hover:bg-[#19d666] text-[#04140a] text-sm font-bold cursor-pointer"
                  >
                    Create Partner Account
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
