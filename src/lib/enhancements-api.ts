import { getCurrentLocalDateKey, getUserTimeZone } from "@/lib/date-utils";
import { atomicaEnv } from "@/lib/env";
import { localEnvelope, localId, localRead, localWrite } from "@/lib/local-store";
import { apiRequest } from "@/services/api-client";
import type { EnergySnapshot, HabitClassification } from "@/types/atomica";

export interface HabitReward {
  id: string; habitId: string; habitTitle: string; reward: string; milestone: string;
  targetCount: number; windowDays: number; startDateKey: string;
  achievedDateKey: string | null; achieved: boolean; claimed: boolean; reminderCount: number;
}
export interface RoutineItem { id: string; title: string; timeOfDay: string | null; sortOrder: number; completed: boolean }
export interface RoutinesPayload { dateKey: string; items: RoutineItem[]; total: number; completed: number; remaining: number; completionPct: number }
export type TodoStatus = "pending" | "partial" | "completed" | "cancelled";
export interface TodoItem { id: string; title: string; progress: number; status: TodoStatus; priority: "low" | "medium" | "high"; dueDateKey: string | null; dueTime: string | null; sortOrder: number }
export interface TodosPayload { items: TodoItem[]; productivityPct: number; total: number; completed: number; partial: number; pending: number; cancelled: number }
export interface Preferences { createHabitTourCompleted: boolean; twoMinuteOnboardingCompleted: boolean; productivityTourCompleted: boolean }

/**
 * Local-preview mode = no API env configured. Enhancements endpoints must
 * not be called then (they 404 against the Next server — the original
 * To-Do "Not Found" bug); user entries persist in localStorage instead.
 */
export const isLocalPreview = atomicaEnv.dataMode !== "api";

const today = () => ({ dateKey: getCurrentLocalDateKey(), timezone: getUserTimeZone() });

/* ---------- local-preview stores (user's own entries only, no seed data) ---------- */

interface LocalRoutine { id: string; title: string; timeOfDay: string | null; sortOrder: number }
type LocalRoutineDone = Record<string, Record<string, boolean>>; // dateKey -> id -> done

function localRoutinesPayload(): RoutinesPayload {
  const dateKey = getCurrentLocalDateKey();
  const items = localRead<LocalRoutine[]>("routines", []);
  const done = localRead<LocalRoutineDone>("routine-done", {})[dateKey] ?? {};
  const rows = items
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((i) => ({ ...i, completed: Boolean(done[i.id]) }));
  const completed = rows.filter((r) => r.completed).length;
  return {
    dateKey, items: rows, total: rows.length, completed,
    remaining: rows.length - completed,
    completionPct: rows.length ? Math.round((100 * completed) / rows.length) : 0,
  };
}

function todoStatus(progress: number, cancelled: boolean): TodoStatus {
  if (cancelled) return "cancelled";
  return progress >= 100 ? "completed" : progress > 0 ? "partial" : "pending";
}

