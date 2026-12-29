"use client";

import React, { useCallback, useEffect, useMemo, useState, type SubmitEvent } from "react";
import { Ban, Check, ListTodo, Pencil, Plus, RotateCcw, Sunrise, Trash2, X } from "lucide-react";
import { cn } from "cn";
import { AuthGuard } from "@/components/auth/auth-guard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  enhancementsApi, type RoutinesPayload, type TodoItem, type TodosPayload,
} from "@/lib/enhancements-api";
import { AtomicaApiError, normalizeUnknownError } from "@/services/api-client";
import { AnchoredCoachmark } from "@/components/habits/anchored-coachmark";
import { MuseCharacter } from "@/components/habits/muse-character";

/** Clear, honest error copy — never a bare "Not Found" or silent failure. */
function friendlyError(err: unknown): string {
  const e = normalizeUnknownError(err);
  if (e instanceof AtomicaApiError && e.status === 404) {
    return "The server doesn't have the to-do service yet (404). Your task was not saved on the server — the backend needs the latest deploy, then try again.";
  }
  return e.message;
}

export default function ProductivityPage() {
  return (
    <AuthGuard>
      <ProductivityContent />
    </AuthGuard>
  );
}

function ProductivityContent() {
  const [routines, setRoutines] = useState<RoutinesPayload | null>(null);
  const [todos, setTodos] = useState<TodosPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineTime, setRoutineTime] = useState("");
  const [todoTitle, setTodoTitle] = useState("");
  const [todoPriority, setTodoPriority] = useState("medium");
  const [todoDue, setTodoDue] = useState("");
  const [editingRoutine, setEditingRoutine] = useState<string | null>(null);
  const [editingTodo, setEditingTodo] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  // Interactive tour (same AnchoredCoachmark + muse as the Habits page).
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [anchorEls, setAnchorEls] = useState<Record<string, HTMLElement | null>>({});
  // Stable per-key ref callbacks created once — a fresh callback identity
  // every render caused the Habits add-dialog infinite render loop.
  const anchorRefCallbacks = useMemo(() => {
    const make = (key: string) => (el: HTMLElement | null) => {
      setAnchorEls((prev) => (prev[key] === el ? prev : { ...prev, [key]: el }));
    };
    return Object.fromEntries(
      ["routineForm", "routineItems", "routineProgress", "todoForm", "todoSlider", "todoProgress"]
        .map((key) => [key, make(key)])
    ) as Record<string, (el: HTMLElement | null) => void>;
  }, []);
  const anchorRef = useCallback(
    (key: string) => anchorRefCallbacks[key],
    [anchorRefCallbacks]
  );

  const TOUR_STEPS = [
    { key: "routineForm", title: "Daily Routine Checklist",
      text: "This section is for recurring daily routines and everyday check-ins. Add a routine here — you can also add a habit you want in your daily routine — with an optional time." },
    { key: "routineItems", title: "Your routines for today",
      text: "Mark each routine complete as you do it. Completion resets each day according to its daily recurrence, but the routine itself stays — no re-adding it tomorrow." },
    { key: "routineProgress", title: "Routine progress",
      text: "This shows your completion percentage and how many routines are still remaining today, updating as you tick them off." },
    { key: "todoForm", title: "Productivity To-Do List",
      text: "This section is for tasks and projects you want to complete. Add a task with a priority and an optional due date; you can edit or delete it any time." },
    { key: "todoSlider", title: "Slide to show progress",
      text: "The progress slider is how you complete a task: drag it gradually — 10%, 25%, 50%, 75%, 90% — as the work gets done. At 100% the task is automatically marked completed." },
    { key: "todoProgress", title: "Your productivity",
      text: "Your overall productivity percentage comes from every task's progress, so partial progress counts too. Cancelled tasks don't count against you." },
  ] as const;

  useEffect(() => {
    let active = true;
    enhancementsApi.getPreferences()
      .then((r) => {
        if (active && r.data && !r.data.productivityTourCompleted) {
          setTourStep(0);
          setTourOpen(true);
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const finishTour = useCallback(() => {
    setTourOpen(false);
    enhancementsApi.patchPreferences({ productivityTourCompleted: true }).catch(() => undefined);
  }, []);

  const goToTourStep = (step: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, step));
    setTourStep(clamped);
    anchorEls[TOUR_STEPS[clamped].key]?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // Completion celebration (same pop + muse as habit completion).
  const [celebration, setCelebration] = useState<{ message: string; title: string; key: number } | null>(null);
  useEffect(() => {
    if (!celebration) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = setTimeout(() => setCelebration(null), reduced ? 6000 : 3600);
    return () => clearTimeout(id);
  }, [celebration]);

  const celebrateIfCompleted = (todo: TodoItem, nextProgress: number) => {
    if (nextProgress < 100 || todo.progress >= 100 || todo.status === "cancelled") return;
    const active = (todos?.items ?? []).filter((x) => x.status !== "cancelled");
    const allDone = active.length > 0 && active.every((x) => x.id === todo.id || x.progress >= 100);
    setCelebration({
      message: allDone
        ? "Hooray u completed all tasks. U should celebrate"
        : "Wow! You completed one! 🎉 Come on, let's go for the next one!",
      title: todo.title,
      key: Date.now(),
    });
  };

  const load = useCallback(async () => {
    try {
      const [r, t] = await Promise.all([enhancementsApi.listRoutines(), enhancementsApi.listTodos()]);
      setRoutines(r.data);
      setTodos(t.data);
    } catch (err) {
      setError(friendlyError(err));
    }
  }, []);

  useEffect(() => { const id = setTimeout(() => void load(), 0); return () => clearTimeout(id); }, [load]);

  // Aura actions (companion) can change todos/routines: refetch immediately.
  useEffect(() => {
    const onRefresh = () => void load();
    window.addEventListener("atomica:refresh", onRefresh);
    return () => window.removeEventListener("atomica:refresh", onRefresh);
  }, [load]);

  const guard = async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (err) { setError(friendlyError(err)); }
  };

  const addRoutine = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!routineTitle.trim()) return;
    void guard(async () => {
      await enhancementsApi.createRoutine(routineTitle.trim(), routineTime || undefined);
      setRoutineTitle(""); setRoutineTime("");
      await load();
    });
  };

  const [addingTodo, setAddingTodo] = useState(false);
  const addTodo = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const title = todoTitle.trim();
    if (!title || addingTodo) return;
    setError(null);
    setAddingTodo(true);
    // Optimistic row, rolled back with a clear error if the API fails.
    const optimisticId = `optimistic-${Date.now()}`;
    const snapshot = todos;
    setTodos((prev) => prev ? {
      ...prev,
      items: [...prev.items, {
        id: optimisticId, title, progress: 0, status: "pending" as const,
        priority: todoPriority as TodoItem["priority"],
        dueDateKey: todoDue || null, dueTime: null,
        sortOrder: prev.items.length,
      }],
    } : prev);
    void (async () => {
      try {
        await enhancementsApi.createTodo({
          title, priority: todoPriority,
          dueDateKey: todoDue || undefined,
        });
        setTodoTitle(""); setTodoDue("");
        await load();
      } catch (err) {
        setTodos(snapshot);
        setError(`Couldn't add "${title}": ${friendlyError(err)}`);
      } finally {
        setAddingTodo(false);
      }
    })();
  };

  const patchTodo = (todo: TodoItem, patch: Parameters<typeof enhancementsApi.updateTodo>[1]) =>
    guard(async () => {
      await enhancementsApi.updateTodo(todo.id, patch);
      await load();
    });

  const setProgress = (todo: TodoItem, progress: number) => {
    celebrateIfCompleted(todo, progress);
    return guard(async () => {
      await enhancementsApi.updateTodo(todo.id, { progress });
      await load();
    });
  };

  // Live slider preview: task %, status and overall productivity update
  // immediately while dragging; the value is saved on release.
  const previewProgress = (todo: TodoItem, progress: number) =>
    setTodos((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((x) => x.id === todo.id
        ? { ...x, progress, status: (progress >= 100 ? "completed" : progress > 0 ? "partial" : "pending") as TodoItem["status"] }
        : x);
      const active = items.filter((x) => x.status !== "cancelled");
      return {
        ...prev, items,
        productivityPct: active.length
          ? Math.round(active.reduce((sum, x) => sum + x.progress, 0) / active.length) : 0,
        completed: active.filter((x) => x.progress >= 100).length,
        partial: active.filter((x) => x.progress > 0 && x.progress < 100).length,
        pending: active.filter((x) => x.progress === 0).length,
      };
    });

  return (
    <div className="space-y-6 pb-8">
      <div className="flex justify-end">
        <button type="button" aria-expanded={tourOpen}
          onClick={() => { if (tourOpen) finishTour(); else { setTourStep(0); setTourOpen(true); } }}
          className="text-xs font-semibold text-atomica-deep-rose hover:underline">
          Know about these sections?
        </button>
      </div>
      {error && <p role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">{error}</p>}

      <section aria-labelledby="routine-heading" className="atomica-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="routine-heading" className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Sunrise className="size-4 text-primary" /> Daily Routine Checklist
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Simple recurring tasks for today. Completion resets each day; your routine stays.
            </p>
          </div>
          {routines && (
            <div ref={anchorRef("routineProgress")} className="rounded-2xl px-2 py-1 text-right text-xs text-muted-foreground">
              <div className="text-xl font-bold text-foreground tabular-nums">{routines.completionPct}%</div>
              {routines.completed}/{routines.total} done · {routines.remaining} remaining
            </div>
          )}
        </div>

        <form ref={anchorRef("routineForm")} onSubmit={addRoutine} className="mt-4 flex flex-wrap gap-2 rounded-2xl">
          <Input value={routineTitle} onChange={(e) => setRoutineTitle(e.target.value)}
            placeholder="e.g., Drink water after waking up" aria-label="New routine item" className="min-w-52 flex-1" />
          <Input type="time" value={routineTime} onChange={(e) => setRoutineTime(e.target.value)}
            aria-label="Optional routine time" className="w-36" />
          <Button type="submit" className="h-9 rounded-full px-4 text-xs"><Plus className="size-3.5" /> Add</Button>
        </form>

        <ul ref={anchorRef("routineItems")} className="mt-4 divide-y divide-border/70 rounded-2xl">
          {(routines?.items ?? []).map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-3 text-sm">
              <button type="button" aria-pressed={item.completed} aria-label={`Mark ${item.title} ${item.completed ? "incomplete" : "complete"}`}
                onClick={() => void guard(async () => {
                  const r = await enhancementsApi.toggleRoutine(item.id, !item.completed);
                  setRoutines(r.data);
                })}
                className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors",
                  item.completed ? "border-atomica-sage bg-atomica-sage text-white" : "border-border bg-muted/50 text-muted-foreground")}>
                <Check className="size-4" />
              </button>
              {editingRoutine === item.id ? (
                <>
                  <Input value={editText} onChange={(e) => setEditText(e.target.value)} aria-label="Edit routine title" className="flex-1" />
                  <button type="button" aria-label="Save routine" onClick={() => void guard(async () => {
                    await enhancementsApi.updateRoutine(item.id, { title: editText.trim() });
                    setEditingRoutine(null); await load();
                  })} className="text-xs font-semibold text-primary">Save</button>
                  <button type="button" aria-label="Cancel edit" onClick={() => setEditingRoutine(null)}><X className="size-4" /></button>
                </>
              ) : (
                <>
                  <span className={cn("flex-1", item.completed && "text-muted-foreground line-through")}>{item.title}</span>
                  {item.timeOfDay && <span className="text-xs text-muted-foreground tabular-nums">{item.timeOfDay}</span>}
                  <button type="button" aria-label={`Edit ${item.title}`} onClick={() => { setEditingRoutine(item.id); setEditText(item.title); }}>
                    <Pencil className="size-3.5 text-muted-foreground" />
                  </button>
                  <button type="button" aria-label={`Delete ${item.title}`} onClick={() => void guard(async () => {
                    await enhancementsApi.deleteRoutine(item.id); await load();
                  })}>
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </button>
                </>
              )}
            </li>
          ))}
          {routines && routines.items.length === 0 && (
            <li className="py-4 text-sm text-muted-foreground">No routine items yet. Add your first daily task above.</li>
          )}
        </ul>
      </section>

      <section aria-labelledby="todo-heading" className="atomica-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="todo-heading" className="flex items-center gap-2 text-base font-semibold text-foreground">
              <ListTodo className="size-4 text-primary" /> Productivity To-Do List
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Drag the slider as work gets done — at 100% the task completes. Cancel a task that no longer applies; productivity % comes from your saved tasks.
            </p>
          </div>
          {todos && (
            <div ref={anchorRef("todoProgress")} className="rounded-2xl px-2 py-1 text-right text-xs text-muted-foreground">
              <div className="text-xl font-bold text-foreground tabular-nums">{todos.productivityPct}%</div>
              {todos.completed} done · {todos.partial} partial · {todos.pending} pending{todos.cancelled ? ` · ${todos.cancelled} cancelled` : ""}
            </div>
          )}
        </div>

        <form ref={anchorRef("todoForm")} onSubmit={addTodo} className="mt-4 flex flex-wrap gap-2 rounded-2xl">
          <Input value={todoTitle} onChange={(e) => setTodoTitle(e.target.value)}
            placeholder="e.g., Complete project report" aria-label="New to-do" className="min-w-52 flex-1" />
          <select value={todoPriority} onChange={(e) => setTodoPriority(e.target.value)} aria-label="Priority"
            className="h-9 rounded-full border border-border bg-muted/40 px-3 text-xs">
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </select>
          <Input type="date" value={todoDue} onChange={(e) => setTodoDue(e.target.value)} aria-label="Optional due date" className="w-40" />
          <Button type="submit" disabled={addingTodo} className="h-9 rounded-full px-4 text-xs"><Plus className="size-3.5" /> {addingTodo ? "Adding…" : "Add"}</Button>
        </form>

        <ul className="mt-4 divide-y divide-border/70">
          {(todos?.items ?? []).map((todo) => {
            const cancelled = todo.status === "cancelled";
            const done = todo.status === "completed" || todo.progress >= 100;
            return (
            <li key={todo.id} className={cn("space-y-2 rounded-2xl px-2 py-3 text-sm transition-colors", cancelled && "opacity-70", done && !cancelled && "bg-atomica-sage/10 ring-1 ring-atomica-sage/30")}>
              <div className="flex items-center gap-3">
                <span aria-hidden="true"
                  className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors",
                    done && !cancelled ? "border-atomica-sage bg-atomica-sage text-white" : "border-border bg-muted/50 text-muted-foreground")}>
                  {cancelled ? <Ban className="size-4" /> : <Check className="size-4" />}
                </span>
                {editingTodo === todo.id ? (
                  <>
                    <Input value={editText} onChange={(e) => setEditText(e.target.value)} aria-label="Edit to-do title" className="flex-1" />
                    <button type="button" onClick={() => void guard(async () => {
                      await enhancementsApi.updateTodo(todo.id, { title: editText.trim() });
                      setEditingTodo(null); await load();
                    })} className="text-xs font-semibold text-primary">Save</button>
                    <button type="button" aria-label="Cancel edit" onClick={() => setEditingTodo(null)}><X className="size-4" /></button>
                  </>
                ) : (
                  <>
                    <span className={cn("flex-1 font-medium",
                      (done || cancelled) && "text-muted-foreground line-through",
                      cancelled && "decoration-destructive/70 decoration-2")}>{todo.title}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
                      cancelled ? "bg-destructive/12 text-destructive"
                        : done ? "bg-atomica-sage/14 text-atomica-sage"
                        : todo.status === "partial" ? "bg-primary/12 text-atomica-deep-rose"
                        : "bg-muted text-muted-foreground")}>
                      {cancelled ? "Cancelled" : done ? "Completed" : todo.status}
                    </span>
                    <span className="hidden rounded-full bg-muted px-2 py-0.5 text-[11px] capitalize text-muted-foreground sm:inline">{todo.priority}</span>
                    {todo.dueDateKey && <span className="hidden text-xs text-muted-foreground md:inline">Due {todo.dueDateKey}{todo.dueTime ? ` ${todo.dueTime}` : ""}</span>}
                    <span className="text-xs font-semibold tabular-nums">{todo.progress}%</span>
                    {cancelled ? (
                      <button type="button" aria-label={`Restore ${todo.title}`}
                        onClick={() => void patchTodo(todo, { status: todo.progress >= 100 ? "completed" : todo.progress > 0 ? "partial" : "pending" })}
                        className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/70">
                        <RotateCcw className="size-3" /> Restore
                      </button>
                    ) : (
                      <button type="button" aria-label={`Cancel ${todo.title} (wrong or no longer needed)`}
                        title="Mark cancelled — wrong or no longer needed"
                        onClick={() => void patchTodo(todo, { status: "cancelled" })}
                        className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-destructive">
                        <Ban className="size-3" /> Cancel
                      </button>
                    )}
                    <button type="button" aria-label={`Edit ${todo.title}`} onClick={() => { setEditingTodo(todo.id); setEditText(todo.title); }}>
                      <Pencil className="size-3.5 text-muted-foreground" />
                    </button>
                    <button type="button" aria-label={`Delete ${todo.title}`} onClick={() => void guard(async () => {
                      await enhancementsApi.deleteTodo(todo.id); await load();
                    })}>
                      <Trash2 className="size-3.5 text-muted-foreground" />
                    </button>
                  </>
                )}
              </div>
              {!cancelled && (
              <div ref={anchorRef("todoSlider")} className="flex items-center gap-3 rounded-2xl py-1 pl-11">
                <span className="text-[11px] font-medium text-muted-foreground">Progress</span>
                <input type="range" min={0} max={100} step={1} value={todo.progress}
                  aria-label={`Progress for ${todo.title}`}
                  aria-valuetext={`${todo.progress}% complete`}
                  onChange={(e) => previewProgress(todo, Number(e.target.value))}
                  onPointerUp={(e) => void setProgress(todo, Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => void setProgress(todo, Number((e.target as HTMLInputElement).value))}
                  onKeyUp={(e) => void setProgress(todo, Number((e.target as HTMLInputElement).value))}
                  onBlur={(e) => { if (Number(e.target.value) !== todo.progress) void setProgress(todo, Number(e.target.value)); }}
                  className="h-2.5 flex-1 cursor-pointer rounded-lg bg-muted accent-primary" />
                <span className={cn("min-w-11 text-right text-xs font-semibold tabular-nums", done && "text-atomica-sage")}>
                  {todo.progress}%
                </span>
              </div>
              )}
            </li>
            );
          })}
          {todos && todos.items.length === 0 && (
            <li className="py-4 text-sm text-muted-foreground">No to-dos yet. Add your first task above.</li>
          )}
        </ul>
      </section>

      <AnchoredCoachmark
        open={tourOpen}
        anchor={anchorEls[TOUR_STEPS[tourStep].key] ?? null}
        title={TOUR_STEPS[tourStep].title}
        museState="point"
        onClose={finishTour}
        ariaLabel={`Guide: ${TOUR_STEPS[tourStep].title}`}
        footer={
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {tourStep + 1} of {TOUR_STEPS.length}
            </span>
            <div className="flex gap-1.5">
              <Button type="button" variant="ghost" size="sm" className="rounded-full"
                onClick={finishTour}>
                Skip
              </Button>
              <Button type="button" variant="ghost" size="sm" className="rounded-full"
                disabled={tourStep === 0}
                onClick={() => goToTourStep(tourStep - 1)}>
                Back
              </Button>
              {tourStep < TOUR_STEPS.length - 1 ? (
                <Button type="button" size="sm" className="rounded-full"
                  onClick={() => goToTourStep(tourStep + 1)}>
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
        <p>{TOUR_STEPS[tourStep].text}</p>
      </AnchoredCoachmark>

      {celebration && (
        <div key={celebration.key} role="status" aria-live="polite"
          className="celebration-pop fixed bottom-5 left-1/2 z-[80] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl border border-primary/30 bg-popover p-4 text-popover-foreground shadow-2xl">
          <div className="flex items-center gap-3">
            <MuseCharacter state="celebrate" size={64} label="Atomica muse celebrating" />
            <div className="min-w-0 flex-1">
              <p className="font-editorial text-base leading-tight font-semibold text-foreground">
                {celebration.message}
              </p>
              <p className="truncate text-xs text-muted-foreground">{celebration.title} — 100% complete.</p>
            </div>
            <button type="button" onClick={() => setCelebration(null)} aria-label="Dismiss celebration"
              className="shrink-0 rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-muted">
              Nice
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
