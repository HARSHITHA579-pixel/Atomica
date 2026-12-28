"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { auraApi } from "@/lib/aura-api";
import { normalizeUnknownError } from "@/services/api-client";

/**
 * Thumbs up/down (+ optional reason on down) wired to POST /v1/ai/feedback.
 * Optimistic with rollback + visible error — never silent.
 */
export function FeedbackButtons({
  targetType,
  targetId,
  label = "this response",
}: {
  targetType: "message" | "glance";
  targetId?: string;
  label?: string;
}) {
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const send = async (next: "up" | "down", reasonText?: string) => {
    const prev = rating;
    setRating(next);
    setError(null);
    try {
      await auraApi.sendFeedback({
        targetType, targetId, rating: next,
        reason: reasonText?.trim() || undefined,
      });
      setSavedNote(next === "up" ? "Thanks — noted." : "Thanks — Aura will adjust.");
    } catch (err) {
      setRating(prev);
      setSavedNote(null);
      setError(`Couldn't save feedback: ${normalizeUnknownError(err).message}`);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={() => void send("up")}
        aria-pressed={rating === "up"}
        aria-label={`Helpful ${label}`}
        className={cn(
          "flex size-7 items-center justify-center rounded-full transition-colors",
          rating === "up"
            ? "bg-atomica-sage/15 text-atomica-sage"
            : "text-muted-foreground/80 hover:bg-muted hover:text-foreground"
        )}
      >
        <ThumbsUp className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => { void send("down"); setReasonOpen(true); }}
        aria-pressed={rating === "down"}
        aria-label={`Unhelpful ${label}`}
        className={cn(
          "flex size-7 items-center justify-center rounded-full transition-colors",
          rating === "down"
            ? "bg-primary/15 text-atomica-deep-rose"
            : "text-muted-foreground/80 hover:bg-muted hover:text-foreground"
        )}
      >
        <ThumbsDown className="size-3.5" />
      </button>
      {reasonOpen && rating === "down" && (
        <span className="ml-1 inline-flex items-center gap-1.5">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="What missed? (optional)"
            aria-label="Reason for thumbs down"
            className="h-7 w-44 rounded-full border border-border bg-muted/40 px-3 text-[11px] text-foreground outline-none placeholder:text-muted-foreground"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void send("down", reason);
                setReasonOpen(false);
              }
            }}
          />
          <button
            type="button"
            onClick={() => { void send("down", reason); setReasonOpen(false); }}
            className="text-[11px] font-semibold text-primary hover:underline"
          >
            Send
          </button>
        </span>
      )}
      {savedNote && !error && (
        <span role="status" className="ml-1 text-[11px] text-muted-foreground">{savedNote}</span>
      )}
      {error && (
        <span role="alert" className="ml-1 text-[11px] text-destructive">{error}</span>
      )}
    </span>
  );
}
