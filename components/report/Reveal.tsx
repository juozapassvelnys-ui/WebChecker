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

    // Already in the viewport (or within a screen of the top): let it play now
    // rather than hiding something the reader is looking at.
    const near = () => el.getBoundingClientRect().top < window.innerHeight * 0.88;
    if (near()) {
      setState("in");
      return;
    }
    setState("armed");

    /* Three ways in, because the cost of the observer not firing is not a
       missing animation — it is a chart that never appears at all. An
       IntersectionObserver is the right primitive and it does the work
       normally; a passive scroll listener covers the cases where it does not
       deliver (some embedded and headless engines never fire it); and a plain
       timeout guarantees that a reader who has not scrolled at all still ends
       up with a complete report rather than a blank card. Whichever arrives
       first wins and tears the other two down.

       The timeout is deliberately long. A reader who scrolls is caught by one
       of the first two within a frame or two of arriving, so the only person
       it serves is one who never scrolls at all — and for them the point is
       that the report is complete, not that they saw it animate. */
    let done = false;
    const reveal = () => {
      if (done) return;
      done = true;
      setState("in");
      teardown();

      /* Insurance on the CSS. Flipping animation-play-state from paused to
         running is supposed to resume an animation that has not started yet,
         and Chrome does; an engine that instead treats "paused before it ever
         ran" as "never started" would leave the chart drawn at frame zero —
         an empty ring, permanently. Restarting them explicitly costs one frame
         and removes the question. */
      requestAnimationFrame(() => {
        const CSSAnim = (window as unknown as { CSSAnimation?: unknown }).CSSAnimation;
        if (!el.getAnimations || !CSSAnim) return;
        for (const a of el.getAnimations({ subtree: true })) {
          if (!(a instanceof (CSSAnim as typeof Animation))) continue;
          a.cancel();
          a.play();
        }
      });
    };

    const onMove = () => { if (near()) reveal(); };
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);

    const io = typeof IntersectionObserver === "undefined" ? null
      : new IntersectionObserver(
          (entries) => { if (entries.some((e) => e.isIntersecting)) reveal(); },
          // A little past the bottom edge, so the animation starts as the block
          // arrives rather than the instant its first pixel does.
          { rootMargin: "0px 0px -12% 0px", threshold: 0.15 }
        );
    io?.observe(el);

    const safety = window.setTimeout(reveal, 10000);

    function teardown() {
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
      io?.disconnect();
      clearTimeout(safety);
    }
    return teardown;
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
