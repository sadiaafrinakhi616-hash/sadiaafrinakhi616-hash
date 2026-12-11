import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  MailCheck,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatCurrency,
  getEligibleWithdrawalMethods,
  validateWithdrawalForMethod,
  type CryptoDepositRequest,
  type CryptoWithdrawalRequest,
  type PaymentMethodConfig,
  type WalletTransaction,
} from '../shared/trading';
import {
  isValidOtpCodeFormat,
  normalizeOtpInput,
  type OtpChallengePrompt,
} from '../shared/emailAlerts';
import { PaymentMethodIcon } from './PaymentMethodIcon';

interface WithdrawalModalProps {
  open: boolean;
  userEmail?: string | null;
  withdrawOtpEnabled?: boolean;
  liveBalance: number;
  paymentMethods: PaymentMethodConfig[];
  recentDeposits: CryptoDepositRequest[];
  liveTransactions?: WalletTransaction[];
  recentWithdrawals: CryptoWithdrawalRequest[];
  onClose: () => void;
  onOpenDeposit: () => void;
  onOpenLogin?: () => void;
  onRequestWithdrawOtp: (params: {
    methodId: string;
    network: string;
    amount: number;
    destinationAddress: string;
  }) => Promise<{ otpRequired: true; prompt: OtpChallengePrompt } | { otpRequired: false }>;
  onSubmitWithdrawal: (params: {
    methodId: string;
    network: string;
    amount: number;
    destinationAddress: string;
    otpChallengeToken: string;
    otpCode: string;
  }) => Promise<CryptoWithdrawalRequest>;
}

const WITHDRAW_PRESETS = [50, 100, 250, 500];

