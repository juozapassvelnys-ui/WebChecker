/* ============================================================================
 * Charts for the business layer.
 *
 * The developer layer already has its dashboard: rings, deltas, a metric table.
 * None of that is legible to someone who does not know what a subscore is, and
 * the business layer had been arguing entirely in prose and percentage cards.
 * These two pictures carry the same measurements with the labels written out.
 *
 * Rules they both follow:
 *
 *   Nothing here is decoration. Every length, angle and label comes from the
 *   run — no rounded-off illustration values, no placeholder legend.
 *
 *   No abbreviations and no metric names. "LCP 6.8 s" becomes "your words
 *   appear · 6.8s"; "images 1,688 KB" becomes "Photos". A reader who knows the
 *   jargon has the developer layer one click away.
 *
 *   pathLength="1" on every arc, so a share is a fraction and nothing has to
 *   measure a circumference in JavaScript.
 *
 *   Animation is the shared .dia-* set from the onboarding diagrams, which
 *   already carries the reduced-motion handling. Bars grow from their own left
 *   edge (transform-box: fill-box), arcs sweep from twelve o'clock.
 * ========================================================================== */
import { kb } from "@/lib/format";

/* ── the wait, before and after ─────────────────────────────────────────────
   Three states rather than two, because "the page took 6.8 seconds" hides the
   thing worth seeing: the visitor spends the first stretch looking at nothing
   at all, and the rest looking at a page that is not yet the page. */
export function WaitLine({
  fcpBefore, lcpBefore, fcpAfter, lcpAfter, thing,
}: {
  fcpBefore: number; lcpBefore: number;
  fcpAfter: number; lcpAfter: number;
  thing: string;
}) {
  const W = 760, X0 = 8, X1 = 738;
  const max = Math.max(1, Math.ceil(lcpBefore * 1.02));
  const x = (t: number) => X0 + (t / max) * (X1 - X0);

  const rows = [
    { y: 44, label: "Today", fcp: fcpBefore, lcp: lcpBefore, tone: "var(--color-poor)", delay: 0 },
    { y: 152, label: "After the changes", fcp: fcpAfter, lcp: lcpAfter, tone: "var(--color-good)", delay: 260 },
  ];

  return (
    <svg viewBox={`0 0 ${W} 250`} className="w-full" style={{ height: "auto" }} role="img"
      aria-label={`The wait before ${thing} appear: ${lcpBefore.toFixed(1)} seconds today, ${lcpAfter.toFixed(1)} seconds after the changes.`}>
      {rows.map((r) => (
        <g key={r.label}>
          <text x={X0} y={r.y - 12} className="fill-ink text-[15px] font-medium">{r.label}</text>

          {/* nothing on screen at all */}
          <rect x={X0} y={r.y} width={Math.max(2, x(r.fcp) - X0)} height={30} rx={6}
            fill="rgba(255,255,255,.16)" className="dia-grow"
            style={{ animationDelay: `${r.delay}ms` }} />

          {/* something, but not the thing they came for */}
          <rect x={x(r.fcp)} y={r.y} width={Math.max(2, x(r.lcp) - x(r.fcp))} height={30} rx={6}
            fill={r.tone} opacity={0.45} className="dia-grow"
            style={{ animationDelay: `${r.delay + 160}ms` }} />

          {/* the moment itself */}
          <line x1={x(r.lcp)} y1={r.y - 6} x2={x(r.lcp)} y2={r.y + 36} stroke={r.tone} strokeWidth={2.5}
            className="dia-in" style={{ animationDelay: `${r.delay + 520}ms` }} />

          <g className="dia-in" style={{ animationDelay: `${r.delay + 620}ms` }}>
            <text x={Math.min(x(r.lcp) + 10, X1 - 4)} y={r.y + 20}
              textAnchor={x(r.lcp) > W - 200 ? "end" : "start"}
              dx={x(r.lcp) > W - 200 ? -14 : 0}
              className="fill-ink text-[15px] font-semibold">
              {r.lcp.toFixed(1)}s
            </text>
          </g>

          <text x={X0 + 8} y={r.y + 20} className="fill-ink text-[12.5px]" opacity={0.85}>
            {r.fcp >= 0.9 ? `blank · ${r.fcp.toFixed(1)}s` : ""}
          </text>
        </g>
      ))}

      {/* one second at a time, so the bars are a duration and not a proportion */}
      <g>
        {Array.from({ length: max + 1 }, (_, i) => (
          <g key={i}>
            <line x1={x(i)} y1={218} x2={x(i)} y2={224} stroke="currentColor" opacity={0.35} />
            <text x={x(i)} y={240} textAnchor="middle" className="fill-ink-faint text-[11.5px]">{i}s</text>
          </g>
        ))}
        <line x1={X0} y1={218} x2={X1} y2={218} stroke="currentColor" opacity={0.35} />
      </g>
    </svg>
  );
}