function localTodosPayload(): TodosPayload {
  const items = localRead<TodoItem[]>("todos", [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
  // Local definition (API mode uses the backend's number verbatim):
  // average progress across non-cancelled tasks; cancelled excluded.
  const active = items.filter((t) => t.status !== "cancelled");
  return {
    items,
    productivityPct: active.length
      ? Math.round(active.reduce((s, t) => s + t.progress, 0) / active.length)
      : 0,
    total: items.length,
    completed: items.filter((t) => t.status === "completed").length,
    partial: items.filter((t) => t.status === "partial").length,
    pending: items.filter((t) => t.status === "pending").length,
    cancelled: items.filter((t) => t.status === "cancelled").length,
  };
}

export const enhancementsApi = {
  verifyEmail: (token: string) =>
    apiRequest<{ verified: boolean; alreadyVerified: boolean; message: string }>("/v1/auth/verify-email", { method: "POST", body: { token } }),
  resendVerification: (email: string) =>
    apiRequest<{ sent: boolean; message: string }>("/v1/auth/resend-verification", { method: "POST", body: { email } }),
  forgotPassword: (email: string) =>
    apiRequest<{ sent: boolean; message: string }>("/v1/auth/forgot-password", { method: "POST", body: { email } }),
  resetPassword: (token: string, password: string) =>
    apiRequest<{ reset: boolean; message: string }>("/v1/auth/reset-password", { method: "POST", body: { token, password } }),

  saveEnergyInputs: (inputs: { sleep: number; work: number; exercise: number; rest: number }) =>
    apiRequest<{ snapshot: EnergySnapshot; score: number; status: string; savedInputs: typeof inputs; dateKey: string }>(
      "/v1/energy/inputs", { method: "PUT", body: { ...inputs, ...today() } }),

  classifyHabit: async (title: string) => {
    if (isLocalPreview) {
      return localEnvelope({
        title, suggestedClassification: suggestClassificationLocal(title),
        note: "Suggested locally in preview mode.",
      });
    }
    return apiRequest<{ title: string; suggestedClassification: HabitClassification; note: string }>(
      "/v1/habits/classify", { query: { title } });
  },

  createReward: async (habitId: string, rewardText: string) => {
    if (isLocalPreview) {
      const reward: HabitReward = {
        id: localId("reward"), habitId, habitTitle: "", reward: rewardText,
        milestone: "Complete this habit 5 times in 7 days", targetCount: 5, windowDays: 7,
        startDateKey: getCurrentLocalDateKey(), achievedDateKey: null,
        achieved: false, claimed: false, reminderCount: 0,
      };
      localWrite("rewards", [...localRead<HabitReward[]>("rewards", []), reward]);
      return localEnvelope(reward);
    }
    return apiRequest<HabitReward>("/v1/rewards", { method: "POST", body: { habitId, rewardText } });
  },
  listRewards: async () => {
    if (isLocalPreview) return localEnvelope({ items: localRead<HabitReward[]>("rewards", []) });
    return apiRequest<{ items: HabitReward[] }>("/v1/rewards");
  },
  claimReward: async (id: string) => {
    if (isLocalPreview) {
      const items = localRead<HabitReward[]>("rewards", []).map((r) =>
        r.id === id ? { ...r, claimed: true } : r);
      localWrite("rewards", items);
      return localEnvelope(items.find((r) => r.id === id) as HabitReward);
    }
    return apiRequest<HabitReward>(`/v1/rewards/${id}/claim`, { method: "POST" });
  },
  checkRewardReminders: async () => {
    if (isLocalPreview) {
      const items = localRead<HabitReward[]>("rewards", []);
      return localEnvelope({ reminders: items.filter((r) => r.achieved && !r.claimed), items });
    }
    return apiRequest<{ reminders: HabitReward[]; items: HabitReward[] }>("/v1/rewards/reminders/check", { method: "POST" });
  },

  getPreferences: async () => {
    if (isLocalPreview) {
      return localEnvelope({
        createHabitTourCompleted: false, twoMinuteOnboardingCompleted: false, productivityTourCompleted: false,
        ...localRead<Partial<Preferences>>("preferences", {}),
      });
    }
    return apiRequest<Preferences>("/v1/preferences");
  },
  patchPreferences: async (patch: Partial<Preferences>) => {
    if (isLocalPreview) {
      const next = {
        ...localRead<Preferences>("preferences", {
          createHabitTourCompleted: false, twoMinuteOnboardingCompleted: false, productivityTourCompleted: false,
        }),
        ...patch,
      };
      localWrite("preferences", next);
      return localEnvelope(next);
    }
    return apiRequest<Preferences>("/v1/preferences", { method: "PATCH", body: patch });
  },

  listRoutines: async () => {
    if (isLocalPreview) return localEnvelope(localRoutinesPayload());
    return apiRequest<RoutinesPayload>("/v1/routines", { query: { dateKey: getCurrentLocalDateKey() } });
  },
  createRoutine: async (title: string, timeOfDay?: string) => {
    if (isLocalPreview) {
      const items = localRead<LocalRoutine[]>("routines", []);
      const item: LocalRoutine = {
        id: localId("routine"), title, timeOfDay: timeOfDay ?? null, sortOrder: items.length,
      };
      localWrite("routines", [...items, item]);
      return localEnvelope({ ...item, completed: false } as RoutineItem);
    }
    return apiRequest<RoutineItem>("/v1/routines", { method: "POST", body: { title, timeOfDay: timeOfDay || undefined } });
  },
  updateRoutine: async (id: string, patch: { title?: string; timeOfDay?: string | null; sortOrder?: number }) => {
    if (isLocalPreview) {
      const items = localRead<LocalRoutine[]>("routines", []).map((i) =>
        i.id === id ? { ...i, ...patch } : i);
      localWrite("routines", items);
      const row = localRoutinesPayload().items.find((i) => i.id === id) as RoutineItem;
      return localEnvelope(row);
    }
    return apiRequest<RoutineItem>(`/v1/routines/${id}`, { method: "PATCH", body: patch });
  },
  deleteRoutine: async (id: string) => {
    if (isLocalPreview) {
      localWrite("routines", localRead<LocalRoutine[]>("routines", []).filter((i) => i.id !== id));
      return localEnvelope({ deletedId: id });
    }
    return apiRequest<{ deletedId: string }>(`/v1/routines/${id}`, { method: "DELETE" });
  },
  toggleRoutine: async (id: string, completed: boolean) => {
    if (isLocalPreview) {
      const dateKey = getCurrentLocalDateKey();
      const all = localRead<LocalRoutineDone>("routine-done", {});
      all[dateKey] = { ...(all[dateKey] ?? {}), [id]: completed };
      localWrite("routine-done", all);
      return localEnvelope(localRoutinesPayload());
    }
    return apiRequest<RoutinesPayload>(`/v1/routines/${id}/toggle`, { method: "POST", body: { completed, ...today() } });
  },

  listTodos: async () => {
    if (isLocalPreview) return localEnvelope(localTodosPayload());
    return apiRequest<TodosPayload>("/v1/todos");
  },
  createTodo: async (body: { title: string; progress?: number; priority?: string; dueDateKey?: string; dueTime?: string }) => {
    if (isLocalPreview) {
      const items = localRead<TodoItem[]>("todos", []);
      const progress = Math.max(0, Math.min(100, body.progress ?? 0));
      const item: TodoItem = {
        id: localId("todo"), title: body.title, progress,
        status: todoStatus(progress, false),
        priority: (body.priority as TodoItem["priority"]) ?? "medium",
        dueDateKey: body.dueDateKey ?? null, dueTime: body.dueTime ?? null,
        sortOrder: items.length,
      };
      localWrite("todos", [...items, item]);
      return localEnvelope(item);
    }
    return apiRequest<TodoItem>("/v1/todos", { method: "POST", body });
  },
  updateTodo: async (
    id: string,
    patch: Partial<{ title: string; progress: number; priority: string; dueDateKey: string | null; dueTime: string | null; status: TodoStatus }>
  ) => {
    if (isLocalPreview) {
      const items = localRead<TodoItem[]>("todos", []).map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...patch, priority: (patch.priority as TodoItem["priority"]) ?? t.priority };
        next.progress = Math.max(0, Math.min(100, next.progress));
        next.status = todoStatus(next.progress, patch.status === "cancelled" ||
          (patch.status === undefined && t.status === "cancelled"));
        return next;
      });
      localWrite("todos", items);
      return localEnvelope(items.find((t) => t.id === id) as TodoItem);
    }
    return apiRequest<TodoItem>(`/v1/todos/${id}`, { method: "PATCH", body: patch });
  },
  deleteTodo: async (id: string) => {
    if (isLocalPreview) {
      localWrite("todos", localRead<TodoItem[]>("todos", []).filter((t) => t.id !== id));
      return localEnvelope({ deletedId: id });
    }
    return apiRequest<{ deletedId: string }>(`/v1/todos/${id}`, { method: "DELETE" });
  },

  todayGlance: async () => {
    if (isLocalPreview) {
      // No backend glance in preview; dashboard falls back to energy summary.
      return localEnvelope({ dateKey: getCurrentLocalDateKey(), message: "", source: "local-preview" });
    }
    return apiRequest<{ dateKey: string; message: string; source: string }>("/v1/ai/today-glance", { query: { dateKey: getCurrentLocalDateKey() } });
  },
};

export function suggestClassificationLocal(title: string): HabitClassification {
  const t = title.toLowerCase();
  if (/(scroll|social media|smok|alcohol|junk|procrastinat|gaming|binge|doomscroll)/.test(t)) return "negative";
  if (/(check messages|check email|commute|shower|brush|make bed|tidy|laundry)/.test(t)) return "neutral";
  return "positive";
}
