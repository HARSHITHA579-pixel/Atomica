/**
 * Timezone-safe local calendar date utilities.
 * Keeps calendar keys (YYYY-MM-DD) aligned to the user's local calendar day
 * rather than UTC midnight, preventing off-by-one-day shifts across timezones.
 *
 * Root-cause note ("dateKey is too far from today"): getCurrentLocalDateKey()
 * was always correct local time. The error came from the backend guard
 * (resolve_today, ±1 day) rejecting *historical* dateKeys (e.g. an old
 * journal-entry date picked in the AI daily-summary day selector) and not
 * honoring the body timezone. Backend now allows historical dates and
 * honors the timezone. A second stale-state source was long-lived tabs:
 * "today" state bootstrapped once and never refreshed after midnight
 * (handled in atomica-context via a date-rollover re-bootstrap).
 */

export function getUserTimeZone(): string {
  if (typeof Intl === "undefined") return "UTC";
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function getLocalDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function getCurrentLocalDateKey(): string {
  return getLocalDateKey(new Date());
}

export function formatLocalDisplayDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function getLocalGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Whole days from a to b (b - a), computed on UTC midnights of the keys. */
export function daysBetweenDateKeys(a: string, b: string): number {
  const toUtc = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/**
 * True when `key` is within ±maxDays of the user's local today — the window
 * the backend accepts for "today" endpoints. Never send a key outside this
 * window to such an endpoint; it is rejected as "too far from today".
 */
export function isDateKeyNearToday(key: string, maxDays = 1): boolean {
  if (!isValidDateKey(key)) return false;
  return Math.abs(daysBetweenDateKeys(getCurrentLocalDateKey(), key)) <= maxDays;
}

/** Milliseconds until the next local midnight (for date-rollover timers). */
export function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1000, next.getTime() - now.getTime());
}
