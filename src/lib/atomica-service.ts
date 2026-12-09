import { INITIAL_ATOMICA_STATE } from "@/data/mock-data";
import type {
  AtomicaState,
  ChatMessage,
  DailyImprovement,
  Habit,
  JournalEntry,
  MoodTag,
  ThemePreference,
  UserProfile,
} from "@/types/atomica";

const STATE_STORAGE_KEY = "atomica-app-state-v2";
const THEME_STORAGE_KEY = "atomica-theme";

/**
 * Local persistence adapter designed to be swapped cleanly with future REST/GraphQL API calls.
 */
export const atomicaService = {
  loadState(): AtomicaState {
    if (typeof window === "undefined") return INITIAL_ATOMICA_STATE;
    try {
      const raw = window.localStorage.getItem(STATE_STORAGE_KEY);
      if (!raw) return INITIAL_ATOMICA_STATE;
      const parsed = JSON.parse(raw) as Partial<AtomicaState>;
      return {
        ...INITIAL_ATOMICA_STATE,
        ...parsed,
        user: { ...INITIAL_ATOMICA_STATE.user, ...(parsed.user ?? {}) },
        memory: { ...INITIAL_ATOMICA_STATE.memory, ...(parsed.memory ?? {}) },
        privacy: { ...INITIAL_ATOMICA_STATE.privacy, ...(parsed.privacy ?? {}) },
        energy: { ...INITIAL_ATOMICA_STATE.energy, ...(parsed.energy ?? {}) },
      };
    } catch {
      return INITIAL_ATOMICA_STATE;
    }
  },

  saveState(state: AtomicaState): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota / privacy mode errors gracefully
    }
  },

  resetState(): AtomicaState {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(STATE_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
    return INITIAL_ATOMICA_STATE;
  },

  loadThemePreference(): ThemePreference {
    if (typeof window === "undefined") return "dark";
    try {
      const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (raw === "light" || raw === "dark" || raw === "system") return raw;
    } catch {
      // Ignore
    }
    return "dark";
  },

  saveThemePreference(theme: ThemePreference): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  },
};

