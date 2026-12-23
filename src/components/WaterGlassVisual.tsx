import { useId } from 'react';

export function WaterGlassVisual({
  currentMl,
  targetMl,
}: {
  currentMl: number;
  targetMl: number;
}) {
  const uid = useId().replace(/:/g, '');
  const glassBodyId = `glassBody-${uid}`;
  const waterFillId = `waterFill-${uid}`;
  const glassClipId = `glassClip-${uid}`;

  const pct = Math.min(100, Math.max(0, Math.round((currentMl / Math.max(1, targetMl)) * 100)));
  const waterTopY = 104 - (pct / 100) * 76;

  return (
    <svg
      width="84"
      height="112"
      viewBox="0 0 84 112"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_10px_18px_rgba(2,132,199,0.16)]"
    >
      <defs>
        <linearGradient id={glassBodyId} x1="16" y1="12" x2="68" y2="106" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E6F4FD" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#D7EEFC" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#BCE1F8" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={waterFillId} x1="42" y1="24" x2="42" y2="106" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#0EA5E9" stopOpacity="0.94" />
          <stop offset="100%" stopColor="#0369A1" stopOpacity="0.98" />
        </linearGradient>
        <clipPath id={glassClipId}>
          <path d="M16 18L22 100C22.4 103.5 25.4 106 29 106H55C58.6 106 61.6 103.5 62 100L68 18H16Z" />
        </clipPath>
      </defs>

      <ellipse cx="42" cy="107.5" rx="22" ry="3.2" fill="#0C4A6E" fillOpacity="0.12" />

      <path
        d="M15 16L21.5 100.5C22 104.5 25.2 107.5 29.2 107.5H54.8C58.8 107.5 62 104.5 62.5 100.5L69 16H15Z"
        fill={`url(#${glassBodyId})`}
        stroke="#A5D8F5"
        strokeWidth="1.5"
      />

      <g clipPath={`url(#${glassClipId})`}>
        <rect
          x="12"
          y={waterTopY}
          width="60"
          height={112 - waterTopY}
          fill={`url(#${waterFillId})`}
          className="transition-all duration-500"
        />
        <ellipse
          cx="42"
          cy={waterTopY}
          rx="25"
          ry="3.6"
          fill="#BAE6FD"
          fillOpacity="0.92"
          className="transition-all duration-500"
        />
        <ellipse
          cx="42"
          cy={waterTopY + 1.2}
          rx="18"
          ry="1.8"
          fill="#FFFFFF"
          fillOpacity="0.35"
          className="transition-all duration-500"
        />
      </g>

      <ellipse cx="42" cy="16" rx="27" ry="4" fill="#F2F9FE" fillOpacity="0.9" stroke="#A5D8F5" strokeWidth="1.4" />
      <path
        d="M22 28L25.5 92"
        stroke="#FFFFFF"
        strokeOpacity="0.72"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M59 34L57 86"
        stroke="#FFFFFF"
        strokeOpacity="0.28"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
