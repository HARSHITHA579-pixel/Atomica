"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  History,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { useAtomica } from "@/context/atomica-context";

export default function InsightsPage() {
  const { state, hydrated } = useAtomica();

  const positivePatterns = state.patterns.filter((p) => p.impact === "positive");
  const negativePatterns = state.patterns.filter((p) => p.impact === "attention");

  return (
    <div className="space-y-6 pb-8">
      {/* Friendly AI Observations Banner */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        aria-labelledby="insights-ai-observation"
        className="atomica-card relative overflow-hidden p-5 sm:p-6"
      >
        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <Sparkles className="size-4" />
              <span id="insights-ai-observation">
                {state.user.companionName}&apos;s Reflections on Your Month
              </span>
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-foreground/90">
              Over the last four weeks, your consistency climbed gently from 61% to 79%. The biggest shift isn&apos;t doing more — it&apos;s protecting your quiet mornings and taking a brief walk before afternoon fatigue builds.
            </p>
          </div>
          <span className="w-fit shrink-0 rounded-full bg-atomica-sage/14 px-3 py-1 text-xs font-semibold text-atomica-sage tabular-nums">
            +18% 4-week lift
          </span>
        </div>
      </motion.section>

      {/* Weekly Behavioural Patterns & Monthly Consistency Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Weekly Behavioural Patterns */}
        <section
          aria-labelledby="weekly-patterns-heading"
          className="atomica-card p-5 sm:p-6 lg:col-span-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2
                id="weekly-patterns-heading"
                className="text-base font-semibold text-foreground"
              >
                Weekly Behavioural Patterns
              </h2>
              <p className="text-xs text-muted-foreground">
                Focus hours &amp; habit follow-through by day of week
              </p>
            </div>
            <TrendingUp className="size-4 text-primary" />
          </div>

          <div className="h-52 w-full min-w-0">
            {hydrated ? (
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 520, height: 208 }}
              >
                <AreaChart
                  data={state.weeklyOverview}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="wkPatternGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--atomica-terracotta)" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="var(--atomica-rose)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <RechartsTooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as {
                        habitsPct: number;
                        focusHours: number;
                      };
                      return (
                        <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                          <div className="font-semibold">{label}</div>
                          <div className="mt-1 space-y-0.5 tabular-nums">
                            <div className="text-primary">Consistency: {row.habitsPct}%</div>
                            <div className="text-atomica-rose">Focus: {row.focusHours}h</div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="habitsPct"
                    stroke="var(--atomica-terracotta)"
                    strokeWidth={2.5}
                    fill="url(#wkPatternGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
            )}
          </div>
        </section>

        {/* Monthly Consistency */}
        <section
          aria-labelledby="monthly-consistency-heading"
          className="atomica-card p-5 sm:p-6 lg:col-span-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2
                id="monthly-consistency-heading"
                className="text-base font-semibold text-foreground"
              >
                Monthly Consistency
              </h2>
              <p className="text-xs text-muted-foreground">
                Gentle compounding progress across the past 4 weeks
              </p>
            </div>
            <CalendarRange className="size-4 text-atomica-sage" />
          </div>

          <div className="h-52 w-full min-w-0">
            {hydrated ? (
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 520, height: 208 }}
              >
                <BarChart
                  data={state.monthlyConsistency}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="week"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <RechartsTooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as {
                        consistencyPct: number;
                        avgEnergy: number;
                        calmDays: number;
                      };
                      return (
                        <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                          <div className="font-semibold">{label}</div>
                          <div className="mt-1 space-y-0.5 tabular-nums">
                            <div className="text-atomica-sage">
                              Consistency: {row.consistencyPct}%
                            </div>
                            <div className="text-muted-foreground">
                              Avg Energy: ~{row.avgEnergy} • {row.calmDays} calm days
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="consistencyPct"
                    fill="var(--atomica-maroon)"
                    radius={[8, 8, 2, 2]}
                    barSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
            )}
          </div>
        </section>
      </div>

      {/* Positive Patterns vs Recurring Negative Patterns */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section aria-labelledby="positive-patterns-heading" className="space-y-3">
          <h2
            id="positive-patterns-heading"
            className="flex items-center gap-2 text-sm font-semibold tracking-wide text-atomica-sage uppercase"
          >
            <ArrowUpRight className="size-4" />
            Positive Patterns
          </h2>
          <div className="space-y-3">
            {positivePatterns.map((pattern) => (
              <article key={pattern.id} className="atomica-card p-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-muted-foreground">
                    {pattern.category} • {pattern.cadence}
                  </span>
                  <span className="rounded-full bg-atomica-sage/14 px-2.5 py-0.5 font-semibold text-atomica-sage">
                    {pattern.correlation}
                  </span>
                </div>
                <h3 className="mt-2.5 text-base font-semibold text-foreground">
                  {pattern.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {pattern.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="negative-patterns-heading" className="space-y-3">
          <h2
            id="negative-patterns-heading"
            className="flex items-center gap-2 text-sm font-semibold tracking-wide text-atomica-ochre uppercase"
          >
            <AlertCircle className="size-4" />
            Recurring Patterns to Watch
          </h2>
          <div className="space-y-3">
            {negativePatterns.map((pattern) => (
              <article key={pattern.id} className="atomica-card p-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-muted-foreground">
                    {pattern.category} • {pattern.cadence}
                  </span>
                  <span className="rounded-full bg-atomica-ochre/16 px-2.5 py-0.5 font-semibold text-atomica-ochre">
                    {pattern.correlation}
                  </span>
                </div>
                <h3 className="mt-2.5 text-base font-semibold text-foreground">
                  {pattern.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {pattern.description}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>

      {/* Energy Correlations & Habit Improvement History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="energy-correlations-heading"
          className="atomica-card p-5 sm:p-6 lg:col-span-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="energy-correlations-heading"
                className="text-base font-semibold text-foreground"
              >
                Energy Correlations
              </h2>
              <p className="text-xs text-muted-foreground">
                Estimated next-day energy on supportive habits vs. late screens
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-atomica-sage" />
                Supportive
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-atomica-terracotta" />
                Late Screen
              </span>
            </div>
          </div>

          <div className="h-52 w-full min-w-0">
            {hydrated ? (
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 520, height: 208 }}
              >
                <BarChart
                  data={state.energyCorrelations}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="label"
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
                      const row = payload[0]?.payload as {
                        sleepEnergy: number;
                        lateScreenEnergy: number;
                      };
                      return (
                        <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                          <div className="font-semibold">{label}</div>
                          <div className="mt-1 space-y-0.5 tabular-nums">
                            <div className="text-atomica-sage">
                              With habit: ~{row.sleepEnergy}/100
                            </div>
                            <div className="text-atomica-terracotta">
                              Late screens: ~{row.lateScreenEnergy}/100
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="sleepEnergy"
                    fill="var(--atomica-sage)"
                    radius={[6, 6, 2, 2]}
                    barSize={18}
                  />
                  <Bar
                    dataKey="lateScreenEnergy"
                    fill="var(--atomica-terracotta)"
                    radius={[6, 6, 2, 2]}
                    barSize={18}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
            )}
          </div>
        </section>

        <section
          aria-labelledby="improvement-history-heading"
          className="atomica-card p-5 sm:p-6 lg:col-span-6"
        >
          <div className="mb-4 flex items-center gap-2">
            <History className="size-4 text-primary" />
            <div>
              <h2
                id="improvement-history-heading"
                className="text-base font-semibold text-foreground"
              >
                Habit Improvement History
              </h2>
              <p className="text-xs text-muted-foreground">
                Small 1% changes you&apos;ve tested and what happened
              </p>
            </div>
          </div>

          <ul className="space-y-3">
            {state.improvementHistory.map((item) => (
              <li
                key={item.id}
                className="rounded-2xl border border-border/75 bg-muted/35 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-muted-foreground">
                    Started {item.date}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium",
                      item.status === "Sustained"
                        ? "bg-atomica-sage/14 text-atomica-sage"
                        : "bg-secondary text-secondary-foreground"
                    )}
                  >
                    <CheckCircle2 className="size-3" />
                    {item.status}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-semibold text-foreground">
                  {item.change}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.outcome}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
