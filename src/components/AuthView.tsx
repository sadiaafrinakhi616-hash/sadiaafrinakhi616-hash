import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  MailCheck,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  COUNTRIES,
  validateLoginInput,
  validateSignupInput,
  type SavedAccountEntry,
} from '../shared/auth';
import {
  isValidOtpCodeFormat,
  normalizeOtpInput,
  type LoginSubmitResult,
  type OtpChallengePrompt,
} from '../shared/emailAlerts';
import { Logo } from './Logo';

export type AuthMode = 'login' | 'signup';

interface AuthViewProps {
  initialMode?: AuthMode;
  noticeMessage?: string | null;
  savedAccounts: SavedAccountEntry[];
  onLogin: (
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<LoginSubmitResult>;
  onVerifyLoginOtp: (challengeToken: string, otpCode: string) => Promise<void>;
  onResendLoginOtp: (challengeToken: string) => Promise<OtpChallengePrompt>;
  onRemoveSavedAccount: (userId: string) => void;
  onSignup: (params: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    country: string;
    rememberMe: boolean;
  }) => Promise<void>;
  onGoogleLogin?: (rememberMe: boolean) => Promise<void>;
  onCancelToTrade: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  noticeMessage = null,
  savedAccounts,
  onLogin,
  onVerifyLoginOtp,
  onResendLoginOtp,
  onRemoveSavedAccount,
  onSignup,
  onGoogleLogin,
  onCancelToTrade,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('United States');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [otpPrompt, setOtpPrompt] = useState<OtpChallengePrompt | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateEmailHint, setDuplicateEmailHint] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMode(initialMode);
    setOtpPrompt(null);
    setOtpCode('');
    setResendCooldown(0);
    setError(null);
    setDuplicateEmailHint(false);
  }, [initialMode]);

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

  const handleSwitchMode = (next: AuthMode) => {
    setMode(next);
    setOtpPrompt(null);
    setOtpCode('');
    setResendCooldown(0);
    setError(null);
    setDuplicateEmailHint(false);
  };

  const handleFillDemo = () => {
    setMode('login');
    setOtpPrompt(null);
    setOtpCode('');
    setEmail('demo@optiontrading.app');
    setPassword('DemoPass123!');
    setError(null);
    setDuplicateEmailHint(false);
  };

  const handleSelectSavedGmail = (entry: SavedAccountEntry) => {
    setMode('login');
    setOtpPrompt(null);
    setOtpCode('');
    setEmail(entry.email);
    setError(null);
    setDuplicateEmailHint(false);
    setTimeout(() => passwordInputRef.current?.focus(), 0);
  };

  const handleResendOtp = async () => {
    if (!otpPrompt || resendCooldown > 0 || resendingOtp) return;
    setError(null);
    setResendingOtp(true);
    try {
      const nextPrompt = await onResendLoginOtp(otpPrompt.challengeToken);
      setOtpPrompt(nextPrompt);
      setOtpCode('');
      setResendCooldown(nextPrompt.resendCooldownSeconds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend OTP code.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpPrompt) return;
    setError(null);
    if (!isValidOtpCodeFormat(otpCode)) {
      setError('Enter the 6-digit OTP code sent to your Gmail.');
      return;
    }
    setSubmitting(true);
    try {
      await onVerifyLoginOtp(otpPrompt.challengeToken, normalizeOtpInput(otpCode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDuplicateEmailHint(false);

    if (mode === 'login') {
      const check = validateLoginInput({ email, password });
      if (!check.valid) {
        setError(check.error);
        return;
      }
      setSubmitting(true);
      try {
        const result = await onLogin(email, password, rememberMe);
        if (result.otpRequired) {
          setOtpPrompt(result.prompt);
          setOtpCode('');
          setResendCooldown(result.prompt.resendCooldownSeconds);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const check = validateSignupInput({
      fullName,
      email,
      password,
      confirmPassword,
      country,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    try {
      await onSignup({ fullName, email, password, confirmPassword, country, rememberMe });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create account.';
      setError(msg);
      const lower = msg.toLowerCase();
      if (lower.includes('already') || lower.includes('exists') || lower.includes('registered')) {
        setDuplicateEmailHint(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-8 flex items-center justify-center bg-[#0b0e11]">
      <div className="w-full max-w-md bg-[#151a21] border border-white/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <Logo />
          <button
            type="button"
            onClick={onCancelToTrade}
            className="text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Back to Chart
          </button>
        </div>

        {otpPrompt ? (
          <form
            onSubmit={(e) => void handleVerifyOtpSubmit(e)}
            data-testid="login-otp-form"
            className="flex flex-col gap-4"
          >
            <div>
              {otpPrompt.deliveryMode === 'SENT' ? (
                <>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00c853] mb-1">
                    <MailCheck className="w-4 h-4" />
                    <span>Gmail OTP Verification</span>
                  </div>
                  <h1
                    className="text-2xl font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Enter Login OTP Code
                  </h1>
                  <p className="text-sm text-slate-400 mt-1">
                    We sent a 6-digit OTP code to {otpPrompt.maskedEmail}. Check your Gmail inbox or spam folder.
                  </p>
                </>
              ) : (
                <>
                  <div
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold mb-1 ${
                      otpPrompt.deliveryMode === 'PREVIEW_ONLY' ? 'text-amber-300' : 'text-[#ff6b81]'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>
                      {otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                        ? 'Email Delivery Not Configured on Host'
                        : 'Email Delivery Failed'}
                    </span>
                  </div>
                  <h1
                    className="text-2xl font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Enter Login OTP Code
                  </h1>
                  <p
                    className={`text-xs mt-2 rounded-lg border px-3 py-2 leading-relaxed ${
                      otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-100/90'
                        : 'border-[#ff1744]/35 bg-[#ff1744]/10 text-rose-100/90'
                    }`}
                  >
                    {otpPrompt.deliveryMode === 'PREVIEW_ONLY'
                      ? `No OTP email was sent to ${otpPrompt.maskedEmail}. Configure GMAIL_USER & GMAIL_APP_PASSWORD (or RESEND_API_KEY) and SESSION_SECRET in your hosting Environment Variables and redeploy.`
                      : `Delivery issue for ${otpPrompt.maskedEmail}: ${otpPrompt.emailError ?? 'Check email configuration.'}`}
                  </p>
                </>
              )}
            </div>

            <div>
              <label htmlFor="login-otp-code" className="block text-xs font-medium text-slate-300 mb-1.5">
                6-Digit Gmail OTP Code
              </label>
              <div className="relative flex items-center">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5" aria-hidden="true" />
                <input
                  ref={otpInputRef}
                  id="login-otp-code"
                  data-testid="login-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeOtpInput(e.target.value))}
                  placeholder="Enter 6-digit OTP"
                  className="w-full h-12 bg-[#0b0e11] border border-white/[0.12] focus:border-[#00c853] rounded-xl pl-10 pr-4 text-lg font-mono tracking-[0.3em] text-white placeholder:text-slate-500 placeholder:text-sm placeholder:tracking-normal focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                data-testid="auth-error-banner"
                className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2.5"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              data-testid="verify-login-otp-btn"
              className="h-12 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <MailCheck className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Verifying OTP...' : 'Verify OTP & Sign In'}</span>
            </button>

            <div className="flex items-center justify-between gap-3 pt-1">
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
                <span>Back to Login</span>
              </button>

              <button
                type="button"
                disabled={resendCooldown > 0 || resendingOtp}
                data-testid="resend-login-otp-btn"
                onClick={() => void handleResendOtp()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00c853] disabled:text-slate-500 hover:underline cursor-pointer disabled:cursor-not-allowed"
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
            <div>
              <h1
                className="text-2xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {mode === 'login' ? 'Sign in to your account' : 'Create your trading account'}
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                {mode === 'login'
                  ? 'Sign in with your Gmail and password. A 6-digit OTP code will be sent to your Gmail.'
                  : 'Register once with your username and Gmail. Each Gmail can register only one account.'}
              </p>
            </div>

            {noticeMessage && (
              <div className="text-xs text-slate-200 bg-[#0b0e11] border border-white/[0.1] rounded-xl px-3.5 py-2.5">
                {noticeMessage}
              </div>
            )}

            {/* Login / Sign Up Switcher */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 p-1 bg-[#0b0e11] border border-white/[0.08] rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => handleSwitchMode('login')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => handleSwitchMode('signup')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>

            {/* Previously Used Accounts on This Device (Gmail Pre-fill) */}
            {mode === 'login' && savedAccounts.length > 0 && (
              <div
                data-testid="saved-accounts-section"
                className="bg-[#0b0e11] border border-white/[0.09] rounded-xl p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#00c853]" aria-hidden="true" />
                    Saved Gmail Accounts
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {savedAccounts.map((saved, idx) => (
                    <div
                      key={saved.userId}
                      data-testid={`saved-account-card-${idx}`}
                      className="flex items-center justify-between gap-2 bg-[#151a21] border border-white/[0.08] rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">
                          {saved.fullName}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{saved.email}</div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`quick-login-btn-${idx}`}
                          onClick={() => handleSelectSavedGmail(saved)}
                          className="px-3 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00e676] text-[#04140a] text-xs font-bold cursor-pointer"
                        >
                          Use Gmail
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveSavedAccount(saved.userId)}
                          aria-label={`Remove saved account ${saved.email}`}
                          data-testid={`remove-saved-btn-${idx}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#ff1744] hover:bg-white/[0.05] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
              {mode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Username / Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your username or full name"
                      className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-country" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Country of Residence
                    </label>
                    <select
                      id="auth-country"
                      name="country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Gmail / Email Address
                </label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={passwordInputRef}
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                    className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    id="auth-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full h-11 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              )}

              <label
                htmlFor="auth-remember-me"
                className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none"
              >
                <input
                  id="auth-remember-me"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 bg-[#0b0e11] accent-[#00c853] cursor-pointer"
                />
                <span>Keep me signed in on this device across page refreshes</span>
              </label>

              {error && (
                <div
                  role="alert"
                  data-testid="auth-error-banner"
                  className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2.5 flex flex-col gap-2"
                >
                  <span>{error}</span>
                  {duplicateEmailHint && (
                    <button
                      type="button"
                      data-testid="switch-to-existing-login-btn"
                      onClick={() => {
                        handleSwitchMode('login');
                        setTimeout(() => passwordInputRef.current?.focus(), 0);
                      }}
                      className="self-start px-3 py-1.5 rounded-md bg-[#00c853] hover:bg-[#00e676] text-[#04140a] text-xs font-bold cursor-pointer"
                    >
                      Log in with {email} instead
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="h-12 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer mt-1"
              >
                {mode === 'login' ? (
                  <>
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Sending OTP...' : 'Continue & Send Gmail OTP'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
                  </>
                )}
              </button>

              {mode === 'login' && (
                <button
                  type="button"
                  onClick={handleFillDemo}
                  className="h-10 rounded-xl bg-[#0b0e11] hover:bg-white/[0.05] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Fill Demo Account (demo@optiontrading.app)
                </button>
              )}

              {onGoogleLogin && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    void onGoogleLogin(rememberMe).catch((err) => {
                      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
                    });
                  }}
                  className="h-11 rounded-xl bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.12] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                    />
                    <path
                      fill="#34A853"
                      d="M3.5 7.4l3.2 2.3C7.6 7.9 9.6 6.6 12 6.6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M12 21.6c2.6 0 4.8-.9 6.4-2.4l-3-2.4c-.8.5-1.9.9-3.4.9-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.6 3.2 4.9 5.5 8.8 5.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.5-2 3.1l3 2.4c1.8-1.6 2.8-4.1 2.8-7.8z"
                    />
                  </svg>
                  <span>Sign in via Google</span>
                </button>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
};
