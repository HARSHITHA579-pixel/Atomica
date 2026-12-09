"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BedDouble,
  Briefcase,
  Coffee,
  Dumbbell,
  Info,
  MoonStar,
  Sparkles,
  Sun,
  Sunrise,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAtomica } from "@/context/atomica-context";
import type { EnergyContributor } from "@/types/atomica";

const CONTRIBUTOR_ICONS: Record<EnergyContributor["id"], React.ElementType> = {
  sleep: BedDouble,
  work: Briefcase,
  exercise: Dumbbell,
  rest: Coffee,
};

const PHASE_ICONS = {
  Morning: Sunrise,
  Afternoon: Sun,
  Evening: MoonStar,
} as const;

export default function EnergyPage() {
  const { state, hydrated, updateContributorScore } = useAtomica();
  const { energy } = state;

  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, energy.score));
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  const positiveFactors = energy.factors.filter((f) => f.kind === "positive");
  const negativeFactors = energy.factors.filter((f) => f.kind === "negative");

  return (
    <div className="space-y-6 pb-8">
      {/* Illustrative Estimate Notice */}
      <div
        role="note"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/8 px-4 py-3 text-xs text-foreground/90"
      >
        <div className="flex items-center gap-2.5">
          <Info className="size-4 shrink-0 text-primary" />
          <span>
            <strong>Illustrative estimate:</strong> Energy scores reflect your self-logged routines, sleep habits, and workload patterns — not medical or physiological measurements.
          </span>
        </div>
        <span className="rounded-full bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
          Engine-ready model
        </span>
      </div>

      {/* Hero: Large Energy Score + Daily Fluctuation Line Chart */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        aria-labelledby="energy-intel-heading"
        className="atomica-card relative overflow-hidden p-5 sm:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-16 size-72 rounded-full bg-atomica-violet/12 blur-3xl"
        />

        <div className="relative z-10 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-center">
          {/* Large Energy Ring */}
          <div className="flex flex-col items-center justify-center lg:col-span-4">
            <div className="relative flex size-52 items-center justify-center">
              <svg
                viewBox="0 0 184 184"
                className="size-full -rotate-90"
                role="img"
                aria-label={`Illustrative energy score ${clampedScore} out of 100`}
              >
                <defs>
                  <linearGradient
                    id="energy-page-grad"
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
                <circle
                  cx="92"
                  cy="92"
                  r="84"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.06"
                  strokeDasharray="3 6"
                  strokeWidth="1.2"
                />
                <circle
                  cx="92"
                  cy="92"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.1"
                  strokeWidth="12"
                />
                <motion.circle
                  cx="92"
                  cy="92"
                  r={radius}
                  fill="none"
                  stroke="url(#energy-page-grad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset }}
                  transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground uppercase">
                  <Zap className="size-3 text-primary" />
                  Estimated
                </span>
                <div className="flex items-baseline gap-0.5">
                  <span className="text-4xl font-bold tracking-tight text-foreground tabular-nums">
                    {clampedScore}
                  </span>
                  <span className="text-sm text-muted-foreground">/100</span>
                </div>
                <span className="mt-1 rounded-full bg-atomica-emerald/15 px-2.5 py-0.5 text-[11px] font-semibold text-atomica-emerald">
                  {energy.status}
                </span>
              </div>
            </div>

            <h2
              id="energy-intel-heading"
              className="mt-2 text-sm font-semibold text-foreground"
            >
              Peak Window: {energy.peakWindow}
            </h2>
            <p className="mt-1 max-w-[250px] text-center text-xs text-muted-foreground">
              {energy.summary}
            </p>
          </div>

          {/* Daily Fluctuation Line Chart */}
          <div className="rounded-2xl border border-border/70 bg-muted/30 p-4 sm:p-5 lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="size-4 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Daily Energy Fluctuation
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Hourly rhythm vs. your 7-day baseline
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-3 bg-atomica-violet" />
                  Today
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-3 border-b border-dashed border-muted-foreground" />
                  Baseline
                </span>
              </div>
            </div>

            <div className="h-52 w-full min-w-0">
              {hydrated ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={energy.hourly}
                    margin={{ top: 8, right: 10, left: -24, bottom: 0 }}
                  >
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
                            <div className="mt-1 flex gap-3 tabular-nums">
                              <span className="text-primary">
                                Today: {pt.energy}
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
                    <Line
                      type="monotone"
                      dataKey="baseline"
                      stroke="var(--muted-foreground)"
                      strokeOpacity={0.45}
                      strokeDasharray="4 4"
                      strokeWidth={1.6}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="energy"
                      stroke="var(--atomica-violet)"
                      strokeWidth={2.75}
                      dot={{
                        r: 3.5,
                        fill: "var(--card)",
                        stroke: "var(--atomica-violet)",
                        strokeWidth: 2,
                      }}
                      activeDot={{
                        r: 5.5,
                        fill: "var(--atomica-blue)",
                        stroke: "var(--card)",
                        strokeWidth: 2,
                      }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
              )}
            </div>
          </div>
        </div>
      </motion.section>

      {/* Morning, Afternoon & Evening Breakdown */}
      <section aria-labelledby="day-phase-heading" className="space-y-3">
        <h2
          id="day-phase-heading"
          className="text-sm font-semibold tracking-wide text-foreground uppercase"
        >
          Morning, Afternoon &amp; Evening Breakdown
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {energy.phases.map((phase) => {
            const Icon = PHASE_ICONS[phase.phase];
            return (
              <div key={phase.phase} className="atomica-card p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-foreground">
                        {phase.phase}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {phase.window}
                      </div>
                    </div>
                  </div>
                  <span className="text-xl font-bold text-foreground tabular-nums">
                    {phase.score}
                  </span>
                </div>
                <div className="mt-3 inline-flex rounded-full bg-secondary/70 px-2.5 py-0.5 text-[11px] font-medium text-secondary-foreground">
                  {phase.status}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {phase.note}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4 Core Contributions (Sleep, Workload, Physical Activity, Rest & Recovery) + Interactive Simulator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="energy-contributors-heading"
          className="atomica-card p-5 sm:p-6 lg:col-span-6"
        >
          <h2
            id="energy-contributors-heading"
            className="text-base font-semibold text-foreground"
          >
            Core Energy Contributions
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Adjust sliders to preview how sleep, workload, activity, and rest shift your estimated score.
          </p>

          <div className="mt-5 space-y-5">
            {energy.contributors.map((item) => {
              const Icon = CONTRIBUTOR_ICONS[item.id];
              const sliderId = `energy-slider-${item.id}`;
              const displayLabel =
                item.id === "work"
                  ? "Workload"
                  : item.id === "exercise"
                    ? "Physical activity"
                    : item.id === "rest"
                      ? "Rest & recovery"
                      : "Sleep";
              return (
                <div key={item.id} className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={sliderId}
                      className="flex items-center gap-2 font-medium text-foreground"
                    >
                      <Icon className="size-4 text-primary" />
                      <span>{displayLabel}</span>
                      <span className="text-muted-foreground">
                        ({item.metric})
                      </span>
                    </label>
                    <span className="font-semibold text-foreground tabular-nums">
                      {item.score}/100 ({item.impactDelta})
                    </span>
                  </div>
                  <input
                    id={sliderId}
                    type="range"
                    min={30}
                    max={100}
                    value={item.score}
                    onChange={(e) =>
                      updateContributorScore(item.id, Number(e.target.value))
                    }
                    className="h-2 w-full cursor-pointer rounded-lg bg-muted accent-primary"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Historical Energy Trends */}
        <section
          aria-labelledby="energy-history-heading"
          className="atomica-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-6"
        >
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2
                id="energy-history-heading"
                className="text-base font-semibold text-foreground"
              >
                Historical Energy Trends
              </h2>
              <p className="text-xs text-muted-foreground">
                14-day estimated vitality &amp; recovery progression
              </p>
            </div>
            <TrendingUp className="size-4 text-atomica-emerald" />
          </div>

          <div className="h-56 w-full min-w-0">
            {hydrated ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={energy.historicalTrend}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="histEnergyGrad"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="var(--atomica-blue)"
                        stopOpacity={0.35}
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
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <YAxis
                    domain={[55, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <RechartsTooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as {
                        score: number;
                        sleepHours: number;
                        recovery: number;
                      };
                      return (
                        <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                          <div className="font-semibold">{label}</div>
                          <div className="mt-1 space-y-0.5 tabular-nums">
                            <div className="text-atomica-blue">
                              Energy: ~{pt.score}
                            </div>
                            <div className="text-muted-foreground">
                              Sleep: {pt.sleepHours}h • Recovery: {pt.recovery}
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="var(--atomica-blue)"
                    strokeWidth={2.5}
                    fill="url(#histEnergyGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
            )}
          </div>
        </section>
      </div>

      {/* What Affects Your Energy? (Positive & Negative Contributors) */}
      <section aria-labelledby="what-affects-heading" className="space-y-4">
        <div>
          <h2
            id="what-affects-heading"
            className="text-base font-semibold text-foreground sm:text-lg"
          >
            What affects your energy?
          </h2>
          <p className="text-xs text-muted-foreground">
            Positive boosters and gentle drains noticed across your recent routines
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Positive Contributors */}
          <div className="atomica-card p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-atomica-emerald">
              <ArrowUpRight className="size-4" />
              Positive Contributors
            </div>
            <ul className="space-y-2.5">
              {positiveFactors.map((factor) => (
                <li
                  key={factor.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-atomica-emerald/20 bg-atomica-emerald/6 p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {factor.label}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {factor.detail}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-atomica-emerald/15 px-2.5 py-0.5 text-xs font-semibold text-atomica-emerald tabular-nums">
                    {factor.impact}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Negative Contributors */}
          <div className="atomica-card p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-atomica-amber">
              <ArrowDownRight className="size-4" />
              Negative Contributors
            </div>
            <ul className="space-y-2.5">
              {negativeFactors.map((factor) => (
                <li
                  key={factor.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-atomica-amber/20 bg-atomica-amber/6 p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {factor.label}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {factor.detail}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-atomica-amber/15 px-2.5 py-0.5 text-xs font-semibold text-atomica-amber tabular-nums">
                    {factor.impact}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* AI Observation Card */}
      <section
        aria-labelledby="energy-ai-observation-heading"
        className="atomica-card relative overflow-hidden p-5 sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -bottom-12 size-44 rounded-full bg-atomica-violet/12 blur-2xl"
        />
        <div className="relative z-10 flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/14 text-primary">
            <Sparkles className="size-4" />
          </span>
          <div className="space-y-1">
            <h2
              id="energy-ai-observation-heading"
              className="text-sm font-semibold text-primary"
            >
              {state.user.companionName}&apos;s Energy Observation
            </h2>
            <p className="text-sm leading-relaxed text-foreground/90">
              {energy.aiObservation}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
