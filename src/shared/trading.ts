export type RealMarketSymbol =
  | 'EURUSD'
  | 'GBPUSD'
  | 'USDJPY'
  | 'EURJPY'
  | 'CADJPY';

export type OtcSymbol =
  | 'EURUSD_OTC'
  | 'GBPUSD_OTC'
  | 'USDJPY_OTC'
  | 'EURJPY_OTC'
  | 'CADJPY_OTC'
  | 'USDCAD_OTC'
  | 'EURCAD_OTC'
  | 'USDBRL_OTC'
  | 'USDMXN_OTC';

export type AssetSymbol = RealMarketSymbol | OtcSymbol;

export type MarketSourceKind = 'LIVE_FX' | 'OTC';
export type AssetCategory = 'REAL' | 'OTC';
export type Timeframe = '15s' | '1m' | '5m';
export type ExpirationSeconds =
  | 30
  | 60
  | 120
  | 180
  | 240
  | 300
  | 600
  | 900
  | 1800
  | 2700
  | 3600
  | 7200
  | 10800
  | 14400;
export type TradeDirection = 'UP' | 'DOWN';
export type TradeOutcome = 'WON' | 'LOST' | 'TIE';
export type AccountMode = 'DEMO' | 'LIVE';

export const DEMO_REFILL_TARGET = 10000;

export interface AssetConfig {
  symbol: AssetSymbol;
  pair: string;
  base: string;
  quote: string;
  name: string;
  payoutPercent: number;
  decimals: number;
  category: AssetCategory;
  sourceKind: MarketSourceKind;
  basePrice: number;
  initialChange24h: number;
  tradingViewSymbol?: string;
}

export const ASSETS: readonly AssetConfig[] = [
  // OTC Markets (24/7 Continuous Feed — Listed First)
  {
    symbol: 'EURUSD_OTC',
    pair: 'EUR/USD (OTC)',
    base: 'EUR',
    quote: 'USD',
    name: 'Euro / US Dollar OTC',
    payoutPercent: 92,
    decimals: 5,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 1.09135,
    initialChange24h: 0.24,
  },
  {
    symbol: 'GBPUSD_OTC',
    pair: 'GBP/USD (OTC)',
    base: 'GBP',
    quote: 'USD',
    name: 'British Pound / US Dollar OTC',
    payoutPercent: 90,
    decimals: 5,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 1.30729,
    initialChange24h: -0.12,
  },
  {
    symbol: 'USDJPY_OTC',
    pair: 'USD/JPY (OTC)',
    base: 'USD',
    quote: 'JPY',
    name: 'US Dollar / Japanese Yen OTC',
    payoutPercent: 91,
    decimals: 3,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 159.732,
    initialChange24h: 0.16,
  },
  {
    symbol: 'EURJPY_OTC',
    pair: 'EUR/JPY (OTC)',
    base: 'EUR',
    quote: 'JPY',
    name: 'Euro / Japanese Yen OTC',
    payoutPercent: 91,
    decimals: 3,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 174.327,
    initialChange24h: 0.18,
  },
  {
    symbol: 'CADJPY_OTC',
    pair: 'CAD/JPY (OTC)',
    base: 'CAD',
    quote: 'JPY',
    name: 'Canadian Dollar / Japanese Yen OTC',
    payoutPercent: 89,
    decimals: 3,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 111.98,
    initialChange24h: 0.14,
  },
  {
    symbol: 'USDCAD_OTC',
    pair: 'USD/CAD (OTC)',
    base: 'USD',
    quote: 'CAD',
    name: 'US Dollar / Canadian Dollar OTC',
    payoutPercent: 90,
    decimals: 5,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 1.42639,
    initialChange24h: 0.11,
  },
  {
    symbol: 'EURCAD_OTC',
    pair: 'EUR/CAD (OTC)',
    base: 'EUR',
    quote: 'CAD',
    name: 'Euro / Canadian Dollar OTC',
    payoutPercent: 90,
    decimals: 5,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 1.55664,
    initialChange24h: -0.07,
  },
  {
    symbol: 'USDBRL_OTC',
    pair: 'USD/BRL (OTC)',
    base: 'USD',
    quote: 'BRL',
    name: 'US Dollar / Brazilian Real OTC',
    payoutPercent: 92,
    decimals: 4,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 5.842,
    initialChange24h: 0.31,
  },
  {
    symbol: 'USDMXN_OTC',
    pair: 'USD/MXN (OTC)',
    base: 'USD',
    quote: 'MXN',
    name: 'US Dollar / Mexican Peso OTC',
    payoutPercent: 90,
    decimals: 4,
    category: 'OTC',
    sourceKind: 'OTC',
    basePrice: 20.385,
    initialChange24h: -0.22,
  },
  // Real Market (Live Forex — Listed After OTC)
  {
    symbol: 'EURUSD',
    pair: 'EUR/USD',
    base: 'EUR',
    quote: 'USD',
    name: 'Euro / US Dollar',
    payoutPercent: 90,
    decimals: 5,
    category: 'REAL',
    sourceKind: 'LIVE_FX',
    basePrice: 1.09221,
    initialChange24h: -0.18,
    tradingViewSymbol: 'FX:EURUSD',
  },
  {
    symbol: 'GBPUSD',
    pair: 'GBP/USD',
    base: 'GBP',
    quote: 'USD',
    name: 'British Pound / US Dollar',
    payoutPercent: 89,
    decimals: 5,
    category: 'REAL',
    sourceKind: 'LIVE_FX',
    basePrice: 1.30861,
    initialChange24h: -0.15,
    tradingViewSymbol: 'FX:GBPUSD',
  },
  {
    symbol: 'USDJPY',
    pair: 'USD/JPY',
    base: 'USD',
    quote: 'JPY',
    name: 'US Dollar / Japanese Yen',
    payoutPercent: 89,
    decimals: 3,
    category: 'REAL',
    sourceKind: 'LIVE_FX',
    basePrice: 159.713,
    initialChange24h: 0.12,
    tradingViewSymbol: 'FX:USDJPY',
  },
  {
    symbol: 'EURJPY',
    pair: 'EUR/JPY',
    base: 'EUR',
    quote: 'JPY',
    name: 'Euro / Japanese Yen',
    payoutPercent: 88,
    decimals: 3,
    category: 'REAL',
    sourceKind: 'LIVE_FX',
    basePrice: 174.444,
    initialChange24h: -0.09,
    tradingViewSymbol: 'FX:EURJPY',
  },
  {
    symbol: 'CADJPY',
    pair: 'CAD/JPY',
    base: 'CAD',
    quote: 'JPY',
    name: 'Canadian Dollar / Japanese Yen',
    payoutPercent: 87,
    decimals: 3,
    category: 'REAL',
    sourceKind: 'LIVE_FX',
    basePrice: 111.965,
    initialChange24h: 0.11,
    tradingViewSymbol: 'FX:CADJPY',
  },
] as const;

