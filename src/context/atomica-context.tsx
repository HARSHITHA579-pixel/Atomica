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
import { INITIAL_ATOMICA_STATE } from "@/data/mock-data";
import { getLocalDateKey, getUserTimeZone } from "@/lib/date-utils";
import { normalizeUnknownError } from "@/services/api-client";
import { atomicaBackendClient } from "@/services/atomica-client";
import {
  applyProfilePatch,
  computeUpdatedEnergyScore,
  createHabitRecord,
  createJournalEntryRecord,
} from "@/services/adapters/mock-atomica-adapter";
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

interface AtomicaContextValue {
  state: AtomicaState;
  hydrated: boolean;
  dataMode: "mock" | "api";
  isSyncing: boolean;
  apiError: string | null;
  clearApiError: () => void;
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
      | "category"
      | "timeOfDay"
      | "frequency"
      | "targetLabel"
      | "targetMinutes"
    >
  ) => void;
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
  sendCompanionMessage: (text: string) => void;
  clearCompanionThread: () => void;
  isCompanionTyping: boolean;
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
  const [state, setState] = useState<AtomicaState>(INITIAL_ATOMICA_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [syncCount, setSyncCount] = useState(0);
  const [apiError, setApiError] = useState<string | null>(null);
  const [themePreference, setThemePreferenceState] =
    useState<ThemePreference>("light");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");
  const [draftCompanionPrompt, setDraftCompanionPrompt] = useState<string | null>(
    null
  );
  const [isCompanionTyping, setIsCompanionTyping] = useState(false);
  const stateRef = useRef<AtomicaState>(INITIAL_ATOMICA_STATE);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  // Hydrate workspace state and theme preference via unified backend client
  useEffect(() => {
    let active = true;
    const loadedTheme = atomicaBackendClient.profile.getThemePreference();
    const resolved = resolveTheme(loadedTheme);
    setThemePreferenceState(loadedTheme);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);

    const hydrateWorkspace = async () => {
      try {
        const res = await atomicaBackendClient.workspace.bootstrap({
          timezone: getUserTimeZone(),
          dateKey: getLocalDateKey(),
        });
        if (active && res.ok && res.data) {
          setState(res.data);
          stateRef.current = res.data;
        }
      } catch (err) {
        if (active) {
          setApiError(normalizeUnknownError(err).message);
        }
      } finally {
        if (active) {
          setHydrated(true);
        }
      }
    };

    void hydrateWorkspace();

    return () => {
      active = false;
    };
  }, []);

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

  const clearApiError = useCallback(() => setApiError(null), []);

  /**
   * Executes a backend mutation with centralized loading tracking, error normalization,
   * and optional rollback when operating against a live API.
   */
  const runSyncedMutation = useCallback(
    async <T,>(
      task: () => Promise<T>,
      rollbackSnapshot?: AtomicaState
    ): Promise<T | null> => {
      setSyncCount((c) => c + 1);
      setApiError(null);
      try {
        return await task();
      } catch (err) {
        const normalized = normalizeUnknownError(err);
        setApiError(normalized.message);
        if (rollbackSnapshot) {
          setState(rollbackSnapshot);
          stateRef.current = rollbackSnapshot;
        }
        return null;
      } finally {
        setSyncCount((c) => Math.max(0, c - 1));
      }
    },
    []
  );

  const setThemePreference = useCallback((next: ThemePreference) => {
    const resolved = resolveTheme(next);
    setThemePreferenceState(next);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);
    void atomicaBackendClient.profile
      .saveThemePreference({ theme: next })
      .catch((err) => setApiError(normalizeUnknownError(err).message));
  }, []);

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

      // Optimistic local state update
      setState((prev) => {
        const habits = prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const nextHistory = [...h.weeklyHistory];
          nextHistory[nextHistory.length - 1] = nextCompleted;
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
          INITIAL_ATOMICA_STATE.energy.score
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

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.habits.toggleCompletion(
          habitId,
          {
            completed: nextCompleted,
            completedMinutes: nextMinutes,
            dateKey: getLocalDateKey(),
            timezone: getUserTimeZone(),
          }
        );
        if (atomicaBackendClient.mode === "api" && res.data) {
          const payload = res.data;
          setState((prev) => ({
            ...prev,
            habits: prev.habits.map((h) =>
              h.id === habitId ? payload.habit : h
            ),
            habitHistory: payload.historyLog
              ? [payload.historyLog, ...prev.habitHistory.slice(0, 11)]
              : prev.habitHistory,
            energy: {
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
    [runSyncedMutation]
  );

  const addHabit = useCallback(
    (
      habitInput: Pick<
        Habit,
        | "title"
        | "cue"
        | "identityTag"
        | "kind"
        | "category"
        | "timeOfDay"
        | "frequency"
        | "targetLabel"
        | "targetMinutes"
      >
    ) => {
      const snapshot = stateRef.current;
      const optimistic = createHabitRecord(habitInput);
      setState((prev) => ({
        ...prev,
        habits: [optimistic, ...prev.habits],
      }));

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.habits.createHabit(habitInput);
        if (res.data) {
          const savedHabit = res.data;
          setState((prev) => ({
            ...prev,
            habits: prev.habits.map((h) =>
              h.id === optimistic.id ? savedHabit : h
            ),
          }));
        }
      }, snapshot);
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
      const request = {
        content: content.trim(),
        mood,
        tags,
        voiceCaptured,
        dateKey: getLocalDateKey(),
        timezone: getUserTimeZone(),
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
      }, snapshot);
    },
    [runSyncedMutation]
  );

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
            dateKey: getLocalDateKey(),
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
          setApiError(normalizeUnknownError(err).message);
          setState(snapshot);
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
    []
  );

  const clearCompanionThread = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    setIsCompanionTyping(false);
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
      const snapshot = stateRef.current;
      setState((prev) => {
        const contributors = prev.energy.contributors.map((c) => {
          if (c.id !== id) return c;
          const deltaNum = Math.round((score - 70) * 0.45);
          return {
            ...c,
            score,
            impactDelta: `${deltaNum >= 0 ? "+" : ""}${deltaNum}%`,
            polarity:
              deltaNum > 3
                ? ("positive" as const)
                : deltaNum < -2
                  ? ("drain" as const)
                  : ("neutral" as const),
          };
        });
        const avg = Math.round(
          contributors.reduce((acc, c) => acc + c.score, 0) / contributors.length
        );
        return {
          ...prev,
          energy: {
            ...prev.energy,
            score: avg,
            status:
              avg >= 85
                ? "Vibrant Flow"
                : avg >= 75
                  ? "Steady Flow"
                  : "Gentle Recovery",
            contributors,
          },
        };
      });

      void runSyncedMutation(async () => {
        const res = await atomicaBackendClient.energy.updateContributor({
          contributorId: id,
          score,
          dateKey: getLocalDateKey(),
          timezone: getUserTimeZone(),
        });
        if (atomicaBackendClient.mode === "api" && res.data) {
          const payload = res.data;
          setState((prev) => ({
            ...prev,
            energy: {
              ...prev.energy,
              score: payload.score,
              status: payload.status,
              contributors: payload.contributors,
            },
          }));
        }
      }, snapshot);
    },
    [runSyncedMutation]
  );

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
      hydrated,
      dataMode: atomicaBackendClient.mode,
      isSyncing: syncCount > 0,
      apiError,
      clearApiError,
      themePreference,
      resolvedTheme,
      setThemePreference,
      toggleTheme,
      toggleHabit,
      addHabit,
      updateHabitSettings,
      addJournalEntry,
      respondToImprovement,
      sendCompanionMessage,
      clearCompanionThread,
      isCompanionTyping,
      updateContributorScore,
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
      syncCount,
      apiError,
      clearApiError,
      themePreference,
      resolvedTheme,
      setThemePreference,
      toggleTheme,
      toggleHabit,
      addHabit,
      updateHabitSettings,
      addJournalEntry,
      respondToImprovement,
      sendCompanionMessage,
      clearCompanionThread,
      isCompanionTyping,
      updateContributorScore,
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