export function generateCompanionReply(
  userText: string,
  state: AtomicaState
): ChatMessage {
  const lower = userText.toLowerCase();
  const completedCount = state.habits.filter((h) => h.completed).length;
  const totalCount = state.habits.length;
  const score = state.energy.score;
  const pendingHabit = state.habits.find((h) => !h.completed);

  if (lower.includes("understand my day") || lower.includes("my day")) {
    return {
      id: `msg_${Date.now()}`,
      sender: "companion",
      timestamp: "Just now",
      text: `Looking at today as a whole, ${state.user.firstName}, you actually protected what mattered most: your morning clarity block and a midday movement reset. Even if the evening still has two open items, your estimated energy is holding steady at ${score}/100.`,
      suggestedFollowUp: "What should I improve tomorrow?",
      structuredCard: {
        title: "Daily Synthesis",
        badge: "Today's Balance",
        summary: `You completed ${completedCount} of ${totalCount} habits with low context switching in the morning.`,
        metrics: [
          { label: "Estimated Energy", value: `${score} / 100` },
          { label: "Habits Done", value: `${completedCount} / ${totalCount}` },
          { label: "Latest Mood", value: state.journalEntries[0]?.mood ?? "Calm" },
        ],
        actionLabel: "Open Daily Journal",
        actionHref: "/journal",
      },
    };
  }

  if (lower.includes("consistency") || lower.includes("struggling") || lower.includes("streak")) {
    return {
      id: `msg_${Date.now()}`,
      sender: "companion",
      timestamp: "Just now",
      text: `Consistency rarely breaks from lack of motivation — it usually breaks when a habit stays full-sized on a heavy day. When energy dips below 72, shrink "${pendingHabit?.title ?? "your evening routine"}" down to its 2-minute version so you still cast a vote for your identity without draining yourself.`,
      suggestedFollowUp: "What should I improve tomorrow?",
      structuredCard: {
        title: "The 2-Minute Consistency Rule",
        badge: "Atomic Habits Cue",
        summary: "Scale the effort down on tired days, never the commitment to showing up.",
        metrics: [
          { label: "Full Target", value: pendingHabit?.targetLabel ?? "20 min" },
          { label: "2-Min Version", value: "2 pages / 2 min" },
          { label: "Never Miss Twice", value: "Active" },
        ],
        actionLabel: "Review Habits",
        actionHref: "/habits",
      },
    };
  }

  if (lower.includes("improve tomorrow") || lower.includes("tomorrow")) {
    const activeImp = getActiveImprovement(state.improvements);
    return {
      id: `msg_${Date.now()}`,
      sender: "companion",
      timestamp: "Just now",
      text: `Keep tomorrow wonderfully simple: focus on just one lever. ${activeImp ? `If you "${activeImp.title.toLowerCase()}" right after its cue (${activeImp.cue.toLowerCase()}), your afternoon clarity usually lifts by double digits.` : "Protect your first 30 minutes notification-free and take a short walk after lunch."}`,
      suggestedFollowUp: "I'm feeling unproductive today.",
      structuredCard: {
        title: activeImp?.title ?? "10-Minute Post-Lunch Walk",
        badge: "One Small Change",
        summary: activeImp?.whyItMatters ?? "Softens the 2 PM energy trough and improves evening sleep quality.",
        metrics: [
          { label: "Effort", value: activeImp?.estimatedTime ?? "10 min" },
          { label: "Expected Lift", value: activeImp?.expectedLift ?? "+12% clarity" },
        ],
        actionLabel: "Open Habits & One Change",
        actionHref: "/habits",
      },
    };
  }

  if (lower.includes("unproductive") || lower.includes("tired") || lower.includes("behind")) {
    return {
      id: `msg_${Date.now()}`,
      sender: "companion",
      timestamp: "Just now",
      text: `Pause for a breath, ${state.user.firstName}. Feeling unproductive doesn't mean you're failing — often it's your nervous system signaling a need for recovery or fewer open loops. You've already logged ${completedCount} intentional habits today. Let's pick one gentle closure for tonight and let the rest wait until tomorrow's morning peak.`,
      suggestedFollowUp: "Help me understand my day.",
      structuredCard: {
        title: "Gentle Reset Protocol",
        badge: "Supportive Reframe",
        summary: "Trade guilt for one tiny restorative step before tonight's wind-down.",
        metrics: [
          { label: "Next Peak Window", value: "9:00 AM" },
          { label: "Recommended Reset", value: "5m breath + water" },
        ],
      },
    };
  }

  return {
    id: `msg_${Date.now()}`,
    sender: "companion",
    timestamp: "Just now",
    text: `I'm right here with you, ${state.user.firstName}. You're holding an estimated energy score of ${score}/100 with ${completedCount} of ${totalCount} habits completed today. Would you like to unpack a pattern from this week or keep tonight simple with a quick reflection?`,
    suggestedFollowUp: "Why am I struggling with consistency?",
  };
}

export function buildJournalEntry(
  content: string,
  mood: MoodTag,
  energyAtTime: number,
  voiceCaptured = false,
  tags: string[] = []
): JournalEntry {
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);
  return {
    id: `jrn_${Date.now()}`,
    dateKey,
    createdAt: now.toISOString(),
    displayTime: "Just now",
    content: content.trim(),
    mood,
    tags: tags.length > 0 ? tags : ["Daily Note"],
    energyAtTime,
    voiceCaptured,
    aiReflection:
      "Saved to your timeline. Noticing how you feel right now helps Aura spot what restores your energy over time.",
  };
}

export function buildHabit(
  input: Pick<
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
): Habit {
  return {
    id: `hab_${Date.now()}`,
    ...input,
    completedMinutes: 0,
    completed: false,
    streak: 1,
    bestStreak: 1,
    weeklyHistory: [false, false, false, false, false, false, false],
  };
}

export function computeUpdatedEnergy(habits: Habit[], baseEnergy: number): number {
  const completedCount = habits.filter((h) => h.completed).length;
  const ratio = habits.length > 0 ? completedCount / habits.length : 0;
  return Math.min(99, Math.max(58, Math.round(baseEnergy - 4 + ratio * 6)));
}

export function updateProfilePatch(
  user: UserProfile,
  patch: Partial<UserProfile>
): UserProfile {
  const next = { ...user, ...patch };
  if (patch.firstName && !patch.fullName) {
    const parts = next.fullName.split(" ");
    next.fullName = [patch.firstName, ...parts.slice(1)].join(" ").trim();
  }
  next.initials = next.fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return next;
}

export function getActiveImprovement(
  improvements: DailyImprovement[]
): DailyImprovement | undefined {
  return (
    improvements.find((i) => i.status === "pending") ??
    improvements.find((i) => i.status === "accepted") ??
    improvements[0]
  );
}
