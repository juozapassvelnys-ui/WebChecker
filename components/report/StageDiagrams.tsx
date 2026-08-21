/* ============================================================================
 * One small animated figure per verdict slide (Analysis.tsx's InsightSlide) —
 * the wait, the weight, the gain. Same rule as BizCharts: nothing here is
 * decoration, every length and colour comes from the run. They read as
 * compact cousins of the full charts further down the page (WaitLine,
 * WeightRing) rather than as unrelated icons, so a reader who scrolls past
 * the slideshow meets the same shapes again, elaborated.
 *
 * Motion is the shared .dia-* set (globals.css) — reduced-motion handling
 * comes for free. Each mounts once with the card, so the three play together
 * on arrival rather than waiting for a slide to become active.
 * ========================================================================== */
import type { Weight } from "@/lib/types";
import { band } from "@/lib/format";

const TONE: Record<"good" | "average" | "poor", string> = {
  good: "var(--color-good)", average: "var(--color-average)", poor: "var(--color-poor)",
};

/* ── stage 1 · the wait ─────────────────────────────────────────────────── */
export function WaitGlyph({ fcp, lcp }: { fcp: number; lcp: number }) {
  const W = 240, X0 = 6, X1 = 176;
  const max = Math.max(lcp * 1.08, 0.1);
  const x = (t: number) => X0 + (t / max) * (X1 - X0);
  const tone = TONE.poor; // waiting has no rating scale of its own — this is always the "not yet" colour
  const VX0 = 196, VW = 38, VY = 14, VH = 30;

  return (
    <svg viewBox={`0 0 ${W} 68`} className="w-full max-w-[220px]" role="img" aria-hidden="true" focusable="false">
      <line x1={X0} y1={38} x2={X1} y2={38} stroke="currentColor" opacity={0.16} strokeWidth={2} />
      {/* nothing on screen yet */}
      <rect x={X0} y={34} width={Math.max(2, x(fcp) - X0)} height={8} rx={4}
        fill="currentColor" opacity={0.22} className="dia-grow" />
      {/* something, but not the thing they came for */}
      <rect x={x(fcp)} y={34} width={Math.max(2, x(lcp) - x(fcp))} height={8} rx={4}
        fill={tone} opacity={0.55} className="dia-grow" style={{ animationDelay: "180ms" }} />
      {/* the waiting edge, pulsing until content lands */}
      <circle cx={X0} cy={38} r={3.5} fill="currentColor" opacity={0.55} className="dia-pulse" />

      {/* an empty viewport, always present */}
      <rect x={VX0} y={VY} width={VW} height={VH} rx={4} fill="none"
        stroke="currentColor" opacity={0.3} strokeDasharray="2.5 3" />
      {/* the moment it stops being empty */}
      <g className="dia-pop" style={{ animationDelay: "620ms" }}>
        <rect x={VX0} y={VY} width={VW} height={VH} rx={4} fill={tone} opacity={0.9} />
        <rect x={VX0 + 6} y={VY + 8} width={20} height={3} rx={1.5} fill="var(--color-surface, #fff)" opacity={0.9} />
        <rect x={VX0 + 6} y={VY + 15} width={26} height={3} rx={1.5} fill="var(--color-surface, #fff)" opacity={0.65} />
      </g>
      <line x1={x(lcp)} y1={30} x2={x(lcp)} y2={44} stroke={tone} strokeWidth={1.5}
        className="dia-in" style={{ animationDelay: "560ms" }} />

      <text x={X0} y={58} className="fill-current text-[10.5px]" opacity={0.55}>0s</text>
      <text x={x(lcp)} y={58} textAnchor="middle" className="fill-current text-[10.5px] font-semibold tabular-nums">
        {lcp.toFixed(1)}s
      </text>
    </svg>
  );
}

/* ── stage 2 · the weight ───────────────────────────────────────────────── */
const SLICES: { id: keyof Omit<Weight, "total" | "requests">; color: string }[] = [
  { id: "images", color: "var(--color-res-img)" },
  { id: "js", color: "var(--color-res-js)" },
  { id: "fonts", color: "var(--color-res-font)" },
  { id: "css", color: "var(--color-res-css)" },
  { id: "html", color: "var(--color-res-html)" },
];

