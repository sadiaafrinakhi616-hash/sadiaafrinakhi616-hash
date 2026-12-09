import React from 'react';

interface LogoProps {
  compact?: boolean;
  hideTextOnMobile?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ compact = false, hideTextOnMobile = false }) => {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2.5 select-none shrink-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="w-6 h-6 sm:w-[30px] sm:h-[30px] shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="7"
          fill="#151a21"
          stroke="#26303d"
          strokeWidth="1.5"
        />
        <path
          d="M9 21V15.5M9 15.5L13.5 11L17.5 15L23 9.5M23 9.5H18.5M23 9.5V14"
          stroke="#00c853"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M9 23.5H23"
          stroke="#475569"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <span
          className={`${hideTextOnMobile ? 'hidden sm:inline' : ''} text-[13px] sm:text-[17px] font-bold tracking-tight text-white whitespace-nowrap`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Option Trading
        </span>
      )}
    </div>
  );
};
