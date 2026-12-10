import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Flame,
  Hexagon,
  Landmark,
  RefreshCw,
  Tag,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEMO_REFILL_TARGET,
  calculateDepositBonus,
  formatCurrency,
  inferPaymentMethodCategory,
  normalizePromoCode,
  validateDepositForMethod,
  type AccountMode,
  type CryptoDepositRequest,
  type PaymentMethodCategory,
  type PaymentMethodConfig,
} from '../shared/trading';
import { PaymentMethodIcon } from './PaymentMethodIcon';
import { hasExternalApiBase, parseApiResponse, resolveApiUrl } from '../utils/apiClient';

interface DepositModalProps {
  open: boolean;
  accountMode: AccountMode;
  demoBalance: number;
  liveBalance: number;
  paymentMethods: PaymentMethodConfig[];
  recentDeposits: CryptoDepositRequest[];
  onClose: () => void;
  onRefillDemo: () => Promise<void>;
  onSubmitDeposit: (params: {
    methodId: string;
    network: string;
    amount: number;
    txHash: string;
    promoCode?: string;
  }) => Promise<CryptoDepositRequest>;
}

type DepositCategoryTab = 'POPULAR' | PaymentMethodCategory;

const DEPOSIT_PRESETS = [50, 100, 500, 1000];

const CATEGORY_TABS: readonly {
  id: DepositCategoryTab;
  title: string;
  heading: string;
}[] = [
  { id: 'POPULAR', title: 'POPULAR', heading: 'Popular' },
  { id: 'E_PAY', title: 'E-PAY', heading: 'E-Pay' },
  { id: 'BANKS', title: 'BANKS', heading: 'Banks' },
  { id: 'CRYPTO', title: 'CRYPTO', heading: 'Crypto' },
];

function CategoryGlyph({ tab, active }: { tab: DepositCategoryTab; active: boolean }) {
  const cls = `w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-300'}`;
  if (tab === 'POPULAR') return <Flame className={cls} aria-hidden="true" />;
  if (tab === 'E_PAY') return <Wallet className={cls} aria-hidden="true" />;
  if (tab === 'BANKS') return <Landmark className={cls} aria-hidden="true" />;
  return <Hexagon className={cls} fill="currentColor" aria-hidden="true" />;
}