export function WeightGlyph({ weight }: { weight: Weight }) {
  const total = Math.max(1, weight.total);
  const named = SLICES.map((s) => ({ ...s, kbs: weight[s.id] || 0 })).filter((s) => s.kbs > 0);
  const rest = Math.max(0, total - named.reduce((t, p) => t + p.kbs, 0));
  const parts = rest / total > 0.01
    ? [...named, { id: "other" as const, color: "currentColor", kbs: rest }]
    : named;

  const W = 232, X0 = 4, X1 = 228;
  let acc = X0;
  const bars = parts.map((p, i) => {
    const w = (p.kbs / total) * (X1 - X0);
    const bar = { ...p, x: acc, w: Math.max(1.5, w), delay: 90 * i };
    acc += w;
    return bar;
  });

  // Files arriving, drawn as a small trailing row so the count reads as
  // separate round trips rather than one blob — capped for legibility.
  const shown = Math.min(weight.requests ?? 0, 14);
  const dots = Array.from({ length: shown }, (_, i) => i);

  return (
    <svg viewBox={`0 0 ${W} 60`} className="w-full max-w-[220px]" role="img" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="weight-glyph-bar">
          <rect x={X0} y={8} width={X1 - X0} height={12} rx={6} />
        </clipPath>
      </defs>
      <rect x={X0} y={8} width={X1 - X0} height={12} rx={6} fill="currentColor" opacity={0.08} />
      <g clipPath="url(#weight-glyph-bar)">
        {bars.map((b) => (
          <rect key={b.id} x={b.x} y={8} width={b.w} height={12}
            fill={b.color === "currentColor" ? "currentColor" : b.color}
            opacity={b.color === "currentColor" ? 0.25 : 0.85}
            className="dia-grow" style={{ animationDelay: `${b.delay}ms` }} />
        ))}
      </g>
      {dots.length > 0 && (
        <g>
          {dots.map((i) => (
            <circle key={i}
              cx={X0 + 4 + (dots.length > 1 ? i * ((X1 - X0 - 8) / (dots.length - 1)) : 0)}
              cy={38} r={2.4} fill="currentColor" opacity={0.4} className="dia-drop"
              style={{ animationDelay: `${300 + i * 45}ms` }} />
          ))}
        </g>
      )}
      <text x={X0} y={56} className="fill-current text-[10.5px]" opacity={0.55}>
        {weight.requests ? `${weight.requests} files` : "arriving"}
      </text>
    </svg>
  );
}

/* ── stage 3 · the gain ─────────────────────────────────────────────────── */
export function WorthGlyph({ before, after }: { before: number; after: number }) {
  const W = 232, X0 = 4, X1 = 228;
  const x = (v: number) => X0 + (v / 100) * (X1 - X0);
  const toneBefore = TONE[band(before)], toneAfter = TONE[band(after)];

  return (
    <svg viewBox={`0 0 ${W} 68`} className="w-full max-w-[220px]" role="img" aria-hidden="true" focusable="false">
      <text x={X0} y={12} className="fill-current text-[10.5px]" opacity={0.55}>today</text>
      <rect x={X0} y={16} width={X1 - X0} height={7} rx={3.5} fill="currentColor" opacity={0.1} />
      <rect x={X0} y={16} width={Math.max(2, x(before) - X0)} height={7} rx={3.5}
        fill={toneBefore} opacity={0.75} className="dia-grow" />
      <text x={x(before)} y={12} textAnchor="end" className="fill-current text-[11px] font-semibold tabular-nums">
        {before}
      </text>

      <text x={X0} y={44} className="fill-current text-[10.5px]" opacity={0.55}>projected</text>
      <rect x={X0} y={48} width={X1 - X0} height={7} rx={3.5} fill="currentColor" opacity={0.1} />
      <rect x={X0} y={48} width={Math.max(2, x(after) - X0)} height={7} rx={3.5}
        fill={toneAfter} opacity={0.85} className="dia-grow" style={{ animationDelay: "260ms" }} />
      <text x={x(after)} y={44} textAnchor="end" className="fill-current text-[11px] font-semibold tabular-nums">
        {after}
      </text>

      {/* the gain itself, drawn last so it reads as the payoff */}
      <g className="dia-in" style={{ animationDelay: "640ms" }}>
        <line x1={x(before)} y1={30} x2={x(before)} y2={44} stroke="currentColor" strokeOpacity={0.25}
          strokeDasharray="2 3" />
        <path d={`M${x(before)} 19.5 L${x(after) - 6} 51.5`} stroke="var(--color-good)" strokeWidth={1.5}
          strokeDasharray="3 3" fill="none" opacity={0.6} />
      </g>
    </svg>
  );
}
