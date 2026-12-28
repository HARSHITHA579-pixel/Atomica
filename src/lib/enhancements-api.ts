import { getCurrentLocalDateKey, getUserTimeZone } from "@/lib/date-utils";
import { apiRequest } from "@/services/api-client";
import type { EnergySnapshot, HabitClassification } from "@/types/atomica";

export interface HabitReward {
  id: string; habitId: string; habitTitle: string; reward: string; milestone: string;
  targetCount: number; windowDays: number; startDateKey: string;
  achievedDateKey: string | null; achieved: boolean; claimed: boolean; reminderCount: number;
}
export interface RoutineItem { id: string; title: string; timeOfDay: string | null; sortOrder: number; completed: boolean }
export interface RoutinesPayload { dateKey: string; items: RoutineItem[]; total: number; completed: number; remaining: number; completionPct: number }
export interface TodoItem { id: string; title: string; progress: number; status: "pending" | "partial" | "completed"; priority: "low" | "medium" | "high"; dueDateKey: string | null; dueTime: string | null; sortOrder: number }
export interface TodosPayload { items: TodoItem[]; productivityPct: number; total: number; completed: number; partial: number; pending: number }
export interface Preferences { createHabitTourCompleted: boolean; twoMinuteOnboardingCompleted: boolean }

const today = () => ({ dateKey: getCurrentLocalDateKey(), timezone: getUserTimeZone() });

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

  classifyHabit: (title: string) =>
    apiRequest<{ title: string; suggestedClassification: HabitClassification; note: string }>(
      "/v1/habits/classify", { query: { title } }),

  createReward: (habitId: string, rewardText: string) =>
    apiRequest<HabitReward>("/v1/rewards", { method: "POST", body: { habitId, rewardText } }),
  listRewards: () => apiRequest<{ items: HabitReward[] }>("/v1/rewards"),
  claimReward: (id: string) => apiRequest<HabitReward>(`/v1/rewards/${id}/claim`, { method: "POST" }),
  checkRewardReminders: () =>
    apiRequest<{ reminders: HabitReward[]; items: HabitReward[] }>("/v1/rewards/reminders/check", { method: "POST" }),

  getPreferences: () => apiRequest<Preferences>("/v1/preferences"),
  patchPreferences: (patch: Partial<Preferences>) =>
    apiRequest<Preferences>("/v1/preferences", { method: "PATCH", body: patch }),

  listRoutines: () => apiRequest<RoutinesPayload>("/v1/routines", { query: { dateKey: getCurrentLocalDateKey() } }),
  createRoutine: (title: string, timeOfDay?: string) =>
    apiRequest<RoutineItem>("/v1/routines", { method: "POST", body: { title, timeOfDay: timeOfDay || undefined } }),
  updateRoutine: (id: string, patch: { title?: string; timeOfDay?: string | null; sortOrder?: number }) =>
    apiRequest<RoutineItem>(`/v1/routines/${id}`, { method: "PATCH", body: patch }),
  deleteRoutine: (id: string) => apiRequest<{ deletedId: string }>(`/v1/routines/${id}`, { method: "DELETE" }),
  toggleRoutine: (id: string, completed: boolean) =>
    apiRequest<RoutinesPayload>(`/v1/routines/${id}/toggle`, { method: "POST", body: { completed, ...today() } }),

  listTodos: () => apiRequest<TodosPayload>("/v1/todos"),
  createTodo: (body: { title: string; progress?: number; priority?: string; dueDateKey?: string; dueTime?: string }) =>
    apiRequest<TodoItem>("/v1/todos", { method: "POST", body }),
  updateTodo: (id: string, patch: Partial<{ title: string; progress: number; priority: string; dueDateKey: string | null; dueTime: string | null }>) =>
    apiRequest<TodoItem>(`/v1/todos/${id}`, { method: "PATCH", body: patch }),
  deleteTodo: (id: string) => apiRequest<{ deletedId: string }>(`/v1/todos/${id}`, { method: "DELETE" }),

  todayGlance: () =>
    apiRequest<{ dateKey: string; message: string; source: string }>("/v1/ai/today-glance", { query: { dateKey: getCurrentLocalDateKey() } }),
};

export function suggestClassificationLocal(title: string): HabitClassification {
  const t = title.toLowerCase();
  if (/(scroll|social media|smok|alcohol|junk|procrastinat|gaming|binge|doomscroll)/.test(t)) return "negative";
  if (/(check messages|check email|commute|shower|brush|make bed|tidy|laundry)/.test(t)) return "neutral";
  return "positive";
}