export const REAL_MARKET_SYMBOLS: readonly RealMarketSymbol[] = [
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'EURJPY',
  'CADJPY',
] as const;

export const OTC_SYMBOLS: readonly OtcSymbol[] = [
  'EURUSD_OTC',
  'GBPUSD_OTC',
  'USDJPY_OTC',
  'EURJPY_OTC',
  'CADJPY_OTC',
  'USDCAD_OTC',
  'EURCAD_OTC',
  'USDBRL_OTC',
  'USDMXN_OTC',
] as const;

export const ASSET_MAP: Record<AssetSymbol, AssetConfig> = Object.fromEntries(
  ASSETS.map((a) => [a.symbol, a])
) as Record<AssetSymbol, AssetConfig>;

export function isRealMarketSymbol(value: unknown): value is RealMarketSymbol {
  return (
    typeof value === 'string' &&
    (REAL_MARKET_SYMBOLS as readonly string[]).includes(value)
  );
}

export function isOtcSymbol(value: unknown): value is OtcSymbol {
  return (
    typeof value === 'string' &&
    (OTC_SYMBOLS as readonly string[]).includes(value)
  );
}

export function isForexMarketOpenUtc(nowMs: number = Date.now()): {
  open: boolean;
  reason: string;
} {
  const d = new Date(nowMs);
  const utcDay = d.getUTCDay(); // 0 = Sun, 5 = Fri, 6 = Sat
  const utcHour = d.getUTCHours();

  const closedFridayNight = utcDay === 5 && utcHour >= 22;
  const closedSaturday = utcDay === 6;
  const closedSundayBeforeOpen = utcDay === 0 && utcHour < 22;

  if (closedFridayNight || closedSaturday || closedSundayBeforeOpen) {
    return {
      open: false,
      reason: 'Market Closed (Weekend) — Switch to OTC',
    };
  }
  return {
    open: true,
    reason: 'Real Forex Session Live',
  };
}

const TRADINGVIEW_SYMBOL_ALLOWLIST: Record<RealMarketSymbol, string> = {
  EURUSD: 'FX:EURUSD',
  GBPUSD: 'FX:GBPUSD',
  USDJPY: 'FX:USDJPY',
  EURJPY: 'FX:EURJPY',
  CADJPY: 'FX:CADJPY',
};

export function getTradingViewSymbol(symbol: AssetSymbol): string | null {
  if (!isRealMarketSymbol(symbol)) return null;
  return TRADINGVIEW_SYMBOL_ALLOWLIST[symbol];
}

export function buildTradingViewWidgetUrl(
  symbol: RealMarketSymbol,
  timeframe: Timeframe
): string {
  const tvSymbol = TRADINGVIEW_SYMBOL_ALLOWLIST[symbol];
  const tvInterval = timeframe === '5m' ? '5' : '1';
  const settings = {
    autosize: true,
    symbol: tvSymbol,
    interval: tvInterval,
    timezone: 'Etc/UTC',
    theme: 'dark',
    style: '1',
    locale: 'en',
    allow_symbol_change: false,
    save_image: false,
    hide_side_toolbar: false,
    hide_top_toolbar: false,
    hide_volume: true,
    withdateranges: true,
    backgroundColor: '#131722',
    gridColor: 'rgba(255, 255, 255, 0.06)',
    support_host: 'https://www.tradingview.com',
  };
  return `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=en#${encodeURIComponent(JSON.stringify(settings))}`;
}

export const EXPIRATION_PRESET_GRID: readonly { label: string; seconds: ExpirationSeconds; spanCols?: number }[] = [
  { label: '01:00', seconds: 60 },
  { label: '02:00', seconds: 120 },
  { label: '03:00', seconds: 180 },
  { label: '04:00', seconds: 240 },
  { label: '05:00', seconds: 300 },
  { label: '10:00', seconds: 600 },
  { label: '15:00', seconds: 900 },
  { label: '30:00', seconds: 1800 },
  { label: '45:00', seconds: 2700 },
  { label: '01:00:00', seconds: 3600 },
  { label: '02:00:00', seconds: 7200 },
  { label: '03:00:00', seconds: 10800 },
  { label: '04:00:00', seconds: 14400 },
] as const;

export const EXPIRATION_OPTIONS: readonly { label: string; seconds: ExpirationSeconds }[] = [
  { label: '30s', seconds: 30 },
  { label: '01:00', seconds: 60 },
  { label: '02:00', seconds: 120 },
  { label: '03:00', seconds: 180 },
  { label: '04:00', seconds: 240 },
  { label: '05:00', seconds: 300 },
  { label: '10:00', seconds: 600 },
  { label: '15:00', seconds: 900 },
  { label: '30:00', seconds: 1800 },
  { label: '45:00', seconds: 2700 },
  { label: '01:00:00', seconds: 3600 },
  { label: '02:00:00', seconds: 7200 },
  { label: '03:00:00', seconds: 10800 },
  { label: '04:00:00', seconds: 14400 },
] as const;

