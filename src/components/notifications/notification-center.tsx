"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CheckCheck, Settings2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAtomica } from "@/context/atomica-context";
import {
  auraApi, type AppNotification, type NotificationPreferences,
} from "@/lib/aura-api";
import { isLocalPreview } from "@/lib/enhancements-api";
import { normalizeUnknownError } from "@/services/api-client";

/**
 * Bell + notification center.
 * - Generates + lists notifications on load (backend), unread count,
 *   mark one / mark all read, preferences (categories, quiet hours,
 *   browser notifications) in the panel.
 * - Browser Notification permission is requested ONLY on explicit click.
 *   New items show a local notification when permission is granted.
 * - Service worker (/sw.js) is registered on opt-in for notification
 *   display/clicks. True Web Push subscription happens only if the
 *   backend preferences payload provides a VAPID public key; without it
 *   we do not fake push — local notifications only (stated in UI).
 * - Local-preview mode: shows the app's existing gentle nudges from
 *   context state; preferences persist locally.
 */
export function NotificationCenter() {
  const { state, markNotificationsRead } = useAtomica();
  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );
  const [pushNote, setPushNote] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string> | null>(null);

  const showLocalNotification = useCallback(async (n: AppNotification) => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.showNotification(n.title, { body: n.body, tag: n.id });
      } else {
        new Notification(n.title, { body: n.body, tag: n.id });
      }
    } catch {
      // Notification display is best-effort; in-app panel remains truth.
    }
  }, []);

  const load = useCallback(async (generate: boolean) => {
    if (isLocalPreview) return;
    try {
      if (generate) await auraApi.generateNotifications().catch(() => undefined);
      const res = await auraApi.listNotifications();
      const next = res.data?.items ?? [];
      if (seenIdsRef.current) {
        for (const n of next) {
          if (n.unread && !seenIdsRef.current.has(n.id)) {
            void showLocalNotification(n);
          }
        }
      }
      seenIdsRef.current = new Set(next.map((n) => n.id));
      setItems(next);
      setError(null);
    } catch (err) {
      setError(normalizeUnknownError(err).message);
    }
  }, [showLocalNotification]);

  useEffect(() => {
    const id = setTimeout(() => {
      void load(true);
      auraApi.getNotificationPreferences()
        .then((r) => { if (r.data) setPrefs(r.data); })
        .catch(() => undefined);
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  useEffect(() => {
    const onRefresh = () => void load(false);
    window.addEventListener("atomica:refresh", onRefresh);
    return () => window.removeEventListener("atomica:refresh", onRefresh);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const displayItems: AppNotification[] = useMemo(() => {
    if (!isLocalPreview) return items ?? [];
    return state.notifications.map((n) => ({
      id: n.id, title: n.title, body: n.body, category: n.kind,
      unread: n.unread, createdAt: null, timeAgo: n.timeAgo,
    }));
  }, [items, state.notifications]);

  const unreadCount = displayItems.filter((n) => n.unread).length;

  const markOne = async (id: string) => {
    setItems((prev) => prev?.map((n) => (n.id === id ? { ...n, unread: false } : n)) ?? prev);
    try {
      await auraApi.markNotificationRead(id);
    } catch (err) {
      setError(normalizeUnknownError(err).message);
      void load(false);
    }
  };

  const markAll = async () => {
    if (isLocalPreview) {
      markNotificationsRead();
      return;
    }
    setItems((prev) => prev?.map((n) => ({ ...n, unread: false })) ?? prev);
    try {
      await auraApi.markAllNotificationsRead();
    } catch (err) {
      setError(normalizeUnknownError(err).message);
      void load(false);
    }
  };

  const savePrefs = async (next: NotificationPreferences) => {
    setPrefs(next);
    try {
      const res = await auraApi.saveNotificationPreferences(next);
      if (res.data) setPrefs(res.data);
    } catch (err) {
      setError(`Couldn't save preferences: ${normalizeUnknownError(err).message}`);
    }
  };

  const enableBrowserNotifications = async () => {
    if (!("Notification" in window)) {
      setPushNote("This browser doesn't support notifications.");
      return;
    }
    // Permission request only ever happens here, on explicit user click.
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result !== "granted") {
      setPushNote("Browser notifications are blocked. You can allow them in your browser site settings.");
      return;
    }
    let swReg: ServiceWorkerRegistration | undefined;
    try {
      if ("serviceWorker" in navigator) {
        swReg = await navigator.serviceWorker.register("/sw.js");
      }
    } catch {
      swReg = undefined;
    }
    const vapid = prefs?.vapidPublicKey;
    if (swReg && vapid && "PushManager" in window) {
      try {
        const sub = await swReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid),
        });
        await auraApi.savePushSubscription(sub.toJSON());
        setPushNote("Push notifications are on for this device.");
      } catch (err) {
        setPushNote(`Push subscription failed: ${normalizeUnknownError(err).message}. Local notifications still work while Atomica is open.`);
      }
    } else {
      setPushNote(
        "Browser notifications are on while Atomica is open. Background push needs a VAPID key from the backend, which isn't configured yet."
      );
    }
    if (prefs) void savePrefs({ ...prefs, browserPush: true });
  };

  const disableBrowserNotifications = () => {
    setPushNote("Browser notifications off. In-app nudges still appear here.");
    if (prefs) void savePrefs({ ...prefs, browserPush: false });
  };

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); if (!open) void load(false); }}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        className="relative flex size-10 items-center justify-center rounded-full text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
      >
        <Bell className="size-[18px]" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground ring-2 ring-card"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-label="Notifications"
            className="absolute right-0 z-40 mt-2 max-h-[min(34rem,calc(100dvh-6rem))] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <span className="text-sm font-semibold">Gentle nudges</span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-primary/14 px-2 py-0.5 text-[11px] font-semibold text-atomica-deep-rose">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <Button variant="ghost" size="xs" onClick={() => void markAll()} className="text-xs text-primary">
                    <CheckCheck className="size-3.5" /> Mark all read
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPrefs((v) => !v)}
                  aria-expanded={showPrefs}
                  aria-label="Notification preferences"
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    showPrefs && "bg-muted text-foreground"
                  )}
                >
                  <Settings2 className="size-4" />
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            )}

            {showPrefs && prefs && (
              <div className="mb-4 space-y-3 border-b border-border/70 pb-4">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Preferences
                </p>
                {(
                  [
                    ["habits", "Habit nudges"],
                    ["todos", "To-do reminders"],
                    ["goals", "Goal check-ins"],
                    ["gentle", "Gentle encouragement"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 text-sm">
                    <span>{label}</span>
                    <Switch
                      checked={prefs[key]}
                      onCheckedChange={(v) => void savePrefs({ ...prefs, [key]: v })}
                      aria-label={label}
                    />
                  </label>
                ))}
                <div className="flex items-center gap-2 text-sm">
                  <span className="flex-1">Quiet hours</span>
                  <input
                    type="time"
                    value={prefs.quietStart ?? ""}
                    aria-label="Quiet hours start"
                    onChange={(e) => void savePrefs({ ...prefs, quietStart: e.target.value || null })}
                    className="h-8 rounded-full border border-border bg-muted/40 px-2 text-xs"
                  />
                  <span aria-hidden="true" className="text-muted-foreground">–</span>
                  <input
                    type="time"
                    value={prefs.quietEnd ?? ""}
                    aria-label="Quiet hours end"
                    onChange={(e) => void savePrefs({ ...prefs, quietEnd: e.target.value || null })}
                    className="h-8 rounded-full border border-border bg-muted/40 px-2 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  {prefs.browserPush && permission === "granted" ? (
                    <Button type="button" variant="outline" size="sm" onClick={disableBrowserNotifications} className="w-full rounded-full text-xs">
                      Turn off browser notifications
                    </Button>
                  ) : (
                    <Button
                      type="button" variant="outline" size="sm"
                      onClick={() => void enableBrowserNotifications()}
                      disabled={permission === "unsupported"}
                      className="w-full rounded-full text-xs"
                    >
                      {permission === "denied"
                        ? "Browser notifications blocked"
                        : "Enable browser notifications"}
                    </Button>
                  )}
                  {pushNote && <p role="status" className="text-[11px] leading-relaxed text-muted-foreground">{pushNote}</p>}
                </div>
              </div>
            )}

            {displayItems.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                Nothing new. Aura will nudge you gently when something needs attention.
              </p>
            ) : (
              <ul className="space-y-2">
                {displayItems.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => { if (n.unread && !isLocalPreview) void markOne(n.id); }}
                      aria-label={`${n.title}${n.unread ? ", unread. Activate to mark read" : ""}`}
                      className={cn(
                        "w-full rounded-xl border p-2.5 text-left text-xs transition-colors",
                        n.unread
                          ? "border-primary/25 bg-primary/8"
                          : "border-border/60 bg-muted/40"
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{n.title}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {n.timeAgo ?? formatWhen(n.createdAt)}
                        </span>
                      </span>
                      <span className="mt-1 block leading-relaxed text-muted-foreground">{n.body}</span>
                      <span className="mt-1.5 inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
                        {n.category}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function formatWhen(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
