"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { INITIAL_ATOMICA_STATE } from "@/data/mock-data";
import { EMPTY_ATOMICA_STATE } from "@/lib/empty-state";
import {
  getCurrentLocalDateKey,
  getUserTimeZone,
  msUntilNextLocalMidnight,
} from "@/lib/date-utils";
import { AtomicaApiError, normalizeUnknownError } from "@/services/api-client";
import { enhancementsApi } from "@/lib/enhancements-api";
import { atomicaBackendClient } from "@/services/atomica-client";
import {
  applyProfilePatch,
  computeUpdatedEnergyScore,
  createHabitRecord,
  createJournalEntryRecord,
} from "@/services/adapters/mock-atomica-adapter";
import type { JournalDailySummaryResponse } from "@/types/api-contracts";
import type {
  AtomicaState,
  Habit,
  MoodTag,
  PrivacyPreferences,
  ResolvedTheme,
  ThemePreference,
  UserMemoryProfile,
  UserProfile,
} from "@/types/atomica";

export type AuthStatus = "checking" | "authenticated" | "unauthenticated" | "error";

interface AtomicaContextValue {
  state: AtomicaState;
  setStateFromAdapter: React.Dispatch<React.SetStateAction<AtomicaState>>;
  hydrated: boolean;
  authStatus: AuthStatus;
  dataMode: "mock" | "api";
  isSyncing: boolean;
  apiError: string | null;
  apiErrorRetryable: boolean;
  clearApiError: () => void;
  retryLastFailed: () => void;
  retrySessionCheck: () => void;
  handleUnauthorizedError: (err: unknown) => boolean;
  completeAuthBootstrap: () => Promise<void>;
  /** Refetch workspace state immediately (e.g. after Aura actions). */
  refreshAppState: (refresh?: string[]) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  toggleHabit: (habitId: string) => void;
  addHabit: (
    habit: Pick<
      Habit,
      | "title"
      | "cue"
      | "identityTag"
      | "kind"
      | "classification"
      | "category"
      | "timeOfDay"
      | "frequency"
      | "targetLabel"
      | "targetMinutes"
    > & { rewardText?: string }
  ) => Promise<Habit | null>;
  saveEnergyInputs: () => Promise<boolean>;
  updateHabitSettings: (
    habitId: string,
    patch: Partial<
      Pick<Habit, "frequency" | "targetLabel" | "targetMinutes" | "cue">
    >
  ) => void;
  addJournalEntry: (
    content: string,
    mood?: MoodTag,
    voiceCaptured?: boolean,
    tags?: string[]
  ) => void;
  respondToImprovement: (id: string, status: "accepted" | "dismissed") => void;
  generateRecommendations: () => Promise<void>;
  deleteJournalEntry: (entryId: string) => Promise<void>;
  dailySummary: JournalDailySummaryResponse | null;
  refreshDailySummary: (dateKey?: string) => Promise<JournalDailySummaryResponse | null>;
  sendCompanionMessage: (text: string) => void;
  clearCompanionThread: () => void;
  isCompanionTyping: boolean;
  companionTimedOut: boolean;
  retryLastCompanionMessage: () => void;
  updateContributorScore: (
    id: "sleep" | "work" | "exercise" | "rest",
    score: number
  ) => void;
  updateUser: (patch: Partial<UserProfile>) => void;
  updateMemory: (patch: Partial<UserMemoryProfile>) => void;
  updatePrivacy: (patch: Partial<PrivacyPreferences>) => void;
  markNotificationsRead: () => void;
  resetDemoData: () => void;
  draftCompanionPrompt: string | null;
  setDraftCompanionPrompt: (prompt: string | null) => void;
}

const AtomicaContext = createContext<AtomicaContextValue | null>(null);

const PUBLIC_AUTH_ROUTES = new Set(["/signin", "/signup", "/verify-email", "/forgot-password", "/reset-password"]);

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "dark";
}

function applyThemeToDocument(resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", resolved);
  }
}

