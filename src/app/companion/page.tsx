"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUp,
  ArrowUpRight,
  BrainCircuit,
  Check,
  History,
  Mic,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AuthGuard } from "@/components/auth/auth-guard";
import { AuraAvatar } from "@/components/companion/aura-avatar";
import { FeedbackButtons } from "@/components/companion/feedback-buttons";
import { UserMemoryPanel } from "@/components/companion/user-memory-panel";
import { Button } from "@/components/ui/button";
import { useAtomica } from "@/context/atomica-context";
import {
  auraApi,
  dispatchAppRefresh,
  type AuraAction,
  type AuraConversation,
  type AuraMessage,
  type AuraStatus,
  type PendingAction,
} from "@/lib/aura-api";
import { isLocalPreview } from "@/lib/enhancements-api";
import { normalizeUnknownError } from "@/services/api-client";

const SUGGESTED_STARTERS = [
  "Help me understand my day.",
  "Why am I struggling with consistency?",
  "What should I improve tomorrow?",
  "I'm feeling unproductive today.",
];

type StatusState =
  | { kind: "loading" }
  | { kind: "connected"; status: AuraStatus }
  | { kind: "fallback"; status: AuraStatus }
  | { kind: "unavailable"; message: string }
  | { kind: "local" };

export default function CompanionPage() {
  return (
    <AuthGuard>
      <CompanionContent />
    </AuthGuard>
  );
}

