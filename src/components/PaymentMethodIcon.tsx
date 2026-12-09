import React from 'react';
import { inferPaymentMethodCategory, type PaymentMethodConfig } from '../shared/trading';

interface PaymentMethodIconProps {
  method: Pick<PaymentMethodConfig, 'id' | 'label' | 'networkName' | 'iconKey' | 'category' | 'kind'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  xs: { box: 'w-4 h-4', svg: 'w-4 h-4', sub: 'w-2.5 h-2.5 -right-0.5 -bottom-0.5' },
  sm: { box: 'w-6 h-6', svg: 'w-6 h-6', sub: 'w-3 h-3 -right-0.5 -bottom-0.5' },
  md: { box: 'w-9 h-9', svg: 'w-8 h-8', sub: 'w-4 h-4 -right-1 bottom-0.5' },
  lg: { box: 'w-11 h-11', svg: 'w-10 h-10', sub: 'w-4.5 h-4.5 -right-1 bottom-0.5' },
} as const;

type ChainKey = 'trc20' | 'erc20' | 'polygon' | 'bep20' | 'arbitrum' | 'optimism';

function resolveIconKey(
  method: Pick<PaymentMethodConfig, 'id' | 'label' | 'networkName' | 'iconKey' | 'category'>
): string {
  if (method.iconKey) return method.iconKey;
  const hay = `${method.id} ${method.label} ${method.networkName}`.toLowerCase();
  if (hay.includes('bybit')) return 'bybit';
  if (hay.includes('binance')) return 'binance';
  if (hay.includes('kucoin')) return 'kucoin';
  if (hay.includes('bkash')) return 'bkash';
  if (hay.includes('nagad')) return 'nagad';
  if (hay.includes('visa') || hay.includes('mastercard') || hay.includes('bank')) return 'card';
  if (hay.includes('usdt') && (hay.includes('trc') || hay.includes('tron'))) return 'usdt_trc20';
  if (hay.includes('usdt') && hay.includes('erc')) return 'usdt_erc20';
  if (hay.includes('usdt') && hay.includes('poly')) return 'usdt_polygon';
  if (hay.includes('usdt') && (hay.includes('bep') || hay.includes('bsc'))) return 'usdt_bep20';
  if (hay.includes('usdt') && hay.includes('arb')) return 'usdt_arbitrum';
  if (hay.includes('usdt') && hay.includes('opt')) return 'usdt_optimism';
  if (hay.includes('usdt') || hay.includes('tether')) return 'usdt_trc20';
  if (hay.includes('usdc') && hay.includes('erc')) return 'usdc_erc20';
  if (hay.includes('usdc') && hay.includes('poly')) return 'usdc_polygon';
  if (hay.includes('usdc') && hay.includes('bep')) return 'usdc_bep20';
  if (hay.includes('usdc')) return 'usdc_erc20';
  if (hay.includes('bitcoin cash') || hay.includes('bch')) return 'bch';
  if (hay.includes('bitcoin') || hay.includes('btc')) return 'btc';
  if (hay.includes('ethereum') || hay.includes('eth')) return 'eth';
  if (hay.includes('litecoin') || hay.includes('ltc')) return 'ltc';
  if (hay.includes('tron') || hay.includes('trx')) return 'trx';
  if (hay.includes('dash')) return 'dash';
  if (hay.includes('solana') || hay.includes('sol')) return 'sol';
  if (hay.includes('doge')) return 'doge';
  if (hay.includes('ripple') || hay.includes('xrp')) return 'xrp';
  if (hay.includes('ton')) return 'ton';
  if (hay.includes('bnb')) return 'bnb';
  if (hay.includes('cardano') || hay.includes('ada')) return 'ada';
  if (hay.includes('polkadot') || hay.includes('dot')) return 'dot';
  if (hay.includes('avalanche') || hay.includes('avax')) return 'avax';
  if (hay.includes('polygon') || hay.includes('matic') || hay.includes('pol')) return 'polygon';
  if (hay.includes('shib')) return 'shib';
  return 'generic';
}

