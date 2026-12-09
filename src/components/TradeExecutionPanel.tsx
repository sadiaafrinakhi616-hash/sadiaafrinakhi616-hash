import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Clock,
  Minus,
  Plus,
} from 'lucide-react';
import {
  ASSET_MAP,
  EXPIRATION_OPTIONS,
  EXPIRATION_PRESET_GRID,
  calculatePayout,
  evaluateFloatingOutcome,
  formatAssetPrice,
  formatCountdown,
  formatCurrency,
  isForexMarketOpenUtc,
  isRealMarketSymbol,
  type AccountMode,
  type ActiveTrade,
  type AssetSymbol,
  type ClosedTrade,
  type ExpirationSeconds,
  type TradeDirection,
} from '../shared/trading';
import type { TickerQuote } from './AssetSelector';
import { CurrencyPairBadge } from './CurrencyPairBadge';
import {
  formatTimeWithOffset,
  getUiText,
  type PlatformLanguage,
} from '../utils/platformSettings';

interface TradeExecutionPanelProps {
  accountMode: AccountMode;
  selectedSymbol: AssetSymbol;
  payoutPercent?: number;
  livePrice: number;
  balance: number;
  durationSeconds: ExpirationSeconds;
  onChangeDuration: (seconds: ExpirationSeconds) => void;
  investment: number;
  onChangeInvestment: (amount: number) => void;
  onPlaceTrade: (direction: TradeDirection) => Promise<void>;
  isSubmitting: boolean;
  errorMessage: string | null;
  marketEnabled?: boolean;
  forexMarketOpen?: boolean;
  onSwitchToOtc?: () => void;
  onOpenMobileAssetPicker?: () => void;
  activeTrades?: ActiveTrade[];
  closedTrades?: ClosedTrade[];
  quotes?: Record<AssetSymbol, TickerQuote>;
  oneClickTrade?: boolean;
  timezoneOffsetMinutes?: number;
  language?: PlatformLanguage;
}

function formatDurationClock(seconds: ExpirationSeconds): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationHms(seconds: ExpirationSeconds): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getPairCodes(symbol: AssetSymbol, pair: string): { base: string; quote: string } {
  const configured = ASSET_MAP[symbol];
  if (configured) return { base: configured.base, quote: configured.quote };
  const slashMatch = pair.match(/([A-Z]{2,5})\s*\/\s*([A-Z]{2,5})/);
  if (slashMatch) return { base: slashMatch[1], quote: slashMatch[2] };
  return { base: pair.slice(0, 3).toUpperCase() || 'FX', quote: 'USD' };
}