export const TIMEFRAME_OPTIONS: readonly { label: string; value: Timeframe; seconds: number }[] = [
  { label: '15s', value: '15s', seconds: 15 },
  { label: '1m', value: '1m', seconds: 60 },
  { label: '5m', value: '5m', seconds: 300 },
] as const;

export const INVESTMENT_PRESETS: readonly number[] = [10, 50, 100, 500];

export interface ActiveTrade {
  id: string;
  symbol: AssetSymbol;
  pair: string;
  direction: TradeDirection;
  amount: number;
  payoutPercent: number;
  entryPrice: number;
  openedAt: number;
  expiresAt: number;
  durationSeconds: ExpirationSeconds;
}

export interface ClosedTrade extends ActiveTrade {
  closePrice: number;
  settledAt: number;
  outcome: TradeOutcome;
  profitLoss: number;
  totalReturn: number;
}

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRADE_WIN' | 'TRADE_LOSS' | 'TRADE_TIE';
export type TransactionStatus = 'COMPLETED' | 'PENDING' | 'REJECTED';
export type UsdtNetwork = 'TRC20' | 'BEP20';
export type PaymentMethodKind = 'TRC20' | 'BEP20' | 'CUSTOM';
export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type AssetPayoutMap = Record<AssetSymbol, number>;

export const DEFAULT_ASSET_PAYOUTS: AssetPayoutMap = Object.fromEntries(
  ASSETS.map((a) => [a.symbol, a.payoutPercent])
) as AssetPayoutMap;

export type OtcControlMode = 'AUTO_MINOR_SIDE' | 'FORCE_UP' | 'FORCE_DOWN' | 'NEUTRAL';
export type OtcMarketPattern = 'AUTO_MIXED' | 'UPTREND' | 'DOWNTREND' | 'RANGING' | 'SIDEWAYS';
export type MarketRegimePhase = 'UPTREND' | 'DOWNTREND' | 'RANGING' | 'SIDEWAYS';
export type OtcSmoothnessMode = 'ULTRA_SLOW' | 'SMOOTH' | 'NORMAL';
export type OtcCandleSizeMode = 'SMALL' | 'MEDIUM' | 'REALISTIC';

export interface OtcMarketControl {
  symbol: OtcSymbol;
  enabled: boolean;
  controlMode: OtcControlMode;
  biasStrength: number; // 1 to 5
  marketPattern: OtcMarketPattern;
  smoothnessMode: OtcSmoothnessMode;
  candleSizeMode: OtcCandleSizeMode;
}

export type OtcControlMap = Record<OtcSymbol, OtcMarketControl>;

export const DEFAULT_OTC_CONTROLS: OtcControlMap = Object.fromEntries(
  OTC_SYMBOLS.map((sym) => [
    sym,
    {
      symbol: sym,
      enabled: true,
      controlMode: 'NEUTRAL',
      biasStrength: 4,
      marketPattern: 'AUTO_MIXED',
      smoothnessMode: 'ULTRA_SLOW',
      candleSizeMode: 'MEDIUM',
    },
  ])
) as OtcControlMap;

export interface OtcLiveExposure {
  symbol: OtcSymbol;
  pair: string;
  price: number;
  upVolume: number;
  downVolume: number;
  upCount: number;
  downCount: number;
  effectiveBias: 'UP' | 'DOWN' | 'NEUTRAL';
  activePattern: MarketRegimePhase;
  reason: string;
}

export type OtcFeedProvider = 'custom_rest' | 'twelvedata' | 'rapidapi' | 'push_ingest';

export interface OtcExternalFeedStatus {
  configured: boolean;
  hasPollingUrl: boolean;
  provider: OtcFeedProvider;
  mode: 'EXTERNAL_API_LIVE' | 'SMOOTH_INTERNAL_ENGINE';
  connectedSymbols: OtcSymbol[];
  lastSyncAt: number | null;
  lastTickSource: string | null;
  lastError: string | null;
  ingestEndpoint: string;
}

export interface UsdtNetworkConfig {
  id: UsdtNetwork;
  label: string;
  networkName: string;
  address: string;
  minAmount: number;
  confirmations: string;
}

export const USDT_NETWORK_CONFIG: Record<UsdtNetwork, UsdtNetworkConfig> = {
  TRC20: {
    id: 'TRC20',
    label: 'USDT (TRC20)',
    networkName: 'TRON (TRC-20)',
    address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    minAmount: 10,
    confirmations: '1 network confirmation (~1 min)',
  },
  BEP20: {
    id: 'BEP20',
    label: 'USDT (BEP20)',
    networkName: 'BNB Smart Chain (BEP-20)',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '12 network confirmations (~45 sec)',
  },
};

export type PaymentMethodCategory = 'E_PAY' | 'BANKS' | 'CRYPTO';

