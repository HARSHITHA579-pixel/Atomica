"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "cn";
import { useAtomica } from "@/context/atomica-context";

interface ThemeToggleProps {
  collapsed?: boolean;
  className?: string;
}

export function ThemeToggle({ collapsed = false, className }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme, hydrated } = useAtomica();
  const isDark = !hydrated || resolvedTheme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={!isDark}
      className={cn(
        "group relative flex w-full items-center gap-3 rounded-xl border border-border/80 bg-secondary/50 px-3 py-2 text-xs font-medium text-foreground/90 transition-colors hover:bg-secondary",
        collapsed && "justify-center px-0",
        className
      )}
    >
      <span className="relative flex size-5 shrink-0 items-center justify-center overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="moon"
              initial={{ y: -8, opacity: 0, rotate: -20 }}
              animate={{ y: 0, opacity: 1, rotate: 0 }}
              exit={{ y: 8, opacity: 0, rotate: 20 }}
              transition={{ duration: 0.18 }}
              className="flex items-center justify-center text-atomica-purple"
            >
              <Moon className="size-4" />
            </motion.span>
          ) : (
            <motion.span
              key="sun"
              initial={{ y: -8, opacity: 0, rotate: -20 }}
              animate={{ y: 0, opacity: 1, rotate: 0 }}
              exit={{ y: 8, opacity: 0, rotate: 20 }}
              transition={{ duration: 0.18 }}
              className="flex items-center justify-center text-atomica-amber"
            >
              <Sun className="size-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      {!collapsed && (
        <>
          <span className="flex-1 text-left">
            {isDark ? "Midnight Dark" : "Warm Light"}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors",
              isDark ? "bg-primary/25 justify-end" : "bg-primary/20 justify-start"
            )}
          >
            <span className="size-4 rounded-full bg-primary shadow-sm transition-transform" />
          </span>
        </>
      )}
    </button>
  );
}
