"use client";
/* ============================================================================
 * Reveal — hold a block until it is scrolled into view, then let it play.
 *
 * The charts animate on mount, which means that on a report this long they
 * have all finished before anyone has scrolled far enough to see them: the
 * bars are already full, the ring is already whole, and the one moment the
 * animation existed for is spent on an empty screen.
 *
 * Three states rather than two, and the third is the point:
 *
 *   idle    server output and first paint. No class, nothing hidden — if the
 *           script never runs, or an observer is not available, the report is
 *           a complete document rather than a page of blank cards.
 *   armed   mounted, measured, and below the fold. Only now is the block
 *           hidden and its animations paused at frame zero.
 *   in      on screen. Everything runs, once, and the observer disconnects.
 *
 * Anything already on screen at mount goes straight from idle to in, so it is
 * never hidden after having been painted — the flash that arming everything
 * unconditionally would cause is worse than the animation is worth.
 * ========================================================================== */
import { useLayoutEffect, useRef, useState } from "react";

export default function Reveal({
  children, delay = 0, className = "",
}: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "armed" | "in">("idle");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return setState("in");

    // Already in the viewport (or within a screen of the top): let it play now
    // rather than hiding something the reader is looking at.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return setState("in");

    setState("armed");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setState("in");
        io.disconnect();
      },
      // A little past the bottom edge, so the animation starts as the block
      // arrives rather than the instant its first pixel does.
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref}
      className={`${state === "idle" ? "" : "reveal"} ${className}`}
      data-in={state === "in" ? "true" : "false"}
      style={{ "--reveal-delay": `${delay}ms` } as React.CSSProperties}>
      {children}
    </div>
  );
}