export interface PaymentMethodConfig {
  id: string;
  label: string;
  networkName: string;
  address: string;
  minAmount: number;
  confirmations: string;
  enabled: boolean;
  allowDeposit: boolean;
  allowWithdraw: boolean;
  kind: PaymentMethodKind;
  hasCustomScanner: boolean;
  scannerUpdatedAt?: number;
  category?: PaymentMethodCategory;
  popular?: boolean;
  iconKey?: string;
}

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  // CRYPTO (28 methods, matching Quotex Crypto catalog)
  {
    id: 'bybit-pay',
    label: 'Bybit Pay',
    networkName: 'Bybit Pay Instant ID',
    address: 'BYBIT-PAY-88492014',
    minAmount: 10,
    confirmations: 'Instant verification (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'bybit',
  },
  {
    id: 'trc20',
    label: 'USDT (TRC-20)',
    networkName: 'TRON (TRC-20)',
    address: USDT_NETWORK_CONFIG.TRC20.address,
    minAmount: 15,
    confirmations: USDT_NETWORK_CONFIG.TRC20.confirmations,
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'TRC20',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'usdt_trc20',
  },
  {
    id: 'binance-pay',
    label: 'Binance Pay',
    networkName: 'Binance Pay ID',
    address: '884412009',
    minAmount: 10,
    confirmations: 'Instant verification (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'binance',
  },
  {
    id: 'usdt-erc20',
    label: 'USDT (ERC-20)',
    networkName: 'Ethereum (ERC-20)',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '12 network confirmations (~2 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'usdt_erc20',
  },
  {
    id: 'usdt-polygon',
    label: 'USDT (Polygon)',
    networkName: 'Polygon POS',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '20 network confirmations (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'usdt_polygon',
  },
  {
    id: 'usdc-erc20',
    label: 'USDC (ERC-20)',
    networkName: 'Ethereum (ERC-20)',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '12 network confirmations (~2 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'usdc_erc20',
  },
  {
    id: 'usdc-polygon',
    label: 'USDC (Polygon)',
    networkName: 'Polygon POS',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '20 network confirmations (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'usdc_polygon',
  },
  {
    id: 'usdc-bep20',
    label: 'USDC (BEP-20)',
    networkName: 'BNB Smart Chain (BEP-20)',
    address: USDT_NETWORK_CONFIG.BEP20.address,
    minAmount: 10,
    confirmations: '12 network confirmations (~45 sec)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'usdc_bep20',
  },
  {
    id: 'bep20',
    label: 'USDT (BEP-20)',
    networkName: 'BNB Smart Chain (BEP-20)',
    address: USDT_NETWORK_CONFIG.BEP20.address,
    minAmount: 10,
    confirmations: USDT_NETWORK_CONFIG.BEP20.confirmations,
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'BEP20',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'usdt_bep20',
  },
  {
    id: 'kucoin-pay',
    label: 'Kucoin Pay',
    networkName: 'KuCoin Pay ID',
    address: 'KUCOIN-UID-50192841',
    minAmount: 10,
    confirmations: 'Instant verification (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'kucoin',
  },
  {
    id: 'btc',
    label: 'Bitcoin (BTC)',
    networkName: 'Bitcoin Network',
    address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    minAmount: 50,
    confirmations: '2 network confirmations (~15 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: true,
    iconKey: 'btc',
  },
  {
    id: 'eth',
    label: 'Ethereum (ETH)',
    networkName: 'Ethereum Mainnet',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 50,
    confirmations: '12 network confirmations (~3 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'eth',
  },
  {
    id: 'ltc',
    label: 'Litecoin (LTC)',
    networkName: 'Litecoin Network',
    address: 'ltc1q4f2x7p6k9n3v8c5r2m7z1y0x8w4a3s6d9e2f1g',
    minAmount: 15,
    confirmations: '3 network confirmations (~5 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'ltc',
  },
  {
    id: 'bch',
    label: 'Bitcoin Cash',
    networkName: 'Bitcoin Cash (BCH)',
    address: 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a',
    minAmount: 15,
    confirmations: '3 network confirmations (~10 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'bch',
  },
  {
    id: 'trx',
    label: 'Tron (TRX)',
    networkName: 'TRON Mainnet',
    address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    minAmount: 10,
    confirmations: '1 network confirmation (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'trx',
  },
  {
    id: 'dash',
    label: 'Dash',
    networkName: 'Dash Network',
    address: 'Xm6vJ8kT3pL9rW2yQ5nF7cB4dH1zK8sV2u',
    minAmount: 15,
    confirmations: '4 network confirmations (~5 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'dash',
  },
  {
    id: 'sol',
    label: 'Solana (SOL)',
    networkName: 'Solana Mainnet',
    address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
    minAmount: 15,
    confirmations: '1 finality confirmation (~30 sec)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'sol',
  },
  {
    id: 'doge',
    label: 'Dogecoin (DOGE)',
    networkName: 'Dogecoin Network',
    address: 'D8vXg6T3wL9pY5kQ2mZ4nR7cF1bH6sJ9eU',
    minAmount: 10,
    confirmations: '6 network confirmations (~5 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'doge',
  },
  {
    id: 'xrp',
    label: 'Ripple (XRP)',
    networkName: 'XRP Ledger',
    address: 'rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh',
    minAmount: 15,
    confirmations: '1 ledger confirmation (~20 sec)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'xrp',
  },
  {
    id: 'ton',
    label: 'Toncoin (TON)',
    networkName: 'TON Network',
    address: 'UQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqEBI',
    minAmount: 10,
    confirmations: '1 network confirmation (~30 sec)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'ton',
  },
  {
    id: 'bnb-bep20',
    label: 'BNB (BEP-20)',
    networkName: 'BNB Smart Chain (BEP-20)',
    address: USDT_NETWORK_CONFIG.BEP20.address,
    minAmount: 15,
    confirmations: '12 network confirmations (~45 sec)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'bnb',
  },
  {
    id: 'ada',
    label: 'Cardano (ADA)',
    networkName: 'Cardano Network',
    address: 'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x',
    minAmount: 15,
    confirmations: '15 confirmations (~5 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'ada',
  },
  {
    id: 'dot',
    label: 'Polkadot (DOT)',
    networkName: 'Polkadot Relay Chain',
    address: '15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5',
    minAmount: 15,
    confirmations: '2 finalized blocks (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'dot',
  },
  {
    id: 'avax',
    label: 'Avalanche (C-Chain)',
    networkName: 'Avalanche C-Chain',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 15,
    confirmations: '12 confirmations (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'avax',
  },
  {
    id: 'usdt-arbitrum',
    label: 'USDT (Arbitrum)',
    networkName: 'Arbitrum One',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '20 confirmations (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'usdt_arbitrum',
  },
  {
    id: 'usdt-optimism',
    label: 'USDT (Optimism)',
    networkName: 'OP Mainnet',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '20 confirmations (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'usdt_optimism',
  },
  {
    id: 'pol',
    label: 'Polygon (POL)',
    networkName: 'Polygon POS',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 10,
    confirmations: '20 confirmations (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'polygon',
  },
  {
    id: 'shib',
    label: 'Shiba Inu (ERC-20)',
    networkName: 'Ethereum (ERC-20)',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    minAmount: 15,
    confirmations: '12 confirmations (~3 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'CRYPTO',
    popular: false,
    iconKey: 'shib',
  },
  // E-PAY (2 methods)
  {
    id: 'bkash',
    label: 'bKash',
    networkName: 'bKash Personal / Merchant',
    address: '01700-000000',
    minAmount: 10,
    confirmations: 'Instant verification (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'E_PAY',
    popular: true,
    iconKey: 'bkash',
  },
  {
    id: 'nagad',
    label: 'Nagad',
    networkName: 'Nagad Wallet',
    address: '01800-000000',
    minAmount: 10,
    confirmations: 'Instant verification (~1 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'E_PAY',
    popular: true,
    iconKey: 'nagad',
  },
  // BANKS (1 method)
  {
    id: 'bank-card',
    label: 'Visa / Mastercard',
    networkName: 'Bank Card & Wire Transfer',
    address: 'BANK-REF-4582-9910',
    minAmount: 10,
    confirmations: 'Standard verification (~5 min)',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
    category: 'BANKS',
    popular: false,
    iconKey: 'card',
  },
];

