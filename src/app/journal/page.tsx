"use client";

import { useId, useMemo, useState, type SubmitEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  Maximize2,
  Mic,
  Minimize2,
  Search,
  Send,
  Sparkles,
  Tag,
} from "lucide-react";
import { cn } from "cn";
import { JournalCalendar } from "@/components/journal/journal-calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAtomica } from "@/context/atomica-context";
import type { MoodTag } from "@/types/atomica";

const MOODS: ("All" | MoodTag)[] = [
  "All",
  "Calm",
  "Focused",
  "Energized",
  "Stretched",
  "Grateful",
  "Restless",
];

const ACTIVITY_TAGS = [
  "Deep Work",
  "Morning Walk",
  "Reading",
  "Breathwork",
  "Rest",
  "Social",
  "Digital Sunset",
];

export default function JournalPage() {
  const { state, addJournalEntry } = useAtomica();
  const [query, setQuery] = useState("");
  const [moodFilter, setMoodFilter] = useState<"All" | MoodTag>("All");
  const [tagFilter, setTagFilter] = useState<string>("All");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11); // December (0-indexed)

  const [draft, setDraft] = useState("");
  const [draftMood, setDraftMood] = useState<MoodTag>("Calm");
  const [selectedTags, setSelectedTags] = useState<string[]>(["Rest"]);
  const [voicePreview, setVoicePreview] = useState(false);
  const [focusWriting, setFocusWriting] = useState(false);

  const searchId = useId();
  const entryId = useId();

  const entryDates = useMemo(
    () => new Set(state.journalEntries.map((e) => e.dateKey)),
    [state.journalEntries]
  );

  const allTags = useMemo(() => {
    const set = new Set<string>(ACTIVITY_TAGS);
    state.journalEntries.forEach((e) => e.tags.forEach((t) => set.add(t)));
    return ["All", ...Array.from(set)];
  }, [state.journalEntries]);

  const filteredEntries = useMemo(() => {
    return state.journalEntries.filter((entry) => {
      const matchesMood = moodFilter === "All" || entry.mood === moodFilter;
      const matchesDate = !selectedDate || entry.dateKey === selectedDate;
      const matchesTag =
        tagFilter === "All" || entry.tags.includes(tagFilter);
      const q = query.trim().toLowerCase();
      const matchesQuery =
        !q ||
        entry.content.toLowerCase().includes(q) ||
        entry.mood.toLowerCase().includes(q) ||
        entry.tags.some((t) => t.toLowerCase().includes(q));
      return matchesMood && matchesDate && matchesTag && matchesQuery;
    });
  }, [state.journalEntries, moodFilter, selectedDate, tagFilter, query]);

  // AI-generated daily summary derived from filtered/active day entries
  const dailySummary = useMemo(() => {
    const scope = selectedDate
      ? state.journalEntries.filter((e) => e.dateKey === selectedDate)
      : state.journalEntries.slice(0, 2);

    if (scope.length === 0) {
      return {
        heading: selectedDate
          ? `No entries logged on ${selectedDate}`
          : "Your journal is ready",
        body: "Writing even two honest sentences helps Aura surface gentle energy and mood patterns over time.",
        mood: "Quiet Day",
      };
    }

    const lead = scope[0];
    const uniqueTags = Array.from(new Set(scope.flatMap((e) => e.tags))).slice(
      0,
      3
    );
    return {
      heading: selectedDate
        ? `Summary for ${selectedDate}`
        : "AI Daily Summary",
      body: `You felt primarily ${lead.mood.toLowerCase()} with an estimated energy level around ${lead.energyAtTime}/100. Themes that stood out: ${uniqueTags.join(", ") || "mindful pacing"}. ${lead.aiReflection ?? ""}`,
      mood: lead.mood,
    };
  }, [selectedDate, state.journalEntries]);

  const handleChangeMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const toggleDraftTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draft.trim()) return;
    addJournalEntry(draft, draftMood, voicePreview, selectedTags);
    setDraft("");
    setVoicePreview(false);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* AI-Generated Daily Summary Card */}
      {!focusWriting && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          aria-labelledby="journal-ai-summary-heading"
          className="atomica-card relative overflow-hidden p-5 sm:p-6"
        >
          <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Sparkles className="size-4" />
                <span id="journal-ai-summary-heading">
                  {dailySummary.heading}
                </span>
              </div>
              <p className="max-w-3xl text-sm leading-relaxed text-foreground/90">
                {dailySummary.body}
              </p>
            </div>
            <span className="w-fit shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">
              Tone: {dailySummary.mood}
            </span>
          </div>
        </motion.section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Distraction-free Composer + Calendar */}
        <div
          className={cn(
            "space-y-5",
            focusWriting ? "lg:col-span-12" : "lg:col-span-5"
          )}
        >
          <motion.section
            layout
            className="atomica-card p-5 sm:p-6"
            aria-labelledby="journal-compose-title"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-primary/14 text-primary">
                  <BookOpen className="size-[18px]" />
                </span>
                <div>
                  <h2
                    id="journal-compose-title"
                    className="text-base font-semibold text-foreground"
                  >
                    Today&apos;s Space
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Quiet, unhurried reflection
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFocusWriting((f) => !f)}
                aria-pressed={focusWriting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-3 py-1.5 text-xs font-medium text-foreground/90 transition-colors hover:bg-secondary"
              >
                {focusWriting ? (
                  <>
                    <Minimize2 className="size-3.5" />
                    Exit focus
                  </>
                ) : (
                  <>
                    <Maximize2 className="size-3.5" />
                    Focus mode
                  </>
                )}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Mood Selection */}
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-medium text-muted-foreground">
                  Mood
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {MOODS.filter((m): m is MoodTag => m !== "All").map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => setDraftMood(mood)}
                      aria-pressed={draftMood === mood}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        draftMood === mood
                          ? "border-primary/40 bg-primary/15 text-primary"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {mood}
                    </button>
                  ))}
                </div>
              </fieldset>

              {/* Activity Tags */}
              <fieldset className="space-y-1.5">
                <legend className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Tag className="size-3" />
                  Activity tags
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {ACTIVITY_TAGS.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleDraftTag(tag)}
                        aria-pressed={active}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          active
                            ? "border-atomica-rose/45 bg-atomica-rose/16 text-foreground"
                            : "border-border/70 bg-muted/30 text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label htmlFor={entryId} className="sr-only">
                  Write a journal entry
                </label>
                <Textarea
                  id={entryId}
                  rows={focusWriting ? 11 : 6}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="How was your day? Tell me anything..."
                  className={cn(
                    "rounded-2xl border-border/80 bg-muted/30 px-4 py-3.5 text-sm leading-relaxed",
                    focusWriting ? "min-h-[260px]" : "min-h-[144px]"
                  )}
                />
              </div>

              <AnimatePresence>
                {voicePreview && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="flex items-center justify-between rounded-xl border border-atomica-rose/30 bg-atomica-rose/10 px-3.5 py-2 text-xs text-atomica-rose"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <span className="flex items-end gap-0.5 h-3">
                        <span className="w-0.5 h-2 animate-pulse bg-atomica-rose rounded-full" />
                        <span className="w-0.5 h-3 animate-pulse bg-atomica-rose rounded-full" />
                        <span className="w-0.5 h-1.5 animate-pulse bg-atomica-rose rounded-full" />
                      </span>
                      Voice entry preview (UI only)
                    </span>
                    <button
                      type="button"
                      onClick={() => setVoicePreview(false)}
                      className="font-semibold underline"
                    >
                      Done
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setVoicePreview((v) => !v)}
                  aria-pressed={voicePreview}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors",
                    voicePreview
                      ? "border-atomica-rose/40 bg-atomica-rose/12 text-atomica-rose"
                      : "border-border bg-secondary/60 text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Mic className={cn("size-4", voicePreview && "animate-pulse")} />
                  {voicePreview ? "Listening UI" : "Voice entry"}
                </button>

                <Button
                  type="submit"
                  disabled={!draft.trim()}
                  className="h-10 rounded-xl px-4"
                >
                  <Send className="size-3.5" />
                  Save reflection
                </Button>
              </div>
            </form>
          </motion.section>

          {!focusWriting && (
            <JournalCalendar
              year={calYear}
              month={calMonth}
              selectedDate={selectedDate}
              entryDates={entryDates}
              onSelectDate={setSelectedDate}
              onChangeMonth={handleChangeMonth}
            />
          )}
        </div>

        {/* Right: Search, Filters & Date-Based History */}
        {!focusWriting && (
          <section
            className="space-y-4 lg:col-span-7"
            aria-labelledby="journal-timeline-title"
          >
            <div className="atomica-card space-y-3 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2
                    id="journal-timeline-title"
                    className="text-sm font-semibold text-foreground"
                  >
                    {selectedDate
                      ? `Entries on ${selectedDate}`
                      : "Journal History"}{" "}
                    ({filteredEntries.length})
                  </h2>
                </div>

                <search className="relative w-full sm:w-64">
                  <label htmlFor={searchId} className="sr-only">
                    Search journal entries
                  </label>
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id={searchId}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search text, mood, or tag..."
                    className="h-9 rounded-xl pl-9 text-sm"
                  />
                </search>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {MOODS.map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => setMoodFilter(mood)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                      moodFilter === mood
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {mood}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                  Tag:
                </span>
                {allTags.slice(0, 7).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(tag)}
                    className={cn(
                      "rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors",
                      tagFilter === tag
                        ? "bg-secondary text-secondary-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <ul className="space-y-3">
              {filteredEntries.map((entry, idx) => (
                <motion.li
                  key={entry.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04 }}
                  className="atomica-card p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-muted-foreground">
                      {entry.displayTime} • {entry.dateKey}
                    </span>
                    <div className="flex items-center gap-2">
                      {entry.voiceCaptured && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-atomica-rose/12 px-2 py-0.5 text-[11px] font-medium text-atomica-rose">
                          <Mic className="size-3" />
                          Voice
                        </span>
                      )}
                      <span className="rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                        {entry.mood}
                      </span>
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                        Energy ~{entry.energyAtTime}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-foreground/95">
                    {state.privacy.blurJournalPreviews
                      ? "Preview blurred for privacy — toggle in Settings."
                      : entry.content}
                  </p>

                  {entry.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {entry.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-secondary/60 px-2 py-0.5 text-[11px] font-medium text-secondary-foreground"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  {entry.aiReflection && (
                    <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/6 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                      <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      <span>{entry.aiReflection}</span>
                    </div>
                  )}
                </motion.li>
              ))}

              {filteredEntries.length === 0 && (
                <li className="atomica-card flex flex-col items-center gap-3 p-8 text-center">
                  <p className="text-sm text-muted-foreground">
                    No reflections match the selected date or filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setMoodFilter("All");
                      setTagFilter("All");
                      setSelectedDate(null);
                    }}
                    className="rounded-xl border border-border bg-secondary/60 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                  >
                    Clear all filters
                  </button>
                </li>
              )}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
