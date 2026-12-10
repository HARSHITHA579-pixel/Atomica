"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";

interface JournalCalendarProps {
  year: number;
  month: number; // 0-indexed (11 = Dec)
  selectedDate: string | null;
  entryDates: Set<string>;
  onSelectDate: (dateKey: string | null) => void;
  onChangeMonth: (delta: number) => void;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function JournalCalendar({
  year,
  month,
  selectedDate,
  entryDates,
  onSelectDate,
  onChangeMonth,
}: JournalCalendarProps) {
  const [todayKey, setTodayKey] = useState("2026-12-10");

  useEffect(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    setTodayKey(`${yyyy}-${mm}-${dd}`);
  }, []);
  const { monthLabel, cells } = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startOffset = firstDay.getDay();

    const label = new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
    }).format(firstDay);

    const grid: ({ day: number; dateKey: string } | null)[] = [];
    for (let i = 0; i < startOffset; i++) {
      grid.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      grid.push({ day: d, dateKey: `${year}-${mm}-${dd}` });
    }
    return { monthLabel: label, cells: grid };
  }, [year, month]);

  return (
    <div className="atomica-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarDays className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">
            {monthLabel}
          </h2>
        </div>

        <div className="flex items-center gap-1">
          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="mr-1 rounded-lg px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
            >
              All dates
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeMonth(-1)}
            aria-label="Previous month"
            className="flex size-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(1)}
            aria-label="Next month"
            className="flex size-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="py-1 text-[11px] font-medium text-muted-foreground"
          >
            {wd}
          </div>
        ))}

        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} className="h-9" />;
          }
          const hasEntry = entryDates.has(cell.dateKey);
          const isSelected = selectedDate === cell.dateKey;
          const isToday = cell.dateKey === todayKey;

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() =>
                onSelectDate(isSelected ? null : cell.dateKey)
              }
              aria-pressed={isSelected}
              aria-label={`${cell.dateKey}${hasEntry ? ", has journal entry" : ""}`}
              className={cn(
                "relative flex h-9 flex-col items-center justify-center rounded-xl text-xs font-medium transition-all tabular-nums",
                isSelected
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : isToday
                    ? "border border-primary/40 bg-primary/10 text-primary"
                    : "text-foreground/85 hover:bg-muted/70"
              )}
            >
              <span>{cell.day}</span>
              {hasEntry && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-1 rounded-full",
                    isSelected ? "bg-primary-foreground" : "bg-atomica-terracotta"
                  )}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
