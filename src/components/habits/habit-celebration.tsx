"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { AnchoredCoachmark } from "@/components/habits/anchored-coachmark";
import { MuseCharacter } from "@/components/habits/muse-character";
import { Button } from "@/components/ui/button";

/** Animated today's-progress bar (width transitions immediately on change). */
export function HabitProgressBar({
  pct, completed, total, barRef, className,
}: {
  pct: number;
  completed: number;
  total: number;
  barRef?: React.Ref<HTMLDivElement>;
  className?: string;
}) {
  return (
    <div ref={barRef} className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-muted-foreground">Today&apos;s progress</span>
        <span className="font-semibold text-foreground tabular-nums">
          {completed}/{total} · {pct}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Today's habit progress ${pct} percent`}
        className="h-3 overflow-hidden rounded-full bg-muted ring-1 ring-border/70"
      >
        <div
          className="habit-progress-fill h-full rounded-full"
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  );
}

export interface CompletionCelebrationData {
  habitTitle: string;
  fromPct: number;
  toPct: number;
  completed: number;
  total: number;
  key: number;
}

/**
 * "Yay! Successfully completed!" — muse celebrates, progress bar animates
 * from the previous % to the new % immediately. Auto-dismisses; reduced
 * motion makes it static (global CSS) and it stays until dismissed then.
 */
export function CompletionCelebration({
  data, onDone,
}: {
  data: CompletionCelebrationData | null;
  onDone: () => void;
}) {
  const [anim, setAnim] = useState<{ key: number; pct: number } | null>(null);
  const shownPct = data ? (anim?.key === data.key ? anim.pct : data.fromPct) : 0;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!data) return;
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setAnim({ key: data.key, pct: data.toPct }))
    );
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timerRef.current = setTimeout(onDone, reduced ? 6000 : 3600);
    return () => {
      cancelAnimationFrame(raf);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [data, onDone]);

  if (!data) return null;
  return (
    <div
      key={data.key}
      role="status"
      aria-live="polite"
      className="celebration-pop fixed bottom-5 left-1/2 z-[80] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl border border-primary/30 bg-popover p-4 text-popover-foreground shadow-2xl"
    >
      <div className="flex items-center gap-3">
        <MuseCharacter state="celebrate" size={64} label="Atomica muse celebrating" />
        <div className="min-w-0 flex-1">
          <p className="font-editorial text-lg leading-tight font-semibold text-foreground">
            Yay! Successfully completed!
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {data.habitTitle} — {data.completed} of {data.total} done today.
          </p>
        </div>
        <button
          type="button"
          onClick={onDone}
          aria-label="Dismiss celebration"
          className="shrink-0 rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-muted"
        >
          Nice
        </button>
      </div>
      <div className="mt-3">
        <HabitProgressBar pct={shownPct} completed={data.completed} total={data.total} />
      </div>
    </div>
  );
}

/**
 * Creation celebration: animated dialog OUTSIDE the form, anchored to and
 * pointing at the progress bar, explaining the denominator change.
 */
export function CreationCelebration({
  open, anchor, habitTitle, before, after, onClose,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  habitTitle: string;
  before: { completed: number; total: number; pct: number };
  after: { completed: number; total: number; pct: number };
  onClose: () => void;
}) {
  const animKey = `${habitTitle}:${before.total}->${after.total}`;
  const [anim, setAnim] = useState<{ key: string; pct: number } | null>(null);
  const shownPct = anim?.key === animKey ? anim.pct : before.pct;
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setAnim({ key: animKey, pct: after.pct }))
    );
    return () => cancelAnimationFrame(raf);
  }, [open, animKey, after.pct]);

  return (
    <AnchoredCoachmark
      open={open}
      anchor={anchor}
      title="Your new habit is in!"
      museState="celebrate"
      onClose={onClose}
      ariaLabel="New habit added — how your progress changes"
      footer={
        <Button type="button" size="sm" onClick={onClose} className="rounded-full">
          Got it
        </Button>
      }
    >
      <p>
        <strong className="text-foreground">{habitTitle}</strong> now counts
        toward today&apos;s progress bar (the one I&apos;m pointing at).
      </p>
      <p className="mt-1.5">
        Your total went from{" "}
        <strong className="text-foreground tabular-nums">{before.total}</strong> to{" "}
        <strong className="text-foreground tabular-nums">{after.total}</strong> habits,
        so the same {after.completed} done now reads{" "}
        <strong className="text-foreground tabular-nums">{after.pct}%</strong> instead
        of {before.pct}%. Tick the new habit and the bar jumps right back up.
      </p>
      <div className="mt-3">
        <HabitProgressBar pct={shownPct} completed={after.completed} total={after.total} />
      </div>
    </AnchoredCoachmark>
  );
}
