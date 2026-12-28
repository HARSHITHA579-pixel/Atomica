"use client";

import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MuseCharacter, type MuseState } from "@/components/habits/muse-character";

interface AnchorRect { top: number; left: number; width: number; height: number }
interface Placement { top: number; left: number; width: number; side: "below" | "above"; arrowLeft: number }

const GAP = 14;
const MARGIN = 12;

/**
 * Animated dialog that lives OUTSIDE the form it explains: it is measured
 * against an anchor element (getBoundingClientRect), points at it with an
 * arrow + highlight ring, and glides to the next anchor with spring-like
 * easing (CSS transform transition, cubic-bezier overshoot). Position is
 * recomputed on resize and scroll (capture, so inner scroll containers
 * count). Mobile-safe: width clamps to viewport, flips above the anchor
 * when there is no room below, arrow tracks the anchor centre.
 * Reduced motion: global CSS kills transitions/animations -> static.
 */
export function AnchoredCoachmark({
  open,
  anchor,
  title,
  children,
  onClose,
  footer,
  museState = "point",
  portal = true,
  ariaLabel,
}: {
  open: boolean;
  /** Element to point at; null = centred near bottom of viewport. */
  anchor: HTMLElement | null;
  title: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  museState?: MuseState;
  /** false when rendered inside a modal dialog (avoids focus-trap inertness). */
  portal?: boolean;
  ariaLabel?: string;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<AnchorRect | null>(null);
  // When rendered inside a transformed dialog, position:fixed is relative
  // to that dialog, not the viewport — subtract its rect to compensate.
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [entered, setEntered] = useState(false);

  const measure = useCallback(() => {
    const op = cardRef.current?.offsetParent as HTMLElement | null;
    const nextOrigin = op && op !== document.body
      ? (() => { const o = op.getBoundingClientRect(); return { x: o.left, y: o.top }; })()
      : { x: 0, y: 0 };
    // Equality guards: measure() runs on every scroll/resize; unconditional
    // setState with fresh objects re-renders forever.
    setOrigin((prev) => (prev.x === nextOrigin.x && prev.y === nextOrigin.y ? prev : nextOrigin));
    if (!anchor || !document.contains(anchor)) {
      setRect((prev) => (prev === null ? prev : null));
      return;
    }
    const r = anchor.getBoundingClientRect();
    setRect((prev) =>
      prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
        ? prev
        : { top: r.top, left: r.left, width: r.width, height: r.height });
  }, [anchor]);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    const raf = requestAnimationFrame(() => setEntered(true));
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(raf);
      setEntered(false);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  useLayoutEffect(() => {
    if (!open) return;
    const cardH = cardRef.current?.offsetHeight ?? 190;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(340, vw - MARGIN * 2);
    if (!rect) {
      const next: Placement = {
        top: Math.max(MARGIN, vh - cardH - 24),
        left: Math.max(MARGIN, (vw - width) / 2),
        width, side: "above", arrowLeft: width / 2,
      };
      setPlacement((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      return;
    }
    const anchorCentre = rect.left + rect.width / 2;
    const left = Math.min(
      Math.max(MARGIN, anchorCentre - width / 2),
      Math.max(MARGIN, vw - width - MARGIN)
    );
    const belowTop = rect.top + rect.height + GAP;
    const fitsBelow = belowTop + cardH <= vh - MARGIN;
    const side = fitsBelow ? "below" : "above";
    const top = fitsBelow
      ? belowTop
      : Math.max(MARGIN, rect.top - cardH - GAP);
    const next: Placement = {
      top, left, width, side,
      arrowLeft: Math.min(Math.max(28, anchorCentre - left), width - 28),
    };
    setPlacement((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [open, rect, title, children]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const node = (
    <>
      {/* highlight ring around the anchor being explained */}
      {rect && (
        <div
          aria-hidden="true"
          className="coachmark-ring pointer-events-none fixed z-[69] rounded-2xl"
          style={{
            top: rect.top - 5 - origin.y, left: rect.left - 5 - origin.x,
            width: rect.width + 10, height: rect.height + 10,
          }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-label={ariaLabel ?? title}
        className={cn(
          "coachmark-card fixed z-[70] rounded-3xl border border-primary/30 bg-popover p-4 text-popover-foreground shadow-2xl",
          entered ? "coachmark-entered" : "coachmark-entering"
        )}
        style={
          placement
            ? {
                top: placement.top - origin.y,
                left: placement.left - origin.x,
                width: placement.width,
              }
            : { top: -9999, left: MARGIN, width: 320 }
        }
      >
        {/* arrow toward anchor */}
        {placement && rect && (
          <span
            aria-hidden="true"
            className={cn(
              "absolute size-3.5 rotate-45 border-primary/30 bg-popover",
              placement.side === "below"
                ? "-top-[8px] border-t border-l"
                : "-bottom-[8px] border-r border-b"
            )}
            style={{ left: placement.arrowLeft - 7 }}
          />
        )}
        <div className="flex items-start gap-3">
          <MuseCharacter state={museState} size={56} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close guide"
                className="-mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              {children}
            </div>
            {footer && <div className="mt-3">{footer}</div>}
          </div>
        </div>
      </div>
    </>
  );

  return portal ? createPortal(node, document.body) : node;
}