export function AtomicaProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isApiMode = atomicaBackendClient.mode === "api";

  const [state, setState] = useState<AtomicaState>(() =>
    isApiMode ? EMPTY_ATOMICA_STATE : INITIAL_ATOMICA_STATE
  );
  const [authStatus, setAuthStatus] = useState<AuthStatus>(() =>
    isApiMode ? "checking" : "authenticated"
  );
  const [hydrated, setHydrated] = useState(false);
  const [syncCount, setSyncCount] = useState(0);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiErrorRetryable, setApiErrorRetryable] = useState(false);
  const [themePreference, setThemePreferenceState] =
    useState<ThemePreference>("light");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");
  const [draftCompanionPrompt, setDraftCompanionPrompt] = useState<string | null>(
    null
  );
  const [isCompanionTyping, setIsCompanionTyping] = useState(false);
  const [companionTimedOut, setCompanionTimedOut] = useState(false);
  const [dailySummary, setDailySummary] =
    useState<JournalDailySummaryResponse | null>(null);

  const stateRef = useRef<AtomicaState>(
    isApiMode ? EMPTY_ATOMICA_STATE : INITIAL_ATOMICA_STATE
  );
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRetryRef = useRef<(() => Promise<void>) | null>(null);
  const lastCompanionTextRef = useRef<string | null>(null);
  const pendingHabitCreatesRef = useRef<Set<string>>(new Set());
  const bootstrapDateKeyRef = useRef<string>("");

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  const clearAuthAndRedirect = useCallback(() => {
    setState(EMPTY_ATOMICA_STATE);
    stateRef.current = EMPTY_ATOMICA_STATE;
    setAuthStatus("unauthenticated");
    setApiError(null);
    setApiErrorRetryable(false);
    lastRetryRef.current = null;
    if (!PUBLIC_AUTH_ROUTES.has(pathname)) {
      router.replace("/signin");
    }
  }, [pathname, router]);

  const handleUnauthorizedError = useCallback(
    (err: unknown): boolean => {
      if (!isApiMode) return false;
      const normalized = normalizeUnknownError(err);
      if (normalized.code === "UNAUTHORIZED" || normalized.status === 401) {
        clearAuthAndRedirect();
        return true;
      }
      return false;
    },
    [clearAuthAndRedirect, isApiMode]
  );

  const runBootstrap = useCallback(async () => {
    bootstrapDateKeyRef.current = getCurrentLocalDateKey();
    const res = await atomicaBackendClient.workspace.bootstrap({
      timezone: getUserTimeZone(),
      dateKey: bootstrapDateKeyRef.current,
    });
    if (res.ok && res.data) {
      setState(res.data);
      stateRef.current = res.data;
      setAuthStatus("authenticated");
    }
  }, []);

  const completeAuthBootstrap = useCallback(async () => {
    setSyncCount((c) => c + 1);
    setApiError(null);
    setApiErrorRetryable(false);
    try {
      await runBootstrap();
      setHydrated(true);
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        const normalized = normalizeUnknownError(err);
        setApiError(normalized.message);
        setApiErrorRetryable(normalized.retryable);
      }
      throw err;
    } finally {
      setSyncCount((c) => Math.max(0, c - 1));
    }
  }, [handleUnauthorizedError, runBootstrap]);

  const refreshAppState = useCallback(
    async (_refresh?: string[]) => {
      // Full bootstrap refetch: habits, energy, journal, insights and
      // notifications all reflect Aura's actions immediately. Pages with
      // their own data (productivity, notification center) also listen
      // for the "atomica:refresh" event dispatched by the caller.
      void _refresh;
      try {
        await runBootstrap();
      } catch (err) {
        if (!handleUnauthorizedError(err)) {
          const normalized = normalizeUnknownError(err);
          setApiError(normalized.message);
          setApiErrorRetryable(normalized.retryable);
        }
      }
    },
    [handleUnauthorizedError, runBootstrap]
  );

  // Date rollover: a tab left open past midnight must not keep acting on
  // yesterday's "today" state (stale dateKey source). Re-bootstrap when
  // the local date changes, on a midnight timer and on refocus.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      if (getCurrentLocalDateKey() !== bootstrapDateKeyRef.current) {
        void refreshAppState();
      }
      timer = setTimeout(check, msUntilNextLocalMidnight() + 500);
    };
    timer = setTimeout(check, msUntilNextLocalMidnight() + 500);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refreshAppState]);

  const runSessionCheckAndBootstrap = useCallback(
    async (isMounted: () => boolean = () => true) => {
      if (!isApiMode) {
        try {
          const res = await atomicaBackendClient.workspace.bootstrap({
            timezone: getUserTimeZone(),
            dateKey: getCurrentLocalDateKey(),
          });
          if (isMounted() && res.ok && res.data) {
            setState(res.data);
            stateRef.current = res.data;
            setAuthStatus("authenticated");
          }
        } catch (err) {
          if (isMounted()) {
            const normalized = normalizeUnknownError(err);
            setApiError(normalized.message);
            setApiErrorRetryable(normalized.retryable);
          }
        } finally {
          if (isMounted()) setHydrated(true);
        }
        return;
      }

      setAuthStatus("checking");
      setApiError(null);
      setApiErrorRetryable(false);
      try {
        const sessionRes = await atomicaBackendClient.auth.getSession();
        if (!isMounted()) return;

        if (!sessionRes.data || !sessionRes.data.authenticated) {
          setState(EMPTY_ATOMICA_STATE);
          stateRef.current = EMPTY_ATOMICA_STATE;
          setAuthStatus("unauthenticated");
          if (!PUBLIC_AUTH_ROUTES.has(pathname)) {
            router.replace("/signin");
          }
          return;
        }

        await runBootstrap();
      } catch (err) {
        if (!isMounted()) return;
        if (!handleUnauthorizedError(err)) {
          const normalized = normalizeUnknownError(err);
          setAuthStatus("error");
          setApiError(normalized.message);
          setApiErrorRetryable(normalized.retryable);
        }
      } finally {
        if (isMounted()) setHydrated(true);
      }
    },
    [handleUnauthorizedError, isApiMode, pathname, router, runBootstrap]
  );

  const retrySessionCheck = useCallback(() => {
    void runSessionCheckAndBootstrap();
  }, [runSessionCheckAndBootstrap]);

  // Initial mount: check theme preference and auth session + bootstrap
  useEffect(() => {
    let active = true;
    const loadedTheme = atomicaBackendClient.profile.getThemePreference();
    const resolved = resolveTheme(loadedTheme);
    applyThemeToDocument(resolved);
    const frame = requestAnimationFrame(() => {
      setThemePreferenceState(loadedTheme);
      setResolvedTheme(resolved);
      void runSessionCheckAndBootstrap(() => active);
    });

    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Protect client-side route transitions in API mode
  useEffect(() => {
    if (!isApiMode || !hydrated) return;
    if (authStatus === "unauthenticated" && !PUBLIC_AUTH_ROUTES.has(pathname)) {
      router.replace("/signin");
    }
  }, [authStatus, hydrated, isApiMode, pathname, router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      if (themePreference === "system") {
        const nextResolved = media.matches ? "dark" : "light";
        setResolvedTheme(nextResolved);
        applyThemeToDocument(nextResolved);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "atomica-theme") {
        const nextPref = atomicaBackendClient.profile.getThemePreference();
        const nextResolved = resolveTheme(nextPref);
        setThemePreferenceState(nextPref);
        setResolvedTheme(nextResolved);
        applyThemeToDocument(nextResolved);
      }
    };

    media.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      media.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [themePreference]);

  const clearApiError = useCallback(() => {
    setApiError(null);
    setApiErrorRetryable(false);
    lastRetryRef.current = null;
  }, []);

  const retryLastFailed = useCallback(() => {
    const fn = lastRetryRef.current;
    if (fn) {
      void fn();
    }
  }, []);

  /**
   * Executes a backend mutation with centralized loading tracking, 401 guard,
   * retry registration for retryable failures, and optimistic rollback.
   */
  const runSyncedMutation = useCallback(
    async <T,>(
      task: () => Promise<T>,
      rollbackSnapshot?: AtomicaState
    ): Promise<T | null> => {
      const execute = async (): Promise<T | null> => {
        setSyncCount((c) => c + 1);
        setApiError(null);
        setApiErrorRetryable(false);
        try {
          const result = await task();
          lastRetryRef.current = null;
          return result;
        } catch (err) {
          if (handleUnauthorizedError(err)) {
            if (rollbackSnapshot) {
              // State already cleared by handleUnauthorizedError
            }
            return null;
          }
          const normalized = normalizeUnknownError(err);
          setApiError(normalized.message);
          setApiErrorRetryable(normalized.retryable);
          lastRetryRef.current = normalized.retryable
            ? async () => {
                await execute();
              }
            : null;
          if (rollbackSnapshot) {
            setState(rollbackSnapshot);
            stateRef.current = rollbackSnapshot;
          }
          return null;
        } finally {
          setSyncCount((c) => Math.max(0, c - 1));
        }
      };

      return execute();
    },
    [handleUnauthorizedError]
  );

  const signOut = useCallback(async () => {
    setSyncCount((c) => c + 1);
    try {
      await atomicaBackendClient.auth.signOut();
    } catch {
      // Clear local session state even if network call fails
    } finally {
      setSyncCount((c) => Math.max(0, c - 1));
      clearAuthAndRedirect();
    }
  }, [clearAuthAndRedirect]);

  const deleteAccount = useCallback(async () => {
    setSyncCount((c) => c + 1);
    setApiError(null);
    try {
      await atomicaBackendClient.auth.deleteAccount();
      setState(EMPTY_ATOMICA_STATE);
      stateRef.current = EMPTY_ATOMICA_STATE;
      setAuthStatus("unauthenticated");
      router.replace("/signin");
    } catch (err) {
      if (!handleUnauthorizedError(err)) {
        const normalized = normalizeUnknownError(err);
        setApiError(normalized.message);
        setApiErrorRetryable(normalized.retryable);
      }
      throw err;
    } finally {
      setSyncCount((c) => Math.max(0, c - 1));
    }
  }, [handleUnauthorizedError, router]);

  const setThemePreference = useCallback(
    (next: ThemePreference) => {
      const resolved = resolveTheme(next);
      setThemePreferenceState(next);
      setResolvedTheme(resolved);
      applyThemeToDocument(resolved);
      void atomicaBackendClient.profile
        .saveThemePreference({ theme: next })
        .catch((err) => {
          if (!handleUnauthorizedError(err)) {
            const normalized = normalizeUnknownError(err);
            setApiError(normalized.message);
            setApiErrorRetryable(normalized.retryable);
          }
        });
    },
    [handleUnauthorizedError]
  );

  const toggleTheme = useCallback(() => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setThemePreference(next);
  }, [resolvedTheme, setThemePreference]);

  const toggleHabit = useCallback(
    (habitId: string) => {
      const snapshot = stateRef.current;
      const target = snapshot.habits.find((h) => h.id === habitId);
      if (!target) return;

      const nextCompleted = !target.completed;
      const nextMinutes = nextCompleted ? target.targetMinutes : 0;

      setState((prev) => {
        const habits = prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const nextHistory = [...h.weeklyHistory];
          if (nextHistory.length > 0) {
            nextHistory[nextHistory.length - 1] = nextCompleted;
          }
          const nextStreak = nextCompleted
            ? h.streak + 1
            : Math.max(0, h.streak - 1);
          return {
            ...h,
            completed: nextCompleted,
            completedMinutes: nextMinutes,
            streak: nextStreak,
            bestStreak: Math.max(h.bestStreak, nextStreak),
            weeklyHistory: nextHistory,
          };
        });
        const newScore = computeUpdatedEnergyScore(
          habits,
          isApiMode ? prev.energy.score : INITIAL_ATOMICA_STATE.energy.score
        );
        const completedCount = habits.filter((h) => h.completed).length;
        const pct = Math.round(
          (completedCount / Math.max(1, habits.length)) * 100
        );
        const weeklyOverview = prev.weeklyOverview.map((d, idx) =>
          idx === prev.weeklyOverview.length - 1
            ? {
                ...d,
                energy: newScore,
                habitsPct: pct,
                completedHabits: completedCount,
                totalHabits: habits.length,
              }
            : d
        );
        const toggledHabit = habits.find((h) => h.id === habitId);
        const habitHistory =
          toggledHabit && toggledHabit.completed
            ? [
                {
                  id: `hh_${Date.now()}`,
                  habitTitle: toggledHabit.title,
                  kind: toggledHabit.kind,
                  dateLabel: "Just now",
                  status:
                    toggledHabit.kind === "reduce"
                      ? ("Avoided" as const)
                      : ("Completed" as const),
                  note: toggledHabit.cue,
                },
                ...prev.habitHistory.slice(0, 11),
              ]
            : prev.habitHistory;
        return {
          ...prev,
          habits,
          habitHistory,
          energy: {
            ...prev.energy,
            score: newScore,
            status:
              newScore >= 85
                ? "Vibrant Flow"
                : newScore >= 75
                  ? "Steady Flow"
                  : "Gentle Recovery",
          },
          weeklyOverview,
        };
      });

      if (pendingHabitCreatesRef.current.has(habitId)) {
        // Newly added habit: optimistic tick stays; addHabit persists it with the real backend id.
        return;
      }
      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.habits.toggleCompletion(
          habitId,
          {
            completed: nextCompleted,
            completedMinutes: nextMinutes,
            dateKey: getCurrentLocalDateKey(),
            timezone: getUserTimeZone(),
          }
        );
        if (atomicaBackendClient.mode === "api" && res.data) {
          const payload = res.data;
          // Refresh full energy contributors, hourly curve and phases from GET /v1/energy
          const energyRes = await atomicaBackendClient.energy.getSnapshot({
            dateKey: getCurrentLocalDateKey(),
            timezone: getUserTimeZone(),
          });
          setState((prev) => ({
            ...prev,
            habits: prev.habits.map((h) =>
              h.id === habitId ? payload.habit : h
            ),
            habitHistory: payload.historyLog
              ? [payload.historyLog, ...prev.habitHistory.slice(0, 11)]
              : prev.habitHistory,
            energy: energyRes.data
              ? energyRes.data
              : {
                  ...prev.energy,
                  score: payload.updatedEnergy.score,
                  status: payload.updatedEnergy.status,
                },
            weeklyOverview: prev.weeklyOverview.map((d, idx) =>
              idx === prev.weeklyOverview.length - 1
                ? payload.updatedWeeklyPoint
                : d
            ),
          }));
        }
      }, snapshot);
    },
    [isApiMode, runSyncedMutation]
  );

  const addHabit = useCallback(
    async (
      habitInput: Pick<
        Habit,
        | "title"
        | "cue"
        | "identityTag"
        | "kind"
        | "classification"
        | "category"
        | "timeOfDay"
        | "frequency"
        | "targetLabel"
        | "targetMinutes"
      > & { rewardText?: string }
    ): Promise<Habit | null> => {
      const snapshot = stateRef.current;
      const optimistic = createHabitRecord(habitInput);
      pendingHabitCreatesRef.current.add(optimistic.id);
      setState((prev) => ({
        ...prev,
        habits: [optimistic, ...prev.habits],
      }));
      try {
        const saved = await runSyncedMutation(async () => {
          const res = await atomicaBackendClient.habits.createHabit(habitInput);
          if (!res.data) return null;
          const savedHabit = res.data;
          // Preserve an immediate tick made while creation was in flight, then persist it.
          const current = stateRef.current.habits.find((h) => h.id === optimistic.id);
          const wantsCompleted = current?.completed ?? false;
          setState((prev) => ({
            ...prev,
            habits: prev.habits.map((h) =>
              h.id === optimistic.id
                ? { ...savedHabit, completed: h.completed, completedMinutes: h.completedMinutes, weeklyHistory: h.weeklyHistory, streak: h.streak }
                : h
            ),
          }));
          if (wantsCompleted && !savedHabit.completed && atomicaBackendClient.mode === "api") {
            const toggled = await atomicaBackendClient.habits.toggleCompletion(savedHabit.id, {
              completed: true,
              completedMinutes: current?.completedMinutes || savedHabit.targetMinutes,
              dateKey: getCurrentLocalDateKey(),
              timezone: getUserTimeZone(),
            });
            if (toggled.data) {
              const confirmed = toggled.data.habit;
              setState((prev) => ({
                ...prev,
                habits: prev.habits.map((h) => (h.id === savedHabit.id ? confirmed : h)),
              }));
              return confirmed;
            }
          }
          return savedHabit;
        }, snapshot);
        return saved;
      } finally {
        pendingHabitCreatesRef.current.delete(optimistic.id);
      }
    },
    [runSyncedMutation]
  );

  const updateHabitSettings = useCallback(
    (
      habitId: string,
      patch: Partial<
        Pick<Habit, "frequency" | "targetLabel" | "targetMinutes" | "cue">
      >
    ) => {
      const snapshot = stateRef.current;
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId ? { ...h, ...patch } : h
        ),
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.habits.updateSettings(
          habitId,
          patch
        );
        if (atomicaBackendClient.mode === "api" && res.data) {
          const updated = res.data;
          setState((prev) => ({
            ...prev,
            habits: prev.habits.map((h) => (h.id === habitId ? updated : h)),
          }));
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const addJournalEntry = useCallback(
    (
      content: string,
      mood: MoodTag = "Calm",
      voiceCaptured = false,
      tags: string[] = []
    ) => {
      if (!content.trim()) return;
      const snapshot = stateRef.current;
      const dateKey = getCurrentLocalDateKey();
      const timezone = getUserTimeZone();
      const request = {
        content: content.trim(),
        mood,
        tags,
        voiceCaptured,
        dateKey,
        timezone,
      };
      const optimistic = createJournalEntryRecord(request, snapshot.energy.score);

      setState((prev) => ({
        ...prev,
        journalEntries: [optimistic, ...prev.journalEntries],
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.journal.createEntry(request);
        if (res.data) {
          const created = res.data.entry;
          setState((prev) => ({
            ...prev,
            journalEntries: prev.journalEntries.map((entry) =>
              entry.id === optimistic.id ? created : entry
            ),
          }));
        }
        // Refresh AI daily summary after creating an entry
        const sumRes = await atomicaBackendClient.ai.generateDailySummary({
          dateKey,
          timezone,
        });
        if (sumRes.data) {
          setDailySummary(sumRes.data);
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const refreshDailySummary = useCallback(
    async (dateKey?: string): Promise<JournalDailySummaryResponse | null> => {
      const timezone = getUserTimeZone();
      // Historical dateKeys are accepted by the backend (fixed); the
      // body timezone is honored server-side.
      const res = await runSyncedMutation(() =>
        atomicaBackendClient.ai.generateDailySummary({
          dateKey,
          timezone,
        })
      );
      if (res?.data) {
        setDailySummary(res.data);
        return res.data;
      }
      return null;
    },
    [runSyncedMutation]
  );

  const deleteJournalEntry = useCallback(
    async (entryId: string) => {
      const snapshot = stateRef.current;
      setState((prev) => ({
        ...prev,
        journalEntries: prev.journalEntries.filter((e) => e.id !== entryId),
      }));

      await runSyncedMutation(async () => {
        await atomicaBackendClient.journal.deleteEntry(entryId);
        const sumRes = await atomicaBackendClient.ai.generateDailySummary({
          dateKey: getCurrentLocalDateKey(),
          timezone: getUserTimeZone(),
        });
        if (sumRes.data) {
          setDailySummary(sumRes.data);
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const generateRecommendations = useCallback(async () => {
    const snapshot = stateRef.current;
    await runSyncedMutation(async () => {
      const res = await atomicaBackendClient.ai.generateRecommendations(
        getUserTimeZone()
      );
      if (res.data) {
        const payload = res.data;
        setState((prev) => ({
          ...prev,
          insight: payload.insight,
          improvements: payload.improvements,
        }));
      }
    }, snapshot);
  }, [runSyncedMutation]);

  const respondToImprovement = useCallback(
    (id: string, status: "accepted" | "dismissed") => {
      const snapshot = stateRef.current;
      setState((prev) => ({
        ...prev,
        improvements: prev.improvements.map((item) =>
          item.id === id ? { ...item, status } : item
        ),
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.ai.respondToImprovement({
          improvementId: id,
          status,
        });
        if (atomicaBackendClient.mode === "api" && res.data) {
          const nextImprovements = res.data;
          setState((prev) => ({
            ...prev,
            improvements: nextImprovements,
          }));
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const sendCompanionMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

      const snapshot = stateRef.current;
      lastCompanionTextRef.current = trimmed;
      setCompanionTimedOut(false);

      const optimisticUserMsg = {
        id: `msg_${Date.now()}_u`,
        sender: "user" as const,
        text: trimmed,
        timestamp: "Just now",
      };

      setState((prev) => ({
        ...prev,
        chatMessages: [...prev.chatMessages, optimisticUserMsg],
      }));
      setIsCompanionTyping(true);

      const dispatchMessage = async () => {
        try {
          const res = await atomicaBackendClient.ai.sendMessage({
            text: trimmed,
            timezone: getUserTimeZone(),
            dateKey: getCurrentLocalDateKey(),
          });
          if (res.data) {
            const payload = res.data;
            setState((prev) => ({
              ...prev,
              chatMessages: [
                ...prev.chatMessages.map((m) =>
                  m.id === optimisticUserMsg.id ? payload.userMessage : m
                ),
                payload.companionMessage,
              ],
              memory: payload.memoryPatch
                ? { ...prev.memory, ...payload.memoryPatch }
                : prev.memory,
            }));
          }
        } catch (err) {
          if (!handleUnauthorizedError(err)) {
            const normalized = normalizeUnknownError(err);
            setState(snapshot);
            if (normalized instanceof AtomicaApiError && normalized.code === "TIMEOUT") {
              setCompanionTimedOut(true);
            } else {
              setApiError(normalized.message);
              setApiErrorRetryable(normalized.retryable);
            }
          }
        } finally {
          setIsCompanionTyping(false);
        }
      };

      if (atomicaBackendClient.mode === "mock") {
        typingTimerRef.current = setTimeout(() => {
          void dispatchMessage();
        }, 450);
      } else {
        void dispatchMessage();
      }
    },
    [handleUnauthorizedError]
  );

  const retryLastCompanionMessage = useCallback(() => {
    const text = lastCompanionTextRef.current;
    if (text) {
      sendCompanionMessage(text);
    }
  }, [sendCompanionMessage]);

  const clearCompanionThread = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    setIsCompanionTyping(false);
    setCompanionTimedOut(false);
    const snapshot = stateRef.current;

    void runSyncedMutation(async () => {
      const res = await atomicaBackendClient.ai.clearMessages();
      if (res.data) {
        const messages = res.data.messages;
        setState((prev) => ({
          ...prev,
          chatMessages: messages,
        }));
      }
    }, snapshot);
  }, [runSyncedMutation]);

  const updateContributorScore = useCallback(
    (id: "sleep" | "work" | "exercise" | "rest", score: number) => {
      // Preview only. Nothing is saved until saveEnergyInputs() is called.
      setState((prev) => {
        const contributors = prev.energy.contributors.map((c) => {
          if (c.id !== id) return c;
          const deltaNum = Math.round((score - 70) * 0.45);
          return { ...c, score, impactDelta: `${deltaNum >= 0 ? "+" : ""}${deltaNum}%`,
            polarity: deltaNum > 3 ? ("positive" as const) : deltaNum < -2 ? ("drain" as const) : ("neutral" as const) };
        });
        const byId = Object.fromEntries(contributors.map((c) => [c.id, c.score]));
        const weighted = Math.round(0.3 * (byId.sleep ?? 0) + 0.2 * (byId.work ?? 0) + 0.25 * (byId.exercise ?? 0) + 0.25 * (byId.rest ?? 0));
        return { ...prev, energy: { ...prev.energy, score: Math.max(35, Math.min(99, weighted)),
          status: weighted >= 85 ? "Peak Flow" : weighted >= 72 ? "Steady Flow" : weighted >= 58 ? "Steady Recovery" : "Gentle Recovery",
          contributors } };
      });
    },
    []
  );

  const saveEnergyInputs = useCallback(async (): Promise<boolean> => {
    const contributors = stateRef.current.energy.contributors;
    const byId = Object.fromEntries(contributors.map((c) => [c.id, c.score]));
    const inputs = { sleep: byId.sleep ?? 0, work: byId.work ?? 0, exercise: byId.exercise ?? 0, rest: byId.rest ?? 0 };
    if (atomicaBackendClient.mode !== "api") {
      setState((prev) => ({ ...prev, energy: { ...prev.energy, savedInputs: inputs, hasSavedInputs: true } }));
      return true;
    }
    const snapshot = stateRef.current;
    const result = await runSyncedMutation(async () => {
      const res = await enhancementsApi.saveEnergyInputs(inputs);
      if (res.data) {
        setState((prev) => ({ ...prev, energy: res.data!.snapshot }));
      }
      return res.data;
    }, snapshot);
    return Boolean(result);
  }, [runSyncedMutation]);

  const updateUser = useCallback(
    (patch: Partial<UserProfile>) => {
      const snapshot = stateRef.current;
      setState((prev) => ({
        ...prev,
        user: applyProfilePatch(prev.user, patch),
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.profile.updateProfile(patch);
        if (atomicaBackendClient.mode === "api" && res.data) {
          const updatedUser = res.data;
          setState((prev) => ({ ...prev, user: updatedUser }));
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const updateMemory = useCallback(
    (patch: Partial<UserMemoryProfile>) => {
      const snapshot = stateRef.current;
      setState((prev) => ({
        ...prev,
        memory: { ...prev.memory, ...patch },
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.ai.updateMemory(patch);
        if (atomicaBackendClient.mode === "api" && res.data) {
          const updatedMemory = res.data;
          setState((prev) => ({ ...prev, memory: updatedMemory }));
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const updatePrivacy = useCallback(
    (patch: Partial<PrivacyPreferences>) => {
      const snapshot = stateRef.current;
      setState((prev) => ({
        ...prev,
        privacy: { ...prev.privacy, ...patch },
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.profile.updatePrivacy(patch);
        if (atomicaBackendClient.mode === "api" && res.data) {
          const updatedPrivacy = res.data;
          setState((prev) => ({ ...prev, privacy: updatedPrivacy }));
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

  const markNotificationsRead = useCallback(() => {
    const snapshot = stateRef.current;
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, unread: false })),
    }));

    void runSyncedMutation(async () => {
      await atomicaBackendClient.notifications.markAllRead();
    }, snapshot);
  }, [runSyncedMutation]);

  const resetDemoData = useCallback(() => {
    const snapshot = stateRef.current;
    void runSyncedMutation(async () => {
      const res = await atomicaBackendClient.workspace.reset();
      if (res.data) {
        setState(res.data);
        stateRef.current = res.data;
      }
    }, snapshot);
  }, [runSyncedMutation]);

  const value = useMemo<AtomicaContextValue>(
    () => ({
      state,
      setStateFromAdapter: setState,
      hydrated,
      authStatus,
      dataMode: atomicaBackendClient.mode,
      isSyncing: syncCount > 0,
      apiError,
      apiErrorRetryable,
      clearApiError,
      retryLastFailed,
      retrySessionCheck,
      handleUnauthorizedError,
      completeAuthBootstrap,
      refreshAppState,
      signOut,
      deleteAccount,
      themePreference,
      resolvedTheme,
      setThemePreference,
      toggleTheme,
      toggleHabit,
      addHabit,
      updateHabitSettings,
      addJournalEntry,
      deleteJournalEntry,
      dailySummary,
      refreshDailySummary,
      respondToImprovement,
      generateRecommendations,
      sendCompanionMessage,
      clearCompanionThread,
      isCompanionTyping,
      companionTimedOut,
      retryLastCompanionMessage,
      updateContributorScore,
      saveEnergyInputs,
      updateUser,
      updateMemory,
      updatePrivacy,
      markNotificationsRead,
      resetDemoData,
      draftCompanionPrompt,
      setDraftCompanionPrompt,
    }),
    [
      state,
      hydrated,
      authStatus,
      syncCount,
      apiError,
      apiErrorRetryable,
      clearApiError,
      retryLastFailed,
      retrySessionCheck,
      handleUnauthorizedError,
      completeAuthBootstrap,
      refreshAppState,
      signOut,
      deleteAccount,
      themePreference,
      resolvedTheme,
      setThemePreference,
      toggleTheme,
      toggleHabit,
      addHabit,
      updateHabitSettings,
      addJournalEntry,
      deleteJournalEntry,
      dailySummary,
      refreshDailySummary,
      respondToImprovement,
      generateRecommendations,
      sendCompanionMessage,
      clearCompanionThread,
      isCompanionTyping,
      companionTimedOut,
      retryLastCompanionMessage,
      updateContributorScore,
      saveEnergyInputs,
      updateUser,
      updateMemory,
      updatePrivacy,
      markNotificationsRead,
      resetDemoData,
      draftCompanionPrompt,
    ]
  );

  return (
    <AtomicaContext.Provider value={value}>{children}</AtomicaContext.Provider>
  );
}

export function useAtomica() {
  const ctx = useContext(AtomicaContext);
  if (!ctx) {
    throw new Error("useAtomica must be used within an AtomicaProvider");
  }
  return ctx;
}
