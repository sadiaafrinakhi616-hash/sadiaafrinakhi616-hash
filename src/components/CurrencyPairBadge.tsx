import React from 'react';

interface CurrencyPairBadgeProps {
  base: string;
  quote: string;
  size?: 'sm' | 'md';
}

const COIN_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  BTC: { bg: '#f7931a', text: '#0b0e11', label: '₿' },
  ETH: { bg: '#627eea', text: '#ffffff', label: 'Ξ' },
  SOL: { bg: '#14f195', text: '#04140a', label: 'S' },
  USDT: { bg: '#26a17b', text: '#ffffff', label: '₮' },
};

function renderSingleCurrencyIcon(code: string, sizePx: number) {
  const half = sizePx / 2;
  switch (code) {
    case 'EUR':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#003399" />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const cx = 12 + Math.cos(rad) * 7.2;
            const cy = 12 + Math.sin(rad) * 7.2;
            return <circle key={deg} cx={cx} cy={cy} r="1.05" fill="#ffcc00" />;
          })}
        </svg>
      );
    case 'USD':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <clipPath id={`usd-${sizePx}`}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
          <g clipPath={`url(#usd-${sizePx})`}>
            <rect width="24" height="24" fill="#ffffff" />
            {[0, 4, 8, 12, 16, 20].map((y) => (
              <rect key={y} y={y} width="24" height="2" fill="#b22234" />
            ))}
            <rect width="12" height="12" fill="#3c3b6e" />
            <circle cx="3.5" cy="3.5" r="0.9" fill="#ffffff" />
            <circle cx="7.5" cy="3.5" r="0.9" fill="#ffffff" />
            <circle cx="5.5" cy="6.2" r="0.9" fill="#ffffff" />
            <circle cx="3.5" cy="8.8" r="0.9" fill="#ffffff" />
            <circle cx="7.5" cy="8.8" r="0.9" fill="#ffffff" />
          </g>
        </svg>
      );
    case 'GBP':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <clipPath id={`gbp-${sizePx}`}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
          <g clipPath={`url(#gbp-${sizePx})`}>
            <rect width="24" height="24" fill="#012169" />
            <path d="M0 0 L24 24 M24 0 L0 24" stroke="#ffffff" strokeWidth="4.5" />
            <path d="M0 0 L24 24 M24 0 L0 24" stroke="#c8102e" strokeWidth="2.2" />
            <path d="M12 0 V24 M0 12 H24" stroke="#ffffff" strokeWidth="6" />
            <path d="M12 0 V24 M0 12 H24" stroke="#c8102e" strokeWidth="3.5" />
          </g>
        </svg>
      );
    case 'JPY':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#ffffff" />
          <circle cx="12" cy="12" r="5.5" fill="#bc002d" />
        </svg>
      );
    case 'CAD':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <clipPath id={`cad-${sizePx}`}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
          <g clipPath={`url(#cad-${sizePx})`}>
            <rect width="6" height="24" x="0" fill="#d80621" />
            <rect width="12" height="24" x="6" fill="#ffffff" />
            <rect width="6" height="24" x="18" fill="#d80621" />
            <polygon points="12,6 13.8,10.5 16.8,10 14.2,13 15.2,16.5 12,14.5 8.8,16.5 9.8,13 7.2,10 10.2,10.5" fill="#d80621" />
          </g>
        </svg>
      );
    case 'BRL':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#009c3b" />
          <polygon points="12,3 21,12 12,21 3,12" fill="#ffdf00" />
          <circle cx="12" cy="12" r="4.3" fill="#002776" />
        </svg>
      );
    case 'MXN':
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <clipPath id={`mxn-${sizePx}`}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
          <g clipPath={`url(#mxn-${sizePx})`}>
            <rect width="8" height="24" x="0" fill="#006847" />
            <rect width="8" height="24" x="8" fill="#ffffff" />
            <rect width="8" height="24" x="16" fill="#ce1126" />
            <circle cx="12" cy="12" r="2.2" fill="#8b5a2b" />
          </g>
        </svg>
      );
    default: {
      const coin = COIN_COLORS[code] ?? { bg: '#334155', text: '#ffffff', label: code[0] ?? '$' };
      return (
        <svg width={sizePx} height={sizePx} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill={coin.bg} />
          <text
            x={half > 0 ? '12' : '12'}
            y="16"
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill={coin.text}
            fontFamily="system-ui, sans-serif"
          >
            {coin.label}
          </text>
        </svg>
      );
    }
  }
}

export const CurrencyPairBadge: React.FC<CurrencyPairBadgeProps> = ({
  base,
  quote,
  size = 'md',
}) => {
  const iconSize = size === 'sm' ? 18 : 20;
  return (
    <span
      className="relative inline-flex items-center shrink-0"
      style={{ width: iconSize * 1.55, height: iconSize }}
      aria-hidden="true"
    >
      <span className="rounded-full overflow-hidden ring-1 ring-[#0b0e11] z-10">
        {renderSingleCurrencyIcon(base, iconSize)}
      </span>
      <span
        className="rounded-full overflow-hidden ring-1 ring-[#0b0e11]"
        style={{ marginLeft: -Math.round(iconSize * 0.42) }}
      >
        {renderSingleCurrencyIcon(quote, iconSize)}
      </span>
    </span>
  );
};