export interface CryptoDepositRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  methodId?: string;
  network: string;
  walletAddress: string;
  amount: number;
  txHash: string;
  promoCode?: string;
  bonusPercent?: number;
  bonusAmount?: number;
  status: RequestStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewNote?: string;
}

export interface CryptoWithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  methodId?: string;
  network: string;
  destinationAddress: string;
  amount: number;
  status: RequestStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewNote?: string;
}

export interface WalletTransaction {
  id: string;
  type: TransactionType;
  amount: number;
  balanceAfter: number;
  methodOrAsset: string;
  status: TransactionStatus;
  timestamp: number;
  note: string;
  txHash?: string;
  network?: string;
  requestId?: string;
}

export interface LeaderboardEntry {
  rank: number;
  traderName: string;
  country: string;
  winRate: number;
  tradesCount: number;
  netProfit: number;
  grossProfit24h?: number;
  grossLoss24h?: number;
  isCurrentUser?: boolean;
}

export type NotificationCategory = 'INFO' | 'IMPORTANT' | 'PROMO';

export interface AdminBroadcastNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  createdAt: number;
}

export function isValidNotificationCategory(value: unknown): value is NotificationCategory {
  return value === 'INFO' || value === 'IMPORTANT' || value === 'PROMO';
}

export function validateAdminNotificationInput(input: {
  title?: unknown;
  message?: unknown;
  category?: unknown;
}):
  | {
      valid: true;
      normalized: { title: string; message: string; category: NotificationCategory };
    }
  | { valid: false; error: string } {
  const title = typeof input.title === 'string' ? input.title.trim().replace(/\s+/g, ' ') : '';
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (title.length < 2 || title.length > 90) {
    return { valid: false, error: 'Notification title must be 2 to 90 characters.' };
  }
  if (message.length < 3 || message.length > 600) {
    return { valid: false, error: 'Notification message must be 3 to 600 characters.' };
  }
  const category: NotificationCategory = isValidNotificationCategory(input.category)
    ? input.category
    : 'INFO';
  return { valid: true, normalized: { title, message, category } };
}

export interface AccountState {
  accountMode: AccountMode;
  balance: number;
  demoBalance: number;
  liveBalance: number;
  activeTrades: ActiveTrade[];
  closedTrades: ClosedTrade[];
  transactions: WalletTransaction[];
  leaderboard: LeaderboardEntry[];
  leaderboardResetAt?: number;
  payouts?: AssetPayoutMap;
  otcControls?: OtcControlMap;
  paymentMethods?: PaymentMethodConfig[];
  serverTime: number;
}

export interface PayoutSummary {
  investment: number;
  payoutPercent: number;
  profit: number;
  totalReturn: number;
}

export function isValidAssetSymbol(value: unknown): value is AssetSymbol {
  return typeof value === 'string' && value in ASSET_MAP;
}

const VALID_EXPIRATION_SET = new Set<number>(EXPIRATION_OPTIONS.map((o) => o.seconds));

export function isValidExpiration(value: unknown): value is ExpirationSeconds {
  return typeof value === 'number' && VALID_EXPIRATION_SET.has(value);
}

export function isValidAccountMode(value: unknown): value is AccountMode {
  return value === 'DEMO' || value === 'LIVE';
}

export function isValidUsdtNetwork(value: unknown): value is UsdtNetwork {
  return value === 'TRC20' || value === 'BEP20';
}

export function isValidPayoutPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 10 && value <= 99;
}

export function isValidOtcControlMode(value: unknown): value is OtcControlMode {
  return (
    value === 'AUTO_MINOR_SIDE' ||
    value === 'FORCE_UP' ||
    value === 'FORCE_DOWN' ||
    value === 'NEUTRAL'
  );
}

export function isValidOtcMarketPattern(value: unknown): value is OtcMarketPattern {
  return (
    value === 'AUTO_MIXED' ||
    value === 'UPTREND' ||
    value === 'DOWNTREND' ||
    value === 'RANGING' ||
    value === 'SIDEWAYS'
  );
}

export function isValidOtcSmoothnessMode(value: unknown): value is OtcSmoothnessMode {
  return value === 'ULTRA_SLOW' || value === 'SMOOTH' || value === 'NORMAL';
}

export function isValidOtcCandleSizeMode(value: unknown): value is OtcCandleSizeMode {
  return value === 'SMALL' || value === 'MEDIUM' || value === 'REALISTIC';
}

