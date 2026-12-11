"use client";

import React, { useMemo } from "react";
import { motion } from "framer-motion";
import { HeartHandshake, Repeat, Target } from "lucide-react";
import { useAtomica } from "@/context/atomica-context";

interface RememberBoxItem {
  id: string;
  category: "Goal" | "Preference" | "Pattern";
  text: string;
  icon: React.ElementType;
}

export function UserMemoryPanel() {
  const { state } = useAtomica();
  const { memory, user } = state;

  const rememberItems = useMemo<RememberBoxItem[]>(() => {
    const items: RememberBoxItem[] = [
      ...memory.goals.slice(0, 2).map((text, i) => ({
        id: `goal-${i}-${text}`,
        category: "Goal" as const,
        text,
        icon: Target,
      })),
      ...memory.preferences.slice(0, 2).map((text, i) => ({
        id: `pref-${i}-${text}`,
        category: "Preference" as const,
        text,
        icon: HeartHandshake,
      })),
      ...memory.recurringPatterns.slice(0, 1).map((text, i) => ({
        id: `pat-${i}-${text}`,
        category: "Pattern" as const,
        text,
        icon: Repeat,
      })),
    ];
    return items;
  }, [memory.goals, memory.preferences, memory.recurringPatterns]);

  return (
    <aside
      aria-label="What Aura remembers"
      className="space-y-3.5 py-1"
    >
      {rememberItems.map((item, idx) => {
        const Icon = item.icon;
        return (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: [0, -4, 0] }}
            transition={{
              opacity: { duration: 0.3, delay: idx * 0.06 },
              y: {
                duration: 4.2 + (idx % 3) * 0.6,
                repeat: Infinity,
                ease: "easeInOut",
                delay: idx * 0.45,
              },
            }}
            className="blush-gradient-card relative overflow-hidden p-4 shadow-md"
          >
            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Icon className="size-3.5" />
                  {user.companionName} remembers
                </span>
                <span className="rounded-full bg-white/22 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                  {item.category}
                </span>
              </div>

              <p className="text-sm leading-snug font-semibold text-white">
                {item.text}
              </p>
            </div>
          </motion.div>
        );
      })}
    </aside>
  );
}
