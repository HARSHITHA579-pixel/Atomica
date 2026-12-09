"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Mic,
  Send,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "cn";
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
  const {
    state,
    sendCompanionMessage,
    draftCompanionPrompt,
    setDraftCompanionPrompt,
  } = useAtomica();
  const [input, setInput] = useState("");
  const [voiceActive, setVoiceActive] = useState(false);
  const [mobileMemoryOpen, setMobileMemoryOpen] = useState(false);
  const inputId = useId();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (draftCompanionPrompt) {
      setInput(draftCompanionPrompt);
      setDraftCompanionPrompt(null);
    }
  }, [draftCompanionPrompt, setDraftCompanionPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.chatMessages.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendCompanionMessage(input);
    setInput("");
    setVoiceActive(false);
  };

  const handleStarterClick = (starter: string) => {
    sendCompanionMessage(starter);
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
          className="atomica-card relative flex h-[min(76dvh,740px)] min-h-[540px] flex-col overflow-hidden lg:col-span-8"
        >
          {/* Companion Identity Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-card/90 px-5 py-4 backdrop-blur-xs">
            <div className="flex items-center gap-3.5">
              <AuraAvatar size="md" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">
                    {state.user.companionName}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-atomica-emerald/14 px-2.5 py-0.5 text-[11px] font-medium text-atomica-emerald">
                    <span className="size-1.5 rounded-full bg-atomica-emerald" />
                    Present &amp; listening
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Personal growth friend • {state.user.companionTone === "gentle" ? "Gentle & reflective" : "Direct & structured"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/60 px-3 py-1 text-xs font-medium text-foreground tabular-nums">
                <Zap className="size-3.5 text-primary" />
                Energy ~{state.energy.score}/100
              </span>
            </div>
          </div>

          {/* Conversation History */}
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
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
                      <Avatar className="mt-0.5 size-8 shrink-0 ring-1 ring-primary/25">
                        <AvatarFallback className="bg-secondary text-[11px] font-semibold text-foreground">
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
                          "rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs",
                          isUser
                            ? "rounded-tr-sm bg-gradient-to-br from-atomica-violet to-atomica-blue text-white"
                            : "rounded-tl-sm border border-border/80 bg-muted/45 text-foreground"
                        )}
                      >
                        {msg.text}
                      </div>

                      {/* Structured AI Insight Card inside message */}
                      {!isUser && msg.structuredCard && (
                        <div className="w-full rounded-2xl border border-primary/25 bg-card/90 p-4 shadow-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                              <Sparkles className="size-3.5" />
                              {msg.structuredCard.title}
                            </span>
                            <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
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
                      </div>

                      {!isUser && msg.suggestedFollowUp && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStarterClick(msg.suggestedFollowUp!)
                          }
                          className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/18"
                        >
                          {msg.suggestedFollowUp}
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
            <div ref={bottomRef} />
          </div>

          {/* Suggested Conversation Starters Strip + Input */}
          <div className="border-t border-border/80 bg-card/90 p-4 space-y-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {SUGGESTED_STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => handleStarterClick(starter)}
                  className="shrink-0 rounded-full border border-border/80 bg-muted/45 px-3 py-1.5 text-xs font-medium text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                >
                  {starter}
                </button>
              ))}
            </div>

            {voiceActive && (
              <div className="flex items-center justify-between rounded-xl border border-atomica-rose/30 bg-atomica-rose/10 px-3.5 py-2 text-xs text-atomica-rose">
                <span className="flex items-center gap-2 font-medium">
                  <span className="size-2 animate-ping rounded-full bg-atomica-rose" />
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
                className="h-11 flex-1 rounded-xl bg-muted/40 px-4 text-sm"
              />
              <button
                type="button"
                onClick={() => setVoiceActive((v) => !v)}
                aria-pressed={voiceActive}
                aria-label="Voice input (UI only)"
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-xl border transition-colors",
                  voiceActive
                    ? "border-atomica-rose/40 bg-atomica-rose/14 text-atomica-rose"
                    : "border-border bg-secondary/60 text-muted-foreground hover:text-foreground"
                )}
              >
                <Mic className={cn("size-4", voiceActive && "animate-pulse")} />
              </button>
              <Button
                type="submit"
                disabled={!input.trim()}
                className="h-11 rounded-xl px-4"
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