export function validateUsdtAddress(
  network: UsdtNetwork,
  address: unknown
): { valid: true; normalizedAddress: string } | { valid: false; error: string } {
  if (typeof address !== 'string') {
    return { valid: false, error: 'Enter a valid USDT wallet address.' };
  }
  const clean = address.trim();
  if (network === 'TRC20') {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(clean)) {
      return {
        valid: false,
        error: 'Enter a valid USDT (TRC20) address starting with "T" (34 characters).',
      };
    }
    return { valid: true, normalizedAddress: clean };
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(clean)) {
    return {
      valid: false,
      error: 'Enter a valid USDT (BEP20) address starting with "0x" (42 characters).',
    };
  }
  return { valid: true, normalizedAddress: clean };
}

export function validateMethodDestinationAddress(
  kind: PaymentMethodKind,
  address: unknown
): { valid: true; normalizedAddress: string } | { valid: false; error: string } {
  if (kind === 'TRC20' || kind === 'BEP20') {
    return validateUsdtAddress(kind, address);
  }
  if (typeof address !== 'string' || address.trim().length < 4 || address.trim().length > 120) {
    return {
      valid: false,
      error: 'Enter a valid destination wallet address or account number (4–120 characters).',
    };
  }
  return { valid: true, normalizedAddress: address.trim() };
}

export function validateTxHash(
  txHash: unknown,
  kind: PaymentMethodKind = 'TRC20'
): { valid: true; normalizedTxHash: string } | { valid: false; error: string } {
  if (typeof txHash !== 'string') {
    return { valid: false, error: 'Transaction Hash / Reference ID is required.' };
  }
  const clean = txHash.trim();
  if (kind === 'CUSTOM') {
    if (clean.length < 4 || clean.length > 120) {
      return {
        valid: false,
        error: 'Enter a valid Transaction ID / Reference (4–120 characters).',
      };
    }
    return { valid: true, normalizedTxHash: clean };
  }
  if (!/^(0x)?[a-fA-F0-9]{16,100}$/.test(clean)) {
    return {
      valid: false,
      error: 'Enter a valid Transaction Hash (TxID) — 16 to 100 hexadecimal characters.',
    };
  }
  return { valid: true, normalizedTxHash: clean };
}

export function validateUsdtDepositInput(params: {
  network: unknown;
  amount: unknown;
  txHash: unknown;
}):
  | { valid: true; network: UsdtNetwork; normalizedAmount: number; normalizedTxHash: string }
  | { valid: false; error: string } {
  if (!isValidUsdtNetwork(params.network)) {
    return { valid: false, error: 'Select USDT (TRC20) or USDT (BEP20).' };
  }
  const amountCheck = validateWalletAction({
    type: 'DEPOSIT',
    amount: params.amount,
    balance: 0,
  });
  if (!amountCheck.valid) return amountCheck;

  const txCheck = validateTxHash(params.txHash, params.network);
  if (!txCheck.valid) return txCheck;

  return {
    valid: true,
    network: params.network,
    normalizedAmount: amountCheck.normalizedAmount,
    normalizedTxHash: txCheck.normalizedTxHash,
  };
}

export function validateDepositForMethod(params: {
  method: PaymentMethodConfig;
  amount: unknown;
  txHash: unknown;
}):
  | { valid: true; normalizedAmount: number; normalizedTxHash: string }
  | { valid: false; error: string } {
  if (!params.method.enabled || !params.method.allowDeposit) {
    return { valid: false, error: `${params.method.label} deposits are currently disabled.` };
  }
  const minAmt = Math.max(1, params.method.minAmount || 10);
  if (typeof params.amount !== 'number' || !Number.isFinite(params.amount) || params.amount < minAmt) {
    return { valid: false, error: `Minimum deposit for ${params.method.label} is $${minAmt.toFixed(2)}.` };
  }
  if (params.amount > 100000) {
    return { valid: false, error: 'Maximum single deposit is $100,000.00.' };
  }
  const txCheck = validateTxHash(params.txHash, params.method.kind);
  if (!txCheck.valid) return txCheck;

  return {
    valid: true,
    normalizedAmount: Math.round(params.amount * 100) / 100,
    normalizedTxHash: txCheck.normalizedTxHash,
  };
}

export function validateUsdtWithdrawalInput(params: {
  network: unknown;
  amount: unknown;
  destinationAddress: unknown;
  liveBalance: number;
}):
  | {
      valid: true;
      network: UsdtNetwork;
      normalizedAmount: number;
      normalizedAddress: string;
    }
  | { valid: false; error: string } {
  if (!isValidUsdtNetwork(params.network)) {
    return { valid: false, error: 'Select USDT (TRC20) or USDT (BEP20).' };
  }
  const addrCheck = validateUsdtAddress(params.network, params.destinationAddress);
  if (!addrCheck.valid) return addrCheck;

  const amountCheck = validateWalletAction({
    type: 'WITHDRAWAL',
    amount: params.amount,
    balance: params.liveBalance,
  });
  if (!amountCheck.valid) {
    if (amountCheck.error.includes('exceeds available balance')) {
      return { valid: false, error: 'Withdrawal amount exceeds your available Live Balance.' };
    }
    return amountCheck;
  }

  return {
    valid: true,
    network: params.network,
    normalizedAmount: amountCheck.normalizedAmount,
    normalizedAddress: addrCheck.normalizedAddress,
  };
}

export function validateWithdrawalForMethod(params: {
  method: PaymentMethodConfig;
  amount: unknown;
  destinationAddress: unknown;
  liveBalance: number;
}):
  | { valid: true; normalizedAmount: number; normalizedAddress: string }
  | { valid: false; error: string } {
  if (!params.method.enabled || !params.method.allowWithdraw) {
    return { valid: false, error: `${params.method.label} withdrawals are currently disabled.` };
  }
  const addrCheck = validateMethodDestinationAddress(params.method.kind, params.destinationAddress);
  if (!addrCheck.valid) return addrCheck;

  const minAmt = Math.max(1, params.method.minAmount || 10);
  if (typeof params.amount !== 'number' || !Number.isFinite(params.amount) || params.amount < minAmt) {
    return { valid: false, error: `Minimum withdrawal for ${params.method.label} is $${minAmt.toFixed(2)}.` };
  }
  const normalizedAmount = Math.round(params.amount * 100) / 100;
  if (normalizedAmount > params.liveBalance) {
    return { valid: false, error: 'Withdrawal amount exceeds your available Live Balance.' };
  }

  return {
    valid: true,
    normalizedAmount,
    normalizedAddress: addrCheck.normalizedAddress,
  };
}

