"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Flame,
  Clock3,
} from "lucide-react";
import { cn } from "cn";
import { useAtomica } from "@/context/atomica-context";

type HabitFilter = "all" | "pending" | "completed";

export function DailyHabitsCard() {
  const { state, toggleHabit } = useAtomica();
  const [filter, setFilter] = useState<HabitFilter>("all");

  const stats = useMemo(() => {
    const total = state.habits.length;
    const completed = state.habits.filter((h) => h.completed).length;
    const pending = total - completed;
    const consistency = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, consistency };
  }, [state.habits]);

  const visibleHabits = useMemo(() => {
    if (filter === "pending") return state.habits.filter((h) => !h.completed);
    if (filter === "completed") return state.habits.filter((h) => h.completed);
    return state.habits;
  }, [state.habits, filter]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.06, ease: "easeOut" }}
      aria-labelledby="daily-habits-heading"
      className="atomica-card flex flex-col justify-between p-5 sm:p-6"
    >
      <div>
        {/* Card Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-atomica-emerald/14 text-atomica-emerald ring-1 ring-atomica-emerald/25">
              <CheckCircle2 className="size-[18px]" />
            </span>
            <div>
              <h2
                id="daily-habits-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                Daily Habits
              </h2>
              <p className="text-xs text-muted-foreground">
                {stats.completed} of {stats.total} completed today
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right">
              <div className="text-lg font-bold tracking-tight text-foreground tabular-nums">
                {stats.consistency}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                Consistency
              </div>
            </div>
          </div>
        </div>

        {/* Daily Consistency Progress Bar */}
        <div className="mt-4 space-y-2">
          <div
            role="progressbar"
            aria-valuenow={stats.consistency}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Daily habit consistency percentage"
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <motion.div
              animate={{ width: `${stats.consistency}%` }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="h-full rounded-full bg-gradient-to-r from-atomica-violet via-atomica-blue to-atomica-emerald"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex items-center justify-between pt-1">
            <div className="inline-flex rounded-xl bg-muted/70 p-0.5">
              {(
                [
                  { id: "all", label: `All (${stats.total})` },
                  { id: "pending", label: `Pending (${stats.pending})` },
                  { id: "completed", label: `Done (${stats.completed})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                    filter === tab.id
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <Link
              href="/habits"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Manage
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>

        {/* Habit List */}
        <ul className="mt-4 space-y-2.5">
          <AnimatePresence initial={false}>
            {visibleHabits.map((habit) => {
              const progressPct = habit.completed
                ? 100
                : Math.round(
                    (habit.completedMinutes / Math.max(1, habit.targetMinutes)) *
                      100
                  );

              return (
                <motion.li
                  layout
                  key={habit.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                >
                  <button
                    type="button"
                    onClick={() => toggleHabit(habit.id)}
                    aria-pressed={habit.completed}
                    className={cn(
                      "group flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-all",
                      habit.completed
                        ? "border-atomica-emerald/25 bg-atomica-emerald/6 hover:bg-atomica-emerald/10"
                        : "border-border/80 bg-card/70 hover:border-primary/35 hover:bg-muted/40"
                    )}
                  >
                    {/* Check indicator */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full border transition-all",
                        habit.completed
                          ? "border-atomica-emerald bg-atomica-emerald text-white shadow-xs"
                          : "border-muted-foreground/40 bg-background group-hover:border-primary"
                      )}
                    >
                      {habit.completed && <Check className="size-3.5 stroke-[2.7]" />}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-sm font-medium transition-colors",
                            habit.completed
                              ? "text-foreground/75 line-through decoration-atomica-emerald/60"
                              : "text-foreground"
                          )}
                        >
                          {habit.title}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                          <Flame className="size-3 text-atomica-amber" />
                          {habit.streak}d
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-3">
                        <span className="truncate text-xs text-muted-foreground">
                          {habit.cue}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                          <Clock3 className="size-3" />
                          {habit.targetMinutes}m
                        </span>
                      </div>

                      {/* Mini per-habit progress bar */}
                      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted/80">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-300",
                            habit.completed
                              ? "bg-atomica-emerald"
                              : "bg-primary/65"
                          )}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>

          {visibleHabits.length === 0 && (
            <li className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              {filter === "pending"
                ? "Every active habit for today is complete. Rest easy."
                : "No habits marked complete yet — start with a 2-minute step."}
            </li>
          )}
        </ul>
      </div>
    </motion.section>
  );
}
