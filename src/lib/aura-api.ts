import { getCurrentLocalDateKey } from "@/lib/date-utils";
import { isLocalPreview } from "@/lib/enhancements-api";
import { localEnvelope, localId, localRead, localWrite } from "@/lib/local-store";
import { apiRequest } from "@/services/api-client";

/**
 * Aura companion + notifications client, built to the backend contract:
 * envelope { ok, data, error, meta } via apiRequest.
 * Response shapes are normalized defensively (content/text, role/sender,
 * items/array) so minor backend naming differences don't break the UI.
 * In local-preview mode (no API env) conversations/notifications persist
 * in localStorage and Aura replies honestly say she isn't connected —
 * no fake actions are ever shown as done.
 */

export interface AuraAction {
  type: string;
  status: string; // e.g. "done" | "failed" | "pending" | "cancelled"
  summary: string;
}

export interface AuraMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string | null;
  actions: AuraAction[];
  structuredCard?: {
    title: string; badge: string; summary: string;
    metrics: { label: string; value: string }[];
    actionLabel?: string; actionHref?: string;
  } | null;
  suggestedFollowUp?: string;
}

export interface AuraConversation {
  id: string;
  title: string;
  updatedAt: string | null;
}

export interface PendingAction {
  id: string;
  summary: string;
  expiresAt: string | null;
}

export interface SendMessageResult {
  userMessage: AuraMessage;
  assistantMessage: AuraMessage;
  actions: AuraAction[];
  pendingAction: PendingAction | null;
  refresh: string[];
}

export interface AuraStatus {
  provider: string;
  configured: boolean;
  model?: string;
  reachable?: boolean;
  mode?: "connected" | "fallback" | "mock";
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: string;
  unread: boolean;
  createdAt: string | null;
  timeAgo: string | null;
}

export interface NotificationPreferences {
  habits: boolean;
  todos: boolean;
  goals: boolean;
  gentle: boolean;
  quietStart: string | null;
  quietEnd: string | null;
  browserPush: boolean;
  /** Present only if backend supports Web Push; absent = no VAPID key. */
  vapidPublicKey?: string;
}

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw => (v && typeof v === "object" ? (v as Raw) : {});
const asString = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : fallback;

function normalizeAction(raw: unknown): AuraAction {
  const r = asRecord(raw);
  return {
    type: asString(r.type, "action"),
    status: asString(r.status, "done"),
    summary: asString(r.summary ?? r.message ?? r.label, "Action"),
  };
}

function normalizeMessage(raw: unknown): AuraMessage {
  const r = asRecord(raw);
  const roleRaw = asString(r.role ?? r.sender, "assistant");
  return {
    id: asString(r.id, localId("msg")),
    role: roleRaw === "user" ? "user" : "assistant",
    content: asString(r.content ?? r.text ?? r.body),
    createdAt: typeof r.createdAt === "string" ? r.createdAt : null,
    actions: Array.isArray(r.actions) ? r.actions.map(normalizeAction) : [],
    structuredCard:
      r.structuredCard && typeof r.structuredCard === "object"
        ? (r.structuredCard as AuraMessage["structuredCard"])
        : null,
    suggestedFollowUp:
      typeof r.suggestedFollowUp === "string" ? r.suggestedFollowUp : undefined,
  };
}

function normalizeConversation(raw: unknown): AuraConversation {
  const r = asRecord(raw);
  return {
    id: asString(r.id),
    title: asString(r.title, "Untitled conversation"),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : null,
  };
}

function normalizePending(raw: unknown): PendingAction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = asRecord(raw);
  if (!r.id) return null;
  return {
    id: asString(r.id),
    summary: asString(r.summary ?? r.message, "Confirm this action?"),
    expiresAt: typeof r.expiresAt === "string" ? r.expiresAt : null,
  };
}

function normalizeNotification(raw: unknown): AppNotification {
  const r = asRecord(raw);
  return {
    id: asString(r.id),
    title: asString(r.title, "Atomica"),
    body: asString(r.body ?? r.message),
    category: asString(r.category ?? r.kind, "gentle"),
    unread: typeof r.unread === "boolean" ? r.unread : !r.readAt && r.read !== true,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : null,
    timeAgo: typeof r.timeAgo === "string" ? r.timeAgo : null,
  };
}

const DEFAULT_PREFS: NotificationPreferences = {
  habits: true, todos: true, goals: true, gentle: true,
  quietStart: null, quietEnd: null, browserPush: false,
};

function normalizePrefs(raw: unknown): NotificationPreferences {
  const r = asRecord(raw);
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  return {
    habits: bool(r.habits, true),
    todos: bool(r.todos, true),
    goals: bool(r.goals, true),
    gentle: bool(r.gentle, true),
    quietStart: typeof r.quietStart === "string" ? r.quietStart : null,
    quietEnd: typeof r.quietEnd === "string" ? r.quietEnd : null,
    browserPush: bool(r.browserPush, false),
    vapidPublicKey: typeof r.vapidPublicKey === "string" ? r.vapidPublicKey : undefined,
  };
}

