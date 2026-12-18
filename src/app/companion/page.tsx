"use client";

import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AuthGuard } from "@/components/auth/auth-guard";
import { AuraAvatar } from "@/components/companion/aura-avatar";
import { UserMemoryPanel } from "@/components/companion/user-memory-panel";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAtomica } from "@/context/atomica-context";

const SUGGESTED_STARTERS = [
  "Help me understand my day.",
  "Why am I struggling with consistency?",
  "What should I improve tomorrow?",
  "I'm feeling unproductive today.",
];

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
    dataMode,
    sendCompanionMessage,
    clearCompanionThread,
    isCompanionTyping,
    companionTimedOut,
    retryLastCompanionMessage,
    draftCompanionPrompt,
    setDraftCompanionPrompt,
  } = useAtomica();
  const [input, setInput] = useState(() => draftCompanionPrompt ?? "");
  const [voiceActive, setVoiceActive] = useState(false);
  const [mobileMemoryOpen, setMobileMemoryOpen] = useState(false);
  // TODO: Wire companion message thumbs-up/down feedback to a future POST /v1/ai/feedback endpoint
  const [feedbackByMsgId, setFeedbackByMsgId] = useState<
    Record<string, "up" | "down">
  >({});
  const inputId = useId();
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const didMountScrollRef = useRef(false);

  useEffect(() => {
    if (draftCompanionPrompt) {
      setDraftCompanionPrompt(null);
    }
  }, [draftCompanionPrompt, setDraftCompanionPrompt]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (!didMountScrollRef.current) {
      didMountScrollRef.current = true;
      el.scrollTop = el.scrollHeight;
      return;
    }
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [state.chatMessages.length, isCompanionTyping]);

  const handleSend = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendCompanionMessage(input);
    setInput("");
    setVoiceActive(false);
  };

  const handleStarterClick = (starter: string) => {
    sendCompanionMessage(starter);
  };

  const toggleFeedback = (msgId: string, vote: "up" | "down") => {
    // TODO: Send feedback payload { messageId: msgId, vote } to future POST /v1/ai/feedback endpoint
    setFeedbackByMsgId((prev) => {
      if (prev[msgId] === vote) {
        const next = { ...prev };
        delete next[msgId];
        return next;
      }
      return { ...prev, [msgId]: vote };
    });
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Mobile/Tablet toggle for User Memory Panel */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setMobileMemoryOpen((v) => !v)}
          aria-expanded={mobileMemoryOpen}
          className="atomica-card flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-foreground"
        >
          <span className="flex items-center gap-2">
            <BrainCircuit className="size-4 text-primary" />
            What {state.user.companionName} Remembers (Goals &amp; Patterns)
          </span>
          {mobileMemoryOpen ? (
            <ChevronUp className="size-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" />
          )}
        </button>
        <AnimatePresence>
          {mobileMemoryOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3 overflow-hidden"
            >
              <UserMemoryPanel />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Conversational Chat Surface */}
        <section
          aria-label="Conversation with AI Companion"
          className="atomica-card relative flex h-[calc(100dvh-13.5rem)] min-h-[460px] flex-col overflow-hidden sm:h-[min(76dvh,740px)] sm:min-h-[540px] lg:col-span-8"
        >
          {/* Companion Identity Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/75 bg-card px-5 py-4">
            <div className="flex items-center gap-3.5">
              <AuraAvatar size="md" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-editorial text-base font-semibold text-foreground">
                    {state.user.companionName}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-atomica-sage/15 px-2.5 py-0.5 text-[11px] font-medium text-atomica-sage">
                    <span className="size-1.5 rounded-full bg-atomica-sage" />
                    Here with you
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Personal growth friend • {state.user.companionTone === "gentle" ? "Gentle & reflective" : "Direct & structured"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground sm:inline-flex">
                {dataMode === "api" ? "Connected" : "Simulated preview"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/75 px-3 py-1 text-xs font-medium text-foreground tabular-nums">
                <Zap className="size-3.5 text-[#FF6B6B]" />
                Energy ~{state.energy.score}/100
              </span>
              <button
                type="button"
                onClick={clearCompanionThread}
                aria-label="Start fresh conversation"
                title="Start fresh conversation"
                className="flex size-8 items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Conversation History */}
          <div
            ref={messagesContainerRef}
            className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6"
          >
            <div className="mx-auto w-fit rounded-full bg-muted/60 px-3 py-1 text-[11px] font-medium text-muted-foreground">
              Today • Synced with your habits &amp; reflections
            </div>

            <AnimatePresence initial={false}>
              {state.chatMessages.map((msg) => {
                const isUser = msg.sender === "user";
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.24, ease: "easeOut" }}
                    className={cn(
                      "flex gap-3",
                      isUser ? "flex-row-reverse" : "flex-row"
                    )}
                  >
                    {isUser ? (
                      <Avatar className="mt-0.5 size-8 shrink-0 ring-1 ring-[#FF6B6B]/30">
                        <AvatarFallback className="bg-gradient-to-br from-[#FF6B6B] to-[#9B9BCC] text-[11px] font-semibold text-white">
                          {state.user.initials}
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <AuraAvatar size="sm" className="mt-0.5" />
                    )}

                    <div
                      className={cn(
                        "flex max-w-[84%] flex-col gap-2 sm:max-w-[78%]",
                        isUser ? "items-end" : "items-start"
                      )}
                    >
                      <div
                        className={cn(
                          "rounded-2xl px-4 py-3 text-sm leading-relaxed",
                          isUser
                            ? "rounded-tr-sm bg-gradient-to-br from-[#FF6B6B] to-[#C87983] text-white shadow-xs"
                            : "rounded-tl-sm bg-muted/80 text-foreground"
                        )}
                      >
                        {msg.text}
                      </div>

                      {/* Structured AI Insight Card inside message */}
                      {!isUser && msg.structuredCard && (
                        <div className="w-full rounded-2xl border border-border bg-card p-4 shadow-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-editorial inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                              <Sparkles className="size-3.5 text-[#FF6B6B]" />
                              {msg.structuredCard.title}
                            </span>
                            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[10px] font-semibold text-secondary-foreground">
                              {msg.structuredCard.badge}
                            </span>
                          </div>

                          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                            {msg.structuredCard.summary}
                          </p>

                          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {msg.structuredCard.metrics.map((m) => (
                              <div
                                key={m.label}
                                className="rounded-xl border border-border/60 bg-muted/40 px-2.5 py-2"
                              >
                                <div className="text-[10px] text-muted-foreground">
                                  {m.label}
                                </div>
                                <div className="mt-0.5 text-xs font-semibold text-foreground tabular-nums">
                                  {m.value}
                                </div>
                              </div>
                            ))}
                          </div>

                          {msg.structuredCard.actionLabel &&
                            msg.structuredCard.actionHref && (
                              <div className="mt-3 pt-2 border-t border-border/60">
                                <Link
                                  href={msg.structuredCard.actionHref}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                  {msg.structuredCard.actionLabel}
                                  <ArrowUpRight className="size-3.5" />
                                </Link>
                              </div>
                            )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 px-1 text-[11px] text-muted-foreground">
                        <span>
                          {isUser
                            ? state.user.firstName
                            : state.user.companionName}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span>{msg.timestamp}</span>
                        {!isUser && (
                          <div className="ml-1 inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleFeedback(msg.id, "up")}
                              aria-pressed={feedbackByMsgId[msg.id] === "up"}
                              aria-label="Helpful response"
                              className={cn(
                                "flex size-6 items-center justify-center rounded-full transition-colors",
                                feedbackByMsgId[msg.id] === "up"
                                  ? "bg-atomica-sage/20 text-atomica-sage"
                                  : "text-muted-foreground/75 hover:bg-muted hover:text-foreground"
                              )}
                            >
                              <ThumbsUp className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleFeedback(msg.id, "down")}
                              aria-pressed={feedbackByMsgId[msg.id] === "down"}
                              aria-label="Unhelpful response"
                              className={cn(
                                "flex size-6 items-center justify-center rounded-full transition-colors",
                                feedbackByMsgId[msg.id] === "down"
                                  ? "bg-primary/18 text-atomica-deep-rose"
                                  : "text-muted-foreground/75 hover:bg-muted hover:text-foreground"
                              )}
                            >
                              <ThumbsDown className="size-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {!isUser && msg.suggestedFollowUp && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStarterClick(msg.suggestedFollowUp!)
                          }
                          className="rounded-full border border-[#FF6B6B]/25 bg-primary/10 px-3 py-1 text-xs font-medium text-atomica-deep-rose transition-colors hover:bg-primary/18"
                        >
                          {msg.suggestedFollowUp}
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {isCompanionTyping && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3"
                aria-live="polite"
              >
                <AuraAvatar size="sm" />
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-border/80 bg-muted/65 px-4 py-3 text-xs text-muted-foreground">
                  <span>{state.user.companionName} is reflecting</span>
                  <span className="flex gap-1 pl-1">
                    <span className="size-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.2s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-secondary [animation-delay:-0.1s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-primary" />
                  </span>
                </div>
              </motion.div>
            )}
            {companionTimedOut && !isCompanionTyping && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF6B6B]/30 bg-primary/10 px-4 py-3 text-xs text-foreground"
              >
                <span>
                  {state.user.companionName} took a little longer than usual while warming up. Want to try sending that again?
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={retryLastCompanionMessage}
                  className="rounded-full bg-[#FFFFFF] px-3 text-[#30202D] hover:bg-muted"
                >
                  <RotateCcw className="size-3" />
                  Try again
                </Button>
              </div>
            )}
          </div>

          {/* Suggested Conversation Starters Strip + Input */}
          <div className="border-t border-border/80 bg-card/90 p-4 space-y-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {SUGGESTED_STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => handleStarterClick(starter)}
                  className="shrink-0 rounded-full border border-border/80 bg-muted/65 px-3.5 py-1.5 text-xs font-medium text-foreground/85 transition-colors hover:border-[#FF6B6B]/40 hover:bg-primary/10 hover:text-atomica-deep-rose"
                >
                  {starter}
                </button>
              ))}
            </div>

            {voiceActive && (
              <div className="flex items-center justify-between rounded-2xl border border-[#FF6B6B]/30 bg-primary/10 px-3.5 py-2 text-xs text-atomica-deep-rose">
                <span className="flex items-center gap-2 font-medium">
                  <span className="size-2 animate-ping rounded-full bg-[#FF6B6B]" />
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

            <form onSubmit={handleSend} className="flex items-center gap-2.5">
              <label htmlFor={inputId} className="sr-only">
                Message {state.user.companionName}
              </label>
              <Input
                id={inputId}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Tell ${state.user.companionName} how today is feeling...`}
                className="h-11 flex-1 rounded-full bg-muted/55 px-4 text-sm"
              />
              <button
                type="button"
                onClick={() => setVoiceActive((v) => !v)}
                aria-pressed={voiceActive}
                aria-label="Voice input (UI only)"
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-full border transition-colors",
                  voiceActive
                    ? "border-[#FF6B6B]/40 bg-primary/14 text-atomica-deep-rose"
                    : "border-border bg-muted/70 text-muted-foreground hover:text-foreground"
                )}
              >
                <Mic className={cn("size-4", voiceActive && "animate-pulse")} />
              </button>
              <Button
                type="submit"
                disabled={!input.trim()}
                className="h-11 rounded-full px-5"
              >
                <Send className="size-4" />
                <span className="hidden sm:inline">Send</span>
              </Button>
            </form>
          </div>
        </section>

        {/* Desktop Contextual User-Memory Panel */}
        <div className="hidden lg:col-span-4 lg:block">
          <UserMemoryPanel />
        </div>
      </div>
    </div>
  );
}