function CompanionContent() {
  const {
    state,
    refreshAppState,
    draftCompanionPrompt,
    setDraftCompanionPrompt,
  } = useAtomica();
  const [input, setInput] = useState(() => draftCompanionPrompt ?? "");
  const [voiceActive, setVoiceActive] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [conversations, setConversations] = useState<AuraConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AuraMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusState>(
    isLocalPreview ? { kind: "local" } : { kind: "loading" }
  );
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [pendingBusy, setPendingBusy] = useState(false);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<string | null>(null);
  const optimisticSeqRef = useRef(0);
  const inputId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  const companionName = state.user.companionName || "Aura";

  useEffect(() => {
    if (draftCompanionPrompt) setDraftCompanionPrompt(null);
  }, [draftCompanionPrompt, setDraftCompanionPrompt]);

  const loadConversation = useCallback(async (id: string) => {
    const res = await auraApi.getConversation(id);
    if (res.data) {
      setActiveId(id);
      setMessages(res.data.messages);
      setPendingAction(null);
      setActionNote(null);
    }
  }, []);

  const refreshList = useCallback(async () => {
    const res = await auraApi.listConversations();
    const items = res.data?.items ?? [];
    setConversations(items);
    return items;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const items = await refreshList();
        if (!active) return;
        if (items.length > 0) await loadConversation(items[0].id);
      } catch (err) {
        if (active) setError(friendlyAuraError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    if (!isLocalPreview) {
      auraApi
        .status()
        .then((r) => {
          if (!active || !r.data) return;
          const mode = r.data.mode ??
            (r.data.configured && r.data.reachable !== false ? "connected" : "fallback");
          setStatus(
            mode === "connected"
              ? { kind: "connected", status: r.data }
              : mode === "mock"
                ? { kind: "local" }
                : { kind: "fallback", status: r.data }
          );
        })
        .catch((err) => {
          if (active) {
            setStatus({ kind: "unavailable", message: normalizeUnknownError(err).message });
          }
        });
    }
    return () => { active = false; };
  }, [loadConversation, refreshList]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? "auto" : "smooth" });
  }, [messages.length, sending, pendingAction]);

  useEffect(() => {
    if (!memoryOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMemoryOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [memoryOpen]);

  const applyRefresh = useCallback(
    async (refresh: string[]) => {
      dispatchAppRefresh(refresh);
      await refreshAppState(refresh);
    },
    [refreshAppState]
  );

  const newConversation = async () => {
    setError(null);
    try {
      const res = await auraApi.createConversation();
      if (res.data) {
        setConversations((prev) => [res.data as AuraConversation, ...prev]);
        setActiveId(res.data.id);
        setMessages([]);
        setPendingAction(null);
        setActionNote(null);
        setListOpen(false);
      }
    } catch (err) {
      setError(friendlyAuraError(err));
    }
  };

  const send = async (raw: string) => {
    const content = raw.trim();
    if (!content || sending) return;
    setLastSent(content);
    setError(null);
    setActionNote(null);
    setSending(true);
    const optimistic: AuraMessage = {
      id: `optimistic-${++optimisticSeqRef.current}`, role: "user", content,
      createdAt: new Date().toISOString(), actions: [],
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      let conversationId = activeId;
      if (!conversationId) {
        const created = await auraApi.createConversation();
        if (!created.data) throw new Error("Could not start a conversation.");
        conversationId = created.data.id;
        setActiveId(conversationId);
        setConversations((prev) => [created.data as AuraConversation, ...prev]);
      }
      const res = await auraApi.sendMessage(conversationId, content);
      if (!res.data) throw new Error("Aura didn't reply. Please try again.");
      const data = res.data;
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimistic.id),
        data.userMessage,
        data.assistantMessage,
      ]);
      setPendingAction(data.pendingAction);
      if (data.refresh.length > 0) await applyRefresh(data.refresh);
      void refreshList().catch(() => undefined);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setInput(content);
      setError(friendlyAuraError(err));
    } finally {
      setSending(false);
    }
  };

  const handleSend = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!input.trim()) return;
    const text = input;
    setInput("");
    setVoiceActive(false);
    void send(text);
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  const resolvePending = async (confirm: boolean) => {
    if (!pendingAction || pendingBusy) return;
    setPendingBusy(true);
    setError(null);
    try {
      const res = confirm
        ? await auraApi.confirmAction(pendingAction.id)
        : await auraApi.cancelAction(pendingAction.id);
      const action = res.data?.action;
      setActionNote(
        action
          ? `${action.summary} — ${action.status}.`
          : confirm ? "Done." : "Cancelled — nothing was changed."
      );
      setPendingAction(null);
      const refresh = res.data?.refresh ?? [];
      if (refresh.length > 0) await applyRefresh(refresh);
      else if (confirm) await applyRefresh([]);
    } catch (err) {
      setError(friendlyAuraError(err));
    } finally {
      setPendingBusy(false);
    }
  };

  const rename = async (id: string) => {
    const title = renameText.trim();
    if (!title) return;
    try {
      await auraApi.renameConversation(id, title);
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
      setRenamingId(null);
    } catch (err) {
      setError(friendlyAuraError(err));
    }
  };

  const remove = async (id: string) => {
    try {
      await auraApi.deleteConversation(id);
      const remaining = conversations.filter((c) => c.id !== id);
      setConversations(remaining);
      setConfirmDeleteId(null);
      if (activeId === id) {
        if (remaining.length > 0) await loadConversation(remaining[0].id);
        else {
          setActiveId(null);
          setMessages([]);
        }
      }
    } catch (err) {
      setError(friendlyAuraError(err));
    }
  };

  const isEmpty = messages.length === 0 && !loading;

  const conversationList = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 px-3 py-3">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Conversations
        </span>
        <button
          type="button"
          onClick={() => void newConversation()}
          className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="size-3.5" /> New
        </button>
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {conversations.map((conv) => (
          <li key={conv.id}>
            {renamingId === conv.id ? (
              <div className="flex items-center gap-1.5 rounded-2xl bg-muted px-2.5 py-2">
                <input
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  aria-label="Conversation title"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void rename(conv.id);
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                />
                <button type="button" aria-label="Save title" onClick={() => void rename(conv.id)}
                  className="text-atomica-sage"><Check className="size-4" /></button>
                <button type="button" aria-label="Cancel rename" onClick={() => setRenamingId(null)}
                  className="text-muted-foreground"><X className="size-4" /></button>
              </div>
            ) : (
              <div
                className={cn(
                  "group flex items-center gap-1 rounded-2xl px-2.5 py-2 transition-colors",
                  conv.id === activeId ? "bg-primary/12" : "hover:bg-muted/70"
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setListOpen(false);
                    void loadConversation(conv.id).catch((err) =>
                      setError(friendlyAuraError(err))
                    );
                  }}
                  aria-current={conv.id === activeId ? "true" : undefined}
                  className="min-w-0 flex-1 truncate text-left text-sm font-medium text-foreground"
                >
                  {conv.title}
                </button>
                <button type="button" aria-label={`Rename ${conv.title}`}
                  onClick={() => { setRenamingId(conv.id); setRenameText(conv.title); }}
                  className="shrink-0 rounded-full p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-foreground">
                  <Pencil className="size-3.5" />
                </button>
                {confirmDeleteId === conv.id ? (
                  <button type="button" aria-label={`Confirm delete ${conv.title}`}
                    onClick={() => void remove(conv.id)}
                    className="shrink-0 rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                    Delete?
                  </button>
                ) : (
                  <button type="button" aria-label={`Delete ${conv.title}`}
                    onClick={() => setConfirmDeleteId(conv.id)}
                    className="shrink-0 rounded-full p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-destructive">
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
        {conversations.length === 0 && !loading && (
          <li className="px-2.5 py-3 text-xs leading-relaxed text-muted-foreground">
            No conversations yet. Start one and it will be saved here.
          </li>
        )}
      </ul>
    </div>
  );

  return (
    <section
      aria-label="Conversation with AI Companion"
      className="aura-immersive relative flex h-full min-h-0 flex-col"
    >
      {/* Slim identity bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setListOpen((v) => !v)}
            aria-expanded={listOpen}
            aria-label="Conversation history"
            className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
          >
            <History className="size-[18px]" />
          </button>
          <AuraAvatar size="sm" />
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-foreground">
              {companionName}
            </h2>
            <p className="flex flex-wrap items-center gap-x-2 truncate text-xs text-muted-foreground">
              <span>
                AI Companion ·{" "}
                {state.user.companionTone === "gentle"
                  ? "Gentle & reflective"
                  : "Direct & structured"}
              </span>
              <StatusPill status={status} />
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {state.energy.contributors.length > 0 && (
            <span className="mr-1 hidden text-xs text-muted-foreground tabular-nums sm:inline">
              Energy {state.energy.score}/100
            </span>
          )}
          <button
            type="button"
            onClick={() => setMemoryOpen((v) => !v)}
            aria-expanded={memoryOpen}
            aria-label={`What ${companionName} remembers`}
            title={`What ${companionName} remembers`}
            className={cn(
              "flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              memoryOpen && "bg-muted text-foreground"
            )}
          >
            <BrainCircuit className="size-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => void newConversation()}
            aria-label="Start fresh conversation"
            title="Start fresh conversation"
            className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <RotateCcw className="size-4" />
          </button>
        </div>
      </div>

      {(status.kind === "fallback" || status.kind === "unavailable" || status.kind === "local") && (
        <p role="status" className="mx-4 mb-1 rounded-2xl border border-border/70 bg-card/70 px-4 py-2.5 text-xs leading-relaxed text-muted-foreground sm:mx-6">
          {status.kind === "local"
            ? "Local preview: Aura isn't connected to a backend here, so replies are placeholders and no actions are taken. Conversations are saved on this device."
            : status.kind === "fallback"
              ? "Aura's full model is offline right now, so she's in fallback mode — replies will be simpler, but she can still help with your habits, to-dos and journal."
              : "Couldn't check Aura's connection just now. Chat may still work — if a message fails, you'll see why here."}
        </p>
      )}

      {/* Memory drawer */}
      <AnimatePresence>
        {memoryOpen && (
          <motion.aside
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            aria-label={`What ${companionName} remembers`}
            className="absolute top-16 right-4 z-30 max-h-[calc(100%-9rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl border border-border bg-popover p-5 text-popover-foreground shadow-xl sm:right-6"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">
                  What {companionName} remembers
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Goals, preferences and patterns shaping replies.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemoryOpen(false)}
                aria-label="Close memory panel"
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            <UserMemoryPanel />
          </motion.aside>
        )}
      </AnimatePresence>

      <div className="flex min-h-0 flex-1">
        {/* Conversation sidebar (desktop) */}
        <aside
          aria-label="Conversation history"
          className="hidden w-64 shrink-0 border-r border-border/60 md:block"
        >
          {conversationList}
        </aside>

        {/* Conversation sidebar (mobile overlay) */}
        <AnimatePresence>
          {listOpen && (
            <motion.aside
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              aria-label="Conversation history"
              className="absolute top-16 left-4 z-30 max-h-[calc(100%-9rem)] w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-border bg-popover text-popover-foreground shadow-xl md:hidden"
            >
              {conversationList}
            </motion.aside>
          )}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Conversation */}
          <div
            ref={messagesContainerRef}
            className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6"
          >
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col">
              {loading ? (
                <p className="py-10 text-sm text-muted-foreground" role="status">
                  Loading your conversations…
                </p>
              ) : isEmpty ? (
                <div className="flex flex-1 flex-col justify-center py-10">
                  <AuraAvatar size="lg" />
                  <h3 className="font-editorial mt-6 text-3xl leading-tight font-medium tracking-tight text-balance text-foreground sm:text-4xl">
                    {state.user.firstName
                      ? `Hello, ${state.user.firstName}.`
                      : "Hello."}{" "}
                    <span className="text-muted-foreground">
                      What&apos;s on your mind?
                    </span>
                  </h3>
                  <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
                    Talk through your day, a stuck habit, or tomorrow&apos;s one
                    small step. {companionName} answers with your habits, energy
                    and reflections in mind — and can add habits, to-dos and
                    journal entries for you when you ask.
                  </p>
                  <div className="mt-8 grid gap-2 sm:grid-cols-2">
                    {SUGGESTED_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => void send(starter)}
                        className="group flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card/60 px-4 py-3.5 text-left text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-card"
                      >
                        {starter}
                        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-7 py-6">
                  <AnimatePresence initial={false}>
                    {messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, ease: "easeOut" }}
                          className={cn(
                            "flex",
                            isUser ? "justify-end" : "justify-start gap-3"
                          )}
                        >
                          {!isUser && <AuraAvatar size="sm" className="mt-1" />}
                          <div
                            className={cn(
                              "flex flex-col gap-2",
                              isUser
                                ? "max-w-[85%] items-end sm:max-w-[75%]"
                                : "min-w-0 flex-1 items-start"
                            )}
                          >
                            {isUser ? (
                              <div className="rounded-3xl rounded-br-lg bg-muted px-4.5 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-foreground">
                                {msg.content}
                              </div>
                            ) : (
                              <div className="max-w-none pt-1 text-[15px] leading-relaxed whitespace-pre-wrap text-foreground">
                                {msg.content}
                              </div>
                            )}

                            {!isUser && msg.structuredCard && (
                              <div className="mt-1 w-full max-w-xl border-l-2 border-primary/50 pl-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                    <Sparkles className="size-3.5 text-primary" />
                                    {msg.structuredCard.title}
                                  </span>
                                  <span className="text-xs font-medium text-muted-foreground">
                                    {msg.structuredCard.badge}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                                  {msg.structuredCard.summary}
                                </p>
                                <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                                  {msg.structuredCard.metrics.map((m) => (
                                    <div key={m.label}>
                                      <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">{m.label}</dt>
                                      <dd className="text-sm font-semibold text-foreground tabular-nums">{m.value}</dd>
                                    </div>
                                  ))}
                                </dl>
                                {msg.structuredCard.actionLabel && msg.structuredCard.actionHref && (
                                  <Link href={msg.structuredCard.actionHref}
                                    className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-atomica-deep-rose hover:underline">
                                    {msg.structuredCard.actionLabel}
                                    <ArrowUpRight className="size-3.5" />
                                  </Link>
                                )}
                              </div>
                            )}

                            {!isUser && msg.actions.length > 0 && (
                              <ul className="space-y-1.5" aria-label="Actions Aura took">
                                {msg.actions.map((action, i) => (
                                  <ActionRow key={`${msg.id}-action-${i}`} action={action} />
                                ))}
                              </ul>
                            )}

                            {!isUser && msg.suggestedFollowUp && (
                              <button
                                type="button"
                                onClick={() => void send(msg.suggestedFollowUp as string)}
                                className="rounded-full border border-border px-3.5 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-card"
                              >
                                {msg.suggestedFollowUp}
                              </button>
                            )}

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              <span>{isUser ? state.user.firstName : companionName}</span>
                              {msg.createdAt && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatTime(msg.createdAt)}</span>
                                </>
                              )}
                              {!isUser && (
                                <FeedbackButtons
                                  targetType="message"
                                  targetId={msg.id}
                                  label="response"
                                />
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {pendingAction && (
                    <div
                      role="alertdialog"
                      aria-label="Confirm action"
                      className="border-l-2 border-primary/60 py-1 pl-4"
                    >
                      <p className="text-sm leading-relaxed text-foreground">
                        {pendingAction.summary}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        This needs your confirmation before anything changes.
                        {pendingAction.expiresAt &&
                          ` Expires ${formatTime(pendingAction.expiresAt)}.`}
                      </p>
                      <div className="mt-3 flex gap-2">
                        <Button
                          type="button" size="sm" disabled={pendingBusy}
                          onClick={() => void resolvePending(true)}
                          className="rounded-full"
                        >
                          {pendingBusy ? "Working…" : "Confirm"}
                        </Button>
                        <Button
                          type="button" size="sm" variant="outline" disabled={pendingBusy}
                          onClick={() => void resolvePending(false)}
                          className="rounded-full"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {actionNote && (
                    <p role="status" className="border-l-2 border-atomica-sage/60 py-1 pl-4 text-sm text-foreground">
                      {actionNote}
                    </p>
                  )}

                  {sending && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-center gap-3"
                      aria-live="polite"
                    >
                      <AuraAvatar size="sm" />
                      <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                        {companionName} is reflecting
                        <span className="flex gap-1" aria-hidden="true">
                          <span className="size-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.2s]" />
                          <span className="size-1.5 animate-bounce rounded-full bg-secondary [animation-delay:-0.1s]" />
                          <span className="size-1.5 animate-bounce rounded-full bg-primary" />
                        </span>
                      </span>
                    </motion.div>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                    >
                      <span className="inline-flex items-center gap-2">
                        <TriangleAlert className="size-4 shrink-0" /> {error}
                      </span>
                      {lastSent && (
                        <Button
                          type="button" size="sm" variant="outline"
                          onClick={() => {
                            const text = lastSent;
                            setInput("");
                            if (text) void send(text);
                          }}
                          className="rounded-full"
                        >
                          <RotateCcw className="size-3.5" /> Try again
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Composer */}
          <div
            className={cn(
              "px-4 pb-4 transition-all duration-500 ease-out motion-reduce:transition-none sm:px-6 sm:pb-6",
              isEmpty && !input.trim() ? "-translate-y-[10vh]" : "translate-y-0"
            )}
          >
            <div className="mx-auto w-full max-w-3xl">
              {voiceActive && (
                <div className="mb-2 flex items-center justify-between px-2 text-xs text-atomica-deep-rose">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="size-2 animate-ping rounded-full bg-primary" />
                    Voice input preview active (UI only)
                  </span>
                  <button
                    type="button"
                    onClick={() => setVoiceActive(false)}
                    className="font-semibold underline"
                  >
                    Stop
                  </button>
                </div>
              )}
              <form
                ref={formRef}
                onSubmit={handleSend}
                className="flex items-end gap-2 rounded-[28px] border border-primary/25 bg-card/85 p-2 shadow-[0_18px_50px_-18px_rgba(122,46,63,0.55)] backdrop-blur-md transition-colors focus-within:border-primary/60"
              >
                <label htmlFor={inputId} className="sr-only">
                  Message {companionName}
                </label>
                <textarea
                  id={inputId}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={`Message ${companionName}…`}
                  rows={1}
                  className="max-h-36 min-h-11 flex-1 resize-none bg-transparent px-3.5 py-2.5 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
                />
                <button
                  type="button"
                  onClick={() => setVoiceActive((v) => !v)}
                  aria-pressed={voiceActive}
                  aria-label="Voice input (UI only)"
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors",
                    voiceActive
                      ? "bg-primary/15 text-atomica-deep-rose"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Mic className={cn("size-5", voiceActive && "animate-pulse")} />
                </button>
                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  aria-label="Send message"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-85 disabled:opacity-30"
                >
                  <ArrowUp className="size-5" />
                </button>
              </form>
              <p className="mt-2.5 text-center text-[11px] text-muted-foreground">
                Enter to send · Shift + Enter for a new line
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StatusPill({ status }: { status: StatusState }) {
  if (status.kind === "loading") {
    return <span className="text-muted-foreground">· Checking connection…</span>;
  }
  if (status.kind === "local") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground" />
        Local preview · not connected
      </span>
    );
  }
  if (status.kind === "connected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-atomica-sage/14 px-2 py-0.5 font-medium text-atomica-sage">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-atomica-sage" />
        Connected{status.status.model ? ` · ${status.status.model}` : ""}
      </span>
    );
  }
  if (status.kind === "fallback") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2 py-0.5 font-medium text-atomica-deep-rose">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
        Fallback mode · actions still work
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground" />
      Connection unknown
    </span>
  );
}

function ActionRow({ action }: { action: AuraAction }) {
  const ok = /^(done|completed|success|ok|applied)$/i.test(action.status);
  const failed = /fail|error/i.test(action.status);
  return (
    <li
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium",
        ok
          ? "bg-atomica-sage/14 text-atomica-sage"
          : failed
            ? "bg-destructive/12 text-destructive"
            : "bg-muted text-muted-foreground"
      )}
    >
      {ok ? <Check className="size-3.5" /> : failed ? <TriangleAlert className="size-3.5" /> : null}
      <span>{action.summary}</span>
      <span className="capitalize opacity-80">· {action.status}</span>
    </li>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}

function friendlyAuraError(err: unknown): string {
  const e = normalizeUnknownError(err);
  if (e.status === 404) {
    return "Aura's conversation service isn't on the server yet (404) — the backend needs the latest deploy. Nothing was sent.";
  }
  return e.message;
}
