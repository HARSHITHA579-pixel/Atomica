"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { cn } from "cn";
import { AtomicaLogo } from "@/components/brand/atomica-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAtomica } from "@/context/atomica-context";

export const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/journal", label: "My Journal", icon: BookOpen },
  { href: "/companion", label: "AI Companion", icon: Sparkles },
  { href: "/habits", label: "Habits", icon: CheckCircle2 },
  { href: "/energy", label: "Energy", icon: Activity },
  { href: "/insights", label: "Insights", icon: TrendingUp },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  isMobile?: boolean;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  isMobile = false,
}: SidebarProps) {
  const pathname = usePathname();
  const { state } = useAtomica();
  const effectiveCollapsed = isMobile ? false : collapsed;

  return (
    <div
      className={cn(
        "flex h-full flex-col justify-between bg-sidebar text-sidebar-foreground select-none",
        effectiveCollapsed ? "w-[78px] px-2.5 py-5" : "w-[256px] px-4 py-5"
      )}
    >
      {/* Top Brand + Collapse */}
      <div className="space-y-6">
        <div
          className={cn(
            "flex items-center",
            effectiveCollapsed ? "justify-center" : "justify-between px-1"
          )}
        >
          <Link
            href="/"
            onClick={isMobile ? onCloseMobile : undefined}
            className="flex items-center gap-3 rounded-xl focus-visible:outline-none"
          >
            <AtomicaLogo size={34} />
            {!effectiveCollapsed && (
              <div className="flex flex-col">
                <span className="text-base font-semibold tracking-tight text-foreground">
                  Atomica
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  1% better daily
                </span>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          ) : (
            !effectiveCollapsed && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={onToggleCollapse}
                      aria-label="Collapse sidebar"
                      className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    />
                  }
                >
                  <PanelLeftClose className="size-4" />
                </TooltipTrigger>
                <TooltipContent side="right">Collapse sidebar</TooltipContent>
              </Tooltip>
            )
          )}
        </div>

        {!isMobile && effectiveCollapsed && (
          <div className="flex justify-center">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onToggleCollapse}
                    aria-label="Expand sidebar"
                    className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  />
                }
              >
                <PanelLeftOpen className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          </div>
        )}

        {/* Navigation Links */}
        <nav aria-label="Primary" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const Icon = item.icon;

            const linkEl = (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={isMobile ? onCloseMobile : undefined}
                className={cn(
                  "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  effectiveCollapsed && "justify-center px-0",
                  isActive
                    ? "text-foreground"
                    : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId={
                      isMobile ? "mobile-nav-pill" : "desktop-nav-pill"
                    }
                    transition={{
                      type: "spring",
                      stiffness: 380,
                      damping: 32,
                    }}
                    className="absolute inset-0 rounded-xl bg-sidebar-accent ring-1 ring-primary/25"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={cn(
                    "relative z-10 size-[18px] shrink-0 transition-colors",
                    isActive
                      ? "text-primary"
                      : "text-muted-foreground group-hover:text-foreground"
                  )}
                />
                {!effectiveCollapsed && (
                  <span className="relative z-10 truncate">{item.label}</span>
                )}
                {!effectiveCollapsed && item.href === "/companion" && (
                  <span className="relative z-10 ml-auto inline-flex items-center rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    Aura
                  </span>
                )}
              </Link>
            );

            if (effectiveCollapsed) {
              return (
                <Tooltip key={item.href}>
                  <TooltipTrigger render={linkEl} />
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              );
            }

            return linkEl;
          })}
        </nav>
      </div>

      {/* Bottom Theme Toggle & User Profile */}
      <div className="space-y-3 pt-4">
        <ThemeToggle collapsed={effectiveCollapsed} />

        <Link
          href="/settings"
          onClick={isMobile && mobileOpen ? onCloseMobile : undefined}
          className={cn(
            "flex items-center gap-3 rounded-2xl border border-border/70 bg-card/70 p-2.5 transition-colors hover:bg-secondary/60",
            effectiveCollapsed && "justify-center p-2"
          )}
        >
          <Avatar className="size-9 shrink-0 ring-2 ring-primary/25">
            <AvatarFallback className="bg-gradient-to-br from-atomica-violet to-atomica-blue text-xs font-semibold text-white">
              {state.user.initials}
            </AvatarFallback>
          </Avatar>
          {!effectiveCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p className="truncate text-sm font-semibold text-foreground">
                  {state.user.fullName}
                </p>
                <span className="shrink-0 rounded-full bg-atomica-emerald/15 px-1.5 py-0.5 text-[10px] font-semibold text-atomica-emerald tabular-nums">
                  {state.user.streakDays}d
                </span>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {state.user.compoundingScore} this month
              </p>
            </div>
          )}
        </Link>
      </div>
    </div>
  );
}
