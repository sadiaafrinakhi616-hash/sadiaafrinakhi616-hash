import type { ChartStyle } from './candles';

export type PlatformLanguage = 'en' | 'bn' | 'es' | 'hi' | 'pt';
export type ThemeTemplate = 'light' | 'twilight' | 'full_night';

export interface PlatformSettings {
  chartStyle: ChartStyle;
  language: PlatformLanguage;
  timezoneOffsetMinutes: number;
  themeTemplate: ThemeTemplate;
  gridOpacity: number;
  autoScrolling: boolean;
  oneClickTrade: boolean;
  soundEnabled: boolean;
}

export const PLATFORM_SETTINGS_STORAGE_KEY = 'ot_platform_settings_v1';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  chartStyle: 'candles',
  language: 'en',
  timezoneOffsetMinutes: 0,
  themeTemplate: 'full_night',
  gridOpacity: 8,
  autoScrolling: true,
  oneClickTrade: true,
  soundEnabled: true,
};

export const LANGUAGE_OPTIONS: readonly { value: PlatformLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'bn', label: 'বাংলা (Bengali)' },
  { value: 'es', label: 'Español' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
  { value: 'pt', label: 'Português' },
];

export const TIMEZONE_OPTIONS: readonly { offsetMinutes: number; label: string }[] = [
  { offsetMinutes: -480, label: '(UTC-08:00)' },
  { offsetMinutes: -300, label: '(UTC-05:00)' },
  { offsetMinutes: 0, label: '(UTC+00:00)' },
  { offsetMinutes: 60, label: '(UTC+01:00)' },
  { offsetMinutes: 180, label: '(UTC+03:00)' },
  { offsetMinutes: 330, label: '(UTC+05:30)' },
  { offsetMinutes: 360, label: '(UTC+06:00)' },
  { offsetMinutes: 480, label: '(UTC+08:00)' },
  { offsetMinutes: 540, label: '(UTC+09:00)' },
];

export function clampGridOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PLATFORM_SETTINGS.gridOpacity;
  return Math.max(0, Math.min(20, Math.round(value)));
}

export function isValidChartStyle(value: unknown): value is ChartStyle {
  return value === 'area' || value === 'candles' || value === 'bars' || value === 'heiken_ashi';
}

export function isValidLanguage(value: unknown): value is PlatformLanguage {
  return value === 'en' || value === 'bn' || value === 'es' || value === 'hi' || value === 'pt';
}

export function isValidThemeTemplate(value: unknown): value is ThemeTemplate {
  return value === 'light' || value === 'twilight' || value === 'full_night';
}

export function sanitizePlatformSettings(
  raw: Partial<PlatformSettings> | null | undefined
): PlatformSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
  const validOffsets = new Set(TIMEZONE_OPTIONS.map((t) => t.offsetMinutes));
  return {
    chartStyle: isValidChartStyle(raw.chartStyle)
      ? raw.chartStyle
      : DEFAULT_PLATFORM_SETTINGS.chartStyle,
    language: isValidLanguage(raw.language)
      ? raw.language
      : DEFAULT_PLATFORM_SETTINGS.language,
    timezoneOffsetMinutes:
      typeof raw.timezoneOffsetMinutes === 'number' && validOffsets.has(raw.timezoneOffsetMinutes)
        ? raw.timezoneOffsetMinutes
        : DEFAULT_PLATFORM_SETTINGS.timezoneOffsetMinutes,
    themeTemplate: isValidThemeTemplate(raw.themeTemplate)
      ? raw.themeTemplate
      : DEFAULT_PLATFORM_SETTINGS.themeTemplate,
    gridOpacity:
      typeof raw.gridOpacity === 'number'
        ? clampGridOpacity(raw.gridOpacity)
        : DEFAULT_PLATFORM_SETTINGS.gridOpacity,
    autoScrolling:
      typeof raw.autoScrolling === 'boolean'
        ? raw.autoScrolling
        : DEFAULT_PLATFORM_SETTINGS.autoScrolling,
    oneClickTrade:
      typeof raw.oneClickTrade === 'boolean'
        ? raw.oneClickTrade
        : DEFAULT_PLATFORM_SETTINGS.oneClickTrade,
    soundEnabled:
      typeof raw.soundEnabled === 'boolean'
        ? raw.soundEnabled
        : DEFAULT_PLATFORM_SETTINGS.soundEnabled,
  };
}

