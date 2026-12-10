"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Menu, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "cn";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAtomica } from "@/context/atomica-context";

const MOTIVATIONAL_LINES = [
  "Small deliberate choices today compound quietly into who you become.",
  "Protect your morning calm—consistency beats intensity every single week.",
  "Notice your energy before pushing harder; sustainable rhythm wins.",
];

interface TopHeaderProps {
  onOpenMobileNav: () => void;
  mobileNavOpen: boolean;
  pageTitle?: string;
  pageSubtitle?: string;
}

export function TopHeader({
  onOpenMobileNav,
  mobileNavOpen,
  pageTitle,
  pageSubtitle,
}: TopHeaderProps) {
  const { state, markNotificationsRead } = useAtomica();
  const [notifOpen, setNotifOpen] = useState(false);
  const [dateInfo, setDateInfo] = useState<{
    greeting: string;
    formattedDate: string;
    lineIdx: number;
  }>({
    greeting: "Good afternoon",
    formattedDate: "Thursday, December 10",
    lineIdx: 0,
  });

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const now = new Date();
    const hour = now.getHours();
    const greeting =
      hour < 12
        ? "Good morning"
        : hour < 17
          ? "Good afternoon"
          : "Good evening";
    const formattedDate = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(now);
    const lineIdx = now.getDate() % MOTIVATIONAL_LINES.length;
    setDateInfo({ greeting, formattedDate, lineIdx });
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotifOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [notifOpen]);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => n.unread).length,
    [state.notifications]
  );

  return (
    <header className="flex flex-wrap items-start justify-between gap-4 pb-6">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          aria-expanded={mobileNavOpen}
          aria-controls="mobile-navigation-drawer"
          className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-xs transition-colors hover:bg-secondary lg:hidden"
        >
          <Menu className="size-5" />
        </button>

        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {dateInfo.formattedDate}
          </p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-foreground sm:text-[1.85rem]">
            {pageTitle ?? `${dateInfo.greeting}, ${state.user.firstName}`}
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            {pageSubtitle ?? MOTIVATIONAL_LINES[dateInfo.lineIdx]}
          </p>
        </div>
      </div>

      {/* Actions: Notification Popover + Avatar */}
      <div className="flex items-center gap-2.5 self-center sm:self-start">
        <div ref={panelRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
            aria-expanded={notifOpen}
            className="relative flex size-10 items-center justify-center rounded-xl border border-border bg-card text-foreground/85 shadow-xs transition-colors hover:bg-secondary hover:text-foreground"
          >
            <Bell className="size-[18px]" />
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-2.5 right-2.5 size-2 rounded-full bg-atomica-terracotta ring-2 ring-card"
              />
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                role="dialog"
                aria-label="Notifications"
                className="absolute right-0 z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" />
                    <span className="text-sm font-semibold">Gentle nudges</span>
                  </div>
                  {unreadCount > 0 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={markNotificationsRead}
                      className="text-xs text-primary"
                    >
                      <CheckCheck className="size-3.5" />
                      Mark read
                    </Button>
                  )}
                </div>

                <ul className="space-y-2">
                  {state.notifications.map((n) => (
                    <li
                      key={n.id}
                      className={cn(
                        "rounded-xl border p-2.5 text-xs transition-colors",
                        n.unread
                          ? "border-primary/25 bg-primary/8"
                          : "border-border/60 bg-muted/40"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {n.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {n.timeAgo}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-muted-foreground">
                        {n.body}
                      </p>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <Link
          href="/settings"
          aria-label={`Profile settings for ${state.user.fullName}`}
          className="flex items-center gap-2.5 rounded-full border border-border bg-card py-1 pr-3 pl-1 shadow-xs transition-colors hover:bg-secondary/70"
        >
          <Avatar className="size-8 ring-1 ring-atomica-rose/35">
            <AvatarFallback className="bg-atomica-burgundy text-xs font-semibold text-[#fbf7f4]">
              {state.user.initials}
            </AvatarFallback>
          </Avatar>
          <span className="hidden text-sm font-medium text-foreground sm:inline">
            {state.user.firstName}
          </span>
        </Link>
      </div>
    </header>
  );
}