function ChainBadge({ chain, className }: { chain: ChainKey; className: string }) {
  if (chain === 'trc20') {
    return (
      <span
        className={`absolute rounded-full bg-[#EF0027] ring-1 ring-white flex items-center justify-center ${className}`}
      >
        <svg viewBox="0 0 16 16" className="w-[70%] h-[70%]" fill="none" aria-hidden="true">
          <path d="M3 4.2L13 6L7.5 13L3 4.2Z" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (chain === 'erc20') {
    return (
      <span
        className={`absolute rounded-full bg-[#2C3446] ring-1 ring-white flex items-center justify-center ${className}`}
      >
        <svg viewBox="0 0 16 16" className="w-[72%] h-[72%]" fill="none" aria-hidden="true">
          <path d="M8 2.2L4.2 8.2L8 10.4L11.8 8.2L8 2.2Z" fill="#E2E8F0" />
          <path d="M8 11.2L4.2 9L8 13.8L11.8 9L8 11.2Z" fill="#94A3B8" />
        </svg>
      </span>
    );
  }
  if (chain === 'polygon') {
    return (
      <span
        className={`absolute rounded-full bg-[#8247E5] ring-1 ring-white flex items-center justify-center ${className}`}
      >
        <svg viewBox="0 0 16 16" className="w-[70%] h-[70%]" fill="none" aria-hidden="true">
          <path
            d="M10.8 6.4L9.3 5.5L7.8 6.4V9.8L6.2 10.7L4.7 9.8V8L6.2 7.1L7.1 7.6V6.2L6.2 5.7L3.5 7.3V10.5L6.2 12.1L9 10.5V7.1L10.5 6.2L12 7.1V8.9L10.5 9.8L9.6 9.3V10.7L10.5 11.2L13.2 9.6V6.4L10.8 6.4Z"
            fill="#fff"
          />
        </svg>
      </span>
    );
  }
  if (chain === 'bep20') {
    return (
      <span
        className={`absolute rounded-full bg-[#F3BA2F] ring-1 ring-white flex items-center justify-center ${className}`}
      >
        <svg viewBox="0 0 16 16" className="w-[70%] h-[70%]" fill="none" aria-hidden="true">
          <path d="M8 3.2L10.2 5.4L8 7.6L5.8 5.4L8 3.2Z" fill="#fff" />
          <path d="M8 8.4L10.2 10.6L8 12.8L5.8 10.6L8 8.4Z" fill="#fff" />
          <path d="M3.2 8L4.9 6.3L6.6 8L4.9 9.7L3.2 8Z" fill="#fff" />
          <path d="M9.4 8L11.1 6.3L12.8 8L11.1 9.7L9.4 8Z" fill="#fff" />
        </svg>
      </span>
    );
  }
  if (chain === 'arbitrum') {
    return (
      <span
        className={`absolute rounded-full bg-[#213147] ring-1 ring-white flex items-center justify-center ${className}`}
      >
        <svg viewBox="0 0 16 16" className="w-[70%] h-[70%]" fill="none" aria-hidden="true">
          <path d="M8 2.6L12.6 5.2V10.8L8 13.4L3.4 10.8V5.2L8 2.6Z" stroke="#28A0F0" strokeWidth="1.5" />
          <path d="M6.4 10.6L8 5.4L9.6 10.6" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={`absolute rounded-full bg-[#FF0420] ring-1 ring-white flex items-center justify-center ${className}`}
    >
      <span className="text-[6px] font-black text-white leading-none">OP</span>
    </span>
  );
}

function TetherBase({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#26A17B" />
      <path
        d="M17.9 17.05V17.05C17.78 17.06 17.2 17.1 16 17.1C15 17.1 14.3 17.06 14.08 17.05V17.05C10.35 16.88 7.55 16.22 7.55 15.43C7.55 14.64 10.35 13.98 14.08 13.81V16.4C14.32 16.42 15.05 16.46 16.02 16.46C17.18 16.46 17.76 16.41 17.9 16.4V13.81C21.62 13.98 24.42 14.64 24.42 15.43C24.42 16.22 21.62 16.88 17.9 17.05ZM17.9 13.55V11.24H23.16V7.75H8.84V11.24H14.1V13.55C9.88 13.75 6.72 14.59 6.72 15.6C6.72 16.61 9.88 17.45 14.1 17.65V24.98H17.9V17.65C22.12 17.45 25.28 16.61 25.28 15.6C25.28 14.59 22.12 13.75 17.9 13.55Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function UsdcBase({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#2775CA" />
      <path
        d="M11.6 7.9C8.2 9.4 6 12.6 6 16C6 19.4 8.2 22.6 11.6 24.1"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M20.4 7.9C23.8 9.4 26 12.6 26 16C26 19.4 23.8 22.6 20.4 24.1"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M16 9.5V22.5M18.6 12.8C18.6 11.7 17.4 11 16 11C14.5 11 13.5 11.7 13.5 12.7C13.5 13.8 14.6 14.3 16.2 14.7C17.8 15.1 18.8 15.7 18.8 16.9C18.8 18.1 17.6 18.9 16 18.9C14.4 18.9 13.3 18.1 13.2 17"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const PaymentMethodIcon: React.FC<PaymentMethodIconProps> = ({ method, size = 'md' }) => {
  const s = SIZE_MAP[size];
  const key = resolveIconKey(method);

  if (key.startsWith('usdt_')) {
    const chain = key.replace('usdt_', '') as ChainKey;
    return (
      <span className={`relative inline-flex items-center justify-center shrink-0 ${s.box}`}>
        <TetherBase className={s.svg} />
        <ChainBadge chain={chain} className={s.sub} />
      </span>
    );
  }

  if (key.startsWith('usdc_')) {
    const chain = key.replace('usdc_', '') as ChainKey;
    return (
      <span className={`relative inline-flex items-center justify-center shrink-0 ${s.box}`}>
        <UsdcBase className={s.svg} />
        <ChainBadge chain={chain} className={s.sub} />
      </span>
    );
  }

  const renderSvg = () => {
    switch (key) {
      case 'bybit':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <rect width="32" height="32" rx="6" fill="#121417" />
            <text
              x="16"
              y="18.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="7.6"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
              letterSpacing="0.3"
            >
              BYB
              <tspan fill="#F7A600">I</tspan>
              T
            </text>
          </svg>
        );
      case 'binance':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <path d="M16 4L20.1 8.1L16 12.2L11.9 8.1L16 4Z" fill="#F0B90B" />
            <path d="M16 19.8L20.1 23.9L16 28L11.9 23.9L16 19.8Z" fill="#F0B90B" />
            <path d="M4 16L8.1 11.9L12.2 16L8.1 20.1L4 16Z" fill="#F0B90B" />
            <path d="M19.8 16L23.9 11.9L28 16L23.9 20.1L19.8 16Z" fill="#F0B90B" />
            <path d="M16 13L19 16L16 19L13 16L16 13Z" fill="#F0B90B" />
          </svg>
        );
      case 'kucoin':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <rect x="2" y="2" width="28" height="28" rx="6" fill="#23AF91" />
            <path
              d="M11 8.5V23.5M11 16L18.8 9.2L22.6 12.8M11 16L18.8 22.8L22.6 19.2"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="17.8" cy="16" r="1.8" fill="#FFFFFF" />
          </svg>
        );
      case 'btc':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#F7931A" />
            <path
              d="M21.4 13.8C21.8 11.5 20 10.2 17.5 9.4L18.2 6.6L16.5 6.2L15.8 8.9L14.4 8.6L15.1 5.8L13.4 5.4L12.7 8.2L9.3 7.3L8.8 9.2C8.8 9.2 10.1 9.5 10.1 9.5C10.8 9.7 10.9 10.2 10.9 10.5L9.1 17.6C9 17.9 8.7 18.2 8.2 18.1L6.9 17.8L6.1 19.8L9.3 20.6L8.6 23.4L10.3 23.8L11 21L12.4 21.3L11.7 24.2L13.4 24.6L14.1 21.8C17.2 22.4 19.6 22.1 20.6 19.3C21.4 17 20.6 15.7 19 14.9C20.2 14.7 21.1 14.3 21.4 13.8ZM17.6 18.4C17 20.7 13.2 19.5 11.9 19.1L12.9 15.1C14.2 15.4 18.2 16 17.6 18.4ZM18.2 13.4C17.7 15.5 14.5 14.4 13.5 14.1L14.4 10.5C15.5 10.8 18.8 11.3 18.2 13.4Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      case 'eth':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <path d="M16 3L8.2 16.1L16 20.7V3Z" fill="#62688F" />
            <path d="M16 3L23.8 16.1L16 20.7V3Z" fill="#454A75" />
            <path d="M16 22.1L8.2 17.5L16 29V22.1Z" fill="#8A92B2" />
            <path d="M16 22.1L23.8 17.5L16 29V22.1Z" fill="#454A75" />
            <path d="M16 20.7L23.8 16.1L16 12.6V20.7Z" fill="#2F3352" />
            <path d="M8.2 16.1L16 20.7V12.6L8.2 16.1Z" fill="#62688F" />
          </svg>
        );
      case 'ltc':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#345D9D" />
            <path
              d="M14.2 8.2H18.1L16.3 15.2L18.9 14.2L18.3 16.4L15.7 17.4L14.7 21.2H21.2L20.4 24H9.6L11.5 17.1L9.6 17.8L10.2 15.6L12.1 14.9L14.2 8.2Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      case 'bch':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#8DC351" />
            <path
              d="M20.3 12.6C19.8 10.5 17.8 9.9 15.5 10.3L14.9 7.8L13.3 8.2L13.9 10.6L12.6 10.9L12 8.5L10.4 8.9L11 11.4L7.8 12.2L8.3 14L9.5 13.7C10.1 13.6 10.5 13.9 10.7 14.4L12.3 20.8C12.4 21.1 12.3 21.5 11.8 21.6L10.6 21.9L10.9 23.9L14.1 23.1L14.7 25.5L16.3 25.1L15.7 22.7L17 22.4L17.6 24.8L19.2 24.4L18.6 22C21.3 21.2 23 19.7 22.3 16.9C21.8 14.9 20.4 14.2 18.8 14.4C19.8 13.8 20.5 13.2 20.3 12.6ZM19.2 17.6C19.6 19.6 16 20.4 14.8 20.7L13.9 17.1C15.1 16.8 18.8 15.6 19.2 17.6ZM17.6 13.2C18 14.9 15 15.5 14 15.8L13.2 12.5C14.2 12.3 17.2 11.5 17.6 13.2Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      case 'trx':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#EF0027" />
            <path d="M8.5 9.2L23.5 12L15.2 24.2L8.5 9.2Z" stroke="#fff" strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M8.5 9.2L16.2 15L23.5 12M16.2 15L15.2 24.2" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        );
      case 'dash':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#008CE7" />
            <path
              d="M11 10.5H20.4C22.4 10.5 23.4 11.7 22.9 13.6L21.6 18.4C21.1 20.3 19.4 21.5 17.4 21.5H8L8.9 18.4H17.3L18.7 13.6H10.1L11 10.5ZM7.5 14.7H13.5L12.8 17.3H6.8L7.5 14.7Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      case 'sol':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#14171F" />
            <path d="M9.5 10.5H21.2L22.8 8.7H11.1L9.5 10.5Z" fill="#00FFA3" />
            <path d="M9.5 17H21.2L22.8 15.2H11.1L9.5 17Z" fill="#3B82F6" />
            <path d="M11.1 23.3H22.8L21.2 21.5H9.5L11.1 23.3Z" fill="#A855F7" />
          </svg>
        );
      case 'doge':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#C2A633" />
            <path
              d="M11.5 9.2H16.5C20.2 9.2 22.4 12 22.4 16C22.4 20 20.2 22.8 16.5 22.8H11.5V9.2ZM14 11.6V20.4H16.3C18.5 20.4 19.7 18.7 19.7 16C19.7 13.3 18.5 11.6 16.3 11.6H14Z"
              fill="#FFFFFF"
            />
            <rect x="9.5" y="15" width="7" height="2" rx="1" fill="#FFFFFF" />
          </svg>
        );
      case 'xrp':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#23292F" />
            <path
              d="M9.5 9.2L14.2 13.8C15.2 14.8 16.8 14.8 17.8 13.8L22.5 9.2M9.5 22.8L14.2 18.2C15.2 17.2 16.8 17.2 17.8 18.2L22.5 22.8"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        );
      case 'ton':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#0098EA" />
            <path
              d="M10.2 10.6H21.8C22.6 10.6 23.1 11.4 22.7 12.1L16.9 22.2C16.5 22.9 15.5 22.9 15.1 22.2L9.3 12.1C8.9 11.4 9.4 10.6 10.2 10.6ZM16 10.6V22"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        );
      case 'bnb':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#F3BA2F" />
            <path d="M16 7L19.8 10.8L16 14.6L12.2 10.8L16 7Z" fill="#fff" />
            <path d="M16 17.4L19.8 21.2L16 25L12.2 21.2L16 17.4Z" fill="#fff" />
            <path d="M7 16L10.3 12.7L13.6 16L10.3 19.3L7 16Z" fill="#fff" />
            <path d="M18.4 16L21.7 12.7L25 16L21.7 19.3L18.4 16Z" fill="#fff" />
          </svg>
        );
      case 'ada':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#0033AD" />
            <circle cx="16" cy="16" r="2.2" fill="#fff" />
            {[0, 60, 120, 180, 240, 300].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <circle
                  key={deg}
                  cx={16 + Math.cos(rad) * 6.5}
                  cy={16 + Math.sin(rad) * 6.5}
                  r="1.4"
                  fill="#fff"
                />
              );
            })}
          </svg>
        );
      case 'dot':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#E6007A" />
            <ellipse cx="16" cy="9" rx="3" ry="2" fill="#fff" />
            <ellipse cx="16" cy="23" rx="3" ry="2" fill="#fff" />
            <ellipse cx="10" cy="12.5" rx="2" ry="3" transform="rotate(-30 10 12.5)" fill="#fff" />
            <ellipse cx="22" cy="12.5" rx="2" ry="3" transform="rotate(30 22 12.5)" fill="#fff" />
            <ellipse cx="10" cy="19.5" rx="2" ry="3" transform="rotate(30 10 19.5)" fill="#fff" />
            <ellipse cx="22" cy="19.5" rx="2" ry="3" transform="rotate(-30 22 19.5)" fill="#fff" />
          </svg>
        );
      case 'avax':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#E84142" />
            <path d="M16 8.2L9.2 21.5H13.4L16 16.1L18.6 21.5H22.8L16 8.2Z" fill="#fff" />
            <path d="M19.8 18.2L17.9 21.5H21.9L19.8 18.2Z" fill="#fff" />
          </svg>
        );
      case 'polygon':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#8247E5" />
            <path
              d="M20.6 13.4L18.1 12L15.6 13.4V18.8L13.1 20.2L10.6 18.8V16L13.1 14.6L14.5 15.4V13.2L13.1 12.4L8.7 14.9V19.9L13.1 22.4L17.5 19.9V14.5L20 13.1L22.5 14.5V17.3L20 18.7L18.6 17.9V20.1L20 20.9L24.4 18.4V13.4H20.6Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      case 'shib':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="#FFA409" />
            <path d="M10 10L13.5 13L16 12L18.5 13L22 10L21 19L16 23L11 19L10 10Z" fill="#FFFFFF" />
            <circle cx="13.8" cy="16" r="1.1" fill="#18181B" />
            <circle cx="18.2" cy="16" r="1.1" fill="#18181B" />
          </svg>
        );
      case 'bkash':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <rect x="2" y="2" width="28" height="28" rx="6" fill="#E2136E" />
            <path d="M10 9.5L18.2 14.6L15.1 20.2L10 9.5Z" fill="#FFFFFF" />
            <path d="M18.2 14.6L23 11.2L20.1 19.5L15.1 20.2L18.2 14.6Z" fill="#FCE7F3" />
            <path d="M15.1 20.2L17.3 23.6L12.6 21.8L15.1 20.2Z" fill="#FFFFFF" />
          </svg>
        );
      case 'nagad':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <rect x="2" y="2" width="28" height="28" rx="6" fill="#F46524" />
            <circle cx="16" cy="16" r="8.2" fill="#FFFFFF" />
            <path
              d="M15.8 10.6C18.6 10.8 20.8 13.1 20.6 16.1C20.4 18.8 18.2 21 15.5 21C13.1 21 11.4 19.3 11.4 17C11.4 14.9 13.1 13.4 15.2 13.5C16.8 13.6 18 14.9 17.9 16.5C17.8 17.8 16.7 18.7 15.4 18.6C14.4 18.5 13.8 17.7 13.9 16.7"
              stroke="#F46524"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        );
      case 'card':
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <circle cx="11.5" cy="16" r="8.5" fill="#EB001B" />
            <circle cx="20.5" cy="16" r="8.5" fill="#F79E1B" fillOpacity="0.9" />
          </svg>
        );
      default: {
        const category = inferPaymentMethodCategory({
          id: method.id,
          label: method.label,
          networkName: method.networkName,
          address: '',
          minAmount: 10,
          confirmations: '',
          enabled: true,
          allowDeposit: true,
          allowWithdraw: true,
          kind: method.kind,
          hasCustomScanner: false,
          category: method.category,
        });
        const bg =
          category === 'E_PAY' ? '#7C3AED' : category === 'BANKS' ? '#2563EB' : '#0CAF52';
        const initials = method.label
          .replace(/[^A-Za-z0-9 ]/g, '')
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('') || 'PM';
        return (
          <svg viewBox="0 0 32 32" className={s.svg} fill="none" aria-hidden="true">
            <rect x="2" y="2" width="28" height="28" rx="8" fill={bg} />
            <text
              x="16"
              y="19.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
            >
              {initials}
            </text>
          </svg>
        );
      }
    }
  };

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${s.box}`}>
      {renderSvg()}
    </span>
  );
};