/* ---------------- local-preview stores ---------------- */

interface LocalConversation extends AuraConversation { messages: AuraMessage[] }

const localConversations = () => localRead<LocalConversation[]>("conversations", []);
const saveLocalConversations = (list: LocalConversation[]) =>
  localWrite("conversations", list);

export const auraApi = {
  status: async () => {
    if (isLocalPreview) {
      return localEnvelope<AuraStatus>({ provider: "local-preview", configured: false });
    }
    return apiRequest<AuraStatus>("/v1/ai/status");
  },

  listConversations: async () => {
    if (isLocalPreview) {
      return localEnvelope({
        items: localConversations().map(({ id, title, updatedAt }) => ({ id, title, updatedAt })),
      });
    }
    const res = await apiRequest<unknown>("/v1/ai/conversations");
    const data = res.data as Raw | unknown[] | null;
    const items = Array.isArray(data)
      ? data
      : Array.isArray(asRecord(data).items)
        ? (asRecord(data).items as unknown[])
        : [];
    return { ...res, data: { items: items.map(normalizeConversation) } };
  },

  createConversation: async (title?: string) => {
    if (isLocalPreview) {
      const conv: LocalConversation = {
        id: localId("conv"), title: title?.trim() || "New conversation",
        updatedAt: new Date().toISOString(), messages: [],
      };
      saveLocalConversations([conv, ...localConversations()]);
      return localEnvelope({ id: conv.id, title: conv.title, updatedAt: conv.updatedAt });
    }
    const res = await apiRequest<unknown>("/v1/ai/conversations", {
      method: "POST", body: title ? { title } : {},
    });
    const data = asRecord(res.data);
    return { ...res, data: normalizeConversation(data.conversation ?? data) };
  },

  getConversation: async (id: string) => {
    if (isLocalPreview) {
      const conv = localConversations().find((c) => c.id === id);
      if (!conv) throw new Error("Conversation not found.");
      return localEnvelope({
        conversation: { id: conv.id, title: conv.title, updatedAt: conv.updatedAt },
        messages: conv.messages,
      });
    }
    const res = await apiRequest<unknown>(`/v1/ai/conversations/${id}`);
    const data = asRecord(res.data);
    const rawMessages = Array.isArray(data.messages) ? data.messages : [];
    return {
      ...res,
      data: {
        conversation: normalizeConversation(data.conversation ?? data),
        messages: rawMessages.map(normalizeMessage),
      },
    };
  },

  renameConversation: async (id: string, title: string) => {
    if (isLocalPreview) {
      const list = localConversations().map((c) =>
        c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c);
      saveLocalConversations(list);
      const conv = list.find((c) => c.id === id) as LocalConversation;
      return localEnvelope({ id: conv.id, title: conv.title, updatedAt: conv.updatedAt });
    }
    const res = await apiRequest<unknown>(`/v1/ai/conversations/${id}`, {
      method: "PATCH", body: { title },
    });
    const data = asRecord(res.data);
    return { ...res, data: normalizeConversation(data.conversation ?? data) };
  },

  deleteConversation: async (id: string) => {
    if (isLocalPreview) {
      saveLocalConversations(localConversations().filter((c) => c.id !== id));
      return localEnvelope({ deletedId: id });
    }
    return apiRequest<{ deletedId: string }>(`/v1/ai/conversations/${id}`, { method: "DELETE" });
  },

  sendMessage: async (conversationId: string, content: string) => {
    if (isLocalPreview) {
      const list = localConversations();
      const conv = list.find((c) => c.id === conversationId);
      if (!conv) throw new Error("Conversation not found.");
      const now = new Date().toISOString();
      const userMessage: AuraMessage = {
        id: localId("msg"), role: "user", content, createdAt: now, actions: [],
      };
      const assistantMessage: AuraMessage = {
        id: localId("msg"), role: "assistant", createdAt: now, actions: [],
        content:
          "I'm in local preview mode right now, so I'm not connected to your data and can't take actions yet. " +
          "Your message is saved in this conversation on this device. Once the backend is connected, I'll answer with your habits, energy and journal in mind.",
      };
      conv.messages = [...conv.messages, userMessage, assistantMessage];
      conv.updatedAt = now;
      if (conv.title === "New conversation") {
        conv.title = content.slice(0, 48) || conv.title;
      }
      saveLocalConversations(list);
      return localEnvelope<SendMessageResult>({
        userMessage, assistantMessage, actions: [], pendingAction: null, refresh: [],
      });
    }
    const res = await apiRequest<unknown>(
      `/v1/ai/conversations/${conversationId}/messages`,
      { method: "POST", body: { content }, timeoutMs: 60000 }
    );
    const data = asRecord(res.data);
    const actions = Array.isArray(data.actions) ? data.actions.map(normalizeAction) : [];
    const assistantMessage = normalizeMessage(data.assistantMessage);
    if (actions.length && !assistantMessage.actions.length) {
      assistantMessage.actions = actions;
    }
    return {
      ...res,
      data: {
        userMessage: normalizeMessage(data.userMessage),
        assistantMessage,
        actions,
        pendingAction: normalizePending(data.pendingAction),
        refresh: Array.isArray(data.refresh)
          ? data.refresh.filter((x): x is string => typeof x === "string")
          : [],
      } satisfies SendMessageResult,
    };
  },

  confirmAction: async (actionId: string) => {
    const res = await apiRequest<unknown>(`/v1/ai/actions/${actionId}/confirm`, { method: "POST" });
    const data = asRecord(res.data);
    return {
      ...res,
      data: {
        action: normalizeAction(data.action ?? data),
        refresh: Array.isArray(data.refresh)
          ? data.refresh.filter((x): x is string => typeof x === "string")
          : [],
      },
    };
  },

  cancelAction: async (actionId: string) => {
    const res = await apiRequest<unknown>(`/v1/ai/actions/${actionId}/cancel`, { method: "POST" });
    const data = asRecord(res.data);
    return {
      ...res,
      data: {
        action: normalizeAction(data.action ?? data),
        refresh: Array.isArray(data.refresh)
          ? data.refresh.filter((x): x is string => typeof x === "string")
          : [],
      },
    };
  },

  sendFeedback: async (body: {
    targetType: "message" | "glance";
    targetId?: string;
    rating: "up" | "down";
    reason?: string;
  }) => {
    if (isLocalPreview) {
      const all = localRead<unknown[]>("feedback", []);
      localWrite("feedback", [...all, { ...body, at: new Date().toISOString() }]);
      return localEnvelope({ saved: true });
    }
    return apiRequest<{ saved: boolean }>("/v1/ai/feedback", { method: "POST", body });
  },

  /* ---------------- notifications ---------------- */

  listNotifications: async () => {
    if (isLocalPreview) {
      return localEnvelope({
        items: localRead<AppNotification[]>("notifications", []),
      });
    }
    const res = await apiRequest<unknown>("/v1/notifications");
    const data = res.data as Raw | unknown[] | null;
    const items = Array.isArray(data)
      ? data
      : Array.isArray(asRecord(data).items)
        ? (asRecord(data).items as unknown[])
        : [];
    return { ...res, data: { items: items.map(normalizeNotification) } };
  },

  generateNotifications: async () => {
    if (isLocalPreview) {
      // Nothing to generate without a backend; keep existing local items.
      return localEnvelope({ items: localRead<AppNotification[]>("notifications", []) });
    }
    const res = await apiRequest<unknown>("/v1/notifications/generate", { method: "POST" });
    const data = asRecord(res.data);
    const raw = Array.isArray(data.notifications)
      ? data.notifications
      : Array.isArray(data.items)
        ? data.items
        : [];
    return { ...res, data: { items: raw.map(normalizeNotification) } };
  },

  markNotificationRead: async (id: string) => {
    if (isLocalPreview) {
      const items = localRead<AppNotification[]>("notifications", []).map((n) =>
        n.id === id ? { ...n, unread: false } : n);
      localWrite("notifications", items);
      return localEnvelope({ id, unread: false });
    }
    return apiRequest<unknown>(`/v1/notifications/${id}/read`, { method: "PATCH" });
  },

  markAllNotificationsRead: async () => {
    if (isLocalPreview) {
      const items = localRead<AppNotification[]>("notifications", []).map((n) => ({
        ...n, unread: false,
      }));
      localWrite("notifications", items);
      return localEnvelope({ unreadCount: 0 });
    }
    return apiRequest<{ unreadCount: number }>("/v1/notifications/read-all", { method: "POST" });
  },

  getNotificationPreferences: async () => {
    if (isLocalPreview) {
      return localEnvelope(
        normalizePrefs(localRead<NotificationPreferences>("notification-prefs", DEFAULT_PREFS))
      );
    }
    const res = await apiRequest<unknown>("/v1/notifications/preferences");
    return { ...res, data: normalizePrefs(res.data) };
  },

  saveNotificationPreferences: async (prefs: NotificationPreferences) => {
    if (isLocalPreview) {
      localWrite("notification-prefs", prefs);
      return localEnvelope(prefs);
    }
    const res = await apiRequest<unknown>("/v1/notifications/preferences", {
      method: "PUT", body: prefs,
    });
    return { ...res, data: normalizePrefs(res.data ?? prefs) };
  },

  savePushSubscription: async (subscription: PushSubscriptionJSON) => {
    if (isLocalPreview) return localEnvelope({ saved: false });
    return apiRequest<{ saved: boolean }>("/v1/notifications/push-subscription", {
      method: "POST", body: subscription,
    });
  },
};

/** Broadcast that app data changed (Aura actions) so mounted pages refetch. */
export function dispatchAppRefresh(refresh: string[]) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("atomica:refresh", { detail: { refresh } }));
}

export { getCurrentLocalDateKey };
