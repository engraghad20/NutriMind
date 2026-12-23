import { useId } from 'react';

export function BrandLogo({
  light = false,
  layout = 'horizontal',
  size = 'md',
  className = '',
}: {
  light?: boolean;
  layout?: 'horizontal' | 'stacked';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const leftLeafGrad = `nm-leaf-left-${uid}`;
  const topLeafGrad = `nm-leaf-top-${uid}`;
  const rightPetalGrad = `nm-leaf-right-${uid}`;
  const stemGlow = `nm-stem-glow-${uid}`;

  const iconW = size === 'sm' ? 30 : size === 'lg' ? 46 : layout === 'stacked' ? 44 : 36;
  const iconH = Math.round(iconW * 0.9);
  const textSize =
    size === 'sm'
      ? 'text-[17px]'
      : size === 'lg'
        ? 'text-[24px]'
        : layout === 'stacked'
          ? 'text-[23px]'
          : 'text-[19px] sm:text-[20px]';

  const hasCustomDisplay = /\b(hidden|flex|inline-flex|block|inline-block|grid)\b/.test(className);

  return (
    <span
      className={`${hasCustomDisplay ? '' : 'inline-flex'} ${
        layout === 'stacked' ? 'flex-col items-start gap-2' : 'items-center gap-2 sm:gap-2.5'
      } whitespace-nowrap shrink-0 select-none group ${className}`}
    >
      <svg
        width={iconW}
        height={iconH}
        viewBox="0 0 48 42"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 transition-transform duration-300 ease-out group-hover:scale-[1.07] drop-shadow-[0_4px_10px_rgba(35,78,54,0.18)]"
      >
        <defs>
          <linearGradient id={leftLeafGrad} x1="6" y1="10" x2="23" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8DE868" />
            <stop offset="55%" stopColor="#4BB452" />
            <stop offset="100%" stopColor="#266D39" />
          </linearGradient>

          <linearGradient id={topLeafGrad} x1="20" y1="2" x2="36" y2="31" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C4FF86" />
            <stop offset="50%" stopColor="#72D153" />
            <stop offset="100%" stopColor="#358C44" />
          </linearGradient>

          <linearGradient id={rightPetalGrad} x1="25" y1="21" x2="41" y2="35" gradientUnits="userSpaceOnUse">
            {light ? (
              <>
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#DFF4E2" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#2A6141" />
                <stop offset="100%" stopColor="#163925" />
              </>
            )}
          </linearGradient>

          <linearGradient id={stemGlow} x1="22" y1="26" x2="23" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={light ? '#9EEB76' : '#4EA854'} />
            <stop offset="100%" stopColor={light ? '#5AB85C' : '#234E36'} />
          </linearGradient>
        </defs>

        {/* Left Sculpted Tree Leaf */}
        <path
          d="M21.8 32.5C13.8 31.2 6.8 25.4 5.2 15.8C4.8 13.4 6.2 11.8 8.6 12.2C16.8 13.4 22.5 20.4 22.6 31.2C22.6 32.1 22.3 32.6 21.8 32.5Z"
          fill={`url(#${leftLeafGrad})`}
        />
        <path
          d="M9.5 16.5C14.2 19.6 18.2 24.4 21.2 30.2"
          stroke={light ? 'rgba(255,255,255,0.42)' : 'rgba(230,255,232,0.48)'}
          strokeWidth="1.25"
          strokeLinecap="round"
        />

        {/* Center Tall Crown Leaf */}
        <path
          d="M22.8 31.4C19.6 21.8 22.8 10.6 33.4 4.4C35.2 3.3 37.2 4.6 36.8 6.8C35.2 17.8 30.4 26.8 23.8 31.8C23.3 32.1 22.9 31.9 22.8 31.4Z"
          fill={`url(#${topLeafGrad})`}
        />
        <path
          d="M32.8 9.2C29.4 15.4 26.2 22.4 23.8 29.8"
          stroke="rgba(255,255,255,0.52)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />

        {/* Right Crisp Accent Leaf */}
        <path
          d="M24.2 33.6C25.6 26.4 31.4 21.2 39.2 20.6C41.2 20.4 42.4 22.1 41.6 24.1C38.8 31.2 32.4 35.6 25.1 34.8C24.4 34.7 24.1 34.2 24.2 33.6Z"
          fill={`url(#${rightPetalGrad})`}
        />
        <path
          d="M38.2 23.6C34.2 26.2 30.4 29.5 26.6 33.2"
          stroke={light ? 'rgba(43,65,48,0.28)' : 'rgba(162,240,178,0.45)'}
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Graceful Botanical Stem Anchor */}
        <path
          d="M23.2 31.2C23.1 34.4 22.4 37.2 21.2 39.4"
          stroke={`url(#${stemGlow})`}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>

      <span
        dir="ltr"
        className={`${textSize} tracking-[-0.025em] leading-none flex items-baseline`}
      >
        <span
          className={`font-bold ${
            light ? 'text-white' : 'text-[#142219] dark:text-[#F4FAF6]'
          }`}
        >
          Nutri
        </span>
        <span
          className={`font-semibold ${
            light ? 'text-white/95' : 'text-[#2B7045] dark:text-[#7EE59A]'
          }`}
        >
          Mind
        </span>
      </span>
    </span>
  );
}
