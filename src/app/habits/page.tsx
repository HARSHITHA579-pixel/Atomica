"use client";

import React, { useCallback, useEffect, useId, useMemo, useState, type SubmitEvent } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Flame,
  History,
  Plus,
  ShieldMinus,
  SlidersHorizontal,
  Sparkles,
  Sprout,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { AuthGuard } from "@/components/auth/auth-guard";
import { OneSmallChangeCard } from "@/components/habits/one-small-change-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAtomica } from "@/context/atomica-context";
import type { Habit, HabitClassification, HabitFrequency, HabitKind, TimeOfDayBucket } from "@/types/atomica";
import { RewardCelebrationDialog, RewardHistory } from "@/components/habits/habit-experience";
import { enhancementsApi, suggestClassificationLocal } from "@/lib/enhancements-api";
import { AnchoredCoachmark } from "@/components/habits/anchored-coachmark";
import {
  CompletionCelebration, CreationCelebration, HabitProgressBar,
  type CompletionCelebrationData,
} from "@/components/habits/habit-celebration";

const TOUR: Record<string, string> = {
  name: "Enter the habit you want to build or reduce. Start with something specific and easy to recognize.",
  cue: "A cue is something that reminds you to start. Habit stacking means attaching your new habit to an existing routine. For example: After brushing my teeth, I will meditate for two minutes.",
  target: "Start with a small target you can realistically repeat. You can increase it as the habit becomes easier.",
  frequency: "Choose a frequency that feels easy to maintain. Starting small is better than choosing an ambitious routine you cannot sustain.",
  time: "Choose a time that naturally fits your schedule. If it doesn't work, experiment and adjust it. The goal is to discover what works for you.",
  area: "Choose the area this habit supports, such as vitality, focus, mindfulness or recovery. This helps Atomica understand your priorities.",
  identity: "Every completion is a vote for the person you want to become. Name that identity — e.g. Mindful Builder — and Aura will remind you who each tick is for.",
  classification: "Positive habits build you up, negative ones are drains to reduce, and neutral habits are tracked without affecting your growth or energy score. Aura suggests one from the name; change it if it does not fit.",
};

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const FREQUENCIES: HabitFrequency[] = [
  "Daily",
  "Weekdays",
  "5x / week",
  "3x / week",
];

export default function HabitsPage() {
  return (
    <AuthGuard>
      <HabitsContent />
    </AuthGuard>
  );
}

