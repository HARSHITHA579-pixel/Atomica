"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export type MuseState = "idle" | "wave" | "celebrate" | "point";

/**
 * Atomica's muse: a small glowing burgundy / dusty-rose orb with a calm
 * face. Inline SVG + CSS only. States: idle (gentle bob + blink), wave,
 * celebrate (arms up, sparkles), point (one arm extended toward the
 * anchor). All movement is CSS transform/opacity and is disabled by the
 * global prefers-reduced-motion rule in globals.css (static orb).
 */
export function MuseCharacter({
  state = "idle",
  size = 72,
  className,
  label,
}: {
  state?: MuseState;
  size?: number;
  className?: string;
  label?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const bodyId = `muse-body-${uid}`;
  const glowId = `muse-glow-${uid}`;

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("muse-orb inline-block shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 120 120" className="size-full overflow-visible">
        <defs>
          <radialGradient id={bodyId} cx="38%" cy="30%" r="80%">
            <stop offset="0%" stopColor="#f3cdd2" />
            <stop offset="42%" stopColor="#c87983" />
            <stop offset="78%" stopColor="#8a4356" />
            <stop offset="100%" stopColor="#5e2a3a" />
          </radialGradient>
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#c87983" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#c87983" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="60" cy="62" r="52" fill={`url(#${glowId})`} className="muse-glow" />

        <g className={cn("muse-bob", state === "celebrate" && "muse-celebrate-bob")}>
          {/* arms (behind body) */}
          {state === "celebrate" ? (
            <>
              <path d="M28 66 Q12 52 14 34" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" className="muse-arm-up-l" />
              <path d="M92 66 Q108 52 106 34" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" className="muse-arm-up-r" />
            </>
          ) : state === "wave" ? (
            <>
              <path d="M28 70 Q16 78 14 88" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" />
              <path d="M92 64 Q106 54 104 38" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" className="muse-arm-wave" />
            </>
          ) : state === "point" ? (
            <>
              <path d="M28 70 Q16 78 14 88" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" />
              <path d="M92 68 Q106 66 114 58" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" className="muse-arm-point" />
            </>
          ) : (
            <>
              <path d="M28 70 Q16 78 14 88" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" />
              <path d="M92 70 Q104 78 106 88" fill="none" stroke="#8a4356" strokeWidth="7" strokeLinecap="round" />
            </>
          )}

          {/* body */}
          <circle cx="60" cy="62" r="36" fill={`url(#${bodyId})`} stroke="#2b1620" strokeOpacity="0.35" strokeWidth="1.6" />
          <ellipse cx="46" cy="42" rx="14" ry="9" fill="#f6e7d8" opacity="0.55" transform="rotate(-24 46 42)" />
          {/* burgundy/maroon garment with terracotta trim + dusty-rose stitch */}
          <path d="M27.5 76 Q60 92 92.5 76 Q88 94 60 98 Q32 94 27.5 76Z" fill="#5e2a3a" />
          <path d="M27.5 76 Q60 92 92.5 76" fill="none" stroke="#c96f4a" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M34 84 Q60 96 86 84" fill="none" stroke="#e9c7cc" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" opacity="0.85" />

          {/* terracotta bow with warm-cream centre (Atomica palette) */}
          <g className="muse-bow">
            <path d="M62 24 L48 15 Q44 24 48 31Z" fill="#c96f4a" stroke="#2b1620" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M64 24 L78 15 Q82 24 78 31Z" fill="#c96f4a" stroke="#2b1620" strokeWidth="1.6" strokeLinejoin="round" />
            <circle cx="63" cy="23" r="4.4" fill="#f6e7d8" stroke="#2b1620" strokeWidth="1.6" />
          </g>

          {/* face */}
          <g className="muse-eyes">
            {state === "celebrate" ? (
              <>
                <path d="M42 60 Q47 54 52 60" fill="none" stroke="#2b1620" strokeWidth="3.4" strokeLinecap="round" />
                <path d="M68 60 Q73 54 78 60" fill="none" stroke="#2b1620" strokeWidth="3.4" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="47" cy="59" r="3.6" fill="#2b1620" />
                <circle cx="73" cy="59" r="3.6" fill="#2b1620" />
                <circle cx="48.4" cy="57.6" r="1.2" fill="#f6e7d8" />
                <circle cx="74.4" cy="57.6" r="1.2" fill="#f6e7d8" />
              </>
            )}
          </g>
          <ellipse cx="39" cy="69" rx="5.5" ry="3.4" fill="#e9a7ae" opacity="0.75" />
          <ellipse cx="81" cy="69" rx="5.5" ry="3.4" fill="#e9a7ae" opacity="0.75" />
          {state === "celebrate" ? (
            <path d="M52 70 Q60 79 68 70 Q60 74 52 70Z" fill="#2b1620" />
          ) : (
            <path d="M53 70 Q60 76 67 70" fill="none" stroke="#2b1620" strokeWidth="3" strokeLinecap="round" />
          )}
        </g>

        {state === "celebrate" && (
          <g className="muse-sparkles" fill="#f6e7d8">
            <path d="M18 26 l2.2 5.4 5.4 2.2 -5.4 2.2 -2.2 5.4 -2.2 -5.4 -5.4 -2.2 5.4 -2.2Z" />
            <path d="M100 18 l1.8 4.4 4.4 1.8 -4.4 1.8 -1.8 4.4 -1.8 -4.4 -4.4 -1.8 4.4 -1.8Z" />
            <circle cx="104" cy="84" r="3" fill="#c96f4a" />
            <circle cx="14" cy="78" r="2.6" fill="#e9c7cc" />
            <circle cx="60" cy="6" r="2.4" fill="#c96f4a" />
          </g>
        )}
        {state === "point" && (
          <g className="muse-sparkles" fill="#f6e7d8">
            <path d="M108 44 l1.8 4.4 4.4 1.8 -4.4 1.8 -1.8 4.4 -1.8 -4.4 -4.4 -1.8 4.4 -1.8Z" />
          </g>
        )}
      </svg>
    </span>
  );
}
