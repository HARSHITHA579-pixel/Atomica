"use client";

import React from "react";
import { cn } from "cn";

export function AuraAvatar({
  size = "md",
  className,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dim =
    size === "sm"
      ? "size-8 rounded-xl"
      : size === "lg"
        ? "size-12 rounded-2xl"
        : "size-10 rounded-2xl";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex shrink-0 items-center justify-center bg-gradient-to-br from-atomica-violet via-atomica-purple to-atomica-blue text-white shadow-sm ring-1 ring-white/15",
        dim,
        className
      )}
    >
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="size-[62%]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="14" cy="14" r="4.2" fill="currentColor" fillOpacity="0.95" />
        <ellipse
          cx="14"
          cy="14"
          rx="10"
          ry="4.5"
          transform="rotate(-28 14 14)"
          stroke="currentColor"
          strokeOpacity="0.85"
          strokeWidth="1.5"
        />
        <ellipse
          cx="14"
          cy="14"
          rx="10"
          ry="4.5"
          transform="rotate(34 14 14)"
          stroke="currentColor"
          strokeOpacity="0.55"
          strokeWidth="1.3"
        />
      </svg>
    </div>
  );
}
