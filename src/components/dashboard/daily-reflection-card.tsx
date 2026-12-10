"use client";

import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, BookHeart, Check, Mic, Send } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAtomica } from "@/context/atomica-context";
import type { MoodTag } from "@/types/atomica";

const MOOD_OPTIONS: MoodTag[] = [
  "Calm",
  "Focused",
  "Energized",
  "Stretched",
  "Grateful",
];

export function DailyReflectionCard() {
  const { addJournalEntry, state } = useAtomica();
  const [text, setText] = useState("");
  const [selectedMood, setSelectedMood] = useState<MoodTag>("Calm");
  const [voiceActive, setVoiceActive] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const textareaId = useId();
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!text.trim()) return;
    addJournalEntry(text, selectedMood, voiceActive);
    setText("");
    setVoiceActive(false);
    setJustSaved(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setJustSaved(false), 3200);
  };

  const latestEntry = state.journalEntries[0];

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.14, ease: "easeOut" }}
      aria-labelledby="daily-reflection-heading"
      className="atomica-card p-5 sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-primary ring-1 ring-border">
            <BookHeart className="size-[18px]" />
          </span>
          <div>
            <h2
              id="daily-reflection-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              Daily Reflection
            </h2>
            <p className="text-xs text-muted-foreground">
              Unfiltered thoughts build self-awareness
            </p>
          </div>
        </div>

        <Link
          href="/journal"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          Journal ({state.journalEntries.length})
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {/* Mood selector pills */}
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted-foreground">
            How does today feel?
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {MOOD_OPTIONS.map((mood) => (
              <button
                key={mood}
                type="button"
                onClick={() => setSelectedMood(mood)}
                aria-pressed={selectedMood === mood}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-all",
                  selectedMood === mood
                    ? "border-primary/40 bg-primary/15 text-primary"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {mood}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor={textareaId} className="sr-only">
            Daily reflection entry
          </label>
          <Textarea
            id={textareaId}
            name="reflection"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="How was your day? Tell me anything..."
            className="min-h-[104px] resize-y rounded-2xl border-border/90 bg-muted/35 px-4 py-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/75 focus-visible:border-primary/50"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => setVoiceActive((v) => !v)}
                    aria-pressed={voiceActive}
                    aria-label="Voice input preview (UI only)"
                    className={cn(
                      "inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-all",
                      voiceActive
                        ? "border-atomica-rose/40 bg-atomica-rose/12 text-atomica-rose"
                        : "border-border bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    )}
                  />
                }
              >
                <Mic className={cn("size-4", voiceActive && "animate-pulse")} />
                <span>{voiceActive ? "Voice UI active" : "Voice note"}</span>
              </TooltipTrigger>
              <TooltipContent>
                Voice capture UI preview (audio backend coming soon)
              </TooltipContent>
            </Tooltip>
          </div>

          <Button
            type="submit"
            disabled={!text.trim()}
            className="h-10 rounded-xl px-4 text-sm font-medium"
          >
            <Send className="size-3.5" />
            Save reflection
          </Button>
        </div>

        <AnimatePresence>
          {justSaved && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2 rounded-xl border border-atomica-sage/30 bg-atomica-sage/10 px-3 py-2 text-xs font-medium text-atomica-sage"
            >
              <Check className="size-4 shrink-0" />
              Reflection saved to My Journal.
            </motion.div>
          )}
        </AnimatePresence>
      </form>

      {latestEntry && !justSaved && (
        <div className="mt-4 rounded-xl border border-border/60 bg-muted/30 px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Latest: {latestEntry.displayTime}</span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
              {latestEntry.mood}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-foreground/85">
            {latestEntry.content}
          </p>
        </div>
      )}
    </motion.section>
  );
}