export function calculateDemoRefillAmount(currentBalance: number): number {
  if (!Number.isFinite(currentBalance) || currentBalance >= DEMO_REFILL_TARGET) {
    return 0;
  }
  return Math.round((DEMO_REFILL_TARGET - Math.max(0, currentBalance)) * 100) / 100;
}

export function calculatePayout(amount: number, payoutPercent: number): PayoutSummary {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
  const profit = Math.round(safeAmount * (payoutPercent / 100) * 100) / 100;
  const totalReturn = Math.round((safeAmount + profit) * 100) / 100;
  return {
    investment: safeAmount,
    payoutPercent,
    profit,
    totalReturn,
  };
}

export function evaluateFloatingOutcome(
  direction: TradeDirection,
  entryPrice: number,
  currentPrice: number,
  amount: number,
  payoutPercent: number
): { outcome: TradeOutcome; profitLoss: number; totalReturn: number } {
  if (currentPrice === entryPrice) {
    return {
      outcome: 'TIE',
      profitLoss: 0,
      totalReturn: Math.round(amount * 100) / 100,
    };
  }
  const isWin =
    direction === 'UP' ? currentPrice > entryPrice : currentPrice < entryPrice;
  if (isWin) {
    const { profit, totalReturn } = calculatePayout(amount, payoutPercent);
    return {
      outcome: 'WON',
      profitLoss: profit,
      totalReturn,
    };
  }
  return {
    outcome: 'LOST',
    profitLoss: -Math.round(amount * 100) / 100,
    totalReturn: 0,
  };
}

export function validateTradeOrder(params: {
  symbol: unknown;
  direction: unknown;
  amount: unknown;
  durationSeconds: unknown;
  entryPrice: unknown;
  balance: number;
  marketEnabled?: boolean;
  forexMarketOpen?: boolean;
}): { valid: true } | { valid: false; error: string } {
  if (!isValidAssetSymbol(params.symbol)) {
    return { valid: false, error: 'Unsupported trading pair selected.' };
  }
  if (params.marketEnabled === false) {
    return { valid: false, error: `${ASSET_MAP[params.symbol].pair} is currently paused by admin.` };
  }
  if (isRealMarketSymbol(params.symbol)) {
    const fxOpen = params.forexMarketOpen ?? isForexMarketOpenUtc().open;
    if (!fxOpen) {
      return { valid: false, error: 'Market Closed (Weekend) — Switch to OTC' };
    }
  }
  if (params.direction !== 'UP' && params.direction !== 'DOWN') {
    return { valid: false, error: 'Direction must be UP or DOWN.' };
  }
  if (!isValidExpiration(params.durationSeconds)) {
    return { valid: false, error: 'Invalid expiration duration.' };
  }
  if (typeof params.amount !== 'number' || !Number.isFinite(params.amount) || params.amount < 1) {
    return { valid: false, error: 'Minimum investment is $1.00.' };
  }
  if (params.amount > 50000) {
    return { valid: false, error: 'Maximum single trade investment is $50,000.00.' };
  }
  if (params.amount > params.balance) {
    return { valid: false, error: 'Insufficient balance for this investment.' };
  }
  if (typeof params.entryPrice !== 'number' || !Number.isFinite(params.entryPrice) || params.entryPrice <= 0) {
    return { valid: false, error: 'Live market price is unavailable. Please wait for feed sync.' };
  }
  return { valid: true };
}

export function validateWalletAction(params: {
  type: 'DEPOSIT' | 'WITHDRAWAL';
  amount: unknown;
  balance: number;
}): { valid: true; normalizedAmount: number } | { valid: false; error: string } {
  if (typeof params.amount !== 'number' || !Number.isFinite(params.amount) || params.amount <= 0) {
    return { valid: false, error: 'Enter a valid amount greater than $0.00.' };
  }
  const normalizedAmount = Math.round(params.amount * 100) / 100;
  if (normalizedAmount < 10) {
    return { valid: false, error: `Minimum ${params.type === 'DEPOSIT' ? 'deposit' : 'withdrawal'} is $10.00.` };
  }
  if (params.type === 'DEPOSIT' && normalizedAmount > 100000) {
    return { valid: false, error: 'Maximum single deposit is $100,000.00.' };
  }
  if (params.type === 'WITHDRAWAL' && normalizedAmount > params.balance) {
    return { valid: false, error: 'Withdrawal amount exceeds available balance.' };
  }
  return { valid: true, normalizedAmount };
}

