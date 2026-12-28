"use client";

import React, { useEffect, useId, useMemo, useState, type SubmitEvent } from "react";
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

const TOUR: Record<string, string> = {
  name: "Enter the habit you want to build or reduce. Start with something specific and easy to recognize.",
  cue: "A cue is something that reminds you to start. Habit stacking means attaching your new habit to an existing routine. For example: After brushing my teeth, I will meditate for two minutes.",
  target: "Start with a small target you can realistically repeat. You can increase it as the habit becomes easier.",
  frequency: "Choose a frequency that feels easy to maintain. Starting small is better than choosing an ambitious routine you cannot sustain.",
  time: "Choose a time that naturally fits your schedule. If it doesn't work, experiment and adjust it. The goal is to discover what works for you.",
  area: "Choose the area this habit supports, such as vitality, focus, mindfulness or recovery. This helps Atomica understand your priorities.",
};
function TourNote({ show, text }: { show: boolean; text: string }) {
  if (!show) return null;
  return <p className="rounded-xl border border-primary/25 bg-primary/8 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">{text}</p>;
}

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
  const [showTour, setShowTour] = useState(false);
  const [celebration, setCelebration] = useState<{ id: string; title: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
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
      .then((r) => { if (active && r.data && !r.data.createHabitTourCompleted) setShowTour(true); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [createOpen]);

  const finishTour = () => {
    setShowTour(false);
    enhancementsApi.patchPreferences({ createHabitTourCompleted: true }).catch(() => undefined);
  };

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
    const saved = await addHabit({
      kind: classification === "negative" ? "reduce" : "positive",
      classification,
      title: title.trim(),
      cue: cue.trim(),
      identityTag: identityTag.trim() || "Consistent Mover",
      category,
      timeOfDay,
      frequency,
      targetLabel: targetLabel.trim() || "10 min",
      targetMinutes: Number.isFinite(parsedMinutes) ? parsedMinutes : 10,
    });
    setTitle("");
    setCue("");
    setClassificationTouched(false);
    finishTour();
    setCreateOpen(false);
    if (saved) setCelebration({ id: saved.id, title: createdTitle });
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
      targetMinutes: Number.isFinite(parsedMinutes)
        ? parsedMinutes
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
                  onClick={() => toggleHabit(habit.id)}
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
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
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

                  <div className="space-y-1.5">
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

                  <div className="space-y-1.5">
                    <label htmlFor={titleId} className="text-xs font-medium">
                      Habit name
                    </label>
                    <TourNote show={showTour} text={TOUR.name} />
                    <Input
                      id={titleId}
                      required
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

                  <div className="space-y-1.5">
                    <label htmlFor={cueId} className="text-xs font-medium">
                      {kind === "positive"
                        ? "Cue / Habit stack"
                        : "Friction / Replacement cue"}
                    </label>
                    <TourNote show={showTour} text={TOUR.cue} />
                    <Input
                      id={cueId}
                      required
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
                    <div className="space-y-1.5">
                      <label htmlFor={targetId} className="text-xs font-medium">
                        Target
                      </label>
                      <TourNote show={showTour} text={TOUR.target} />
                      <Input
                        id={targetId}
                        value={targetLabel}
                        onChange={(e) => setTargetLabel(e.target.value)}
                        placeholder="e.g., 10 min or 0 cups"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor={identityId} className="text-xs font-medium">
                        Identity vote
                      </label>
                      <Input
                        id={identityId}
                        value={identityTag}
                        onChange={(e) => setIdentityTag(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium">Frequency</span>
                    <TourNote show={showTour} text={TOUR.frequency} />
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
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium">Time of day</span>
                      <TourNote show={showTour} text={TOUR.time} />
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

                    <div className="space-y-1.5">
                      <span className="text-xs font-medium">Area</span>
                      <TourNote show={showTour} text={TOUR.area} />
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

                  <button type="button" onClick={() => setShowTour((v) => !v)}
                    className="text-xs font-semibold text-atomica-deep-rose hover:underline">
                    Know about these fields?
                  </button>
                  <DialogFooter>
                    <Button type="submit" className="rounded-xl">
                      Save habit
                    </Button>
                  </DialogFooter>
                </form>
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