export const TradeExecutionPanel: React.FC<TradeExecutionPanelProps> = ({
  accountMode,
  selectedSymbol,
  payoutPercent,
  livePrice,
  balance,
  durationSeconds,
  onChangeDuration,
  investment,
  onChangeInvestment,
  onPlaceTrade,
  isSubmitting,
  errorMessage,
  marketEnabled = true,
  forexMarketOpen = isForexMarketOpenUtc().open,
  onSwitchToOtc,
  onOpenMobileAssetPicker,
  activeTrades = [],
  closedTrades = [],
  quotes,
  oneClickTrade = true,
  timezoneOffsetMinutes = 0,
  language = 'en',
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pendingTrade, setPendingTrade] = useState(false);
  const [confirmDirection, setConfirmDirection] = useState<TradeDirection | null>(null);
  const [mobileTimeMenuOpen, setMobileTimeMenuOpen] = useState(false);
  const [desktopTimeMenuOpen, setDesktopTimeMenuOpen] = useState(false);
  const [mobileStepSize, setMobileStepSize] = useState<1 | 10>(10);
  const [desktopHistoryTab, setDesktopHistoryTab] = useState<'trades' | 'history'>('trades');
  const [expandedTradeId, setExpandedTradeId] = useState<string | null>(null);

  const labels = getUiText(language);

  useEffect(() => {
    if (oneClickTrade) {
      setConfirmDirection(null);
    }
  }, [oneClickTrade]);

  const handleActionClick = (dir: TradeDirection) => {
    if (oneClickTrade) {
      setConfirmDirection(null);
      void onPlaceTrade(dir);
      return;
    }
    setConfirmDirection(dir);
  };

  const asset = ASSET_MAP[selectedSymbol];
  const effectivePayout = payoutPercent ?? asset.payoutPercent;
  const payout = calculatePayout(investment, effectivePayout);
  const isRealPair = isRealMarketSymbol(selectedSymbol);
  const isRealWeekendClosed = isRealPair && !forexMarketOpen;

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const currentClock = new Date(nowMs).toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const targetClock = new Date(nowMs + durationSeconds * 1000).toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const handleStep = (delta: number) => {
    const next = Math.max(1, Math.min(50000, Math.round((investment + delta) * 100) / 100));
    onChangeInvestment(next);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[^0-9.]/g, '');
    if (raw === '') {
      onChangeInvestment(0);
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      onChangeInvestment(Math.min(50000, parsed));
    }
  };

  const handleMobileSwitchStep = () => {
    setMobileStepSize((prev) => (prev === 10 ? 1 : 10));
  };

  const handleStepDuration = (dir: -1 | 1) => {
    const idx = EXPIRATION_OPTIONS.findIndex((o) => o.seconds === durationSeconds);
    const currentIdx = idx >= 0 ? idx : 0;
    const nextIdx = (currentIdx + dir + EXPIRATION_OPTIONS.length) % EXPIRATION_OPTIONS.length;
    onChangeDuration(EXPIRATION_OPTIONS[nextIdx].seconds);
  };

  const canAfford =
    marketEnabled &&
    !isRealWeekendClosed &&
    investment >= 1 &&
    investment <= balance &&
    livePrice > 0;

  return (
    <>
      {/* Mobile Compact Bottom Trade Control Dock (< lg) */}
      <aside
        aria-label="Mobile Trade Execution Dock"
        data-testid="mobile-trade-dock"
        className="relative flex lg:hidden w-full shrink-0 bg-[#12161f] border-t border-white/[0.08] px-3 pt-2.5 pb-2.5 flex-col gap-2 z-20"
      >
        {(errorMessage || !marketEnabled || isRealWeekendClosed) && (
          <div
            role="alert"
            className="absolute bottom-full left-3 right-3 mb-1.5 z-30 shadow-xl text-[11px] text-[#ff6b81] bg-[#1a131c]/95 border border-[#ff1744]/40 rounded-md px-2.5 py-1.5 flex items-center justify-between gap-2"
          >
            <span className="truncate">
              {errorMessage ||
                (isRealWeekendClosed
                  ? 'Market Closed (Weekend) — Switch to OTC'
                  : `${asset.pair} is currently paused.`)}
            </span>
            {isRealWeekendClosed && onSwitchToOtc && (
              <button
                type="button"
                onClick={onSwitchToOtc}
                className="shrink-0 px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold cursor-pointer"
              >
                OTC
              </button>
            )}
          </div>
        )}

        {/* Row 1: Asset & Payout Selector + PENDING TRADE toggle switch */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenMobileAssetPicker}
            data-testid="mobile-asset-selector-trigger"
            aria-label={`Change trading pair, currently ${asset.pair}`}
            className="flex items-center gap-1.5 min-w-0 py-0.5 px-1.5 -ml-1.5 rounded-lg hover:bg-white/[0.06] active:bg-white/[0.09] transition-colors cursor-pointer"
          >
            <CurrencyPairBadge base={asset.base} quote={asset.quote} size="sm" />
            <span className="text-xs font-bold text-white truncate">{asset.pair}</span>
            <span className="px-1.5 py-0.5 rounded bg-[#00c853]/15 text-[#00c853] font-mono tabular-nums text-[11px] font-bold shrink-0">
              {effectivePayout}%
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={pendingTrade}
            data-testid="mobile-pending-trade-toggle"
            onClick={() => setPendingTrade((prev) => !prev)}
            className="inline-flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              Pending Trade
            </span>
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors ${
                pendingTrade
                  ? 'bg-[#00c853] border-[#00c853]'
                  : 'bg-[#2c374b] border-white/15'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
                  pendingTrade
                    ? 'translate-x-[18px] bg-white'
                    : 'translate-x-[3px] bg-slate-200'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Row 2: 2-Column Time Box + Investment Stepper with SWITCH */}
        <div className="grid grid-cols-2 gap-[10px]">
          {/* Left: Time Input Box */}
          <div className="relative">
            <button
              type="button"
              data-testid="mobile-time-picker-btn"
              onClick={() => setMobileTimeMenuOpen((prev) => !prev)}
              aria-expanded={mobileTimeMenuOpen}
              className="w-full h-[43px] bg-[#161b26] hover:bg-[#1b2230] border border-white/[0.09] rounded-lg px-2.5 flex items-center justify-between gap-1.5 cursor-pointer transition-colors"
            >
              <div className="flex flex-col items-start leading-none">
                <span className="text-[9px] uppercase tracking-wider text-slate-400">Time</span>
                <span className="text-[14px] font-mono tabular-nums font-bold text-white mt-0.5 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                  {formatDurationClock(durationSeconds)}
                </span>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  mobileTimeMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {mobileTimeMenuOpen && (
              <div
                data-testid="mobile-time-menu"
                className="absolute left-0 bottom-full mb-1.5 w-[264px] bg-[#252b38] border border-white/[0.14] rounded-xl p-2 shadow-2xl z-30 flex flex-col gap-1.5"
              >
                <div className="grid grid-cols-4 gap-1.5">
                  {EXPIRATION_PRESET_GRID.slice(0, 8).map((opt) => {
                    const active = durationSeconds === opt.seconds;
                    return (
                      <button
                        key={`mob-dur-${opt.seconds}`}
                        type="button"
                        onClick={() => {
                          onChangeDuration(opt.seconds);
                          setMobileTimeMenuOpen(false);
                        }}
                        className={`h-9 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#363d4d] text-slate-100 hover:bg-[#434c60]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {EXPIRATION_PRESET_GRID.slice(8, 11).map((opt) => {
                    const active = durationSeconds === opt.seconds;
                    return (
                      <button
                        key={`mob-dur-${opt.seconds}`}
                        type="button"
                        onClick={() => {
                          onChangeDuration(opt.seconds);
                          setMobileTimeMenuOpen(false);
                        }}
                        className={`h-9 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#363d4d] text-slate-100 hover:bg-[#434c60]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {EXPIRATION_PRESET_GRID.slice(11, 13).map((opt) => {
                    const active = durationSeconds === opt.seconds;
                    return (
                      <button
                        key={`mob-dur-${opt.seconds}`}
                        type="button"
                        onClick={() => {
                          onChangeDuration(opt.seconds);
                          setMobileTimeMenuOpen(false);
                        }}
                        className={`h-9 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#363d4d] text-slate-100 hover:bg-[#434c60]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: Investment Stepper (- | amount | +) with SWITCH label */}
          <div className="relative h-[43px] bg-[#161b26] border border-white/[0.09] focus-within:border-[#00c853]/60 rounded-lg flex items-center overflow-hidden">
            <button
              type="button"
              onClick={() => handleStep(-mobileStepSize)}
              aria-label={`Decrease investment by $${mobileStepSize}`}
              className="w-9 h-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <div className="flex-1 min-w-0 flex flex-col items-center justify-center leading-none">
              <button
                type="button"
                onClick={handleMobileSwitchStep}
                data-testid="mobile-investment-switch"
                title="Switch +/- step between $1 and $10"
                className="text-[8.5px] font-bold uppercase tracking-wider text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                SWITCH (±${mobileStepSize})
              </button>
              <div className="flex items-center justify-center w-full mt-0.5">
                <span className="text-[12px] font-mono text-slate-400 mr-0.5">$</span>
                <input
                  id="mobile-trade-investment-input"
                  aria-label="Mobile Investment"
                  type="text"
                  inputMode="decimal"
                  value={investment === 0 ? '' : String(investment)}
                  onChange={handleInputChange}
                  placeholder="100"
                  className="w-14 bg-transparent text-center text-[14px] font-mono tabular-nums font-bold text-white focus:outline-none leading-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleStep(mobileStepSize)}
              aria-label={`Increase investment by $${mobileStepSize}`}
              className="w-9 h-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 3: Payout Label + Dotted Divider + Highlighted Payout Value */}
        <div className="flex items-center text-xs px-0.5">
          <span className="text-slate-400 font-medium shrink-0">
            {labels.payout} {pendingTrade ? '(Target Mode)' : ''}
          </span>
          <span
            aria-hidden="true"
            className="flex-1 border-b border-dotted border-white/20 mx-2 translate-y-[1px]"
          />
          <span
            data-testid="mobile-payout-value"
            className="font-mono tabular-nums font-bold text-[13px] text-[#00c853] shrink-0"
          >
            {payout.totalReturn.toFixed(2)} $
          </span>
        </div>

        {!oneClickTrade && confirmDirection && (
          <div
            data-testid="mobile-trade-confirm-bar"
            className="flex items-center justify-between gap-2 rounded-lg bg-[#161b26] border border-sky-500/35 px-2.5 py-2 text-xs"
          >
            <span className="font-semibold text-white">
              Confirm {confirmDirection === 'UP' ? labels.buy : labels.sell} ${investment}?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDirection(null)}
                className="px-2.5 py-1 rounded bg-white/10 text-slate-300 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting || !canAfford}
                onClick={() => {
                  const dir = confirmDirection;
                  setConfirmDirection(null);
                  void onPlaceTrade(dir);
                }}
                className={`px-2.5 py-1 rounded font-bold text-white cursor-pointer ${
                  confirmDirection === 'UP' ? 'bg-[#00c853]' : 'bg-[#ff1744]'
                }`}
              >
                Confirm
              </button>
            </div>
          </div>
        )}

        {/* Row 4: 2 Equal Action Buttons (Buy ↑ | Sell ↓) */}
        <div className="grid grid-cols-2 gap-[10px]">
          <button
            type="button"
            disabled={isSubmitting || !canAfford}
            onClick={() => handleActionClick('UP')}
            data-testid="mobile-buy-btn"
            className="h-[46px] px-3.5 rounded-[8px] bg-[#00c853] hover:bg-[#00db5b] active:scale-[0.985] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-[15px] flex items-center justify-between transition-all cursor-pointer shadow-md shadow-[#00c853]/15"
          >
            <span>{labels.buy}</span>
            <span className="w-5 h-5 rounded-full bg-white/25 flex items-center justify-center shrink-0">
              <ArrowUp className="w-3 h-3 stroke-[2.75]" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            disabled={isSubmitting || !canAfford}
            onClick={() => handleActionClick('DOWN')}
            data-testid="mobile-sell-btn"
            className="h-[46px] px-3.5 rounded-[8px] bg-[#ff4757] hover:bg-[#ff5b69] active:scale-[0.985] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-[15px] flex items-center justify-between transition-all cursor-pointer shadow-md shadow-[#ff4757]/15"
          >
            <span>{labels.sell}</span>
            <span className="w-5 h-5 rounded-full bg-white/25 flex items-center justify-center shrink-0">
              <ArrowDown className="w-3 h-3 stroke-[2.75]" aria-hidden="true" />
            </span>
          </button>
        </div>
      </aside>

      {/* Desktop Right-Hand Quotex Trade Execution & Docked Trade History Panel (lg+) */}
      <aside
        aria-label="Trade Execution Panel"
        className="hidden lg:flex w-[262px] 2xl:w-[292px] shrink-0 bg-[#1a202c] border-l border-white/[0.07] flex-col min-h-0"
      >
        {/* Top Ticket Controls */}
        <div className="p-3 2xl:p-3.5 flex flex-col gap-2.5 2xl:gap-3 shrink-0">
          {/* Asset Pair & Payout Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CurrencyPairBadge base={asset.base} quote={asset.quote} size="sm" />
              <span className="text-[13px] font-bold text-white truncate">{asset.pair}</span>
            </div>
            <span className="text-sm font-mono tabular-nums font-bold text-white shrink-0">
              {effectivePayout}%
            </span>
          </div>

          {/* Pending Trade Row */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={pendingTrade}
              onClick={() => setPendingTrade((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                <Clock className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                PENDING TRADE
              </span>
              <span
                className={`relative inline-flex h-[18px] w-8 items-center rounded-full border transition-colors ${
                  pendingTrade
                    ? 'bg-[#0ea5e9] border-[#0ea5e9]'
                    : 'bg-[#252d3d] border-white/15'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full transition-transform ${
                    pendingTrade
                      ? 'translate-x-[15px] bg-white'
                      : 'translate-x-[2px] bg-slate-300'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Time Box (Quotex Outlined Field + SWITCH TIME + Preset Grid Popover) */}
          <div className="relative flex flex-col items-center gap-1">
            <div className="relative w-full">
              <span className="absolute -top-2 left-2.5 px-1 bg-[#1a202c] text-[10px] font-medium text-slate-400 z-10">
                Time
              </span>
              <div className="h-[38px] 2xl:h-[42px] w-full rounded-[7px] border border-white/[0.14] bg-[#151a24] flex items-center justify-between px-1.5">
                <button
                  type="button"
                  onClick={() => handleStepDuration(-1)}
                  aria-label="Decrease expiration time"
                  className="w-6 h-6 2xl:w-7 2xl:h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Minus className="w-3 2xl:w-3.5 h-3 2xl:h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="desktop-time-value"
                  aria-expanded={desktopTimeMenuOpen}
                  onClick={() => setDesktopTimeMenuOpen((prev) => !prev)}
                  title="Select expiration preset"
                  className="flex-1 h-full flex items-center justify-center text-[13px] 2xl:text-sm font-mono tabular-nums font-bold text-white hover:text-sky-300 transition-colors cursor-pointer"
                >
                  {formatDurationHms(durationSeconds)}
                </button>
                <button
                  type="button"
                  onClick={() => handleStepDuration(1)}
                  aria-label="Increase expiration time"
                  className="w-6 h-6 2xl:w-7 2xl:h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3 2xl:w-3.5 h-3 2xl:h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <button
              type="button"
              data-testid="desktop-switch-time"
              aria-expanded={desktopTimeMenuOpen}
              onClick={() => setDesktopTimeMenuOpen((prev) => !prev)}
              className="text-[10px] font-bold uppercase tracking-wider text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              SWITCH TIME
            </button>

            {desktopTimeMenuOpen && (
              <div
                data-testid="desktop-time-menu"
                className="absolute left-0 right-0 top-full mt-1.5 bg-[#252b38] border border-white/[0.12] rounded-xl p-2 shadow-2xl z-30 flex flex-col gap-1.5"
              >
                <div className="grid grid-cols-4 gap-1.5">
                  {EXPIRATION_PRESET_GRID.slice(0, 8).map((opt) => {
                    const active = durationSeconds === opt.seconds;
                    return (
                      <button
                        key={`desk-dur-${opt.seconds}`}
                        type="button"
                        data-testid={`desktop-time-preset-${opt.seconds}`}
                        onClick={() => {
                          onChangeDuration(opt.seconds);
                          setDesktopTimeMenuOpen(false);
                        }}
                        className={`h-9 rounded-md text-[11px] font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#363d4d] text-slate-100 hover:bg-[#434c60]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {EXPIRATION_PRESET_GRID.slice(8, 11).map((opt) => {
                    const active = durationSeconds === opt.seconds;
                    return (
                      <button
                        key={`desk-dur-${opt.seconds}`}
                        type="button"
                        data-testid={`desktop-time-preset-${opt.seconds}`}
                        onClick={() => {
                          onChangeDuration(opt.seconds);
                          setDesktopTimeMenuOpen(false);
                        }}
                        className={`h-9 rounded-md text-[11px] font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#363d4d] text-slate-100 hover:bg-[#434c60]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {EXPIRATION_PRESET_GRID.slice(11, 13).map((opt) => {
                    const active = durationSeconds === opt.seconds;
                    return (
                      <button
                        key={`desk-dur-${opt.seconds}`}
                        type="button"
                        data-testid={`desktop-time-preset-${opt.seconds}`}
                        onClick={() => {
                          onChangeDuration(opt.seconds);
                          setDesktopTimeMenuOpen(false);
                        }}
                        className={`h-9 rounded-md text-[11px] font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#363d4d] text-slate-100 hover:bg-[#434c60]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Investment Box (Quotex Outlined Field + SWITCH) */}
          <div className="flex flex-col items-center gap-1">
            <div className="relative w-full">
              <span className="absolute -top-2 left-2.5 px-1 bg-[#1a202c] text-[10px] font-medium text-slate-400">
                Investment
              </span>
              <div className="h-[38px] 2xl:h-[42px] w-full rounded-[7px] border border-white/[0.14] focus-within:border-[#00c853]/60 bg-[#151a24] flex items-center justify-between px-1.5">
                <button
                  type="button"
                  onClick={() => handleStep(-mobileStepSize)}
                  aria-label={`Decrease investment by $${mobileStepSize}`}
                  className="w-6 h-6 2xl:w-7 2xl:h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Minus className="w-3 2xl:w-3.5 h-3 2xl:h-3.5" aria-hidden="true" />
                </button>
                <div className="flex items-center justify-center gap-0.5 min-w-0">
                  <input
                    id="trade-investment-input"
                    aria-label="Investment"
                    type="text"
                    inputMode="decimal"
                    value={investment === 0 ? '' : String(investment)}
                    onChange={handleInputChange}
                    placeholder="100"
                    className="w-14 2xl:w-16 bg-transparent text-right text-[13px] 2xl:text-sm font-mono tabular-nums font-bold text-white focus:outline-none"
                  />
                  <span className="text-[13px] 2xl:text-sm font-mono font-bold text-slate-300 mr-1">$</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleStep(mobileStepSize)}
                  aria-label={`Increase investment by $${mobileStepSize}`}
                  className="w-6 h-6 2xl:w-7 2xl:h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3 2xl:w-3.5 h-3 2xl:h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <button
              type="button"
              data-testid="desktop-investment-switch"
              onClick={handleMobileSwitchStep}
              className="text-[10px] font-bold uppercase tracking-wider text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              SWITCH (±${mobileStepSize})
            </button>
          </div>

          {/* Dotted Payout Row */}
          <div
            data-testid="payout-calculator"
            className="flex items-baseline justify-between gap-1 text-xs pt-0.5"
          >
            <span className="text-slate-400 font-medium shrink-0">{labels.payout}</span>
            <span className="flex-1 border-b border-dotted border-white/20 mx-1" aria-hidden="true" />
            <span className="font-mono tabular-nums font-bold text-sm text-white shrink-0">
              {payout.totalReturn % 1 === 0
                ? payout.totalReturn.toFixed(0)
                : payout.totalReturn.toFixed(2)}{' '}
              $
            </span>
          </div>

          {(errorMessage || !marketEnabled || isRealWeekendClosed) && (
            <div
              role="alert"
              className="text-[11px] text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
            >
              <span>
                {errorMessage ||
                  (isRealWeekendClosed
                    ? 'Market Closed (Weekend)'
                    : `${asset.pair} is paused.`)}
              </span>
              {isRealWeekendClosed && onSwitchToOtc && (
                <button
                  type="button"
                  onClick={onSwitchToOtc}
                  className="shrink-0 px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold cursor-pointer"
                >
                  OTC
                </button>
              )}
            </div>
          )}

          {!oneClickTrade && confirmDirection && (
            <div
              data-testid="desktop-trade-confirm-bar"
              className="rounded-lg bg-[#151a24] border border-sky-500/35 p-2.5 flex flex-col gap-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Confirm order</span>
                <span
                  className={`font-bold font-mono ${
                    confirmDirection === 'UP' ? 'text-[#00c853]' : 'text-[#ff3b30]'
                  }`}
                >
                  {confirmDirection === 'UP' ? labels.buy : labels.sell} · ${investment}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="confirm-trade-cancel-btn"
                  onClick={() => setConfirmDirection(null)}
                  className="h-8 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-trade-submit-btn"
                  disabled={isSubmitting || !canAfford}
                  onClick={() => {
                    const dir = confirmDirection;
                    setConfirmDirection(null);
                    void onPlaceTrade(dir);
                  }}
                  className={`h-8 rounded-md font-bold text-white cursor-pointer ${
                    confirmDirection === 'UP'
                      ? 'bg-[#00c853] hover:bg-[#00db5b]'
                      : 'bg-[#ff3b30] hover:bg-[#ff5147]'
                  }`}
                >
                  Confirm
                </button>
              </div>
            </div>
          )}

          {/* Quotex Buy / Sell Stacked Buttons */}
          <div className="flex flex-col gap-1.5 2xl:gap-2">
            <button
              type="button"
              disabled={isSubmitting || !canAfford}
              onClick={() => handleActionClick('UP')}
              data-testid="desktop-buy-btn"
              className="h-[42px] 2xl:h-[46px] px-3 2xl:px-3.5 rounded-[7px] bg-[#00c853] hover:bg-[#00db5b] active:scale-[0.985] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-[14px] 2xl:text-[15px] flex items-center justify-between transition-all cursor-pointer shadow-md shadow-[#00c853]/15"
            >
              <span>{labels.buy}</span>
              <span className="w-5 h-5 2xl:w-6 2xl:h-6 rounded-full bg-white/20 flex items-center justify-center">
                <ArrowUp className="w-3 2xl:w-3.5 h-3 2xl:h-3.5 stroke-[2.75]" aria-hidden="true" />
              </span>
            </button>

            <button
              type="button"
              disabled={isSubmitting || !canAfford}
              onClick={() => handleActionClick('DOWN')}
              data-testid="desktop-sell-btn"
              className="h-[42px] 2xl:h-[46px] px-3 2xl:px-3.5 rounded-[7px] bg-[#ff3b30] hover:bg-[#ff5147] active:scale-[0.985] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-[14px] 2xl:text-[15px] flex items-center justify-between transition-all cursor-pointer shadow-md shadow-[#ff3b30]/15"
            >
              <span>{labels.sell}</span>
              <span className="w-5 h-5 2xl:w-6 2xl:h-6 rounded-full bg-white/20 flex items-center justify-center">
                <ArrowDown className="w-3 2xl:w-3.5 h-3 2xl:h-3.5 stroke-[2.75]" aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Docked Quotex Trades & History Panel */}
        <div
          aria-label="Trades History"
          data-testid="desktop-right-history"
          className="flex-1 min-h-0 flex flex-col border-t border-white/[0.08] bg-[#141821]"
        >
          {/* 2-Tab Header: Trades (active) | History Clock (closed) */}
          <div role="tablist" aria-label="Trade history tabs" className="grid grid-cols-2 border-b border-white/[0.07] shrink-0">
            <button
              type="button"
              role="tab"
              aria-selected={desktopHistoryTab === 'trades'}
              data-testid="desktop-tab-trades"
              onClick={() => setDesktopHistoryTab('trades')}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer border-b-2 ${
                desktopHistoryTab === 'trades'
                  ? 'border-[#3b82f6] text-white bg-white/[0.03]'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <span>Trades</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-mono tabular-nums text-slate-200">
                {activeTrades.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-label={`Closed Trades ${closedTrades.length}`}
              aria-selected={desktopHistoryTab === 'history'}
              data-testid="desktop-tab-history"
              onClick={() => setDesktopHistoryTab('history')}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer border-b-2 ${
                desktopHistoryTab === 'history'
                  ? 'border-[#3b82f6] text-white bg-white/[0.03]'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-mono tabular-nums text-slate-200">
                {closedTrades.length}
              </span>
            </button>
          </div>

          {/* Scrollable Compact Trade Rows */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/[0.05]">
            {desktopHistoryTab === 'trades' ? (
              <>
                {activeTrades.map((trade) => {
                  const pairCodes = getPairCodes(trade.symbol, trade.pair);
                  const spotPrice = quotes?.[trade.symbol]?.price ?? trade.entryPrice;
                  const floating = evaluateFloatingOutcome(
                    trade.direction,
                    trade.entryPrice,
                    spotPrice,
                    trade.amount,
                    trade.payoutPercent
                  );
                  const remainingMs = Math.max(0, trade.expiresAt - nowMs);
                  const isUp = trade.direction === 'UP';
                  const isExpanded = expandedTradeId === trade.id;

                  return (
                    <div key={trade.id} className="bg-[#141821] hover:bg-white/[0.02] transition-colors">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTradeId((prev) => (prev === trade.id ? null : trade.id))
                        }
                        className="w-full px-3 py-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                            <CurrencyPairBadge
                              base={pairCodes.base}
                              quote={pairCodes.quote}
                              size="sm"
                            />
                            <span className="text-xs font-bold text-white truncate">
                              {trade.pair}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
                            {remainingMs >= 3600_000
                              ? formatCountdown(remainingMs)
                              : `00:${formatCountdown(remainingMs)}`}
                          </span>
                        </div>

                        <div className="flex items-center justify-between mt-1 pl-4 text-[11px] font-mono tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              isUp ? 'text-[#00c853]' : 'text-[#ff3b30]'
                            }`}
                          >
                            {isUp ? '↑' : '↓'} {trade.amount} $
                          </span>
                          <span
                            className={`font-bold ${
                              floating.outcome === 'WON'
                                ? 'text-[#00c853]'
                                : floating.outcome === 'LOST'
                                  ? 'text-[#ff3b30]'
                                  : 'text-slate-300'
                            }`}
                          >
                            {floating.outcome === 'WON'
                              ? formatCurrency(trade.amount + floating.profitLoss)
                              : '$0.00'}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-2 pt-0.5 text-[10px] font-mono text-slate-400 flex items-center justify-between">
                          <span>
                            Entry: {formatAssetPrice(trade.entryPrice, trade.symbol)} → Spot:{' '}
                            <span className="text-slate-200">
                              {formatAssetPrice(spotPrice, trade.symbol)}
                            </span>
                          </span>
                          <span className="uppercase font-bold text-sky-400">LIVE</span>
                        </div>
                      )}
                    </div>
                  );
                })}

                {activeTrades.length === 0 && closedTrades.length === 0 && (
                  <div className="px-4 py-8 text-center text-xs text-slate-400">
                    No active trades. Click Buy or Sell above to open a position.
                  </div>
                )}

                {activeTrades.length === 0 && closedTrades.length > 0 && (
                  <>
                    {closedTrades.slice(0, 12).map((trade) => {
                      const pairCodes = getPairCodes(trade.symbol, trade.pair);
                      const isUp = trade.direction === 'UP';
                      const isWin = trade.outcome === 'WON';
                      const isLoss = trade.outcome === 'LOST';
                      const isExpanded = expandedTradeId === trade.id;
                      const timeText = formatTimeWithOffset(
                        trade.settledAt,
                        timezoneOffsetMinutes,
                        true
                      );

                      return (
                        <div
                          key={`recent-${trade.id}`}
                          className="bg-[#141821] hover:bg-white/[0.02] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTradeId((prev) => (prev === trade.id ? null : trade.id))
                            }
                            className="w-full px-3 py-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isExpanded ? (
                                  <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                                )}
                                <CurrencyPairBadge
                                  base={pairCodes.base}
                                  quote={pairCodes.quote}
                                  size="sm"
                                />
                                <span className="text-xs font-bold text-white truncate">
                                  {trade.pair}
                                </span>
                              </div>
                              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                                {timeText}
                              </span>
                            </div>

                            <div className="flex items-center justify-between mt-1 pl-4 text-[11px] font-mono tabular-nums">
                              <span
                                className={`inline-flex items-center gap-1 font-bold ${
                                  isUp ? 'text-[#00c853]' : 'text-[#ff3b30]'
                                }`}
                              >
                                {isUp ? '↑' : '↓'} {trade.amount} $
                              </span>
                              <span
                                className={`font-bold ${
                                  isWin
                                    ? 'text-[#00c853]'
                                    : isLoss
                                      ? 'text-[#ff3b30]'
                                      : 'text-slate-300'
                                }`}
                              >
                                {isWin
                                  ? `${formatCurrency(trade.amount + trade.profitLoss)} WIN`
                                  : isLoss
                                    ? '$0.00 LOSS'
                                    : `${formatCurrency(trade.amount)} TIE`}
                              </span>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-2 pt-0.5 text-[10px] font-mono text-slate-400 flex items-center justify-between">
                              <span>
                                {formatAssetPrice(trade.entryPrice, trade.symbol)} →{' '}
                                <span className="text-slate-200">
                                  {formatAssetPrice(trade.closePrice, trade.symbol)}
                                </span>
                              </span>
                              <span
                                className={
                                  isWin
                                    ? 'text-[#00c853] font-bold'
                                    : isLoss
                                      ? 'text-[#ff3b30] font-bold'
                                      : 'text-slate-300'
                                }
                              >
                                {formatCurrency(trade.profitLoss, true)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </>
            ) : closedTrades.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">
                No settled trades yet. Completed Win / Loss results appear here automatically.
              </div>
            ) : (
              closedTrades.map((trade) => {
                const pairCodes = getPairCodes(trade.symbol, trade.pair);
                const isUp = trade.direction === 'UP';
                const isWin = trade.outcome === 'WON';
                const isLoss = trade.outcome === 'LOST';
                const isExpanded = expandedTradeId === trade.id;
                const timeText = formatTimeWithOffset(
                  trade.settledAt,
                  timezoneOffsetMinutes,
                  true
                );

                return (
                  <div
                    key={`hist-${trade.id}`}
                    className="bg-[#141821] hover:bg-white/[0.02] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTradeId((prev) => (prev === trade.id ? null : trade.id))
                      }
                      className="w-full px-3 py-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isExpanded ? (
                            <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                          <CurrencyPairBadge
                            base={pairCodes.base}
                            quote={pairCodes.quote}
                            size="sm"
                          />
                          <span className="text-xs font-bold text-white truncate">
                            {trade.pair}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          {timeText}
                        </span>
                      </div>

                      <div className="flex items-center justify-between mt-1 pl-4 text-[11px] font-mono tabular-nums">
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            isUp ? 'text-[#00c853]' : 'text-[#ff3b30]'
                          }`}
                        >
                          {isUp ? '↑' : '↓'} {trade.amount} $
                        </span>
                        <span
                          className={`font-bold ${
                            isWin
                              ? 'text-[#00c853]'
                              : isLoss
                                ? 'text-[#ff3b30]'
                                : 'text-slate-300'
                          }`}
                        >
                          {isWin
                            ? `WIN ${formatCurrency(trade.profitLoss, true)}`
                            : isLoss
                              ? `LOSS ${formatCurrency(trade.profitLoss, true)}`
                              : 'REFUND'}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-2 pt-0.5 text-[10px] font-mono text-slate-400 flex items-center justify-between">
                        <span>
                          {formatAssetPrice(trade.entryPrice, trade.symbol)} →{' '}
                          <span className="text-slate-200">
                            {formatAssetPrice(trade.closePrice, trade.symbol)}
                          </span>
                        </span>
                        <span className="text-slate-300">
                          Return: {formatCurrency(isWin ? trade.amount + trade.profitLoss : isLoss ? 0 : trade.amount)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
