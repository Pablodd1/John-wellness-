import React from 'react';
import { cn } from '../lib/utils';

interface CuasarLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showSubtitle?: boolean;
  /** 'dark' = ink marks for light surfaces (default); 'light' = white marks for inverted surfaces. */
  theme?: 'dark' | 'light';
}

export function CuasarLogo({
  className,
  size = 'md',
  showSubtitle = true,
  theme = 'dark'
}: CuasarLogoProps) {
  const inverted = theme === 'light';
  const mark = inverted ? '#ffffff' : '#0a0a0a';

  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
    xl: 'w-12 h-12',
  };

  const textSizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-lg',
    xl: 'text-xl',
  };

  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      {/* Keel & Celestial Axis emblem — a square cell; only the horizon carries the signal color */}
      <div className={cn(
        iconSizes[size],
        "border flex items-center justify-center flex-shrink-0",
        inverted ? "border-white" : "border-[#0a0a0a]"
      )}>
        <svg
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-5/6 h-5/6"
          aria-hidden="true"
        >
          {/* Outer Diamond Keel Orbit */}
          <path
            d="M20 4L34 20L20 36L6 20L20 4Z"
            stroke={mark}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          {/* Vertical Precision Keel Axis */}
          <line x1="20" y1="8" x2="20" y2="32" stroke={mark} strokeWidth="2" strokeLinecap="round" />
          {/* Horizontal Longevity Horizon — the one signal-colored stroke */}
          <line x1="12" y1="20" x2="28" y2="20" stroke="#e2452a" strokeWidth="1.5" strokeLinecap="round" />
          {/* Central Pulsar / Bio-Core Node */}
          <circle cx="20" cy="20" r="3" fill={mark} />
          {/* Subtle 4-Point Focal Rays */}
          <circle cx="20" cy="11" r="1" fill="#e2452a" />
          <circle cx="20" cy="29" r="1" fill="#e2452a" />
        </svg>
      </div>

      {/* Brand Typography */}
      <div className="flex flex-col leading-none">
        <span className={cn(
          "font-semibold tracking-[-0.03em] font-sans",
          textSizes[size],
          inverted ? "text-white" : "text-[#0a0a0a]"
        )}>
          CuasarX
        </span>

        {showSubtitle && (
          <span className={cn(
            "text-[9px] tracking-[0.16em] uppercase font-medium mt-1",
            inverted ? "text-stone-300" : "text-stone-400"
          )}>
            Longevity by Keel
          </span>
        )}
      </div>
    </div>
  );
}