export const DepositModal: React.FC<DepositModalProps> = ({
  open,
  accountMode,
  demoBalance,
  liveBalance,
  paymentMethods,
  recentDeposits,
  onClose,
  onRefillDemo,
  onSubmitDeposit,
}) => {
  const availableMethods = useMemo(
    () => paymentMethods.filter((m) => m.enabled && m.allowDeposit),
    [paymentMethods]
  );

  const groupedMethods = useMemo(() => {
    const popular: PaymentMethodConfig[] = [];
    const ePay: PaymentMethodConfig[] = [];
    const banks: PaymentMethodConfig[] = [];
    const crypto: PaymentMethodConfig[] = [];

    for (const method of availableMethods) {
      if (method.popular) popular.push(method);
      const cat = inferPaymentMethodCategory(method);
      if (cat === 'E_PAY') ePay.push(method);
      else if (cat === 'BANKS') banks.push(method);
      else crypto.push(method);
    }

    return {
      POPULAR: popular,
      E_PAY: ePay,
      BANKS: banks,
      CRYPTO: crypto,
    } satisfies Record<DepositCategoryTab, PaymentMethodConfig[]>;
  }, [availableMethods]);

  const [activeCategory, setActiveCategory] = useState<DepositCategoryTab>('CRYPTO');
  const [step, setStep] = useState<'SELECT' | 'DETAILS'>('SELECT');
  const [showHistory, setShowHistory] = useState(false);
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    () => availableMethods[0]?.id ?? 'trc20'
  );
  const [amount, setAmount] = useState('250');
  const [txHash, setTxHash] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [scannerImgFailed, setScannerImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refilling, setRefilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  // Deposit bonus promo code state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    bonusPercent: number;
    minDeposit: number;
  } | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  // Reset to clean Quotex category selector whenever the modal opens
  useEffect(() => {
    if (open) {
      setStep('SELECT');
      setShowHistory(false);
      setError(null);
      setConfirmed(null);
      setPromoCodeInput('');
      setAppliedPromo(null);
      setPromoError(null);
      if (groupedMethods.CRYPTO.length > 0) {
        setActiveCategory('CRYPTO');
      } else if (groupedMethods.POPULAR.length > 0) {
        setActiveCategory('POPULAR');
      } else if (groupedMethods.E_PAY.length > 0) {
        setActiveCategory('E_PAY');
      } else if (groupedMethods.BANKS.length > 0) {
        setActiveCategory('BANKS');
      }
    }
  }, [open]);

  useEffect(() => {
    if (availableMethods.length === 0) {
      if (selectedMethodId !== '') setSelectedMethodId('');
      return;
    }
    if (!availableMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(availableMethods[0].id);
    }
  }, [availableMethods, selectedMethodId]);

  const selectedMethod = useMemo(
    () => availableMethods.find((m) => m.id === selectedMethodId) ?? availableMethods[0] ?? null,
    [availableMethods, selectedMethodId]
  );

  useEffect(() => {
    setScannerImgFailed(false);
    if (!open || step !== 'DETAILS' || !selectedMethod) return;
    let cancelled = false;
    void QRCode.toDataURL(selectedMethod.address, {
      width: 148,
      margin: 1,
      color: {
        dark: '#0b0e11',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [open, step, selectedMethod]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const parsedAmountNum = Number(amount);
  const liveBonusEval = useMemo(() => {
    if (!appliedPromo) return null;
    return calculateDepositBonus(parsedAmountNum, {
      id: 'applied',
      code: appliedPromo.code,
      bonusPercent: appliedPromo.bonusPercent,
      minDeposit: appliedPromo.minDeposit,
      enabled: true,
      createdAt: 0,
      updatedAt: 0,
    });
  }, [appliedPromo, parsedAmountNum]);

  if (!open) return null;

  const customScannerUrl =
    selectedMethod && selectedMethod.hasCustomScanner && !scannerImgFailed
      ? resolveApiUrl(
          `/api/payment-methods/${selectedMethod.id}/scanner?v=${selectedMethod.scannerUpdatedAt ?? 1}`
        )
      : '';
  const displayedQrSrc = customScannerUrl || qrDataUrl;

  const activeCategoryMeta =
    CATEGORY_TABS.find((t) => t.id === activeCategory) ?? CATEGORY_TABS[3];
  const visibleCategoryMethods = groupedMethods[activeCategory] ?? [];

  const handleSelectMethodCard = (method: PaymentMethodConfig) => {
    setSelectedMethodId(method.id);
    setAmount(String(Math.max(method.minAmount, method.minAmount >= 50 ? method.minAmount : 100)));
    setCopied(false);
    setError(null);
    setConfirmed(null);
    setPromoError(null);
    setStep('DETAILS');
  };

  const handleApplyPromo = async () => {
    const cleanCode = normalizePromoCode(promoCodeInput);
    if (!cleanCode) {
      setPromoError('Enter a bonus promo code first.');
      return;
    }
    setPromoLoading(true);
    setPromoError(null);
    try {
      const checkAmt = Number.isFinite(parsedAmountNum) && parsedAmountNum > 0 ? parsedAmountNum : 0;
      const res = await fetch(
        resolveApiUrl(
          `/api/bonus-codes/validate?code=${encodeURIComponent(cleanCode)}&amount=${encodeURIComponent(String(checkAmt))}`
        ),
        { credentials: hasExternalApiBase() ? 'include' : 'same-origin' }
      );
      const parsed = await parseApiResponse<{
        valid?: boolean;
        error?: string;
        code?: string;
        bonusPercent?: number;
        minDeposit?: number;
      }>(res, 'Unable to validate promo code right now.');
      const data = parsed.data;
      if (!parsed.ok || !data?.valid || !data.code || typeof data.bonusPercent !== 'number') {
        setAppliedPromo(null);
        setPromoError(parsed.error ?? data?.error ?? 'Invalid or inactive promo code.');
        return;
      }
      setPromoCodeInput(data.code);
      setAppliedPromo({
        code: data.code,
        bonusPercent: data.bonusPercent,
        minDeposit: typeof data.minDeposit === 'number' ? data.minDeposit : 1,
      });
      setPromoError(null);
    } catch {
      setPromoError('Unable to validate promo code right now.');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoCodeInput('');
    setPromoError(null);
  };

  const handleCopyAddress = async () => {
    if (!selectedMethod) return;
    try {
      await navigator.clipboard.writeText(selectedMethod.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDemoRefill = async () => {
    setRefilling(true);
    try {
      await onRefillDemo();
      setConfirmed('Demo balance topped up to $10,000.00.');
    } finally {
      setRefilling(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMethod) return;
    setError(null);
    setConfirmed(null);

    const parsedAmount = Number(amount);
    const check = validateDepositForMethod({
      method: selectedMethod,
      amount: parsedAmount,
      txHash,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    if (appliedPromo && liveBonusEval && !liveBonusEval.ok) {
      setError(liveBonusEval.error);
      return;
    }

    setSubmitting(true);
    try {
      const created = await onSubmitDeposit({
        methodId: selectedMethod.id,
        network: selectedMethod.kind === 'CUSTOM' ? selectedMethod.label : selectedMethod.kind,
        amount: check.normalizedAmount,
        txHash: check.normalizedTxHash,
        promoCode: liveBonusEval?.ok ? liveBonusEval.code : undefined,
      });
      setTxHash('');
      const hasBonus = (created.bonusAmount ?? 0) > 0;
      const totalCredited = hasBonus
        ? Math.round((created.amount + (created.bonusAmount ?? 0)) * 100) / 100
        : created.amount;
      setConfirmed(
        hasBonus && created.promoCode
          ? `Submitted ${formatCurrency(created.amount)} + ${formatCurrency(created.bonusAmount!)} bonus (${created.promoCode}) = ${formatCurrency(totalCredited)} total via ${selectedMethod.label} for admin verification. Your Live Balance credits automatically upon approval.`
          : `Submitted ${formatCurrency(created.amount)} via ${selectedMethod.label} for admin verification. Your Live Balance credits automatically upon approval.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="deposit-modal-title"
        data-testid="deposit-modal"
        className="relative z-10 w-full max-w-[780px] max-h-[92vh] bg-[#222733] border border-white/[0.08] rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-6 pt-5 pb-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="deposit-modal-title"
              className="text-[19px] font-bold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Deposit
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#181c25] border border-white/[0.07] text-[11px] text-slate-300">
              <span>Live:</span>
              <span
                data-testid="deposit-modal-live-balance"
                className="font-mono tabular-nums font-semibold text-[#0caf52]"
              >
                {formatCurrency(liveBalance)}
              </span>
            </span>
            {accountMode === 'DEMO' && demoBalance < DEMO_REFILL_TARGET && (
              <button
                type="button"
                disabled={refilling}
                onClick={() => void handleDemoRefill()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 border border-[#38bdf8]/35 text-[11px] font-semibold text-[#38bdf8] cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${refilling ? 'animate-spin' : ''}`} />
                <span>Refill Demo</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close deposit modal"
            data-testid="close-deposit-modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dashed Divider matching Quotex modal */}
        <div className="mx-6 border-t border-dashed border-white/[0.14] shrink-0" />

        {availableMethods.length === 0 || !selectedMethod ? (
          <div className="p-6">
            <div
              data-testid="no-deposit-methods-banner"
              className="bg-[#181c25] border border-amber-400/30 rounded-xl p-5 flex items-start gap-3 text-xs text-slate-300"
            >
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">No Deposit Methods Currently Active</div>
                <p className="text-slate-400 mt-1">
                  All deposit channels have been temporarily paused by the platform administrator.
                </p>
              </div>
            </div>
          </div>
        ) : step === 'SELECT' ? (
          <div className="px-4 sm:px-6 py-4 sm:py-5 grid grid-cols-1 md:grid-cols-[232px_1fr] gap-4 sm:gap-5 flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
            {/* Left Sidebar Categories (2x2 grid on mobile, vertical column on desktop) */}
            <div className="grid grid-cols-2 md:flex md:flex-col gap-2 sm:gap-2.5 shrink-0">
              {CATEGORY_TABS.map((cat) => {
                const list = groupedMethods[cat.id];
                const isActive = activeCategory === cat.id;
                const previewItems = list.slice(0, 5);
                const overflowCount = Math.max(0, list.length - 5);

                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`deposit-category-${cat.id}`}
                    onClick={() => {
                      setActiveCategory(cat.id);
                      setShowHistory(false);
                    }}
                    aria-pressed={isActive}
                    className={`w-full rounded-[7px] px-3 py-2.5 md:px-4 md:py-3 text-left transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-[#0caf52] border-[#18c764] text-white shadow-[0_6px_18px_rgba(12,175,82,0.26)]'
                        : 'bg-[#2a303d] hover:bg-[#323949] border-white/[0.06] text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <CategoryGlyph tab={cat.id} active={isActive} />
                      <span className="text-[12px] md:text-[13px] font-bold tracking-wide uppercase truncate">
                        {cat.title}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] md:text-[12px] mt-0.5 ${
                        isActive ? 'text-white/90' : 'text-[#8e97a8]'
                      }`}
                    >
                      {list.length} methods
                    </div>

                    {list.length > 0 && (
                      <div className="flex items-center gap-1 md:gap-1.5 mt-2 md:mt-2.5 overflow-hidden">
                        {previewItems.map((pm, idx) => (
                          <span
                            key={pm.id}
                            className={`inline-flex items-center justify-center w-[18px] h-[18px] md:w-[20px] md:h-[20px] rounded-[3px] bg-white/95 p-[2px] shadow-2xs shrink-0 ${
                              idx >= 4 ? 'hidden sm:inline-flex' : ''
                            }`}
                          >
                            <PaymentMethodIcon method={pm} size="xs" />
                          </span>
                        ))}
                        {overflowCount > 0 && (
                          <span
                            className={`inline-flex items-center justify-center h-[18px] md:h-[20px] px-1.5 rounded-[3px] text-[10px] font-bold tabular-nums shrink-0 ${
                              isActive
                                ? 'bg-[#088a3f] text-white'
                                : 'bg-[#3c4354] text-slate-200'
                            }`}
                          >
                            +{overflowCount}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right Column White Payment Method Cards */}
            <div className="flex flex-col md:min-h-0 md:overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                <h3
                  data-testid="deposit-category-heading"
                  className="text-[14px] font-bold text-white"
                >
                  {activeCategoryMeta.heading} ({visibleCategoryMethods.length})
                </h3>
                {recentDeposits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowHistory((prev) => !prev)}
                    className="text-[11px] font-semibold text-[#38bdf8] hover:underline cursor-pointer"
                  >
                    {showHistory
                      ? 'Show Methods'
                      : `Recent Deposits (${recentDeposits.length})`}
                  </button>
                )}
              </div>

              {showHistory ? (
                <div className="flex flex-col gap-2 overflow-y-auto pr-1 max-h-[420px]">
                  {recentDeposits.map((dep) => (
                    <div
                      key={dep.id}
                      className="bg-[#181c25] border border-white/[0.08] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono tabular-nums font-semibold text-white flex flex-wrap items-center gap-1.5">
                          <span>
                            {formatCurrency(dep.amount)} · {dep.network}
                          </span>
                          {(dep.bonusAmount ?? 0) > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0caf52]/20 text-[#19e674]">
                              +{formatCurrency(dep.bonusAmount!)} ({dep.promoCode})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                          Ref: {dep.txHash}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          dep.status === 'APPROVED'
                            ? 'bg-[#0caf52]/15 text-[#0caf52]'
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
                    </div>
                  ))}
                </div>
              ) : visibleCategoryMethods.length === 0 ? (
                <div className="bg-[#181c25] border border-white/[0.06] rounded-lg p-6 text-center text-xs text-slate-400">
                  No active deposit methods in this category.
                </div>
              ) : (
                <div
                  data-testid="deposit-method-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 md:overflow-y-auto md:pr-1.5 md:max-h-[420px] content-start"
                >
                  {visibleCategoryMethods.map((method) => (
                    <button
                      key={method.id}
                      type="button"
                      data-testid={`deposit-method-${method.id}`}
                      onClick={() => handleSelectMethodCard(method)}
                      className="w-full h-[64px] bg-white hover:bg-[#f2f5f9] active:scale-[0.99] rounded-[6px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-all cursor-pointer text-left shadow-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PaymentMethodIcon method={method} size="md" />
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#181d27] truncate leading-snug">
                            {method.label}
                          </div>
                          <div className="text-[11px] font-medium text-[#7c8596] leading-tight mt-0.5 tabular-nums">
                            Min. ${method.minAmount.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#a3acb9] shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Step 2: Payment Details & Submission */
          <div className="px-6 py-5 overflow-y-auto flex flex-col gap-4 max-h-[78vh]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                data-testid="deposit-back-btn"
                onClick={() => {
                  setStep('SELECT');
                  setError(null);
                  setConfirmed(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2a303d] hover:bg-[#343b4b] border border-white/[0.08] text-xs font-semibold text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Payment Methods</span>
              </button>

              <div className="inline-flex items-center gap-2.5 bg-white text-[#181d27] rounded-md px-3 py-1.5 shadow-xs">
                <PaymentMethodIcon method={selectedMethod} size="sm" />
                <div className="leading-tight">
                  <div className="text-xs font-bold">{selectedMethod.label}</div>
                  <div className="text-[10px] text-[#6b7280]">{selectedMethod.networkName}</div>
                </div>
              </div>
            </div>

            {/* Wallet Address + QR Code */}
            <div className="bg-[#181c25] border border-white/[0.08] rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
              <div className="shrink-0 bg-white rounded-xl p-2 flex items-center justify-center w-[128px] h-[128px] overflow-hidden">
                {displayedQrSrc ? (
                  <img
                    src={displayedQrSrc}
                    alt={`${selectedMethod.label} deposit scanner`}
                    data-testid="deposit-qr-code"
                    data-scanner-type={customScannerUrl ? 'custom' : 'generated'}
                    onError={() => {
                      if (customScannerUrl) setScannerImgFailed(true);
                    }}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-600 font-mono">QR Ready</span>
                )}
              </div>

              <div className="flex-1 min-w-0 w-full flex flex-col gap-2">
                <div className="text-xs font-semibold text-slate-200">
                  Send {selectedMethod.label} to this destination
                </div>
                <div className="bg-[#222733] border border-white/[0.08] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                  <span
                    data-testid="deposit-wallet-address"
                    className="text-xs font-mono text-white break-all select-all"
                  >
                    {selectedMethod.address}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyAddress()}
                    aria-label="Copy deposit wallet address"
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-white cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-[#0caf52]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="text-[11px] text-slate-400">
                  Minimum deposit:{' '}
                  <span className="text-slate-200 font-mono">
                    {formatCurrency(selectedMethod.minAmount)}
                  </span>{' '}
                  · {selectedMethod.confirmations}
                </div>
              </div>
            </div>

            {/* Submission Form */}
            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
              <div>
                <label
                  htmlFor="deposit-modal-amount"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Deposit Amount (USD / Equivalent)
                </label>
                <div className="flex items-center bg-[#181c25] border border-white/[0.09] focus-within:border-[#0caf52]/70 rounded-xl px-4 h-11">
                  <span className="text-sm font-mono text-slate-400 mr-2">$</span>
                  <input
                    id="deposit-modal-amount"
                    type="number"
                    min={selectedMethod.minAmount}
                    max={100000}
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full bg-transparent text-sm font-mono tabular-nums font-semibold text-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-4 gap-2 mt-2">
                  {DEPOSIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(String(preset))}
                      className="py-1.5 rounded-lg bg-[#181c25] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-mono tabular-nums text-slate-200 cursor-pointer"
                    >
                      ${preset.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Deposit Bonus Promo Code (All Payment Methods) */}
              <div
                data-testid="deposit-promo-section"
                className="bg-[#181c25] border border-white/[0.08] rounded-xl p-3.5 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="deposit-modal-promo"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200"
                  >
                    <Tag className="w-3.5 h-3.5 text-[#0caf52]" aria-hidden="true" />
                    <span>Bonus Promo Code (Optional)</span>
                  </label>
                  <span className="text-[10px] font-medium text-slate-400">
                    Valid across all payment methods
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id="deposit-modal-promo"
                    type="text"
                    data-testid="deposit-promo-input"
                    value={promoCodeInput}
                    disabled={Boolean(appliedPromo) || promoLoading}
                    onChange={(e) => {
                      setPromoCodeInput(e.target.value.toUpperCase());
                      if (promoError) setPromoError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!appliedPromo) void handleApplyPromo();
                      }
                    }}
                    placeholder="Enter code (e.g. VIP50)"
                    className="flex-1 h-10 bg-[#222733] border border-white/[0.09] focus:border-[#0caf52]/70 disabled:opacity-75 rounded-lg px-3 text-xs font-mono uppercase text-white placeholder:text-slate-500 placeholder:normal-case focus:outline-none"
                  />
                  {appliedPromo ? (
                    <button
                      type="button"
                      data-testid="remove-deposit-promo-btn"
                      onClick={handleRemovePromo}
                      className="h-10 px-3.5 rounded-lg bg-[#ff1744]/15 hover:bg-[#ff1744]/25 border border-[#ff1744]/35 text-xs font-semibold text-[#ff6b81] cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={promoLoading || !promoCodeInput.trim()}
                      data-testid="apply-deposit-promo-btn"
                      onClick={() => void handleApplyPromo()}
                      className="h-10 px-4 rounded-lg bg-[#0caf52]/20 hover:bg-[#0caf52]/30 border border-[#0caf52]/45 disabled:opacity-45 text-xs font-bold text-[#19e674] cursor-pointer shrink-0"
                    >
                      {promoLoading ? 'Checking...' : 'Apply'}
                    </button>
                  )}
                </div>

                {(promoError || (appliedPromo && liveBonusEval && !liveBonusEval.ok)) && (
                  <div
                    role="alert"
                    data-testid="deposit-promo-error"
                    className="text-[11px] text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-2.5 py-1.5"
                  >
                    {promoError ?? (liveBonusEval && !liveBonusEval.ok ? liveBonusEval.error : '')}
                  </div>
                )}

                {appliedPromo && liveBonusEval?.ok && (
                  <div
                    data-testid="deposit-bonus-summary"
                    className="bg-[#0caf52]/10 border border-[#0caf52]/35 rounded-lg px-3 py-2.5 flex flex-col gap-1 text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#19e674]">
                      <span>PROMO APPLIED: {liveBonusEval.code}</span>
                      <span>+{liveBonusEval.bonusPercent}% BONUS</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-300 font-mono tabular-nums text-[11px]">
                      <span>Deposit Amount</span>
                      <span>{formatCurrency(parsedAmountNum)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[#19e674] font-mono tabular-nums text-[11px]">
                      <span>Bonus Credit (+{liveBonusEval.bonusPercent}%)</span>
                      <span>+{formatCurrency(liveBonusEval.bonusAmount)}</span>
                    </div>
                    <div className="border-t border-[#0caf52]/25 pt-1 mt-0.5 flex items-center justify-between text-white font-bold font-mono tabular-nums">
                      <span>Total Credited</span>
                      <span data-testid="deposit-total-credited">
                        {formatCurrency(liveBonusEval.totalAmount)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="deposit-modal-txid"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  {selectedMethod.kind === 'CUSTOM'
                    ? 'Transaction ID / Payment Reference'
                    : 'Transaction Hash (TxID)'}
                </label>
                <input
                  id="deposit-modal-txid"
                  type="text"
                  required
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder={
                    selectedMethod.kind === 'CUSTOM'
                      ? 'Enter payment reference / order ID / TrxID'
                      : selectedMethod.kind === 'TRC20'
                        ? 'e.g. 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
                        : 'e.g. 0x9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
                  }
                  className="w-full h-11 bg-[#181c25] border border-white/[0.09] focus:border-[#0caf52]/70 rounded-xl px-3.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2"
                >
                  {error}
                </div>
              )}

              {confirmed && (
                <div
                  role="status"
                  className="flex items-start gap-2 text-xs text-[#19e674] bg-[#0caf52]/15 border border-[#0caf52]/40 rounded-lg px-3 py-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{confirmed}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                data-testid="submit-deposit-btn"
                className="h-11 rounded-xl bg-[#0caf52] hover:bg-[#10c45d] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowDownToLine className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Submitting TxID...' : 'Submit Deposit for Verification'}</span>
              </button>
            </form>

            {recentDeposits.length > 0 && (
              <div className="border-t border-white/[0.08] pt-3.5 flex flex-col gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Your Recent Deposits
                </div>
                <div className="flex flex-col gap-1.5 max-h-32 overflow-y-auto">
                  {recentDeposits.slice(0, 4).map((dep) => (
                    <div
                      key={dep.id}
                      className="bg-[#181c25] border border-white/[0.07] rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono tabular-nums font-semibold text-white flex flex-wrap items-center gap-1.5">
                          <span>
                            {formatCurrency(dep.amount)} · {dep.network}
                          </span>
                          {(dep.bonusAmount ?? 0) > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0caf52]/20 text-[#19e674]">
                              +{formatCurrency(dep.bonusAmount!)} ({dep.promoCode})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate">
                          Ref: {dep.txHash}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          dep.status === 'APPROVED'
                            ? 'bg-[#0caf52]/15 text-[#19e674]'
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
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