function HabitsContent() {
  const { state, hydrated, toggleHabit, addHabit, updateHabitSettings } =
    useAtomica();

  const [kindFilter, setKindFilter] = useState<"all" | HabitKind | "neutral">("all");
  const [classification, setClassification] = useState<HabitClassification>("positive");
  const [classificationTouched, setClassificationTouched] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideStep, setGuideStep] = useState(0);
  const [celebration, setCelebration] = useState<{ id: string; title: string } | null>(null);
  const [completion, setCompletion] = useState<CompletionCelebrationData | null>(null);
  const [creationNote, setCreationNote] = useState<{
    title: string;
    before: { completed: number; total: number; pct: number };
    after: { completed: number; total: number; pct: number };
    rewardId: string | null;
  } | null>(null);
  const [progressBarEl, setProgressBarEl] = useState<HTMLDivElement | null>(null);
  const [fieldEls, setFieldEls] = useState<Record<string, HTMLElement | null>>({});
  // Stable ref callback per field. A fresh inline callback identity on every
  // render makes React call the old ref with null and the new ref with the
  // element each commit; setState in that ref then loops ("Maximum update
  // depth exceeded" / page-down) as soon as the create dialog opens.
  const fieldRefCallbacks = useMemo(() => {
    const make = (key: string) => (el: HTMLElement | null) => {
      setFieldEls((prev) => (prev[key] === el ? prev : { ...prev, [key]: el }));
    };
    return Object.fromEntries(
      ["classification", "name", "cue", "target", "identity", "frequency", "time", "area"]
        .map((key) => [key, make(key)])
    ) as Record<string, (el: HTMLElement | null) => void>;
  }, []);
  const setFieldRef = useCallback(
    (key: string) => fieldRefCallbacks[key],
    [fieldRefCallbacks]
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  // Create form state
  const [kind, setKind] = useState<HabitKind>("positive");
  const [title, setTitle] = useState("");
  const [cue, setCue] = useState("");
  const [identityTag, setIdentityTag] = useState("Mindful Builder");
  const [category, setCategory] = useState<Habit["category"]>("vitality");
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayBucket>("morning");
  const [frequency, setFrequency] = useState<HabitFrequency>("Daily");
  const [targetLabel, setTargetLabel] = useState("10 min");

  // Edit settings state
  const [editFreq, setEditFreq] = useState<HabitFrequency>("Daily");
  const [editTarget, setEditTarget] = useState("");
  const [editCue, setEditCue] = useState("");

  const titleId = useId();
  const cueId = useId();
  const identityId = useId();
  const targetId = useId();

  const classificationOf = (h: Habit): HabitClassification =>
    h.classification ?? (h.kind === "reduce" ? "negative" : "positive");
  const positiveHabits = useMemo(
    () => state.habits.filter((h) => classificationOf(h) === "positive"),
    [state.habits]
  );
  const reduceHabits = useMemo(
    () => state.habits.filter((h) => classificationOf(h) === "negative"),
    [state.habits]
  );
  const neutralHabits = useMemo(
    () => state.habits.filter((h) => classificationOf(h) === "neutral"),
    [state.habits]
  );

  useEffect(() => {
    if (!createOpen) return;
    let active = true;
    enhancementsApi.getPreferences()
      .then((r) => {
        if (active && r.data && !r.data.createHabitTourCompleted) {
          setGuideStep(0);
          setGuideOpen(true);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [createOpen]);

  const finishTour = useCallback(() => {
    setGuideOpen(false);
    enhancementsApi.patchPreferences({ createHabitTourCompleted: true }).catch(() => undefined);
  }, []);

  const GUIDE_STEPS = [
    { key: "classification", label: "Classification", text: TOUR.classification },
    { key: "name", label: "Habit name", text: TOUR.name },
    { key: "cue", label: "Cue / habit stack", text: TOUR.cue },
    { key: "target", label: "Target", text: TOUR.target },
    { key: "identity", label: "Identity vote", text: TOUR.identity },
    { key: "frequency", label: "Frequency", text: TOUR.frequency },
    { key: "time", label: "Time of day", text: TOUR.time },
    { key: "area", label: "Area", text: TOUR.area },
  ] as const;

  const goToGuideStep = (step: number) => {
    const clamped = Math.max(0, Math.min(GUIDE_STEPS.length - 1, step));
    setGuideStep(clamped);
    const el = fieldEls[GUIDE_STEPS[clamped].key];
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const focusable = el?.querySelector<HTMLElement>("input, button");
    focusable?.focus({ preventScroll: true });
  };

  /** Typing/focusing a field moves the guide highlight to that field. */
  const guideFocusProps = (key: string) => ({
    onFocus: () => {
      if (!guideOpen) return;
      const idx = GUIDE_STEPS.findIndex((g) => g.key === key);
      if (idx >= 0 && idx !== guideStep) setGuideStep(idx);
    },
  });

  const stats = useMemo(() => {
    const active = state.habits.filter((h) => (h.classification ?? (h.kind === "reduce" ? "negative" : "positive")) !== "neutral");
    const total = active.length;
    const completed = active.filter((h) => h.completed).length;
    const pct = Math.round((completed / Math.max(1, total)) * 100);
    const bestStreak = state.habits.reduce(
      (max, h) => Math.max(max, h.bestStreak),
      0
    );
    return { total, completed, pct, bestStreak };
  }, [state.habits]);

  const handleCreate = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim() || !cue.trim()) return;
    const parsedMinutes = parseInt(targetLabel, 10);
    const createdTitle = title.trim();
    const before = { completed: stats.completed, total: stats.total, pct: stats.pct };
    setCreateError(null);
    setCreating(true);
    let saved: Habit | null = null;
    try {
      saved = await addHabit({
      kind: classification === "negative" ? "reduce" : "positive",
      classification,
      title: title.trim(),
      cue: cue.trim(),
      identityTag: identityTag.trim() || "Consistent Mover",
      category,
      timeOfDay,
      frequency,
      targetLabel: targetLabel.trim() || "10 min",
        // "0 cups"/"10000 steps" must not fail 1-480 validation.
        targetMinutes: Number.isFinite(parsedMinutes) && parsedMinutes >= 1 ? Math.min(480, parsedMinutes) : 10,
      });
    } catch {
      saved = null;
    } finally {
      setCreating(false);
    }
    if (!saved) {
      // Keep the dialog (and the typed values) so the user can retry;
      // closing silently looked like the page had gone down.
      setCreateError("Could not save your habit. Check your connection and try again.");
      return;
    }
    setTitle("");
    setCue("");
    setClassificationTouched(false);
    finishTour();
    setCreateOpen(false);
    if (saved) {
      const countsTowardProgress = classification !== "neutral";
      const afterTotal = countsTowardProgress ? before.total + 1 : before.total;
      const after = {
        completed: before.completed,
        total: afterTotal,
        pct: Math.round((before.completed / Math.max(1, afterTotal)) * 100),
      };
      // Creation celebration points at the progress bar first; the
      // reward dialog follows when it is dismissed.
      setCreationNote({ title: createdTitle, before, after, rewardId: saved.id });
    }
  };

  const handleToggleHabit = (habit: Habit) => {
    const completing = !habit.completed;
    toggleHabit(habit.id);
    if (completing) {
      const counts = classificationOf(habit) !== "neutral";
      const completed = stats.completed + (counts ? 1 : 0);
      setCompletion({
        habitTitle: habit.title,
        fromPct: stats.pct,
        toPct: Math.round((completed / Math.max(1, stats.total)) * 100),
        completed,
        total: stats.total,
        key: Date.now(),
      });
    }
  };

  const openEditDialog = (habit: Habit) => {
    setEditingHabit(habit);
    setEditFreq(habit.frequency);
    setEditTarget(habit.targetLabel);
    setEditCue(habit.cue);
  };

  const handleSaveEdit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingHabit) return;
    const parsedMinutes = parseInt(editTarget, 10);
    updateHabitSettings(editingHabit.id, {
      frequency: editFreq,
      targetLabel: editTarget.trim() || editingHabit.targetLabel,
      targetMinutes: Number.isFinite(parsedMinutes) && parsedMinutes >= 1
        ? Math.min(480, parsedMinutes)
        : editingHabit.targetMinutes,
      cue: editCue.trim() || editingHabit.cue,
    });
    setEditingHabit(null);
  };

  const renderHabitList = (items: Habit[]) => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {items.map((habit, index) => (
        <motion.div
          key={habit.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.03 }}
          className={cn(
            "atomica-card flex flex-col justify-between p-5 transition-colors",
            habit.completed && "border-atomica-sage/32"
          )}
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                      habit.kind === "positive"
                        ? "bg-atomica-sage/14 text-atomica-sage"
                        : "bg-primary/14 text-atomica-deep-rose"
                    )}
                  >
                    {(habit.classification ?? (habit.kind === "reduce" ? "negative" : "positive")) === "neutral" ? "Neutral" : habit.kind === "positive" ? "Build" : "Reduce"}
                  </span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">
                    {habit.timeOfDay}
                  </span>
                  <span className="rounded-full bg-secondary/20 px-2.5 py-0.5 text-[11px] font-medium text-atomica-periwinkle">
                    {habit.frequency} • {habit.targetLabel}
                  </span>
                </div>

                <h3 className="pt-1 text-base font-semibold text-foreground">
                  {habit.title}
                </h3>
                <p className="text-xs text-muted-foreground">{habit.cue}</p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEditDialog(habit)}
                  aria-label={`Edit frequency and target for ${habit.title}`}
                  className="flex size-9 items-center justify-center rounded-full border border-border/70 bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <SlidersHorizontal className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleHabit(habit)}
                  aria-pressed={habit.completed}
                  aria-label={`Mark ${habit.title} as ${habit.completed ? "incomplete" : "complete"}`}
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full border transition-all",
                    habit.completed
                      ? "border-atomica-sage bg-atomica-sage text-white"
                      : "border-border bg-muted/50 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  )}
                >
                  <Check className="size-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3.5">
            <div className="flex items-center gap-1">
              {habit.weeklyHistory.map((done, i) => (
                <span
                  key={i}
                  className={cn(
                    "flex size-5 items-center justify-center rounded-md border text-[10px] font-medium",
                    done
                      ? "border-atomica-sage/40 bg-atomica-sage/18 text-atomica-sage"
                      : "border-border/70 bg-muted/40 text-muted-foreground"
                  )}
                >
                  {DAYS[i]}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="text-muted-foreground">
                Best {habit.bestStreak}d
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                <Flame className="size-4 text-[#FF6B6B]" />
                {habit.streak}d
              </span>
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Important Highlighted Section: One small change */}
      <OneSmallChangeCard />

      {/* Top Controls + Weekly Progress Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="atomica-card flex flex-col justify-between gap-4 p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Today&apos;s Completion
              </h2>
              <p className="text-xs text-muted-foreground">
                Keep your active set calm and sustainable
              </p>
            </div>
            <Dialog open={createOpen} onOpenChange={(v) => { setCreateOpen(v); if (!v) setGuideOpen(false); }}>
              <DialogTrigger
                render={
                  <Button className="atomica-add-habit-pulse h-9 rounded-full px-4 text-xs shadow-xs">
                    <Plus className="size-3.5" />
                    Add habit
                  </Button>
                }
              />
              <DialogContent className="rounded-2xl sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Create a Habit</DialogTitle>
                  <DialogDescription>
                    Choose whether you want to build a positive routine or gently reduce an energy drain.
                  </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "positive", label: "Positive habit" },
                        { id: "reduce", label: "Habit to reduce" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setKind(opt.id)}
                        className={cn(
                          "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                          kind === opt.id
                            ? "border-primary/50 bg-primary/14 text-primary"
                            : "border-border bg-muted/40 text-muted-foreground"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div ref={setFieldRef("classification")} {...guideFocusProps("classification")} className="space-y-1.5">
                    <span className="text-xs font-medium">Classification</span>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { id: "positive", label: "Positive" },
                        { id: "negative", label: "Negative" },
                        { id: "neutral", label: "Neutral" },
                      ] as const).map((opt) => (
                        <button key={opt.id} type="button"
                          onClick={() => { setClassification(opt.id); setClassificationTouched(true); setKind(opt.id === "negative" ? "reduce" : "positive"); }}
                          className={cn("rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                            classification === opt.id ? "border-primary/50 bg-primary/14 text-primary" : "border-border bg-muted/40 text-muted-foreground")}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Suggested from the habit name — change it if it does not fit your goal. Neutral habits are tracked without affecting your growth or energy score.
                    </p>
                  </div>

                  <div ref={setFieldRef("name")} {...guideFocusProps("name")} className="space-y-1.5">
                    <label htmlFor={titleId} className="text-xs font-medium">
                      Habit name
                    </label>
                    <Input
                      id={titleId}
                      required
                      maxLength={80}
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        if (!classificationTouched) {
                          const suggested = suggestClassificationLocal(e.target.value);
                          setClassification(suggested);
                          setKind(suggested === "negative" ? "reduce" : "positive");
                        }
                      }}
                      placeholder={
                        kind === "positive"
                          ? "e.g., 10m Evening Stretch"
                          : "e.g., No Work Email After 7 PM"
                      }
                    />
                  </div>

                  <div ref={setFieldRef("cue")} {...guideFocusProps("cue")} className="space-y-1.5">
                    <label htmlFor={cueId} className="text-xs font-medium">
                      {kind === "positive"
                        ? "Cue / Habit stack"
                        : "Friction / Replacement cue"}
                    </label>
                    <Input
                      id={cueId}
                      required
                      maxLength={140}
                      value={cue}
                      onChange={(e) => setCue(e.target.value)}
                      placeholder={
                        kind === "positive"
                          ? "After closing laptop at 6:00 PM"
                          : "Turn on Focus Mode and place phone across room"
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div ref={setFieldRef("target")} {...guideFocusProps("target")} className="space-y-1.5">
                      <label htmlFor={targetId} className="text-xs font-medium">
                        Target
                      </label>
                      <Input
                        id={targetId}
                        maxLength={40}
                        value={targetLabel}
                        onChange={(e) => setTargetLabel(e.target.value)}
                        placeholder="e.g., 10 min or 0 cups"
                      />
                    </div>
                    <div ref={setFieldRef("identity")} {...guideFocusProps("identity")} className="space-y-1.5">
                      <label htmlFor={identityId} className="text-xs font-medium">
                        Identity vote
                      </label>
                      <Input
                        id={identityId}
                        maxLength={60}
                        value={identityTag}
                        onChange={(e) => setIdentityTag(e.target.value)}
                      />
                    </div>
                  </div>

                  <div ref={setFieldRef("frequency")} {...guideFocusProps("frequency")} className="space-y-1.5">
                    <span className="text-xs font-medium">Frequency</span>
                    <div className="flex flex-wrap gap-1.5">
                      {FREQUENCIES.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFrequency(f)}
                          className={cn(
                            "rounded-lg px-2.5 py-1 text-xs",
                            frequency === f
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div ref={setFieldRef("time")} {...guideFocusProps("time")} className="space-y-1.5">
                      <span className="text-xs font-medium">Time of day</span>
                      <div className="flex flex-wrap gap-1">
                        {(["morning", "afternoon", "evening"] as const).map(
                          (t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setTimeOfDay(t)}
                              className={cn(
                                "rounded-lg px-2 py-1 text-xs capitalize",
                                timeOfDay === t
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-muted-foreground"
                              )}
                            >
                              {t}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <div ref={setFieldRef("area")} {...guideFocusProps("area")} className="space-y-1.5">
                      <span className="text-xs font-medium">Area</span>
                      <div className="flex flex-wrap gap-1">
                        {(
                          ["vitality", "focus", "mindfulness", "recovery"] as const
                        ).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCategory(cat)}
                            className={cn(
                              "rounded-lg px-2 py-1 text-xs capitalize",
                              category === cat
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <button type="button" aria-expanded={guideOpen}
                    onClick={() => { if (guideOpen) finishTour(); else { setGuideStep(0); setGuideOpen(true); } }}
                    className="text-xs font-semibold text-atomica-deep-rose hover:underline">
                    Know about these fields?
                  </button>
                  {createError && (
                    <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                      {createError}
                    </p>
                  )}
                  <DialogFooter>
                    <Button type="submit" disabled={creating} className="rounded-xl">
                      {creating ? "Saving…" : "Save habit"}
                    </Button>
                  </DialogFooter>
                </form>
                <AnchoredCoachmark
                  open={guideOpen}
                  portal={false}
                  anchor={fieldEls[GUIDE_STEPS[guideStep].key] ?? null}
                  title={GUIDE_STEPS[guideStep].label}
                  museState="point"
                  onClose={finishTour}
                  ariaLabel={`Field guide: ${GUIDE_STEPS[guideStep].label}`}
                  footer={
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {guideStep + 1} of {GUIDE_STEPS.length}
                      </span>
                      <div className="flex gap-1.5">
                        <Button type="button" variant="ghost" size="sm" className="rounded-full"
                          disabled={guideStep === 0}
                          onClick={() => goToGuideStep(guideStep - 1)}>
                          Back
                        </Button>
                        {guideStep < GUIDE_STEPS.length - 1 ? (
                          <Button type="button" size="sm" className="rounded-full"
                            onClick={() => goToGuideStep(guideStep + 1)}>
                            Next
                          </Button>
                        ) : (
                          <Button type="button" size="sm" className="rounded-full" onClick={finishTour}>
                            Done
                          </Button>
                        )}
                      </div>
                    </div>
                  }
                >
                  <p>{GUIDE_STEPS[guideStep].text}</p>
                </AnchoredCoachmark>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-border/70 bg-muted/35 p-3">
              <div className="text-[11px] text-muted-foreground">Done today</div>
              <div className="mt-1 text-xl font-bold text-foreground tabular-nums">
                {stats.completed}/{stats.total}
              </div>
            </div>
            <div className="rounded-2xl border border-border/70 bg-muted/35 p-3">
              <div className="text-[11px] text-muted-foreground">Daily rate</div>
              <div className="mt-1 text-xl font-bold text-atomica-sage tabular-nums">
                {stats.pct}%
              </div>
            </div>
            <div className="rounded-2xl border border-border/70 bg-muted/35 p-3">
              <div className="text-[11px] text-muted-foreground">Best streak</div>
              <div className="mt-1 text-xl font-bold text-foreground tabular-nums">
                {stats.bestStreak}d
              </div>
            </div>
          </div>

          <HabitProgressBar
            barRef={setProgressBarEl}
            pct={stats.pct}
            completed={stats.completed}
            total={stats.total}
          />

          <div className="flex flex-wrap gap-1.5 pt-1">
            {(
              [
                { id: "all", label: `All (${state.habits.length})` },
                { id: "positive", label: `Positive (${positiveHabits.length})` },
                { id: "reduce", label: `To Reduce (${reduceHabits.length})` },
                { id: "neutral", label: `Neutral (${neutralHabits.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  kindFilter === tab.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Weekly Progress Chart */}
        <section
          aria-labelledby="habits-weekly-chart-heading"
          className="atomica-card p-5 lg:col-span-7"
        >
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2
                id="habits-weekly-chart-heading"
                className="text-base font-semibold text-foreground"
              >
                Weekly Progress
              </h2>
              <p className="text-xs text-muted-foreground">
                Daily completion percentage across the last 7 days
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
              <Sparkles className="size-3.5" />
              Steady rhythm
            </span>
          </div>

          <div className="h-44 w-full min-w-0">
            {hydrated ? (
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 520, height: 176 }}
              >
                <BarChart
                  data={state.weeklyOverview}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="habitsWeekBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FF6B6B" />
                      <stop offset="100%" stopColor="#9B9BCC" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    stroke="var(--border)"
                  />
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
                        completedHabits: number;
                        totalHabits: number;
                      };
                      return (
                        <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                          <div className="font-semibold">{label}</div>
                          <div className="text-atomica-deep-rose tabular-nums">
                            {row.habitsPct}% ({row.completedHabits}/
                            {row.totalHabits})
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="habitsPct"
                    fill="url(#habitsWeekBarGrad)"
                    radius={[8, 8, 3, 3]}
                    barSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-muted/50" />
            )}
          </div>
        </section>
      </div>

      {/* Positive Habits Section */}
      {(kindFilter === "all" || kindFilter === "positive") && (
        <section aria-labelledby="positive-habits-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <Sprout className="size-4 text-atomica-sage" />
            <h2
              id="positive-habits-heading"
              className="text-sm font-semibold tracking-wide text-foreground uppercase"
            >
              Positive Habits ({positiveHabits.length})
            </h2>
          </div>
          {renderHabitList(positiveHabits)}
        </section>
      )}

      {/* Habits to Reduce Section */}
      {(kindFilter === "all" || kindFilter === "reduce") && (
        <section aria-labelledby="reduce-habits-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <ShieldMinus className="size-4 text-[#FF6B6B]" />
            <h2
              id="reduce-habits-heading"
              className="text-sm font-semibold tracking-wide text-foreground uppercase"
            >
              Habits to Reduce ({reduceHabits.length})
            </h2>
          </div>
          {renderHabitList(reduceHabits)}
        </section>
      )}

      {(kindFilter === "all" || kindFilter === "neutral") && neutralHabits.length > 0 && (
        <section aria-labelledby="neutral-habits-heading" className="space-y-3">
          <h2 id="neutral-habits-heading" className="text-sm font-semibold tracking-wide text-foreground uppercase">
            Neutral Habits ({neutralHabits.length})
          </h2>
          {renderHabitList(neutralHabits)}
        </section>
      )}

      <RewardHistory />
      <CompletionCelebration data={completion} onDone={() => setCompletion(null)} />
      <CreationCelebration
        open={Boolean(creationNote)}
        anchor={progressBarEl}
        habitTitle={creationNote?.title ?? ""}
        before={creationNote?.before ?? { completed: 0, total: 0, pct: 0 }}
        after={creationNote?.after ?? { completed: 0, total: 0, pct: 0 }}
        onClose={() => {
          const note = creationNote;
          setCreationNote(null);
          if (note?.rewardId) setCelebration({ id: note.rewardId, title: note.title });
        }}
      />
      <RewardCelebrationDialog
        habitId={celebration?.id ?? null}
        habitTitle={celebration?.title ?? ""}
        open={Boolean(celebration)}
        onOpenChange={(v) => { if (!v) setCelebration(null); }}
      />

      {/* Habit History */}
      <section aria-labelledby="habit-history-heading" className="atomica-card p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <History className="size-4 text-[#9B9BCC]" />
          <h2 id="habit-history-heading" className="text-base font-semibold text-foreground">
            Recent Habit History
          </h2>
        </div>

        <ul className="divide-y divide-border/70">
          {state.habitHistory.map((log) => (
            <li
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
            >
              <div className="space-y-0.5">
                <div className="font-semibold text-foreground">
                  {log.habitTitle}
                </div>
                <div className="text-muted-foreground">{log.note}</div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-muted-foreground">{log.dateLabel}</span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium",
                    log.status === "Completed" || log.status === "Avoided"
                      ? "bg-atomica-sage/14 text-atomica-sage"
                      : "bg-primary/14 text-atomica-deep-rose"
                  )}
                >
                  {log.status}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Edit Frequency & Target Dialog */}
      <Dialog
        open={Boolean(editingHabit)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setEditingHabit(null);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Frequency &amp; Target Settings</DialogTitle>
            <DialogDescription>
              Adjust {editingHabit?.title} so it stays realistic for your current week.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-1.5">
              <span className="text-xs font-medium">Frequency</span>
              <div className="flex flex-wrap gap-1.5">
                {FREQUENCIES.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setEditFreq(f)}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-medium",
                      editFreq === f
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-target" className="text-xs font-medium">
                Target
              </label>
              <Input
                id="edit-target"
                value={editTarget}
                onChange={(e) => setEditTarget(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-cue" className="text-xs font-medium">
                Cue / Friction setup
              </label>
              <Input
                id="edit-cue"
                value={editCue}
                onChange={(e) => setEditCue(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button type="submit" className="rounded-xl">
                Update settings
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
