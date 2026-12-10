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
import {
  atomicaService,
  buildHabit,
  buildJournalEntry,
  computeUpdatedEnergy,
  generateCompanionReply,
  updateProfilePatch,
} from "@/lib/atomica-service";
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
    patch: Partial<Pick<Habit, "frequency" | "targetLabel" | "targetMinutes" | "cue">>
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
  const [themePreference, setThemePreferenceState] =
    useState<ThemePreference>("dark");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("dark");
  const [draftCompanionPrompt, setDraftCompanionPrompt] = useState<string | null>(
    null
  );
  const [isCompanionTyping, setIsCompanionTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const loadedState = atomicaService.loadState();
    const loadedTheme = atomicaService.loadThemePreference();
    const resolved = resolveTheme(loadedTheme);

    setState(loadedState);
    setThemePreferenceState(loadedTheme);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);
    setHydrated(true);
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
        const nextPref = atomicaService.loadThemePreference();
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

  const setThemePreference = useCallback((next: ThemePreference) => {
    atomicaService.saveThemePreference(next);
    const resolved = resolveTheme(next);
    setThemePreferenceState(next);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setThemePreference(next);
  }, [resolvedTheme, setThemePreference]);

  const updateAndPersist = useCallback(
    (updater: (prev: AtomicaState) => AtomicaState) => {
      setState((prev) => {
        const next = updater(prev);
        atomicaService.saveState(next);
        return next;
      });
    },
    []
  );

  const toggleHabit = useCallback(
    (habitId: string) => {
      updateAndPersist((prev) => {
        const habits = prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const completed = !h.completed;
          const nextHistory = [...h.weeklyHistory];
          nextHistory[nextHistory.length - 1] = completed;
          const nextStreak = completed
            ? h.streak + 1
            : Math.max(0, h.streak - 1);
          return {
            ...h,
            completed,
            completedMinutes: completed ? h.targetMinutes : 0,
            streak: nextStreak,
            bestStreak: Math.max(h.bestStreak, nextStreak),
            weeklyHistory: nextHistory,
          };
        });
        const newScore = computeUpdatedEnergy(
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
    },
    [updateAndPersist]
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
      updateAndPersist((prev) => ({
        ...prev,
        habits: [buildHabit(habitInput), ...prev.habits],
      }));
    },
    [updateAndPersist]
  );

  const updateHabitSettings = useCallback(
    (
      habitId: string,
      patch: Partial<
        Pick<Habit, "frequency" | "targetLabel" | "targetMinutes" | "cue">
      >
    ) => {
      updateAndPersist((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId ? { ...h, ...patch } : h
        ),
      }));
    },
    [updateAndPersist]
  );

  const addJournalEntry = useCallback(
    (
      content: string,
      mood: MoodTag = "Calm",
      voiceCaptured = false,
      tags: string[] = []
    ) => {
      if (!content.trim()) return;
      updateAndPersist((prev) => ({
        ...prev,
        journalEntries: [
          buildJournalEntry(
            content,
            mood,
            prev.energy.score,
            voiceCaptured,
            tags
          ),
          ...prev.journalEntries,
        ],
      }));
    },
    [updateAndPersist]
  );

  const respondToImprovement = useCallback(
    (id: string, status: "accepted" | "dismissed") => {
      updateAndPersist((prev) => ({
        ...prev,
        improvements: prev.improvements.map((item) =>
          item.id === id ? { ...item, status } : item
        ),
      }));
    },
    [updateAndPersist]
  );

  const sendCompanionMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

      const userMsg = {
        id: `msg_${Date.now()}_u`,
        sender: "user" as const,
        text: trimmed,
        timestamp: "Just now",
      };

      updateAndPersist((prev) => ({
        ...prev,
        chatMessages: [...prev.chatMessages, userMsg],
      }));

      setIsCompanionTyping(true);
      typingTimerRef.current = setTimeout(() => {
        updateAndPersist((prev) => {
          const aiMsg = generateCompanionReply(trimmed, prev);
          return {
            ...prev,
            chatMessages: [...prev.chatMessages, aiMsg],
          };
        });
        setIsCompanionTyping(false);
      }, 550);
    },
    [updateAndPersist]
  );

  const clearCompanionThread = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    setIsCompanionTyping(false);
    updateAndPersist((prev) => ({
      ...prev,
      chatMessages: [
        {
          id: `msg_reset_${Date.now()}`,
          sender: "companion",
          timestamp: "Just now",
          text: `Fresh space, ${prev.user.firstName}. Whenever you're ready, tell me how your day feels or pick a starter below.`,
          suggestedFollowUp: "Help me understand my day.",
        },
      ],
    }));
  }, [updateAndPersist]);

  const updateContributorScore = useCallback(
    (id: "sleep" | "work" | "exercise" | "rest", score: number) => {
      updateAndPersist((prev) => {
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
    },
    [updateAndPersist]
  );

  const updateUser = useCallback(
    (patch: Partial<UserProfile>) => {
      updateAndPersist((prev) => ({
        ...prev,
        user: updateProfilePatch(prev.user, patch),
      }));
    },
    [updateAndPersist]
  );

  const updateMemory = useCallback(
    (patch: Partial<UserMemoryProfile>) => {
      updateAndPersist((prev) => ({
        ...prev,
        memory: { ...prev.memory, ...patch },
      }));
    },
    [updateAndPersist]
  );

  const updatePrivacy = useCallback(
    (patch: Partial<PrivacyPreferences>) => {
      updateAndPersist((prev) => ({
        ...prev,
        privacy: { ...prev.privacy, ...patch },
      }));
    },
    [updateAndPersist]
  );

  const markNotificationsRead = useCallback(() => {
    updateAndPersist((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, unread: false })),
    }));
  }, [updateAndPersist]);

  const resetDemoData = useCallback(() => {
    const fresh = atomicaService.resetState();
    setState(fresh);
  }, []);

  const value = useMemo<AtomicaContextValue>(
    () => ({
      state,
      hydrated,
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
