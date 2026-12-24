import * as React from "react";

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = "size-6 shrink-0" }: BrandMarkProps) {
  const id = React.useId();
  const brandId = `rr-brand-${id}`;
  const motionId = `rr-motion-${id}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="170 220 820 590"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={brandId}
          x1="270"
          y1="250"
          x2="900"
          y2="760"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#19D7E8" />
          <stop offset=".48" stopColor="#1677F9" />
          <stop offset="1" stopColor="#963BFA" />
        </linearGradient>
        <linearGradient
          id={motionId}
          x1="250"
          y1="480"
          x2="700"
          y2="480"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#19D7E8" />
          <stop offset=".55" stopColor="#1677F9" />
          <stop offset="1" stopColor="#963BFA" />
        </linearGradient>
      </defs>

      <path d="M235 390H505" stroke={`url(#${motionId})`} strokeWidth="48" strokeLinecap="round" />
      <path d="M285 485H430" stroke={`url(#${motionId})`} strokeWidth="48" strokeLinecap="round" />
      <path d="M245 580H390" stroke="#963BFA" strokeWidth="48" strokeLinecap="round" />

      <path
        d="M520 300H760C855 300 920 365 920 455C920 525 877 578 810 598L930 735H790L675 605H610L545 735H410L540 515H750C785 515 810 490 810 455C810 420 785 395 750 395H455L520 300Z"
        fill={`url(#${brandId})`}
      />

      <path
        d="M490 485H690"
        className="stroke-fd-background"
        strokeWidth="34"
        strokeLinecap="round"
      />
      <path
        d="M650 435L710 485L650 535"
        className="stroke-fd-background"
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
