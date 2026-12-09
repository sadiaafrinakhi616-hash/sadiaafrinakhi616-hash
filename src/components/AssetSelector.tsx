import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Clock, Globe, Search } from 'lucide-react';
import {
  ASSETS,
  ASSET_MAP,
  DEFAULT_ASSET_PAYOUTS,
  DEFAULT_OTC_CONTROLS,
  OTC_SYMBOLS,
  REAL_MARKET_SYMBOLS,
  formatAssetPrice,
  isForexMarketOpenUtc,
  isOtcSymbol,
  isRealMarketSymbol,
  type AssetConfig,
  type AssetPayoutMap,
  type AssetSymbol,
  type OtcControlMap,
} from '../shared/trading';
import { CurrencyPairBadge } from './CurrencyPairBadge';

export interface TickerQuote {
  price: number;
  change24h: number;
}

type AssetFilterTab = 'ALL' | 'REAL' | 'OTC';

interface AssetSelectorProps {
  selectedSymbol: AssetSymbol;
  onSelectSymbol: (symbol: AssetSymbol) => void;
  quotes: Record<AssetSymbol, TickerQuote>;
  payouts?: AssetPayoutMap;
  otcControls?: OtcControlMap;
  forexMarketOpen?: boolean;
  variant?: 'dropdown' | 'compactCard' | 'inline';
  onSelectDone?: () => void;
}

