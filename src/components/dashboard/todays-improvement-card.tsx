"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Check, Compass, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtomica } from "@/context/atomica-context";
import { getActiveImprovement } from "@/lib/atomica-service";

export function TodaysImprovementCard() {
  const { state, respondToImprovement } = useAtomica();
  const activeItem = getActiveImprovement(state.improvements);
  const allDismissed = state.improvements.every((i) => i.status === "dismissed");

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.16, ease: "easeOut" }}
      aria-labelledby="todays-improvement-heading"
      className="atomica-card relative overflow-hidden p-5 sm:p-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -right-12 size-36 rounded-full bg-atomica-emerald/10 blur-2xl"
      />

      <div className="relative z-10 flex h-full flex-col justify-between gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-atomica-purple/15 text-atomica-purple ring-1 ring-atomica-purple/25">
              <Compass className="size-[18px]" />
            </span>
            <div>
              <h2
                id="todays-improvement-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                Today&apos;s One Improvement
              </h2>
              <p className="text-xs text-muted-foreground">
                1% Atomic shift suggested by {state.user.companionName}
              </p>
            </div>
          </div>

          {activeItem && !allDismissed && (
            <span className="rounded-full bg-atomica-violet/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              {activeItem.expectedLift}
            </span>
          )}
        </div>

        <AnimatePresence mode="wait">
          {allDismissed ? (
            <motion.div
              key="dismissed-all"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="rounded-2xl border border-dashed border-border/80 bg-muted/30 p-4 text-sm text-muted-foreground"
            >
              You&apos;ve cleared today&apos;s micro-experiments. Focus on what&apos;s already working — new gentle suggestions arrive tomorrow.
            </motion.div>
          ) : activeItem ? (
            <motion.div
              key={activeItem.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="space-y-3"
            >
              <div className="rounded-2xl border border-border/75 bg-muted/35 p-4">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground">
                  <span className="rounded-full bg-card px-2 py-0.5 text-foreground/85 ring-1 ring-border">
                    {activeItem.estimatedTime}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ArrowRight className="size-3 text-primary" />
                    {activeItem.cue}
                  </span>
                </div>

                <h3 className="mt-2.5 text-base font-semibold text-foreground">
                  {activeItem.title}
                </h3>

                <div className="mt-2.5 space-y-1">
                  <div className="text-[11px] font-semibold tracking-wider text-primary uppercase">
                    Why it matters
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                    {activeItem.whyItMatters}
                  </p>
                </div>
              </div>

              {activeItem.status === "accepted" ? (
                <div
                  role="status"
                  className="flex items-center justify-between gap-3 rounded-xl border border-atomica-emerald/30 bg-atomica-emerald/10 px-3.5 py-2.5 text-xs font-medium text-atomica-emerald"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="size-4 shrink-0" />
                    Committed for today — small steps count.
                  </span>
                  <Check className="size-4 shrink-0" />
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    onClick={() =>
                      respondToImprovement(activeItem.id, "accepted")
                    }
                    className="h-10 flex-1 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    <Check className="size-4" />
                    Accept 1% shift
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      respondToImprovement(activeItem.id, "dismissed")
                    }
                    className="h-10 rounded-xl px-4"
                  >
                    <X className="size-4" />
                    Dismiss
                  </Button>
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
