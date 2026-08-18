"use client";
/* ============================================================================
 * The right-hand rail: the whole run in one screen, before anyone scrolls.
 *
 * Division of labour with the left column is deliberate. This side answers
 * "how bad, why, and what is it worth" in charts; the left side is where the
 * numbers can be checked — audit ids, the metric table, run variance, the
 * filmstrip. Nothing here is a new calculation: every figure below is read
 * straight off the same plan object the left column renders.
 *
 * It sticks, so the score stays on screen while the evidence scrolls past it.
 * ========================================================================== */
import type { Audience, RunResult } from "@/lib/types";
import { Gauge } from "@/components/report/Primitives";
import { band, fmt, kb, rating, RATING_TEXT } from "@/lib/format";

const BRAND_CARD = {
  background:
    "linear-gradient(140deg, var(--color-webchecker-abyss) 0%, var(--color-webchecker-deep) 45%, var(--color-webchecker-mid) 100%)",
};

const RATING_FILL = { good: "var(--color-good)", average: "var(--color-average)", poor: "var(--color-poor)" } as const;

export default function Overview({
  result, audience, onConclude,
}: { result: RunResult; audience: Audience; onConclude: () => void }) {
  const biz = audience === "business";
  const { side } = result;

  return (
    <div className="space-y-4">
      <ScoreCard result={result} biz={biz} />

      {/* Directly under the score, not at the foot of the rail: this is the
          moment the number lands, and it is the only point in the report where
          the reader already knows enough to decide anything. The brand bolt —
          the same mark in the header — spins inside a rotating halo of brand
          blues, so the one animated thing on the rail is recognisably "ours"
          rather than a generic loading spinner. Sized to read as a headline,
          not one panel among several. */}
      <button onClick={onConclude}
        className="cta-pulse group relative w-full rounded-2xl bg-accent px-6 py-7
                   text-center shadow-[0_14px_32px_-14px_rgb(3_12_20/0.55)] transition
                   hover:-translate-y-0.5 hover:opacity-95 active:scale-[0.99]">
        <span className="flex flex-col items-center gap-3">
          <span className="relative grid size-14 shrink-0 place-items-center">
            <span aria-hidden className="cta-halo absolute inset-0 rounded-full" />
            <span aria-hidden className="absolute inset-[5px] rounded-full bg-accent" />
            <svg viewBox="0 0 24 24" aria-hidden className="cta-bolt relative size-6 text-on-accent">
              <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" fill="currentColor" />
            </svg>
          </span>
          <span className="flex flex-col items-center gap-1.5 transition-transform duration-300 group-hover:scale-[1.08]">
            <span className="block text-[26px] font-extrabold leading-[1.15] tracking-tight text-on-accent">
              {biz ? "Optimise your performance" : "Optimise this page"}
            </span>
            <span className="block text-[21px] font-bold leading-snug tracking-tight text-on-accent/75 transition-colors duration-300 group-hover:text-on-accent">
              {biz ? "Choose how to proceed" : "Choose a handoff"}
            </span>
          </span>
        </span>
      </button>

      <LostPoints result={result} biz={biz} />
      <BiggestWins result={result} biz={biz} />
      <PageWeight result={result} biz={biz} />

      <p className="px-1 text-[11.5px] leading-relaxed text-ink-faint">
        {biz
          ? `Measured on ${side.device}, median of ${side.score.runs.length} runs. Nothing has been changed on your site.`
          : `${side.source} · Lighthouse ${side.lighthouse} · ${side.throttling}`}
      </p>
    </div>
  );
}

/* ── the anchor: today → projected, on the brand gradient ────────────────── */
function ScoreCard({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan } = result;
  const { before, after, delta } = plan.score;
  return (
    <div className="overflow-hidden rounded-2xl border border-white/12 p-5 text-white shadow-[0_18px_40px_-24px_rgb(3_12_20/0.9)]" style={BRAND_CARD}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/60">
          {biz ? "Speed score" : "Performance category"}
        </h3>
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium tabular-nums">
          {delta >= 0 ? "+" : ""}{delta} projected
        </span>
      </div>

      <div className="mt-4 flex items-center justify-center gap-4">
        <Gauge score={before} size={104} caption="Today" onDark />
        <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden className="text-white/45">
          <path d="M6 14h16m0 0-6-6m6 6-6 6" stroke="currentColor" strokeWidth="2" fill="none"
            strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {/* Green whenever the target isn't still in the poor band — this ring
            is the destination, not a score being graded on Lighthouse's own
            curve, so 89 reads as the win it is rather than "still amber". */}
        <Gauge score={after} size={104} caption="After the plan" sub="not yet measured" onDark
          tone={band(after) === "poor" ? undefined : "good"} />
      </div>

      <p className="mt-4 border-t border-white/15 pt-3 text-[12px] leading-relaxed text-white/70">
        {biz
          ? `${band(before) === "good" ? "Already fast" : band(before) === "average" ? "Middling today" : "Slow today"} — and the changes below are worth ${delta} points without touching how the page looks.`
          : `Recomputed with Lighthouse's log-normal curve from projected raw values. Baseline is the score of the median metrics, not the median of the scores.`}
      </p>
    </div>
  );
}

