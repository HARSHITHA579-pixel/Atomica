"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Compass, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtomica } from "@/context/atomica-context";
import { getActiveImprovement } from "@/lib/atomica-service";

export function OneSmallChangeCard() {
  const { state, respondToImprovement } = useAtomica();
  const active = getActiveImprovement(state.improvements);
  const allDismissed = state.improvements.every((i) => i.status === "dismissed");

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      aria-labelledby="one-small-change-heading"
      className="atomica-card relative overflow-hidden p-5 sm:p-6"
    >
      <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">
              <Compass className="size-3.5 text-primary" />
              One small change
            </span>
            <span className="text-xs text-muted-foreground">
              Focus on one gentle shift at a time — never overwhelm your week
            </span>
          </div>

          {allDismissed || !active ? (
            <p className="text-sm text-muted-foreground">
              You&apos;ve paused new micro-experiments for now. Keep tending your active routines calmly.
            </p>
          ) : (
            <>
              <h2
                id="one-small-change-heading"
                className="font-editorial text-lg font-semibold tracking-tight text-foreground sm:text-xl"
              >
                {active.title}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {active.whyItMatters}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
                <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-foreground">
                  {active.estimatedTime}
                </span>
                <span className="inline-flex items-center gap-1">
                  <ArrowRight className="size-3.5 text-primary" />
                  {active.cue}
                </span>
                <span className="rounded-full bg-atomica-sage/14 px-2.5 py-1 font-medium text-atomica-sage">
                  2-min start: {active.twoMinuteVersion}
                </span>
              </div>
            </>
          )}
        </div>

        {active && !allDismissed && (
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {active.status === "accepted" ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-atomica-sage/30 bg-atomica-sage/12 px-4 py-2.5 text-xs font-semibold text-atomica-sage">
                <Sparkles className="size-4" />
                Active 1% focus
              </div>
            ) : (
              <>
                <Button
                  type="button"
                  onClick={() => respondToImprovement(active.id, "accepted")}
                  className="h-10 rounded-xl px-4"
                >
                  <Check className="size-4" />
                  Adopt this change
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => respondToImprovement(active.id, "dismissed")}
                  className="h-10 rounded-xl px-4"
                >
                  <X className="size-4" />
                  Skip for now
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </motion.section>
  );
}