export function formatAssetPrice(price: number, symbol: AssetSymbol | string): string {
  if (!Number.isFinite(price)) return '—';
  const decimals = ASSET_MAP[symbol as AssetSymbol]?.decimals ?? 4;
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCurrency(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (safe < 0) return `-$${absFormatted}`;
  if (showSign && safe > 0) return `+$${absFormatted}`;
  return `$${absFormatted}`;
}

export function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isTradeNotificationVisible(
  openedAt: number,
  nowMs: number,
  windowMs = 5000
): boolean {
  const elapsed = nowMs - openedAt;
  return elapsed < windowMs;
}

export function inferPaymentMethodCategory(method: PaymentMethodConfig): PaymentMethodCategory {
  if (method.category === 'E_PAY' || method.category === 'BANKS' || method.category === 'CRYPTO') {
    return method.category;
  }
  const haystack = `${method.id} ${method.label} ${method.networkName}`.toLowerCase();
  if (/(bank|visa|mastercard|card|wire|iban|swift)/.test(haystack)) {
    return 'BANKS';
  }
  if (/(bkash|nagad|rocket|upay|e-pay|epay|paytm|phonepe|upi|skrill|neteller|gcash|perfect\s*money|advcash)/.test(haystack)) {
    return 'E_PAY';
  }
  return 'CRYPTO';
}

function matchMethodIdFromDeposit(
  paymentMethods: PaymentMethodConfig[],
  methodId?: string,
  labelOrNetwork?: string
): string | null {
  if (typeof methodId === 'string' && methodId.trim()) {
    const exact = paymentMethods.find((m) => m.id === methodId.trim());
    if (exact) return exact.id;
  }
  if (typeof labelOrNetwork === 'string' && labelOrNetwork.trim()) {
    const clean = labelOrNetwork.trim().toLowerCase();
    const byId = paymentMethods.find((m) => m.id.toLowerCase() === clean);
    if (byId) return byId.id;
    const byLabel = paymentMethods.find((m) => m.label.toLowerCase() === clean);
    if (byLabel) return byLabel.id;
    const byKind = paymentMethods.find((m) => m.kind !== 'CUSTOM' && m.kind.toLowerCase() === clean);
    if (byKind) return byKind.id;
  }
  return null;
}

export function getDepositedMethodIds(
  paymentMethods: PaymentMethodConfig[],
  deposits: Pick<CryptoDepositRequest, 'methodId' | 'network' | 'status'>[],
  liveTransactions: Pick<WalletTransaction, 'type' | 'methodOrAsset' | 'network' | 'status'>[] = []
): string[] {
  const seen = new Set<string>();
  const orderedIds: string[] = [];

  for (const dep of deposits) {
    if (dep.status === 'REJECTED') continue;
    const matchedId = matchMethodIdFromDeposit(paymentMethods, dep.methodId, dep.network);
    if (matchedId && !seen.has(matchedId)) {
      seen.add(matchedId);
      orderedIds.push(matchedId);
    }
  }

  for (const tx of liveTransactions) {
    if (tx.type !== 'DEPOSIT' || tx.status === 'REJECTED') continue;
    if (tx.methodOrAsset.toLowerCase().includes('refund')) continue;
    const matchedId =
      matchMethodIdFromDeposit(paymentMethods, undefined, tx.methodOrAsset) ??
      matchMethodIdFromDeposit(paymentMethods, undefined, tx.network);
    if (matchedId && !seen.has(matchedId)) {
      seen.add(matchedId);
      orderedIds.push(matchedId);
    }
  }

  return orderedIds;
}

export function getEligibleWithdrawalMethods(
  paymentMethods: PaymentMethodConfig[],
  deposits: Pick<CryptoDepositRequest, 'methodId' | 'network' | 'status'>[],
  liveTransactions: Pick<WalletTransaction, 'type' | 'methodOrAsset' | 'network' | 'status'>[] = []
): PaymentMethodConfig[] {
  const depositedIds = getDepositedMethodIds(paymentMethods, deposits, liveTransactions);
  if (depositedIds.length === 0) return [];
  const byId = new Map(paymentMethods.map((m) => [m.id, m]));
  const eligible: PaymentMethodConfig[] = [];
  for (const id of depositedIds) {
    const method = byId.get(id);
    if (method && method.enabled && method.allowWithdraw) {
      eligible.push(method);
    }
  }
  return eligible;
}

export interface BonusPromoCode {
  id: string;
  code: string;
  bonusPercent: number;
  minDeposit: number;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export function normalizePromoCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '').slice(0, 24);
}

export function isValidPromoCodeFormat(code: string): boolean {
  const normalized = normalizePromoCode(code);
  return /^[A-Z0-9_-]{3,24}$/.test(normalized);
}

export function validateBonusCodeInput(input: {
  code?: unknown;
  bonusPercent?: unknown;
  minDeposit?: unknown;
}):
  | { ok: true; code: string; bonusPercent: number; minDeposit: number }
  | { ok: false; error: string } {
  const code = normalizePromoCode(input.code);
  if (!isValidPromoCodeFormat(code)) {
    return {
      ok: false,
      error: 'Promo code must be 3-24 characters using letters, numbers, - or _.',
    };
  }
  const pctRaw = Number(input.bonusPercent);
  if (!Number.isFinite(pctRaw) || pctRaw < 1 || pctRaw > 500) {
    return {
      ok: false,
      error: 'Bonus percentage must be between 1% and 500%.',
    };
  }
  const bonusPercent = Math.round(pctRaw * 100) / 100;
  const minRaw =
    input.minDeposit === undefined || input.minDeposit === '' || input.minDeposit === null
      ? 1
      : Number(input.minDeposit);
  if (!Number.isFinite(minRaw) || minRaw < 1 || minRaw > 100000) {
    return {
      ok: false,
      error: 'Minimum deposit must be between $1.00 and $100,000.00.',
    };
  }
  const minDeposit = Math.round(minRaw * 100) / 100;
  return { ok: true, code, bonusPercent, minDeposit };
}

export function calculateDepositBonus(
  amount: number,
  promo: BonusPromoCode | null | undefined
):
  | {
      ok: true;
      code: string;
      bonusPercent: number;
      minDeposit: number;
      bonusAmount: number;
      totalAmount: number;
    }
  | { ok: false; error: string } {
  if (!promo || !promo.enabled) {
    return { ok: false, error: 'This promo code is currently paused.' };
  }
  const cleanAmount = Number(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return { ok: false, error: 'Enter a valid deposit amount to apply bonus.' };
  }
  if (cleanAmount < promo.minDeposit) {
    return {
      ok: false,
      error: `Minimum deposit for ${promo.code} is $${promo.minDeposit.toFixed(2)}.`,
    };
  }
  const bonusAmount = Math.round(cleanAmount * (promo.bonusPercent / 100) * 100) / 100;
  const totalAmount = Math.round((cleanAmount + bonusAmount) * 100) / 100;
  return {
    ok: true,
    code: promo.code,
    bonusPercent: promo.bonusPercent,
    minDeposit: promo.minDeposit,
    bonusAmount,
    totalAmount,
  };
}


