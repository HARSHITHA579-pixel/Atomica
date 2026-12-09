"use client";

import React from "react";
import Link from "next/link";
import {
  Check,
  Compass,
  HeartHandshake,
  Repeat,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtomica } from "@/context/atomica-context";
import { getActiveImprovement } from "@/lib/atomica-service";

export function UserMemoryPanel() {
  const { state, respondToImprovement } = useAtomica();
  const { memory, improvements, user } = state;
  const activeImprovement = getActiveImprovement(improvements);

  return (
    <aside
      aria-label="Contextual user memory"
      className="space-y-4"
    >
      <div className="atomica-card p-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/70">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              What {user.companionName} Remembers
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Live context shaping your guidance
            </p>
          </div>
          <Link
            href="/settings"
            aria-label="Manage AI memory preferences"
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <SlidersHorizontal className="size-4" />
          </Link>
        </div>

        {/* Current Goals */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Target className="size-3.5 text-atomica-violet" />
            <span>Current goals</span>
          </div>
          <ul className="space-y-1.5">
            {memory.goals.map((goal) => (
              <li
                key={goal}
                className="rounded-xl bg-muted/45 px-3 py-2 text-xs leading-relaxed text-foreground/90"
              >
                {goal}
              </li>
            ))}
          </ul>
        </div>

        {/* Known Preferences */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <HeartHandshake className="size-3.5 text-atomica-blue" />
            <span>Known preferences</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {memory.preferences.map((pref) => (
              <span
                key={pref}
                className="rounded-full border border-border/80 bg-secondary/45 px-2.5 py-1 text-[11px] text-muted-foreground"
              >
                {pref}
              </span>
            ))}
          </div>
        </div>

        {/* Recurring Patterns */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Repeat className="size-3.5 text-atomica-emerald" />
            <span>Recurring patterns</span>
          </div>
          <ul className="space-y-1.5">
            {memory.recurringPatterns.map((pat) => (
              <li
                key={pat}
                className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"
              >
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-atomica-emerald" />
                <span>{pat}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Active Improvement */}
      {activeImprovement && (
        <div className="atomica-card relative overflow-hidden p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 -right-10 size-28 rounded-full bg-atomica-violet/15 blur-2xl"
          />
          <div className="relative z-10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Compass className="size-3.5" />
                Active improvement
              </span>
              <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
                {activeImprovement.expectedLift}
              </span>
            </div>

            <div className="text-sm font-semibold text-foreground">
              {activeImprovement.title}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {activeImprovement.whyItMatters}
            </p>

            {activeImprovement.status === "accepted" ? (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-atomica-emerald/14 px-3 py-1 text-xs font-medium text-atomica-emerald">
                <Check className="size-3.5" />
                Accepted for today
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  respondToImprovement(activeImprovement.id, "accepted")
                }
                className="w-full rounded-xl"
              >
                Commit to this today
              </Button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