/* ── what a visitor downloads ───────────────────────────────────────────────
   The rail carries this as a stacked bar, which is honest but reads as a
   ratio. A ring reads as "one thing, made of parts" — which is the sentence
   the business layer is actually trying to say about a 2 MB page. */
type Weight = { total: number; images: number; js: number; css: number; fonts: number; html: number };

const SLICES: { id: keyof Omit<Weight, "total">; name: string; color: string }[] = [
  { id: "images", name: "Photos", color: "var(--color-res-img)" },
  { id: "js", name: "Code", color: "var(--color-res-js)" },
  { id: "fonts", name: "Lettering", color: "var(--color-res-font)" },
  { id: "css", name: "Design", color: "var(--color-res-css)" },
  { id: "html", name: "Words", color: "var(--color-res-html)" },
];

export function WeightRing({ weight }: { weight: Weight }) {
  const named = SLICES
    .map((s) => ({ ...s, id: s.id as string, kbs: weight[s.id] || 0 }))
    .filter((s) => s.kbs > 0)
    .sort((a, b) => b.kbs - a.kbs);

  /* The five named types do not always add up to the transfer total — video,
     data requests and anything Lighthouse files elsewhere land outside them.
     The first version divided by the sum of the slices, so the ring said 74%
     while the sentence under it said 73%, and a reader who noticed had no way
     to tell which was wrong. Everything divides by the total now, and the
     remainder is drawn rather than quietly absorbed. */
  const total = Math.max(1, weight.total);
  const rest = Math.max(0, total - named.reduce((t, p) => t + p.kbs, 0));
  const parts = rest / total > 0.01
    ? [...named, { id: "other", name: "Everything else", color: "rgba(255,255,255,.28)", kbs: rest }]
    : named;

  const sum = total;
  const GAP = 0.006;

  let acc = 0;
  const arcs = parts.map((p, i) => {
    const share = p.kbs / sum;
    const arc = { ...p, share, offset: acc, delay: 200 + i * 130 };
    acc += share;
    return arc;
  });

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6 @lg:flex-nowrap">
      <svg viewBox="0 0 260 260" className="w-[220px] shrink-0 @lg:w-[250px]" role="img"
        aria-label={`${kb(weight.total)} downloaded, mostly ${parts[0]?.name.toLowerCase()}.`}>
        <circle cx={130} cy={130} r={98} fill="none" strokeWidth={30} stroke="rgba(255,255,255,.08)" />
        {/* Each slice is rotated to its own starting angle rather than given a
            dash offset. dia-sweep animates stroke-dashoffset itself, so an
            offset set on the element would be overwritten the moment the
            animation filled — the arcs would all sweep from twelve o'clock and
            sit on top of each other. Rotation is outside that fight. */}
        {arcs.map((a) => (
          <g key={a.id} transform={`rotate(${-90 + a.offset * 360} 130 130)`}>
            <circle cx={130} cy={130} r={98} fill="none" strokeWidth={30} stroke={a.color}
              pathLength={1} className="dia-sweep"
              style={{ "--dia-arc": Math.max(0.002, a.share - GAP), animationDelay: `${a.delay}ms` } as React.CSSProperties} />
          </g>
        ))}
        <text x={130} y={124} textAnchor="middle" className="fill-ink text-[34px] font-semibold">
          {kb(weight.total)}
        </text>
        <text x={130} y={148} textAnchor="middle" className="fill-ink-faint text-[13px]">
          on every first visit
        </text>
      </svg>

      {/* The ring answers "what is this page made of"; the bars answer "how
          much bigger is that than the rest", which a set of arcs around a
          circle is genuinely bad at. They also fill the space the percentages
          were floating in. Same colour, same order, same stagger as the arc
          each row belongs to, so the two read as one picture rather than two. */}
      <ul className="min-w-[240px] flex-1 space-y-3.5">
        {arcs.map((a) => (
          <li key={a.id}>
            <div className="flex items-baseline gap-3">
              <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
              <span className="flex-1 text-[15px]">{a.name}</span>
              <span className="text-[13.5px] tabular-nums text-ink-soft">{kb(a.kbs)}</span>
              <span className="w-11 text-right text-[14px] font-medium tabular-nums">
                {Math.round(a.share * 100)}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/10">
              <i aria-hidden className="dia-grow block h-full rounded-full"
                style={{
                  width: `${a.share * 100}%`,
                  minWidth: 3,
                  background: a.color,
                  animationDelay: `${a.delay + 120}ms`,
                }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
