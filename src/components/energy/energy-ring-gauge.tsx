"use client";

import React, { useId } from "react";
import { motion } from "framer-motion";
import { Zap } from "lucide-react";
import { cn } from "cn";

interface EnergyRingGaugeProps {
  score: number;
  statusLabel: string;
  eyebrow?: string;
  sizeClassName?: string;
  showZapInEyebrow?: boolean;
  badgeVariant?: "primary" | "sage";
  ariaLabel: string;
}

const DIAL_TICKS = Array.from({ length: 12 }, (_, idx) => idx * 30);

export function EnergyRingGauge({
  score,
  statusLabel,
  eyebrow = "Energy",
  sizeClassName = "size-48",
  showZapInEyebrow = false,
  badgeVariant = "primary",
  ariaLabel,
}: EnergyRingGaugeProps) {
  const gradId = useId();
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  return (
    <div className={cn("relative flex items-center justify-center", sizeClassName)}>
      <svg
        viewBox="0 0 180 180"
        className="size-full -rotate-90"
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--atomica-maroon)" />
            <stop offset="52%" stopColor="var(--atomica-terracotta)" />
            <stop offset="100%" stopColor="var(--atomica-rose)" />
          </linearGradient>
        </defs>

        {/* Subtle tactile dial tick marks */}
        {DIAL_TICKS.map((deg) => (
          <line
            key={deg}
            x1="90"
            y1="8"
            x2="90"
            y2="12"
            stroke="var(--atomica-beige)"
            strokeOpacity="0.28"
            strokeWidth="1.2"
            strokeLinecap="round"
            transform={`rotate(${deg} 90 90)`}
          />
        ))}

        {/* Inner warm hairline orbit */}
        <circle
          cx="90"
          cy="90"
          r="56"
          fill="none"
          stroke="var(--atomica-beige)"
          strokeOpacity="0.16"
          strokeWidth="1"
        />

        {/* Background track */}
        <circle
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.1"
          strokeWidth="11"
        />

        {/* Burgundy-to-terracotta progress arc */}
        <motion.circle
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          {showZapInEyebrow && (
            <Zap className="size-3 text-atomica-terracotta" />
          )}
          {eyebrow}
        </span>
        <div className="flex items-baseline gap-0.5">
          <span className="font-editorial text-4xl font-semibold tracking-tight text-foreground tabular-nums">
            {clampedScore}
          </span>
          <span className="text-sm font-medium text-muted-foreground">/100</span>
        </div>
        <span
          className={cn(
            "mt-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium",
            badgeVariant === "sage"
              ? "bg-atomica-sage/15 font-semibold text-atomica-sage"
              : "bg-secondary text-secondary-foreground"
          )}
        >
          {statusLabel}
        </span>
      </div>
    </div>
  );
}
