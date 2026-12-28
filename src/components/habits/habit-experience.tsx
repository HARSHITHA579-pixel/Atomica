"use client";

import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Gift, PartyPopper, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAtomica } from "@/context/atomica-context";
import { enhancementsApi, suggestClassificationLocal, type HabitReward } from "@/lib/enhancements-api";
import { normalizeUnknownError } from "@/services/api-client";

const SUGGESTIONS = [
  "Drink water", "Meditate", "Read a few pages", "Exercise or stretch",
  "Spend 10 minutes with yourself", "Practice a skill", "Take a short walk",
];

export function TwoMinuteOnboarding({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { addHabit } = useAtomica();
  const [step, setStep] = useState(1);
  const [habit, setHabit] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setStep(1); setHabit(""); setError(null); };
  const commit = async () => {
    setSaving(true); setError(null);
    const title = habit.trim();
    const classification = suggestClassificationLocal(title);
    const saved = await addHabit({
      title, cue: "After my next small daily moment", identityTag: "Consistent Mover",
      kind: classification === "negative" ? "reduce" : "positive", classification,
      category: "mindfulness", timeOfDay: "anytime", frequency: "Daily",
      targetLabel: "2 min", targetMinutes: 2,
    });
    setSaving(false);
    if (saved) {
      setStep(3);
      enhancementsApi.patchPreferences({ twoMinuteOnboardingCompleted: true }).catch(() => undefined);
    } else {
      setError("Could not save your habit. Please try again.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        {step === 1 && (
          <>
            <DialogHeader>
              <DialogTitle>What&apos;s the first habit you want to build?</DialogTitle>
              <DialogDescription>Pick a suggestion or write your own.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Input value={habit} onChange={(e) => setHabit(e.target.value)} placeholder="e.g., Read a few pages" aria-label="Desired habit" />
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => setHabit(s)}
                    className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-primary/15 hover:text-foreground">
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button disabled={!habit.trim()} onClick={() => setStep(2)} className="rounded-xl">Continue</Button>
            </DialogFooter>
          </>
        )}
        {step === 2 && (
          <>
            <DialogHeader>
              <DialogTitle>Start with just two minutes</DialogTitle>
              <DialogDescription>
                Start smaller than you think you need to. Reduce your habit to a two-minute version that is
                easy enough to do even on a difficult day.
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li>Read 10 pages → Read one page.</li>
              <li>Exercise for 30 minutes → Exercise for two minutes.</li>
              <li>Meditate for 15 minutes → Sit quietly for two minutes.</li>
            </ul>
            <p className="text-sm font-medium">Will you commit to starting with just two minutes of “{habit.trim()}”?</p>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="ghost" onClick={() => setStep(1)} className="rounded-xl">Back</Button>
              <Button disabled={saving} onClick={commit} className="rounded-xl">
                {saving ? "Saving…" : "I commit — 2 minutes"}
              </Button>
            </DialogFooter>
          </>
        )}
        {step === 3 && (
          <div className="space-y-4 text-center">
            <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 220, damping: 14 }}
              className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary">
              <PartyPopper className="size-8" />
            </motion.div>
            <DialogHeader>
              <DialogTitle>That&apos;s your first step!</DialogTitle>
              <DialogDescription>
                You don&apos;t need to be perfect. You just need to show up. Your new habit is ready to track.
              </DialogDescription>
            </DialogHeader>
            <Button onClick={() => { onOpenChange(false); reset(); }} className="rounded-xl">Go to my habits</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RewardCelebrationDialog({
  habitId, habitTitle, open, onOpenChange,
}: { habitId: string | null; habitTitle: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [reward, setReward] = useState("");
  const [saved, setSaved] = useState<HabitReward | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!habitId || !reward.trim()) return;
    setSaving(true); setError(null);
    try {
      const r = await enhancementsApi.createReward(habitId, reward.trim());
      setSaved(r.data);
    } catch (err) {
      setError(normalizeUnknownError(err).message);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) { setReward(""); setSaved(null); setError(null); } }}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <div className="space-y-4">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 220, damping: 14 }}
            className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Sparkles className="size-8" />
          </motion.div>
          <DialogHeader>
            <DialogTitle>Hooray! Your new habit is ready.</DialogTitle>
            <DialogDescription>Small actions, repeated consistently, create meaningful change.</DialogDescription>
          </DialogHeader>
          {!saved ? (
            <>
              <p className="text-sm font-medium">
                What will you reward yourself with when you complete this habit&apos;s first milestone?
              </p>
              <p className="text-xs text-muted-foreground">
                Choose something that genuinely makes you happy. Take a few minutes to think about a reward
                you will look forward to.
              </p>
              <Input value={reward} onChange={(e) => setReward(e.target.value)}
                placeholder="e.g., A film night, a favourite snack…" aria-label={`Reward for ${habitTitle}`} />
              {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
              <DialogFooter>
                <Button variant="ghost" onClick={() => onOpenChange(false)} className="rounded-xl">Skip for now</Button>
                <Button disabled={!reward.trim() || saving} onClick={save} className="rounded-xl">
                  {saving ? "Saving…" : "Save my reward"}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <p className="text-sm">
                Your reward: <strong>{saved.reward}</strong>
              </p>
              <p className="text-xs text-muted-foreground">Milestone: {saved.milestone}. Complete it to unlock your reward.</p>
              <DialogFooter>
                <Button onClick={() => onOpenChange(false)} className="rounded-xl">Done</Button>
              </DialogFooter>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RewardHistory() {
  const [items, setItems] = useState<HabitReward[]>([]);
  const [reminders, setReminders] = useState<HabitReward[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const check = await enhancementsApi.checkRewardReminders();
      setReminders(check.data?.reminders ?? []);
      setItems(check.data?.items ?? []);
    } catch {
      try {
        const r = await enhancementsApi.listRewards();
        setItems(r.data?.items ?? []);
      } catch (err) {
        setError(normalizeUnknownError(err).message);
      }
    }
  }, []);

  useEffect(() => { const id = setTimeout(() => void load(), 0); return () => clearTimeout(id); }, [load]);

  const claim = async (id: string) => {
    try {
      await enhancementsApi.claimReward(id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
      await load();
    } catch (err) {
      setError(normalizeUnknownError(err).message);
    }
  };

  if (!items.length && !error) return null;
  return (
    <section aria-labelledby="reward-history-heading" className="atomica-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <Gift className="size-4 text-primary" />
        <h2 id="reward-history-heading" className="text-base font-semibold text-foreground">Reward History</h2>
      </div>
      {error && <p role="alert" className="mb-3 text-xs text-destructive">{error}</p>}
      {reminders.map((r) => (
        <div key={r.id} role="status" className="mb-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm">
          <p className="font-semibold">You did it! You&apos;ve completed your first habit milestone.</p>
          <p className="mt-1 text-muted-foreground">Now take your reward — you earned it: <strong>{r.reward}</strong></p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" onChange={() => void claim(r.id)} className="size-4 accent-primary" />
            I&apos;ve claimed my reward
          </label>
        </div>
      ))}
      <ul className="divide-y divide-border/70">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">{r.habitTitle} — {r.reward}</div>
              <div className="text-muted-foreground">{r.milestone}</div>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-muted-foreground">
                {r.achievedDateKey ? `Achieved ${r.achievedDateKey}` : "In progress"}
              </span>
              {r.achieved && !r.claimed ? (
                <label className="flex items-center gap-1.5 font-medium">
                  <input type="checkbox" onChange={() => void claim(r.id)} className="size-4 accent-primary" />
                  I&apos;ve claimed my reward
                </label>
              ) : (
                <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-muted-foreground">
                  {r.claimed ? "Claimed" : "Not yet earned"}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