export function loadPlatformSettings(): PlatformSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_PLATFORM_SETTINGS };
  try {
    const raw = window.localStorage.getItem(PLATFORM_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLATFORM_SETTINGS };
    return sanitizePlatformSettings(JSON.parse(raw) as Partial<PlatformSettings>);
  } catch {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
}

export function savePlatformSettings(settings: PlatformSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLATFORM_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatTimeWithOffset(
  timestampMs: number,
  offsetMinutes: number,
  includeSeconds = true
): string {
  const shifted = new Date(timestampMs + offsetMinutes * 60_000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  if (!includeSeconds) {
    return `${hh}:${mm}`;
  }
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatUtcOffsetTag(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'UTC';
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0 ? `UTC${sign}${hrs}` : `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}`;
}

export function getChartThemePalette(theme: ThemeTemplate, gridOpacity: number) {
  const clampedOpacity = clampGridOpacity(gridOpacity);
  const gridAlpha = Math.round(clampedOpacity * 0.008 * 1000) / 1000;

  if (theme === 'light') {
    return {
      chartBg: '#f8fafc',
      textColor: '#475569',
      gridColor: `rgba(15, 23, 42, ${gridAlpha})`,
      borderColor: 'rgba(15, 23, 42, 0.12)',
      crosshairColor: 'rgba(71, 85, 105, 0.45)',
      crosshairLabelBg: '#1e293b',
      areaLineColor: '#0284c7',
      areaTopColor: 'rgba(2, 132, 199, 0.28)',
      areaBottomColor: 'rgba(2, 132, 199, 0.02)',
      guideLineColor: 'rgba(51, 65, 85, 0.35)',
    };
  }

  if (theme === 'twilight') {
    return {
      chartBg: '#161e2e',
      textColor: '#94a3b8',
      gridColor: `rgba(226, 232, 240, ${gridAlpha})`,
      borderColor: 'rgba(148, 163, 184, 0.12)',
      crosshairColor: 'rgba(148, 163, 184, 0.38)',
      crosshairLabelBg: '#232e42',
      areaLineColor: '#38bdf8',
      areaTopColor: 'rgba(56, 189, 248, 0.28)',
      areaBottomColor: 'rgba(56, 189, 248, 0.02)',
      guideLineColor: 'rgba(226, 232, 240, 0.36)',
    };
  }

  return {
    chartBg: 'transparent',
    textColor: '#94a3b8',
    gridColor: `rgba(255, 255, 255, ${gridAlpha})`,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    crosshairColor: 'rgba(148, 163, 184, 0.35)',
    crosshairLabelBg: '#1a222e',
    areaLineColor: '#3b82f6',
    areaTopColor: 'rgba(59, 130, 246, 0.3)',
    areaBottomColor: 'rgba(59, 130, 246, 0.02)',
    guideLineColor: 'rgba(226, 232, 240, 0.36)',
  };
}

type TranslationDict = {
  trade: string;
  deposit: string;
  withdraw: string;
  transactions: string;
  leaderboard: string;
  profile: string;
  admin: string;
  settings: string;
  language: string;
  timezone: string;
  template: string;
  lightMode: string;
  twilight: string;
  fullNight: string;
  platform: string;
  gridOpacity: string;
  autoScrolling: string;
  autoScrollingDesc: string;
  oneClickTrade: string;
  buy: string;
  sell: string;
  payout: string;
  investment: string;
  time: string;
};

const TRANSLATIONS: Record<PlatformLanguage, TranslationDict> = {
  en: {
    trade: 'Trade',
    deposit: 'Deposit',
    withdraw: 'Withdraw',
    transactions: 'Transactions',
    leaderboard: 'Top Trader Leaderboard',
    profile: 'Profile',
    admin: 'Admin',
    settings: 'Settings',
    language: 'Language',
    timezone: 'Timezone',
    template: 'TEMPLATE',
    lightMode: 'Light Mode',
    twilight: 'Twilight',
    fullNight: 'Full Night',
    platform: 'PLATFORM',
    gridOpacity: "Grid's opacity",
    autoScrolling: 'Auto-scrolling',
    autoScrollingDesc: 'Automatic graphic scrolling',
    oneClickTrade: '1-click trade',
    buy: 'Buy',
    sell: 'Sell',
    payout: 'Payout',
    investment: 'Investment',
    time: 'Time',
  },
  bn: {
    trade: 'ট্রেড',
    deposit: 'ডিপোজিট',
    withdraw: 'উইথড্র',
    transactions: 'লেনদেন',
    leaderboard: 'লিডারবোর্ড',
    profile: 'প্রোফাইল',
    admin: 'অ্যাডমিন',
    settings: 'সেটিংস',
    language: 'Language',
    timezone: 'Timezone',
    template: 'TEMPLATE',
    lightMode: 'Light Mode',
    twilight: 'Twilight',
    fullNight: 'Full Night',
    platform: 'PLATFORM',
    gridOpacity: "Grid's opacity",
    autoScrolling: 'Auto-scrolling',
    autoScrollingDesc: 'Automatic graphic scrolling',
    oneClickTrade: '1-click trade',
    buy: 'Buy',
    sell: 'Sell',
    payout: 'Payout',
    investment: 'Investment',
    time: 'Time',
  },
  es: {
    trade: 'Operar',
    deposit: 'Depositar',
    withdraw: 'Retirar',
    transactions: 'Historial',
    leaderboard: 'Top Traders',
    profile: 'Perfil',
    admin: 'Admin',
    settings: 'Ajustes',
    language: 'Idioma',
    timezone: 'Zona horaria',
    template: 'PLANTILLA',
    lightMode: 'Modo Claro',
    twilight: 'Crepúsculo',
    fullNight: 'Noche Total',
    platform: 'PLATAFORMA',
    gridOpacity: 'Opacidad de cuadrícula',
    autoScrolling: 'Desplazamiento auto',
    autoScrollingDesc: 'Desplazamiento gráfico automático',
    oneClickTrade: 'Operar en 1 clic',
    buy: 'Subir',
    sell: 'Bajar',
    payout: 'Pago',
    investment: 'Inversión',
    time: 'Tiempo',
  },
  hi: {
    trade: 'ट्रेड',
    deposit: 'डिपॉज़िट',
    withdraw: 'निकासी',
    transactions: 'लेन-देन',
    leaderboard: 'लीडरबोर्ड',
    profile: 'प्रोफ़ाइल',
    admin: 'एडमिन',
    settings: 'सेटिंग्स',
    language: 'Language',
    timezone: 'Timezone',
    template: 'TEMPLATE',
    lightMode: 'Light Mode',
    twilight: 'Twilight',
    fullNight: 'Full Night',
    platform: 'PLATFORM',
    gridOpacity: "Grid's opacity",
    autoScrolling: 'Auto-scrolling',
    autoScrollingDesc: 'Automatic graphic scrolling',
    oneClickTrade: '1-click trade',
    buy: 'Buy',
    sell: 'Sell',
    payout: 'Payout',
    investment: 'Investment',
    time: 'Time',
  },
  pt: {
    trade: 'Negociar',
    deposit: 'Depósito',
    withdraw: 'Saque',
    transactions: 'Transações',
    leaderboard: 'Ranking',
    profile: 'Perfil',
    admin: 'Admin',
    settings: 'Configurações',
    language: 'Idioma',
    timezone: 'Fuso horário',
    template: 'TEMA',
    lightMode: 'Modo Claro',
    twilight: 'Crepúsculo',
    fullNight: 'Noite Total',
    platform: 'PLATAFORMA',
    gridOpacity: 'Opacidade da grade',
    autoScrolling: 'Rolagem automática',
    autoScrollingDesc: 'Rolagem gráfica automática',
    oneClickTrade: 'Negociar em 1 clique',
    buy: 'Compra',
    sell: 'Venda',
    payout: 'Retorno',
    investment: 'Valor',
    time: 'Tempo',
  },
};

export function getUiText(lang: PlatformLanguage): TranslationDict {
  return TRANSLATIONS[lang] ?? TRANSLATIONS.en;
}
