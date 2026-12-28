/**
 * Browser-local persistence for local-preview mode (no API env configured).
 *
 * Why this exists (To-Do "Not Found" root cause): enhancements features
 * (todos, routines, rewards, preferences, glance) called the HTTP API
 * unconditionally, while the rest of the app switches to a local adapter
 * when NEXT_PUBLIC_ATOMICA_DATA_MODE/API base URL are unset. Locally that
 * meant POST /v1/todos hit the Next.js server itself -> 404 "Not Found",
 * and against a not-yet-deployed backend the same 404. In local-preview
 * mode these features now persist the user's own entries in localStorage
 * (real user data, no seeded/mock rows) so core flows work with no env.
 * In API mode the server remains the only source of truth.
 */

const PREFIX = "atomica-local:";

export function localRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function localWrite<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full/blocked: in-memory state still reflects the action.
  }
}

export function localId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Envelope matching apiRequest's ApiResponse shape. */
export function localEnvelope<T>(data: T) {
  return {
    ok: true as const,
    data,
    error: null,
    meta: { timestamp: new Date().toISOString(), timezone: "local" },
  };
}
