"use client";

import React, { useId } from "react";
import { cn } from "cn";

interface AtomicaLogoProps {
  className?: string;
  size?: number;
}

export function AtomicaLogo({ className, size = 32 }: AtomicaLogoProps) {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="4"
          y1="4"
          x2="32"
          y2="32"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--atomica-maroon)" />
          <stop offset="100%" stopColor="var(--atomica-terracotta)" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="11"
        fill={`url(#${gradId})`}
        fillOpacity="0.14"
        stroke="var(--atomica-rose)"
        strokeOpacity="0.38"
        strokeWidth="1.2"
      />
      <ellipse
        cx="18"
        cy="18"
        rx="10.5"
        ry="4.8"
        transform="rotate(-32 18 18)"
        stroke={`url(#${gradId})`}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <ellipse
        cx="18"
        cy="18"
        rx="10.5"
        ry="4.8"
        transform="rotate(32 18 18)"
        stroke="var(--atomica-rose)"
        strokeOpacity="0.72"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="3.1" fill={`url(#${gradId})`} />
      <circle cx="25.8" cy="12.2" r="1.4" fill="var(--atomica-beige)" />
    </svg>
  );
}