/* ── where the 100 points went, and how much of it the plan gets back ────── */
function LostPoints({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan } = result;
  const rows = plan.diagnosis.pointsAvailable
    .map((p) => {
      const m = plan.metrics.find((x) => x.id === p.id)!;
      return { ...p, m, gained: Math.max(0, m.points) };
    })
    .sort((a, b) => b.lost - a.lost);
  const max = Math.max(1, ...rows.map((r) => r.lost));

  return (
    <Panel title={biz ? "Where the score is going" : "Points lost by metric"}
      chip={biz ? "biggest first" : `binding: ${plan.diagnosis.binding.abbr}`}>
      <div className="space-y-3">
        {rows.map((r) => {
          const tone = rating(r.m, "before");
          const share = (r.lost / max) * 100;
          const recovered = r.lost ? Math.min(100, (r.gained / r.lost) * 100) : 0;
          return (
            <div key={r.id}>
              <div className="flex items-baseline justify-between gap-2 text-[12px]">
                <span className="truncate font-medium">{biz ? r.m.name : r.m.abbr}</span>
                <span className={`shrink-0 tabular-nums ${RATING_TEXT[tone]}`}>
                  {fmt(r.m, r.m.before.value)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2.5">
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink/6">
                  {/* Full bar = points this metric is costing today. The solid
                      part inside it = how much the plan gets back. */}
                  <div className="h-full rounded-full" style={{ width: `${share}%`, background: RATING_FILL[tone], opacity: 0.26 }}>
                    <div className="h-full rounded-full" style={{ width: `${recovered}%`, background: RATING_FILL[tone] }} />
                  </div>
                </div>
                {/* pointsAvailable is fractional (23.3, 9.0) — that precision is
                    meaningful in the metric table, not in a glance chart. */}
                <span className="w-14 shrink-0 text-right text-[11.5px] tabular-nums text-ink-faint">
                  {r.lost >= 0.5 ? `−${Math.round(r.lost)} pts` : "no loss"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <Legend>
        Full bar: points that metric costs today. Solid: what the plan recovers.
      </Legend>
    </Panel>
  );
}

/* ── the plan, as a ranked bar chart ─────────────────────────────────────── */
function BiggestWins({ result, biz }: { result: RunResult; biz: boolean }) {
  const wins = [...result.plan.plan].sort((a, b) => b.points - a.points).slice(0, 4);
  const max = Math.max(1, ...wins.map((w) => Math.abs(w.points)));
  if (!wins.length) return null;

  return (
    <Panel title={biz ? "What we would change" : "Plan, by projected gain"} chip="not yet executed">
      <ol className="space-y-3">
        {wins.map((w, i) => (
          <li key={w.module}>
            <div className="flex items-start gap-2.5">
              <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[10.5px] font-semibold text-accent">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 text-[12.5px] font-medium leading-snug">
                {biz ? w.plainTitle : w.label}
              </span>
              <span className={`shrink-0 text-[12px] font-semibold tabular-nums ${w.points >= 0 ? "text-good" : "text-poor"}`}>
                {w.points >= 0 ? "+" : ""}{w.points}
              </span>
            </div>
            <div className="ml-7 mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/6">
              <div className={`h-full rounded-full ${w.points >= 0 ? "bg-good" : "bg-poor"}`}
                style={{ width: `${(Math.abs(w.points) / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ol>
      <Legend>
        {biz
          ? "Points on the score above. Ordered by what this page actually needs, not a fixed recipe."
          : "Discounted by each module's confidence factor, capped at half a metric."}
      </Legend>
    </Panel>
  );
}

/* ── what a visitor downloads ────────────────────────────────────────────── */
const PARTS = [
  { key: "js", label: "JavaScript", color: "var(--color-res-js)" },
  { key: "images", label: "Images", color: "var(--color-res-img)" },
  { key: "css", label: "CSS", color: "var(--color-res-css)" },
  { key: "fonts", label: "Fonts", color: "var(--color-res-font)" },
  { key: "html", label: "HTML", color: "var(--color-res-html)" },
] as const;

function PageWeight({ result, biz }: { result: RunResult; biz: boolean }) {
  const w = result.side.weight;
  const named = PARTS.map((p) => ({ ...p, kb: w[p.key] || 0 })).filter((p) => p.kb > 0);
  const other = Math.max(0, w.total - named.reduce((s, p) => s + p.kb, 0));
  // Only worth a legend row if it would be more than a sliver of the bar.
  const rows = other > w.total * 0.01
    ? [...named, { key: "other", label: "Everything else", color: "var(--color-line)", kb: other }]
    : named;
  const total = Math.max(1, w.total);

  return (
    <Panel title={biz ? "What a visitor downloads" : "Page weight"} chip={`${kb(w.total)}${w.requests ? ` · ${w.requests} requests` : ""}`}>
      <div className="flex h-3 w-full overflow-hidden rounded-full">
        {rows.map((p) => (
          <div key={p.key} title={`${p.label} — ${kb(p.kb)}`} style={{ width: `${(p.kb / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <dl className="mt-3.5 space-y-1.5">
        {rows.map((p) => (
          <div key={p.key} className="flex items-center gap-2 text-[12px]">
            <i aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} />
            <dt className="flex-1 truncate text-ink-soft">{p.label}</dt>
            <dd className="shrink-0 tabular-nums">{kb(p.kb)}</dd>
            <dd className="w-10 shrink-0 text-right tabular-nums text-ink-faint">
              {Math.round((p.kb / total) * 100)}%
            </dd>
          </div>
        ))}
      </dl>
      <Legend>
        {biz
          ? "Every one of these has to arrive over a phone connection before the page is finished."
          : "Transfer size by resource type, from the median run."}
      </Legend>
    </Panel>
  );
}

/* ── rail chrome ─────────────────────────────────────────────────────────── */
function Panel({ title, chip, children }: { title: string; chip?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">{title}</h3>
        {chip && <span className="shrink-0 text-[11px] text-ink-faint">{chip}</span>}
      </div>
      {children}
    </section>
  );
}

function Legend({ children }: { children: React.ReactNode }) {
  return <p className="mt-3.5 border-t border-line pt-3 text-[11.5px] leading-relaxed text-ink-faint">{children}</p>;
}
