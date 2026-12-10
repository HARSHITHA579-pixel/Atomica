"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { MessageCircleHeart, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtomica } from "@/context/atomica-context";

export function AiCompanionInsightCard() {
  const router = useRouter();
  const { state, setDraftCompanionPrompt } = useAtomica();
  const { insight, user } = state;

  const handleTalkToCompanion = () => {
    setDraftCompanionPrompt(insight.relatedPrompt);
    router.push("/companion");
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.08, ease: "easeOut" }}
      aria-labelledby="ai-insight-heading"
      className="atomica-card atomica-card-interactive relative overflow-hidden p-5 sm:p-6"
    >
      <div className="relative z-10 flex h-full flex-col justify-between gap-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-secondary text-primary ring-1 ring-border">
                <Sparkles className="size-4" />
              </span>
              <span className="text-xs font-semibold tracking-wide text-primary uppercase">
                {user.companionName} Companion Insight
              </span>
            </div>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {insight.confidenceLabel}
            </span>
          </div>

          <h2
            id="ai-insight-heading"
            className="font-editorial text-lg leading-snug font-semibold tracking-tight text-foreground"
          >
            &ldquo;{insight.headline}&rdquo;
          </h2>

          <p className="text-sm leading-relaxed text-muted-foreground">
            {insight.observation}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Button
            type="button"
            onClick={handleTalkToCompanion}
            className="h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-atomica-maroon hover:text-[#fbf7f4]"
          >
            <MessageCircleHeart className="size-4" />
            Talk to AI Companion
          </Button>
          <span className="text-xs text-muted-foreground">
            Personalized to your weekly rhythm
          </span>
        </div>
      </div>
    </motion.section>
  );
}
