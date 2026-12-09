"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  BedDouble,
  Briefcase,
  Coffee,
  Dumbbell,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { useAtomica } from "@/context/atomica-context";
import type { EnergyContributor } from "@/types/atomica";

const CONTRIBUTOR_ICONS: Record<EnergyContributor["id"], React.ElementType> = {
  sleep: BedDouble,
  work: Briefcase,
  exercise: Dumbbell,
  rest: Coffee,
};

const CONTRIBUTOR_COLORS: Record<EnergyContributor["id"], string> = {
  sleep: "var(--atomica-violet)",
  work: "var(--atomica-blue)",
  exercise: "var(--atomica-emerald)",
  rest: "var(--atomica-purple)",
};

export function EnergyOverviewCard() {
  const { state, hydrated } = useAtomica();
  const { energy } = state;

  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, energy.score));
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      aria-labelledby="energy-overview-heading"
      className="atomica-card relative overflow-hidden p-5 sm:p-7"
    >
      {/* Subtle ambient glow behind the hero gauge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-16 size-72 rounded-full bg-atomica-violet/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 size-64 rounded-full bg-atomica-blue/10 blur-3xl"
      />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
            <Activity className="size-[18px]" />
          </span>
          <div>
            <h2
              id="energy-overview-heading"
              className="text-base font-semibold tracking-tight text-foreground sm:text-lg"
            >
              Energy Overview
            </h2>
            <p className="text-xs text-muted-foreground">
              Real-time vitality balance &amp; daily curve
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant="secondary"
            className="gap-1.5 rounded-full border border-atomica-emerald/25 bg-atomica-emerald/12 px-3 py-1 text-xs font-medium text-atomica-emerald"
          >
            <Zap className="size-3.5" />
            {energy.status}
          </Badge>
          <Link
            href="/energy"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/60 px-3 py-1 text-xs font-medium text-foreground/90 transition-colors hover:bg-secondary"
          >
            Details
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* Prominent Gauge + Fluctuation Chart */}
      <div className="relative z-10 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-center">
        {/* Circular Orbital Energy Gauge */}
        <div className="flex flex-col items-center justify-center lg:col-span-4">
          <div className="relative flex size-48 items-center justify-center">
            <svg
              viewBox="0 0 180 180"
              className="size-full -rotate-90"
              role="img"
              aria-label={`Current energy score ${clampedScore} out of 100, status ${energy.status}`}
            >
              <defs>
                <linearGradient
                  id="energy-ring-gradient"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="var(--atomica-violet)" />
                  <stop offset="55%" stopColor="var(--atomica-purple)" />
                  <stop offset="100%" stopColor="var(--atomica-blue)" />
                </linearGradient>
              </defs>

              {/* Soft outer orbital halo */}
              <circle
                cx="90"
                cy="90"
                r="82"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.06"
                strokeDasharray="3 6"
                strokeWidth="1.2"
              />

              {/* Background track */}
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.1"
                strokeWidth="12"
              />

              {/* Progress arc */}
              <motion.circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="url(#energy-ring-gradient)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                Energy
              </span>
              <div className="flex items-baseline gap-0.5">
                <span className="text-4xl font-bold tracking-tight text-foreground tabular-nums">
                  {clampedScore}
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  /100
                </span>
              </div>
              <span className="mt-1 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                Peak {energy.peakWindow.split("–")[0].trim()}
              </span>
            </div>
          </div>

          <p className="mt-2 max-w-[230px] text-center text-xs leading-relaxed text-muted-foreground">
            {energy.summary}
          </p>
        </div>

        {/* Daily Energy Fluctuation Chart */}
        <div className="flex flex-col justify-between rounded-2xl border border-border/70 bg-muted/35 p-4 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Today&apos;s Energy Rhythm
              </h3>
              <p className="text-xs text-muted-foreground">
                Peak clarity window: {energy.peakWindow}
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-atomica-violet" />
                Today
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-muted-foreground/45" />
                7-day baseline
              </span>
            </div>
          </div>

          <div className="h-44 w-full min-w-0">
            {hydrated ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={energy.hourly}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="energyAreaGrad"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="var(--atomica-violet)"
                        stopOpacity={0.38}
                      />
                      <stop
                        offset="95%"
                        stopColor="var(--atomica-blue)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    stroke="var(--border)"
                  />
                  <XAxis
                    dataKey="time"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <YAxis
                    domain={[45, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <RechartsTooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as {
                        energy: number;
                        baseline: number;
                        note?: string;
                      };
                      return (
                        <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                          <div className="font-semibold">{label}</div>
                          <div className="mt-1 flex items-center gap-3 tabular-nums">
                            <span className="text-primary">
                              Energy: {pt.energy}
                            </span>
                            <span className="text-muted-foreground">
                              Base: {pt.baseline}
                            </span>
                          </div>
                          {pt.note && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {pt.note}
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="baseline"
                    stroke="var(--muted-foreground)"
                    strokeOpacity={0.45}
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    fill="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="energy"
                    stroke="var(--atomica-violet)"
                    strokeWidth={2.5}
                    fill="url(#energyAreaGrad)"
                    activeDot={{
                      r: 5,
                      fill: "var(--atomica-blue)",
                      stroke: "var(--card)",
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
            )}
          </div>
        </div>
      </div>

      {/* Sleep, Work, Exercise, Rest Contributors */}
      <div className="relative z-10 mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {energy.contributors.map((item) => {
          const Icon = CONTRIBUTOR_ICONS[item.id];
          const color = CONTRIBUTOR_COLORS[item.id];
          return (
            <div
              key={item.id}
              className="group rounded-2xl border border-border/70 bg-card/60 p-3.5 transition-colors hover:border-primary/30 hover:bg-muted/40"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="flex size-8 items-center justify-center rounded-xl bg-muted/80"
                    style={{ color }}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">
                      {item.label}
                    </div>
                    <div className="text-sm font-semibold text-foreground tabular-nums">
                      {item.metric}
                    </div>
                  </div>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                    item.polarity === "positive" &&
                      "bg-atomica-emerald/15 text-atomica-emerald",
                    item.polarity === "neutral" &&
                      "bg-atomica-blue/15 text-atomica-blue",
                    item.polarity === "drain" &&
                      "bg-atomica-amber/15 text-atomica-amber"
                  )}
                >
                  {item.impactDelta}
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${item.score}%` }}
                    transition={{ duration: 0.7, ease: "easeOut" }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: color }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">{item.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </motion.section>
  );
}