export const WithdrawalModal: React.FC<WithdrawalModalProps> = ({
  open,
  userEmail = null,
  withdrawOtpEnabled = false,
  liveBalance,
  paymentMethods,
  recentDeposits,
  liveTransactions = [],
  recentWithdrawals,
  onClose,
  onOpenDeposit,
  onOpenLogin,
  onRequestWithdrawOtp,
  onSubmitWithdrawal,
}) => {
  const availableMethods = useMemo(
    () => getEligibleWithdrawalMethods(paymentMethods, recentDeposits, liveTransactions),
    [paymentMethods, recentDeposits, liveTransactions]
  );

  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    () => availableMethods[0]?.id ?? ''
  );
  const [destinationAddress, setDestinationAddress] = useState('');
  const [amount, setAmount] = useState('100');

  const [otpPrompt, setOtpPrompt] = useState<OtpChallengePrompt | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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
    if (!open) return;
    setError(null);
    setConfirmed(null);
    setOtpPrompt(null);
    setOtpCode('');
    setResendCooldown(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (otpPrompt) {
      setTimeout(() => otpInputRef.current?.focus(), 0);
    }
  }, [otpPrompt]);

  if (!open) return null;

  const anyAdminWithdrawEnabled = paymentMethods.some((m) => m.enabled && m.allowWithdraw);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMethod) return;
    setError(null);
    setConfirmed(null);

    if (!userEmail) {
      setError('Please log in with your Gmail account before requesting a withdrawal OTP.');
      return;
    }

    const parsedAmount = Number(amount);
    const check = validateWithdrawalForMethod({
      method: selectedMethod,
      amount: parsedAmount,
      destinationAddress,
      liveBalance,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        methodId: selectedMethod.id,
        network: selectedMethod.kind === 'CUSTOM' ? selectedMethod.label : selectedMethod.kind,
        amount: check.normalizedAmount,
        destinationAddress: check.normalizedAddress,
      };
      if (!withdrawOtpEnabled) {
        const created = await onSubmitWithdrawal({
          ...payload,
          otpChallengeToken: '',
          otpCode: '',
        });
        setDestinationAddress('');
        setConfirmed(
          `Pending Withdraw submitted for ${formatCurrency(created.amount)} (${selectedMethod.label}).`
        );
        return;
      }
      const result = await onRequestWithdrawOtp(payload);
      if (!result.otpRequired) {
        const created = await onSubmitWithdrawal({
          ...payload,
          otpChallengeToken: '',
          otpCode: '',
        });
        setDestinationAddress('');
        setConfirmed(
          `Pending Withdraw submitted for ${formatCurrency(created.amount)} (${selectedMethod.label}).`
        );
        return;
      }
      setOtpPrompt(result.prompt);
      setOtpCode('');
      setResendCooldown(result.prompt.resendCooldownSeconds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit withdrawal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendWithdrawOtp = async () => {
    if (!selectedMethod || resendCooldown > 0 || resendingOtp) return;
    const parsedAmount = Number(amount);
    const check = validateWithdrawalForMethod({
      method: selectedMethod,
      amount: parsedAmount,
      destinationAddress,
      liveBalance,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }
    setError(null);
    setResendingOtp(true);
    try {
      const result = await onRequestWithdrawOtp({
        methodId: selectedMethod.id,
        network: selectedMethod.kind === 'CUSTOM' ? selectedMethod.label : selectedMethod.kind,
        amount: check.normalizedAmount,
        destinationAddress: check.normalizedAddress,
      });
      if (result.otpRequired) {
        setOtpPrompt(result.prompt);
        setOtpCode('');
        setResendCooldown(result.prompt.resendCooldownSeconds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend OTP code.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleConfirmWithdrawWithOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMethod || !otpPrompt) return;
    setError(null);
    setConfirmed(null);

    if (!isValidOtpCodeFormat(otpCode)) {
      setError('Enter the 6-digit OTP code sent to your Gmail.');
      return;
    }

    const parsedAmount = Number(amount);
    const check = validateWithdrawalForMethod({
      method: selectedMethod,
      amount: parsedAmount,
      destinationAddress,
      liveBalance,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    try {
      const created = await onSubmitWithdrawal({
        methodId: selectedMethod.id,
        network: selectedMethod.kind === 'CUSTOM' ? selectedMethod.label : selectedMethod.kind,
        amount: check.normalizedAmount,
        destinationAddress: check.normalizedAddress,
        otpChallengeToken: otpPrompt.challengeToken,
        otpCode: normalizeOtpInput(otpCode),
      });
      setOtpPrompt(null);
      setOtpCode('');
      setDestinationAddress('');
      setConfirmed(
        `Pending Withdraw submitted for ${formatCurrency(created.amount)} (${selectedMethod.label}). A Pending Withdraw confirmation email was sent to your Gmail.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit withdrawal.');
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
        aria-labelledby="withdraw-modal-title"
        data-testid="withdraw-modal"
        className="relative z-10 w-full max-w-[660px] max-h-[92vh] overflow-y-auto bg-[#222733] border border-white/[0.08] rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col"
      >
        <div className="px-6 pt-5 pb-4 flex items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="withdraw-modal-title"
              className="text-[19px] font-bold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Withdrawal
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#181c25] border border-white/[0.07] text-[11px] text-slate-300">
              <span>Available Live:</span>
              <span
                data-testid="withdraw-modal-live-balance"
                className="font-mono tabular-nums font-semibold text-[#0caf52]"
              >
                {formatCurrency(liveBalance)}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close withdrawal modal"
            data-testid="close-withdraw-modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mx-6 border-t border-dashed border-white/[0.14]" />

        <div className="px-6 py-5 flex flex-col gap-4">
          {!userEmail && (
            <div
              data-testid="withdraw-login-required-banner"
              className="bg-[#181c25] border border-amber-400/35 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200"
            >
              <div className="flex items-start gap-2.5">
                <MailCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-white">Gmail Login Required for Withdrawal OTP</div>
                  <p className="text-slate-400 mt-0.5">
                    Sign in with your Gmail account to receive your 6-digit withdrawal OTP and status updates.
                  </p>
                </div>
              </div>
              {onOpenLogin && (
                <button
                  type="button"
                  data-testid="withdraw-open-login-btn"
                  onClick={onOpenLogin}
                  className="shrink-0 px-3.5 py-2 rounded-lg bg-[#0caf52] hover:bg-[#10c45d] text-white text-xs font-bold cursor-pointer"
                >
                  Log In with Gmail
                </button>
              )}
            </div>
          )}

          {availableMethods.length === 0 || !selectedMethod ? (
            <div
              data-testid="no-withdraw-methods-banner"
              className="bg-[#181c25] border border-white/[0.09] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-300"
            >
              <div className="flex items-start gap-3">
                {anyAdminWithdrawEnabled ? (
                  <Lock className="w-4 h-4 text-[#0caf52] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold text-white text-sm">
                    {anyAdminWithdrawEnabled
                      ? 'Deposit Required to Unlock Withdrawal Method'
                      : 'No Withdrawal Methods Currently Active'}
                  </div>
                  <p className="text-slate-400 mt-1 leading-relaxed">
                    {anyAdminWithdrawEnabled
                      ? 'Whichever payment method you use to deposit (Binance Pay, bKash, Nagad, USDT, etc.) will automatically appear here for withdrawal.'
                      : 'All withdrawal channels are currently turned off by the platform administrator.'}
                  </p>
                </div>
              </div>
              {anyAdminWithdrawEnabled && (
                <button
                  type="button"
                  data-testid="withdraw-open-deposit-btn"
                  onClick={() => {
                    onClose();
                    onOpenDeposit();
                  }}
                  className="shrink-0 px-4 py-2.5 rounded-lg bg-[#0caf52] hover:bg-[#10c45d] text-white text-xs font-bold cursor-pointer"
                >
                  Go to Deposit
                </button>
              )}
            </div>
          ) : otpPrompt ? (
            <form
              onSubmit={(e) => void handleConfirmWithdrawWithOtp(e)}
              data-testid="withdraw-otp-form"
              className="bg-[#181c25] border border-white/[0.1] rounded-xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-full">
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      otpPrompt.deliveryMode === 'SENT'
                        ? 'text-[#19e674]'
                        : otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                          ? 'text-amber-300'
                          : 'text-[#ff6b81]'
                    }`}
                  >
                    {otpPrompt.deliveryMode === 'SENT' ? (
                      <MailCheck className="w-4 h-4" />
                    ) : (
                      <AlertCircle className="w-4 h-4" />
                    )}
                    <span>
                      {otpPrompt.deliveryMode === 'SENT'
                        ? 'Gmail Withdrawal Verification'
                        : otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                          ? 'Email Delivery Not Configured on Host'
                          : 'Withdrawal OTP Email Failed'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white mt-1">
                    Enter 6-Digit Withdrawal OTP Code
                  </h3>
                  <p
                    className={`text-xs mt-1.5 leading-relaxed ${
                      otpPrompt.deliveryMode === 'SENT'
                        ? 'text-slate-400'
                        : otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                          ? 'rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-amber-100/90'
                          : 'rounded-lg border border-[#ff1744]/35 bg-[#ff1744]/10 px-3 py-2 text-rose-100/90'
                    }`}
                  >
                    {otpPrompt.deliveryMode === 'SENT'
                      ? `OTP code sent to ${otpPrompt.maskedEmail}. Check your Gmail inbox to confirm this withdrawal.`
                      : otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                        ? `No OTP email was sent to ${otpPrompt.maskedEmail}. Configure GMAIL_USER & GMAIL_APP_PASSWORD (or RESEND_API_KEY) and SESSION_SECRET in your hosting Environment Variables and redeploy (or check Admin Panel → Email & OTP Alerts locally).`
                        : `Email error for ${otpPrompt.maskedEmail}: ${otpPrompt.emailError ?? 'Check email config.'}`}
                  </p>
                </div>
              </div>

              <div className="bg-[#222733] border border-white/[0.08] rounded-lg px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-slate-400">Amount:</span>{' '}
                  <span className="font-mono font-bold text-white">
                    {formatCurrency(Number(amount) || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Method:</span>{' '}
                  <span className="font-semibold text-white">{selectedMethod.label}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-400">To:</span>{' '}
                  <span className="font-mono text-slate-200">{destinationAddress}</span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="withdraw-otp-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  6-Digit Gmail OTP Code
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5" aria-hidden="true" />
                  <input
                    ref={otpInputRef}
                    id="withdraw-otp-input"
                    data-testid="withdraw-otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(normalizeOtpInput(e.target.value))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full h-12 bg-[#0b0e11] border border-white/[0.12] focus:border-[#0caf52] rounded-xl pl-10 pr-4 text-lg font-mono tracking-[0.3em] text-white placeholder:text-slate-500 placeholder:text-sm placeholder:tracking-normal focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                data-testid="confirm-withdraw-otp-btn"
                className="h-11 rounded-xl bg-[#0caf52] hover:bg-[#10c45d] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowUpFromLine className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Submitting Withdrawal...' : 'Verify OTP & Request Withdrawal'}</span>
              </button>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setOtpPrompt(null);
                    setOtpCode('');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit Withdrawal Details</span>
                </button>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || resendingOtp}
                  data-testid="resend-withdraw-otp-btn"
                  onClick={() => void handleResendWithdrawOtp()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#19e674] disabled:text-slate-500 hover:underline cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resendingOtp ? 'animate-spin' : ''}`} />
                  <span>
                    {resendingOtp
                      ? 'Sending...'
                      : resendCooldown > 0
                        ? `Resend OTP in ${resendCooldown}s`
                        : 'Resend OTP'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {liveBalance < selectedMethod.minAmount && (
                <div className="bg-[#181c25] border border-amber-400/35 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-200">
                    Minimum withdrawal for {selectedMethod.label} is{' '}
                    {formatCurrency(selectedMethod.minAmount)}.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDeposit();
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-[#0caf52] hover:bg-[#10c45d] text-white text-xs font-bold cursor-pointer"
                  >
                    Deposit Funds
                  </button>
                </div>
              )}

              {/* Deposited Method Selector */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-semibold text-white">
                    Your Deposited Withdrawal Methods ({availableMethods.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Matched from your deposit history
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {availableMethods.map((method) => {
                    const active = selectedMethod.id === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        data-testid={`withdraw-method-${method.id}`}
                        onClick={() => {
                          setSelectedMethodId(method.id);
                          setError(null);
                        }}
                        aria-pressed={active}
                        className={`w-full h-[64px] bg-white hover:bg-[#f2f5f9] rounded-[6px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer ${
                          active
                            ? 'ring-2 ring-[#0caf52] shadow-[0_0_0_3px_rgba(12,175,82,0.2)]'
                            : 'opacity-90 hover:opacity-100'
                        }`}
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
                        {active && (
                          <span className="w-5 h-5 rounded-full bg-[#0caf52] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={(e) => void handleRequestOtp(e)} className="flex flex-col gap-3.5">
                <div>
                  <label
                    htmlFor="withdraw-modal-address"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Your {selectedMethod.label}{' '}
                    {selectedMethod.kind === 'CUSTOM' ? 'Account / ID' : 'Wallet Address'}
                  </label>
                  <input
                    id="withdraw-modal-address"
                    type="text"
                    required
                    value={destinationAddress}
                    onChange={(e) => setDestinationAddress(e.target.value)}
                    placeholder={
                      selectedMethod.kind === 'TRC20'
                        ? 'TRC20 address starting with T...'
                        : selectedMethod.kind === 'BEP20'
                          ? 'BEP20 address starting with 0x...'
                          : 'Enter receiving wallet, Pay ID, or account number'
                    }
                    className="w-full h-11 bg-[#181c25] border border-white/[0.09] focus:border-[#0caf52]/70 rounded-xl px-3.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="withdraw-modal-amount"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Withdrawal Amount (USD / Equivalent)
                    </label>
                    <button
                      type="button"
                      onClick={() => setAmount(String(Math.floor(liveBalance * 100) / 100))}
                      className="text-[11px] font-semibold text-[#19e674] hover:underline cursor-pointer"
                    >
                      Max: {formatCurrency(liveBalance)}
                    </button>
                  </div>
                  <div className="flex items-center bg-[#181c25] border border-white/[0.09] focus-within:border-[#0caf52]/70 rounded-xl px-4 h-11">
                    <span className="text-sm font-mono text-slate-400 mr-2">$</span>
                    <input
                      id="withdraw-modal-amount"
                      type="number"
                      min={selectedMethod.minAmount}
                      step="0.01"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full bg-transparent text-sm font-mono tabular-nums font-semibold text-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-2">
                    {WITHDRAW_PRESETS.map((preset) => (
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
                    data-testid="withdraw-confirmed-banner"
                    className="flex items-start gap-2 text-xs text-[#19e674] bg-[#0caf52]/15 border border-[#0caf52]/40 rounded-lg px-3 py-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{confirmed}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !userEmail}
                  data-testid="submit-withdraw-btn"
                  className="h-11 rounded-xl bg-white hover:bg-slate-200 disabled:opacity-50 text-[#0b0e11] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {withdrawOtpEnabled ? (
                    <MailCheck className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {withdrawOtpEnabled
                      ? submitting
                        ? 'Sending Withdrawal OTP...'
                        : 'Send Gmail OTP & Continue'
                      : submitting
                        ? 'Submitting Withdrawal...'
                        : 'Submit Withdrawal Request'}
                  </span>
                </button>
              </form>
            </>
          )}

          {recentWithdrawals.length > 0 && (
            <div className="border-t border-white/[0.08] pt-3.5 flex flex-col gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Your Recent Withdrawals
              </div>
              <div className="flex flex-col gap-1.5 max-h-32 overflow-y-auto">
                {recentWithdrawals.slice(0, 4).map((wd) => (
                  <div
                    key={wd.id}
                    className="bg-[#181c25] border border-white/[0.07] rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono tabular-nums font-semibold text-white">
                        {formatCurrency(wd.amount)} · {wd.network}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        To: {wd.destinationAddress}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        wd.status === 'APPROVED'
                          ? 'bg-[#0caf52]/15 text-[#19e674]'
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
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