export const AssetSelector: React.FC<AssetSelectorProps> = ({
  selectedSymbol,
  onSelectSymbol,
  quotes,
  payouts = DEFAULT_ASSET_PAYOUTS,
  otcControls = DEFAULT_OTC_CONTROLS,
  forexMarketOpen = isForexMarketOpenUtc().open,
  variant = 'dropdown',
  onSelectDone,
}) => {
  const [open, setOpen] = useState(false);
  const [categoryTab, setCategoryTab] = useState<AssetFilterTab>('ALL');
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const currentAsset = ASSET_MAP[selectedSymbol];
  const currentQuote = quotes[selectedSymbol];
  const currentPayout = payouts[selectedSymbol] ?? currentAsset.payoutPercent;
  const isCurrentReal = isRealMarketSymbol(selectedSymbol);

  const { realAssets, otcAssets } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchesQuery = (asset: AssetConfig) => {
      if (!q) return true;
      return (
        asset.pair.toLowerCase().includes(q) ||
        asset.name.toLowerCase().includes(q) ||
        asset.symbol.toLowerCase().includes(q)
      );
    };

    const real =
      categoryTab === 'OTC'
        ? []
        : ASSETS.filter((a) => a.category === 'REAL' && matchesQuery(a));
    const otc =
      categoryTab === 'REAL'
        ? []
        : ASSETS.filter((a) => a.category === 'OTC' && matchesQuery(a));

    return { realAssets: real, otcAssets: otc };
  }, [categoryTab, query]);

  const totalVisible = realAssets.length + otcAssets.length;

  const renderAssetRow = (asset: AssetConfig) => {
    const quote = quotes[asset.symbol];
    const isSelected = asset.symbol === selectedSymbol;
    const isPositive = quote.change24h >= 0;
    const assetPayout = payouts[asset.symbol] ?? asset.payoutPercent;
    const isReal = isRealMarketSymbol(asset.symbol);
    const otcOff = isOtcSymbol(asset.symbol) && otcControls[asset.symbol]?.enabled === false;
    const realClosed = isReal && !forexMarketOpen;

    return (
      <button
        key={asset.symbol}
        type="button"
        role="option"
        aria-selected={isSelected}
        disabled={otcOff}
        data-testid={`asset-option-${asset.symbol}`}
        onClick={() => {
          onSelectSymbol(asset.symbol);
          setOpen(false);
          onSelectDone?.();
        }}
        className={`w-full px-3.5 py-2.5 flex items-center justify-between text-left transition-colors ${
          otcOff
            ? 'opacity-45 cursor-not-allowed'
            : isSelected
              ? 'bg-[#089981]/12 cursor-pointer'
              : 'hover:bg-white/[0.04] cursor-pointer'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CurrencyPairBadge base={asset.base} quote={asset.quote} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-semibold text-white truncate">
                {asset.pair}
              </span>
              {isReal ? (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    realClosed
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      : 'bg-[#089981]/20 text-[#089981] border border-[#089981]/35'
                  }`}
                >
                  {realClosed ? 'CLOSED' : 'LIVE'}
                </span>
              ) : (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    otcOff
                      ? 'bg-[#ff1744]/20 text-[#ff6b81]'
                      : 'bg-amber-400/15 text-amber-300'
                  }`}
                >
                  {otcOff ? 'OFF' : 'OTC'}
                </span>
              )}
              {isSelected && (
                <Check className="w-3.5 h-3.5 text-[#00c853] shrink-0" aria-hidden="true" />
              )}
            </div>
            <span className="text-[11px] text-slate-400 block truncate">
              {realClosed
                ? 'Market Closed (Weekend) — Switch to OTC'
                : asset.name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <div className="text-xs font-mono tabular-nums font-medium text-white">
              {formatAssetPrice(quote.price, asset.symbol)}
            </div>
            <div
              className={`text-[11px] font-mono tabular-nums ${
                isPositive ? 'text-[#089981]' : 'text-[#f23645]'
              }`}
            >
              {isPositive ? '+' : ''}
              {quote.change24h.toFixed(2)}%
            </div>
          </div>

          <div className="w-11 text-right text-xs font-mono tabular-nums font-bold text-[#00c853]">
            {assetPayout}%
          </div>
        </div>
      </button>
    );
  };

  if (variant === 'inline') {
    return (
      <div className="w-full min-w-0">
        {/* Category Tabs & Search */}
        <div className="p-2.5 border-b border-white/[0.07] flex flex-col gap-2 bg-[#12161c]">
          <div
            role="tablist"
            aria-label="Market categories"
            className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0b0e11] border border-white/[0.07]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'ALL'}
              onClick={() => setCategoryTab('ALL')}
              className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                categoryTab === 'ALL'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({ASSETS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'OTC'}
              onClick={() => setCategoryTab('OTC')}
              className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                categoryTab === 'OTC'
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-400/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              OTC MARKET ({OTC_SYMBOLS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryTab === 'REAL'}
              onClick={() => setCategoryTab('REAL')}
              className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                categoryTab === 'REAL'
                  ? 'bg-[#089981]/25 text-[#22d3ee] border border-[#089981]/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              REAL MARKET ({REAL_MARKET_SYMBOLS.length})
            </button>
          </div>

          <div className="flex items-center bg-[#0b0e11] border border-white/[0.08] focus-within:border-[#00c853]/50 rounded-lg px-2.5 h-8">
            <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Real or OTC pairs..."
              className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span>Market Pair</span>
          <div className="flex items-center gap-6">
            <span>Live Price</span>
            <span>Payout</span>
          </div>
        </div>

        <div className="max-h-[52vh] overflow-y-auto">
          {totalVisible === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No markets match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {otcAssets.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 bg-[#0e131a] border-b border-white/[0.06] flex items-center justify-between">
                    <span className="text-[11px] font-bold tracking-wide text-amber-300">
                      OTC MARKET ({otcAssets.length})
                    </span>
                    <span className="text-[10px] font-medium text-slate-400">
                      24/7 Continuous Feed
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.05]">
                    {otcAssets.map(renderAssetRow)}
                  </div>
                </div>
              )}

              {realAssets.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 bg-[#0e131a] border-y border-white/[0.06] flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#089981]">
                      <Globe className="w-3 h-3" aria-hidden="true" />
                      REAL MARKET (LIVE)
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                        forexMarketOpen ? 'text-slate-400' : 'text-rose-300'
                      }`}
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {forexMarketOpen ? 'Real Forex · Mon–Fri' : 'Weekend Closed'}
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.05]">
                    {realAssets.map(renderAssetRow)}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  const isCompactCard = variant === 'compactCard';

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`Select trading asset, currently ${currentAsset.pair}`}
        data-testid="asset-selector-trigger"
        className={
          isCompactCard
            ? 'flex items-center justify-between gap-2 2xl:gap-3 px-2.5 2xl:px-3 py-1 2xl:py-1.5 rounded-lg bg-[#0c1017]/95 hover:bg-[#151c27] border border-white/[0.1] shadow-xl transition-colors cursor-pointer min-w-[162px] 2xl:min-w-[178px]'
            : 'flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#151a21] hover:bg-[#1c232d] border border-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0 max-w-full'
        }
      >
        {isCompactCard ? (
          <>
            <div className="flex items-center gap-2 2xl:gap-2.5 min-w-0 text-left">
              <CurrencyPairBadge base={currentAsset.base} quote={currentAsset.quote} size="sm" />
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] 2xl:text-[13px] font-bold text-white truncate">
                    {currentAsset.pair}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[11px] font-mono tabular-nums font-bold text-amber-400">
                    {currentPayout}%
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {formatAssetPrice(currentQuote.price, selectedSymbol)}
                  </span>
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0 ${
                open ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <CurrencyPairBadge base={currentAsset.base} quote={currentAsset.quote} size="sm" />
              <span className="text-xs sm:text-sm font-semibold text-white truncate">{currentAsset.pair}</span>
              <span
                className={`hidden sm:inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  isCurrentReal
                    ? forexMarketOpen
                      ? 'bg-[#089981]/20 text-[#089981]'
                      : 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-400/15 text-amber-300'
                }`}
              >
                {isCurrentReal ? (forexMarketOpen ? 'LIVE' : 'CLOSED') : 'OTC'}
              </span>
            </div>

            <span className="text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-100">
              {formatAssetPrice(currentQuote.price, selectedSymbol)}
            </span>

            <span className="text-[11px] sm:text-xs font-semibold text-[#00c853] font-mono tabular-nums">
              {currentPayout}%
              <span className="hidden sm:inline"> Payout</span>
            </span>

            <ChevronDown
              className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 transition-transform duration-150 shrink-0 ${
                open ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </>
        )}
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Trading pairs"
          data-testid="asset-selector-menu"
          className="absolute left-0 top-full mt-1.5 w-[min(calc(100vw-20px),360px)] sm:w-[420px] bg-[#151a21] border border-white/[0.1] rounded-xl shadow-2xl overflow-hidden z-40"
        >
          {/* Category Tabs & Search */}
          <div className="p-2.5 border-b border-white/[0.07] flex flex-col gap-2 bg-[#12161c]">
            <div
              role="tablist"
              aria-label="Market categories"
              className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0b0e11] border border-white/[0.07]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={categoryTab === 'ALL'}
                data-testid="asset-tab-ALL"
                onClick={() => setCategoryTab('ALL')}
                className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  categoryTab === 'ALL'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All ({ASSETS.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={categoryTab === 'OTC'}
                data-testid="asset-tab-OTC"
                onClick={() => setCategoryTab('OTC')}
                className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                  categoryTab === 'OTC'
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/35'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                OTC MARKET ({OTC_SYMBOLS.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={categoryTab === 'REAL'}
                data-testid="asset-tab-REAL"
                onClick={() => setCategoryTab('REAL')}
                className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                  categoryTab === 'REAL'
                    ? 'bg-[#089981]/25 text-[#22d3ee] border border-[#089981]/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                REAL MARKET ({REAL_MARKET_SYMBOLS.length})
              </button>
            </div>

            <div className="flex items-center bg-[#0b0e11] border border-white/[0.08] focus-within:border-[#00c853]/50 rounded-lg px-2.5 h-8">
              <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                data-testid="asset-search-input"
                placeholder="Search Real or OTC pairs (e.g. EUR/USD, CAD/JPY)..."
                className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Market Pair</span>
            <div className="flex items-center gap-6">
              <span>Live Price</span>
              <span>Payout</span>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto">
            {totalVisible === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No markets match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <>
                {otcAssets.length > 0 && (
                  <div data-testid="asset-section-otc">
                    <div className="px-3.5 py-1.5 bg-[#0e131a] border-b border-white/[0.06] flex items-center justify-between">
                      <span
                        data-testid="asset-category-otc"
                        className="text-[11px] font-bold tracking-wide text-amber-300"
                      >
                        OTC MARKET ({otcAssets.length})
                      </span>
                      <span className="text-[10px] font-medium text-slate-400">
                        24/7 Continuous Feed
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.05]">
                      {otcAssets.map(renderAssetRow)}
                    </div>
                  </div>
                )}

                {realAssets.length > 0 && (
                  <div data-testid="asset-section-real">
                    <div className="px-3.5 py-1.5 bg-[#0e131a] border-y border-white/[0.06] flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#089981]">
                        <Globe className="w-3 h-3" aria-hidden="true" />
                        REAL MARKET (LIVE)
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                          forexMarketOpen ? 'text-slate-400' : 'text-rose-300'
                        }`}
                      >
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {forexMarketOpen
                          ? 'Real Forex · Mon–Fri'
                          : 'Market Closed (Weekend) — Switch to OTC'}
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.05]">
                      {realAssets.map(renderAssetRow)}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
