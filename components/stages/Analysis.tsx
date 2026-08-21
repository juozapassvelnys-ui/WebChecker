"use client";
/* ============================================================================
 * Stage 2 — Analysis.
 *
 * The old Before / Analysis / Fixes / After steps merged into one scrolling
 * document. They were always four views of a single result object, and the tab
 * bar mostly hid that; read top to bottom it now argues in one line: here is
 * the score, here is what is costing it, here is what we would change, here is
 * what that is worth, and here is the evidence underneath all of it.
 *
 * The audience toggle is not a summary/detail switch — both layers render the
 * same run, in different vocabularies.
 *
 * Two columns on a wide screen, and the split is by purpose rather than by
 * importance: the right rail is the run at a glance and sticks while you read,
 * the left column is where the claims can be checked. On a phone the rail comes
 * first — the summary is the thing worth seeing without scrolling.
 * ========================================================================== */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Audience, RunResult } from "@/lib/types";
import { Badge, Card, CardHead, CodeBlock, MetricRing, Note, SevMark } from "@/components/report/Primitives";
import Overview from "@/components/report/Overview";
import { WaitLine, WeightRing } from "@/components/report/BizCharts";
import { WaitGlyph, WeightGlyph, WorthGlyph } from "@/components/report/StageDiagrams";
import Reveal from "@/components/report/Reveal";
import { IMPLEMENTATION, HOSTS } from "@/engine/core/knowledge";
import { band, fmt, jobCopy, kb, pct, plainSaving, rating, RATING_TEXT, secs, splitLead } from "@/lib/format";

export default function Analysis({
  result, audience, onAudience, onConclude, onRestart,
}: {
  result: RunResult;
  audience: Audience;
  onAudience: (a: Audience) => void;
  onConclude: () => void;
  onRestart: () => void;
}) {
  const { plan, side, brief, provenance } = result;
  const biz = audience === "business";
  const job = jobCopy(brief);
  const before = plan.score.before, after = plan.score.after;

  // .on-field re-tokenises every report surface for the gradient — globals.css
  return (
    <main className="on-field min-h-dvh text-ink">
      {/* ── sticky chrome ── */}
      <header className="sticky top-0 z-30 border-b border-line bg-webchecker-abyss/40 backdrop-blur-lg">
        <div className="mx-auto flex w-full max-w-[1700px] flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden>
              <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" fill="currentColor" />
            </svg>
            <span className="truncate text-[13px] text-ink-soft">{side.url}</span>
            <ProvenanceTag provenance={provenance} />
          </div>
          <div className="flex items-center gap-2">
            <div role="tablist" aria-label="Report layer" className="flex rounded-full border border-line bg-webchecker-abyss/45 p-1">
              {(["business", "dev"] as Audience[]).map((a) => (
                <button key={a} role="tab" aria-selected={audience === a} onClick={() => onAudience(a)}
                  className={`rounded-full px-5 py-2.5 text-[15px] font-semibold transition ${
                    audience === a ? "bg-accent text-on-accent" : "text-ink-soft hover:text-ink"
                  }`}>
                  {a === "business" ? "Business" : "Developer"}
                </button>
              ))}
            </div>
            <button onClick={onRestart}
              className="rounded-full border border-line px-3.5 py-1.5 text-[12.5px] text-ink-soft transition hover:text-ink">
              New run
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1700px] px-5 py-8 sm:px-8 sm:py-10">
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-8">
          {/* ── right rail: the run at a glance. First on a phone, where a
                sticky column would only eat the screen. ── */}
          <aside className="order-first lg:order-last lg:sticky lg:top-[74px] lg:max-h-[calc(100dvh-5.75rem)] lg:overflow-y-auto lg:overscroll-contain lg:pb-2">
            <Overview result={result} audience={audience} onConclude={onConclude} />
          </aside>

          {/* ── left column: the argument, and everything needed to check it ──
                @container, because the grids inside now sit in a column that is
                far narrower than the viewport — sizing them off the window put
                three cards in 200px each at 1024. ── */}
          <div className="@container min-w-0 space-y-14">
            <Verdict result={result} biz={biz} />

            {/* The two layers argue in a different order, because they are
                asking a different question of the same result.

                Business: the pictures first. The wait and the weight are the
                page as it is today, drawn rather than described, and they are
                what the owner came to see — so they follow the headline
                directly and the causes and the plan explain them afterwards.
                The projected halves of those charts say so on their face, and
                the section line points at where the changes are.

                Developer: the dashboard first. Rings, deltas and the metric
                table are the whole run at a glance, and a developer reads them
                to decide whether the rest is worth their time — so they open
                the layer rather than sitting four screens down behind the
                audit list. Everything after it is the derivation. */}
            {biz ? (
              <>
                <WhatItIsWorth result={result} biz={biz} job={job} />
                <WhatIsSlow result={result} biz={biz} />
                <ThePlan result={result} biz={biz} />
              </>
            ) : (
              <>
                <WhatItIsWorth result={result} biz={biz} job={job} />
                <WhatIsSlow result={result} biz={biz} />
                <ThePlan result={result} biz={biz} />
                <Implementation result={result} />
              </>
            )}

            <Evidence result={result} biz={biz} />

            {/* ── on to the conclusion ── */}
            <section className="rounded-2xl border border-line bg-accent-soft p-7 sm:p-9">
              <h2 className="tight text-2xl font-semibold sm:text-3xl">
                {biz ? "So — what do you want to do with this?" : "Where this run goes next"}
              </h2>
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
                {biz
                  ? `Your page scores ${before} out of 100 on a phone today, and ${after} once these changes are made. Keep the analysis, have it re-run on a schedule, or hand the whole thing to an agent that does the work.`
                  : `The result object is final. Export it, schedule it, or connect a repository and let the optimiser open pull requests against source.`}
              </p>
              <button onClick={onConclude}
                className="mt-6 rounded-full bg-accent px-7 py-3 text-[15px] font-medium text-on-accent transition hover:opacity-90 active:scale-[0.98]">
                {biz ? "Choose how to take this forward" : "Choose a handoff"}
              </button>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

function ProvenanceTag({ provenance }: { provenance: RunResult["provenance"] }) {
  if (provenance.live) {
    return (
      <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-good/12 px-2.5 py-1 text-[11px] font-medium text-good sm:inline-flex">
        <i className="size-1.5 rounded-full bg-good" /> live · {provenance.source}
      </span>
    );
  }
  return (
    <span title={`${provenance.fallbackReason ?? ""} ${provenance.fallbackFix ?? ""}`.trim()}
      className="hidden shrink-0 items-center gap-1.5 rounded-full bg-average/12 px-2.5 py-1 text-[11px] font-medium text-average sm:inline-flex">
      sample run — live measurement unavailable
    </span>
  );
}

/* ═══════════════ 1 · the verdict ═══════════════ */

/* A slide of the business headline: stage number, eyebrow, a small figure
   unique to this reading, one claim, the sentence behind it, and the figures
   that back it. Deliberately the same shape three times — the point of the
   slideshow is that the reader learns the shape once. The leading 0{n}/0{total}
   borrows the numeral treatment SectionHead uses for the sections beneath
   (§1, §2…) so the reader meets the "this is a position in a sequence"
   grammar here first, before it recurs — sized up from a caption to
   something that reads as a chapter mark rather than fine print. The figure
   is a compact cousin of the full chart the same measurement gets further
   down the page (StageDiagrams.tsx), not a decorative icon. */
function InsightSlide({
  n, total, eyebrow, claim, detail, badges, note, glyph,
}: {
  n: number; total: number;
  eyebrow: string; claim: string; detail?: string | null;
  badges: React.ReactNode; note?: string; glyph: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col gap-7 rounded-2xl border border-line bg-surface p-7 sm:p-9 md:flex-row md:items-center md:gap-10">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[14px] tabular-nums text-ink-faint sm:text-[15px]">
            0{n}<span className="text-ink-faint/50">/0{total}</span>
          </span>
          <span aria-hidden className="h-4 w-px bg-line" />
          <p className="text-[13.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft sm:text-[15px]">
            {eyebrow}
          </p>
        </div>
        <h1 className="tighter mt-3 max-w-[20ch] text-pretty text-[32px] font-semibold leading-[1.05] sm:max-w-[26ch] sm:text-[46px]">
          {claim}
        </h1>
        {detail && <p className="mt-5 max-w-2xl text-[16.5px] leading-[1.6] text-ink-soft sm:text-[17.5px]">{detail}</p>}
        <div className="mt-6 flex flex-wrap gap-2.5">{badges}</div>
        {note && <p className="mt-5 max-w-xl text-[14.5px] leading-relaxed text-ink-soft">{note}</p>}
      </div>
      <div className="flex shrink-0 justify-center md:w-[210px]" aria-hidden="true">
        {glyph}
      </div>
    </div>
  );
}

/* The headline as a slideshow rather than a single card.
 *
 * It advances on its own because the three slides are peers — the wait, the
 * weight, and what the plan is worth are three readings of one run, and any
 * one of them being permanently first would be an editorial choice the
 * measurement does not support. It stops advancing the moment the reader
 * touches it: an auto-advancing thing that fights you is worse than a static
 * one, and someone who has taken hold of the track has said what they want.
 *
 * The travel is tweened here rather than handed to scrollTo({behavior:
 * "smooth"}). The browser's smooth scroll is tuned for jumping to an anchor —
 * it arrives fast and stops hard, which reads as a snap when what is moving is
 * a headline the size of this one. GLIDE and DWELL below are the only two
 * numbers that decide how the section feels.
 *
 * The track is still a real scroll container with snap points, so a trackpad,
 * a touchscreen, the dots and the arrows all drive the same mechanism, and
 * with no JavaScript it degrades to a horizontal scroller. Snapping is
 * suspended for the length of the tween — a mandatory snap point will fight a
 * script writing scrollLeft frame by frame and win, in jerks.
 */
const GLIDE = 900;   // ms of travel between two slides
const DWELL = 2500;  // ms a slide then sits still before the next one starts

function InsightSlideshow({ slides }: { slides: React.ReactNode[] }) {
  const track = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const tweening = useRef(false);
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(true);

  const glide = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    cancelAnimationFrame(raf.current);

    // The dots move now, not when the travel finishes: a click that lights
    // nothing up for most of a second reads as a click that missed.
    setActive(i);

    const from = el.scrollLeft;
    const to = i * el.clientWidth;
    if (Math.abs(to - from) < 1) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.scrollLeft = to;
      return;
    }

    const t0 = performance.now();
    tweening.current = true;
    el.style.scrollSnapType = "none";

    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / GLIDE);
      // ease-in-out cubic: leaves slowly, arrives slowly, quick in the middle
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      el.scrollLeft = from + (to - from) * e;
      if (p < 1) {
        raf.current = requestAnimationFrame(step);
      } else {
        el.style.scrollSnapType = "";
        tweening.current = false;
      }
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    if (!auto || slides.length < 2) return;
    // Someone who has asked for less motion gets the first slide and the dots.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => glide((active + 1) % slides.length), GLIDE + DWELL);
    return () => clearTimeout(id);
  }, [auto, active, slides.length, glide]);

  const stop = () => {
    cancelAnimationFrame(raf.current);
    tweening.current = false;
    const el = track.current;
    if (el) el.style.scrollSnapType = "";
    setAuto(false);
  };

  return (
    <div>
      <div ref={track}
        onPointerDown={stop}
        onScroll={(e) => {
          // While the tween is running the scroll position is ours, not the
          // reader's — reading `active` back off it would flip the dots
          // halfway through the travel and restart the dwell timer early.
          if (tweening.current) return;
          const el = e.currentTarget;
          setActive(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        className="scroll-x flex snap-x snap-mandatory items-stretch [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {slides.map((slide, i) => (
          <div key={i}
            className="w-full shrink-0 snap-center px-px transition-opacity duration-700 ease-out"
            style={{ opacity: i === active ? 1 : 0.55 }}>
            {slide}
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[11px] tabular-nums text-ink-faint">
            reading {active + 1}<span className="text-ink-faint/50">/{slides.length}</span>
          </span>
          <div className="flex items-center gap-2">
            {slides.map((_, i) => (
              <button key={i} aria-label={`Show reading ${i + 1} of ${slides.length}`}
                aria-current={i === active}
                onClick={() => { stop(); glide(i); }}
                className={`h-1.5 rounded-full transition-all duration-500 ease-out ${
                  i === active ? "w-8 bg-ink" : "w-3 bg-ink/25 hover:bg-ink/45"
                }`} />
            ))}
          </div>
          {auto && <span className="text-[11.5px] text-ink-faint">auto</span>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { stop(); glide((active - 1 + slides.length) % slides.length); }}
            aria-label="Previous reading"
            className="grid size-8 place-items-center rounded-full border border-line text-ink-soft transition hover:text-ink">←</button>
          <button onClick={() => { stop(); glide((active + 1) % slides.length); }}
            aria-label="Next reading"
            className="grid size-8 place-items-center rounded-full border border-line text-ink-soft transition hover:text-ink">→</button>
        </div>
      </div>
    </div>
  );
}

function Verdict({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan, side } = result;
  const lcp = plan.metrics.find((m) => m.id === "lcp")!;
  const fcp = plan.metrics.find((m) => m.id === "fcp")!;
  const before = plan.score.before, after = plan.score.after;
  const runs = side.score.runs.length;
  // Claim as the headline, the sentence that backs it at reading size beneath.
  const [claim, detail] = splitLead(biz ? plan.diagnosis.plain : plan.diagnosis.headline);

  if (biz) {
    const w = side.weight;
    const heaviest = ([
      ["Photos", w.images], ["Code", w.js], ["Lettering", w.fonts], ["Design", w.css],
    ] as [string, number][]).sort((a, b) => b[1] - a[1])[0];
    const heaviestShare = w.total ? Math.round((heaviest[1] / w.total) * 100) : 0;
    const saved = lcp.before.value - lcp.after.value;

    const slides = [
      <InsightSlide key="wait"
        n={1} total={3}
        eyebrow="Where you are"
        claim={claim}
        detail={detail}
        note={`We loaded your page ${runs} times and kept the middle result, so one unlucky load cannot skew the number.`}
        badges={<>
          <Badge tone={band(before)}>{before} / 100 today</Badge>
          <Badge tone={band(after)}>{after} / 100 projected</Badge>
          {plan.diagnosis.binding.id !== "lcp" && (
            <Badge tone="soft">{secs(lcp.before.value)} before your content shows</Badge>
          )}
        </>}
        glyph={<WaitGlyph fcp={fcp.before.value} lcp={lcp.before.value} />} />,

      <InsightSlide key="weight"
        n={2} total={3}
        eyebrow="What it costs to open"
        claim={`Your visitor downloads ${kb(w.total)} before this page is finished.`}
        detail={`${heaviest[0]} alone is ${heaviestShare}% of that, arriving over a phone connection ${
          w.requests ? `across ${w.requests} separate files` : "one file at a time"
        }.`}
        badges={<>
          <Badge tone="soft">{kb(w.total)} downloaded</Badge>
          {w.requests ? <Badge tone="soft">{w.requests} files</Badge> : null}
          <Badge tone="soft">{heaviest[0].toLowerCase()} lead the weight</Badge>
        </>}
        glyph={<WeightGlyph weight={w} />} />,

      <InsightSlide key="worth"
        n={3} total={3}
        eyebrow="What the changes are worth"
        claim={saved >= 0.15
          ? `The same page, ${secs(saved)} sooner.`
          : `The same page, at ${after} out of 100.`}
        detail={`Nothing about how your page looks changes. The plan below only removes waiting — and it takes you from ${before} out of 100 to ${after}.`}
        badges={<>
          <Badge tone={band(after)}>{after} / 100 projected</Badge>
          <Badge tone="good">+{plan.score.delta} points</Badge>
          <Badge tone="soft">nothing executed yet</Badge>
        </>}
        glyph={<WorthGlyph before={before} after={after} />} />,
    ];

    return (
      <section>
        <InsightSlideshow slides={slides} />
      </section>
    );
  }

  const readout = [
    { k: "score", v: `${before} → ${after}`, sub: "performance, today → projected",
      tone: before === after ? "text-ink" : "text-good" },
    ...plan.metrics.map((m) => ({
      k: m.abbr.toLowerCase(),
      v: fmt(m, m.before.value),
      sub: m.name.toLowerCase(),
      tone: RATING_TEXT[rating(m, "before")],
    })),
    { k: "weight", v: kb(side.weight.total), sub: "transferred on first load", tone: undefined },
    { k: "requests", v: String(side.weight.requests ?? "?"), sub: "round trips to render", tone: undefined },
    { k: "passed", v: String(side.passedAudits), sub: "audits already clean", tone: undefined },
    { k: "spread", v: String(Math.max(...side.score.runs) - Math.min(...side.score.runs)), sub: "worst to best run", tone: undefined },
  ];

  return (
    <section>
      <div className="rounded-2xl border border-line bg-surface p-7 sm:p-9">
        <p className="font-mono text-[11.5px] text-ink-faint">
          baseline · median of {runs} runs · {side.strategy} · lh {side.lighthouse}
        </p>
        <h1 className="tight mt-2.5 max-w-[62ch] text-[21px] font-semibold leading-[1.25] sm:text-[25px]">{claim}</h1>
        {detail && <p className="mt-2.5 max-w-[74ch] text-[13.5px] leading-relaxed text-ink-soft">{detail}</p>}

        <div className="mt-6 flex flex-wrap gap-2.5">
          <Badge tone={band(before)}>{before} / 100 today</Badge>
          <Badge tone={band(after)}>{after} / 100 projected</Badge>
          <Badge tone="soft">LCP {fmt(lcp, lcp.before.value)} · {side.device}</Badge>
        </div>

        {/* The whole run as one readout. The first version printed the
            abbreviations alone — lcp / tbt / si over a number — which is only
            legible if you already know the answer, and the abbreviation is the
            part a reader would have to look up. Every cell now says what it is
            in words, and carries its own rating colour so the row can be
            scanned before it is read. */}
        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line @md:grid-cols-3 @2xl:grid-cols-5">
          {readout.map((r) => (
            <div key={r.k} className="bg-surface px-3.5 py-3">
              <dt className="font-mono text-[10.5px] uppercase tracking-wide text-ink-faint">{r.k}</dt>
              <dd className={`mt-1 font-mono text-[15px] tabular-nums ${r.tone ?? "text-ink"}`}>{r.v}</dd>
              <dd className="mt-0.5 text-[11px] leading-snug text-ink-faint">{r.sub}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[12px] leading-relaxed text-ink-faint">
          Every figure is the median of {runs} runs on {side.device}, and each is derived again with its inputs
          further down — §1 for the score arithmetic, §5 for the spread and the environment it was captured in.
          Colour is the Lighthouse rating band for that metric, not a judgement of the page.
        </p>
      </div>
    </section>
  );
}

/* ═══════════════ 2 · what is slow ═══════════════ */
function WhatIsSlow({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan, side } = result;

  const cards = useMemo(() => {
    const all = [...side.insights, ...side.diagnostics];
    const worth = (x: { savingsMs?: number; savingsKb?: number }) =>
      (x.savingsMs || 0) >= 50 || (x.savingsKb || 0) >= 40;
    type Card = {
      headline: string; body: string;
      saving: { savingsMs: number; savingsKb: number };
      generated?: boolean;
    };
    const out: Card[] = [];
    const seen = new Set<string>();

    // Plan order, not Lighthouse order — "biggest first" has to actually be true.
    for (const f of plan.plan) {
      const best = all
        .filter((x) => x.module === f.module && !x.business?.generic)
        .sort((p, q) => (q.savingsMs || 0) - (p.savingsMs || 0))[0];
      const copy = best?.business ?? f.business;
      if (!copy || copy.generic || seen.has(f.module)) continue;
      seen.add(f.module);
      out.push({ headline: copy.headline, body: copy.body, saving: { savingsMs: f.savedMs, savingsKb: f.savedKb } });
    }

    // Findings that map to no optimiser module. Their only wording used to be
    // Lighthouse's own, so the business layer dropped them — including, on some
    // pages, the largest single saving in the run. If the explain layer wrote
    // copy for them they appear here, flagged as written rather than measured.
    for (const a of plan.audits) {
      if (!a.business || a.business.generic || a.module || !worth(a)) continue;
      if (seen.has(a.auditId)) continue;
      seen.add(a.auditId);
      out.push({
        headline: a.business.headline,
        body: a.business.body,
        saving: { savingsMs: a.savingsMs || 0, savingsKb: a.savingsKb || 0 },
        generated: (a.business as { generated?: boolean }).generated,
      });
    }

    return out.sort((x, y) => y.saving.savingsMs - x.saving.savingsMs).slice(0, 6);
  }, [plan, side]);

  if (biz) {
    return (
      <section>
        <SectionHead biz n="2" title="What was holding your page back"
          sub="Biggest first — the top one is worth more than the rest together." />
        <div className="grid gap-4 @lg:grid-cols-2">
          {cards.map((c, i) => (
            <div key={i} className={i === 0 ? "@lg:col-span-2" : ""}>
              <CauseCard card={c} rank={i} hero={i === 0} />
            </div>
          ))}
        </div>
      </section>
    );
  }

  const Row = ({ a }: { a: (typeof side.insights)[number] }) => (
    <div className="flex items-start gap-3 border-b border-line py-2.5 last:border-0">
      <span className="mt-1.5"><SevMark severity={a.severity} /></span>
      <span className="min-w-0 flex-1 text-[13.5px]">
        {a.title}
        {a.savings && <em className="not-italic text-ink-faint"> — {a.savings}</em>}
      </span>
      <code className="shrink-0 text-[11.5px] text-ink-faint">{a.auditId}</code>
    </div>
  );

  return (
    <section>
      <SectionHead n="2" title="Diagnosis" sub={`${plan.diagnosis.binding.abbr} is the binding constraint.`}
        meta={`${side.insights.length} insights · ${side.diagnostics.length} diagnostics · ${side.passedAudits} passed`} />
      <Card>
        <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">Insights</div>
        {side.insights.map((a) => <Row key={a.auditId} a={a} />)}
        <div className="mb-2 mt-6 text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">Diagnostics</div>
        {side.diagnostics.map((a) => <Row key={a.auditId} a={a} />)}
        <Note>
          Passed audits: {side.passedAudits}. LCP element is <b>{plan.diagnosis.lcpKind}</b>
          {plan.diagnosis.lcpElement && <> (<code>{plan.diagnosis.lcpElement.selector}</code>)</>}, which is why{" "}
          {plan.diagnosis.lcpKind === "text"
            ? "render-path work outranks image work in the plan"
            : "image delivery leads the plan"}.
        </Note>
      </Card>
    </section>
  );
}

type Cause = {
  headline: string; body: string;
  saving: { savingsMs: number; savingsKb: number };
  generated?: boolean;
};

function CauseCard({ card, rank, hero = false }: { card: Cause; rank: number; hero?: boolean }) {
  return (
    <Card className={hero ? "flex h-full flex-col" : ""}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={rank === 0 ? "poor" : "average"}>
          {rank === 0 ? "Biggest cause" : "Also slowing it down"}
        </Badge>
        {card.generated && (
          <span title="The measurement is ours; this explanation was written from it by a language model."
            className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-faint">
            explained
          </span>
        )}
      </div>
      <h3 className={hero
        ? "tighter mt-4 max-w-[24ch] text-pretty text-[26px] font-semibold leading-[1.1] sm:text-[32px]"
        : "tight mt-3 text-[18px] font-semibold"}>{card.headline}</h3>
      <p className={hero
        ? "mt-3 max-w-[62ch] text-[15.5px] leading-relaxed text-ink-soft"
        : "mt-2 text-[14px] leading-relaxed text-ink-soft"}>{card.body}</p>
      <div className={hero
        ? "mt-auto pt-5 text-[15px] font-medium text-ink"
        : "mt-4 text-[13px] font-medium text-ink"}>◷ {plainSaving(card.saving)}</div>
    </Card>
  );
}

/* ═══════════════ 3 · the plan ═══════════════ */
function ThePlan({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan } = result;
  return (
    <section>
      <SectionHead
        biz={biz}
        n="3"
        title={biz ? "What we would change" : "Plan"}
        sub={biz
          ? "Nothing has been done yet — your real site is untouched either way."
          : `${plan.plan.length} modules, ordered by projected point gain. Not yet executed.`}
        meta={`Σ +${plan.score.delta} pts`}
      />
      <Card>
        {plan.plan.map((f) => (
          <div key={f.module} className="flex flex-wrap items-start gap-3 border-b border-line py-3.5 last:border-0">
            {biz ? (
              <>
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="mt-0.5 shrink-0 text-good">
                  <circle cx="9" cy="9" r="9" fill="currentColor" opacity=".15" />
                  <path d="M5.5 9.5 7.5 11.5 12.5 6.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                </svg>
                <span className="min-w-0 flex-1">
                  <b className="text-[14px]">{f.plainTitle}</b>
                  <br />
                  <small className="text-[13px] leading-relaxed text-ink-soft">{f.plain}</small>
                </span>
                <Badge tone="soft">Proposed</Badge>
              </>
            ) : (
              <>
                <code className="shrink-0 rounded bg-ink/6 px-2 py-0.5 text-[11.5px]">{f.module}</code>
                <span className="min-w-0 flex-1">
                  <b className="text-[13.5px]">{f.label}</b>
                  <br />
                  <small className="text-[12.5px] leading-relaxed text-ink-soft">{f.action}</small>
                </span>
                <span className="shrink-0 text-right">
                  <b className={`text-[13px] tabular-nums ${f.points >= 0 ? "text-good" : "text-poor"}`}>
                    {f.points >= 0 ? "+" : ""}{f.points} pts
                  </b>
                  <br />
                  <small className="text-[11.5px] text-ink-faint">risk {f.risk} · conf {f.confidence}</small>
                </span>
              </>
            )}
          </div>
        ))}
        <Note>
          {biz
            ? "Nothing goes near your real site until we have made these on a copy and proved the page still looks exactly the same."
            : <>Savings are Lighthouse&apos;s own <code>metricSavings</code>, max-reduced within a module (audits overlap heavily), discounted by the module&apos;s confidence factor, then capped at half a metric and floored at 30% of measured. <b>Not yet executed</b> — the optimiser modules are the next thing to build.</>}
        </Note>
      </Card>
    </section>
  );
}

/* ═══════════════ 3b · implementation (developer layer only) ═══════════════
 *
 * The plan says what would change and what it is worth. This says what it
 * looks like in a file. It is deliberately downstream of the plan and in the
 * same order, so a module that did not make the plan does not get a snippet —
 * the report never hands over code for work this page does not need.
 *
 * The host is chosen, not detected. Lighthouse reports no response headers to
 * us, so a "we see you are on Vercel" badge would be a guess, and a wrong guess
 * here hands someone a config file for a platform they do not use. */
function Implementation({ result }: { result: RunResult }) {
  const { plan } = result;
  const [host, setHost] = useState(HOSTS[0].id);
  const hostMeta = HOSTS.find((h) => h.id === host)!;

  const modules = plan.plan.filter((f) => IMPLEMENTATION[f.module]);
  const hostBound = modules.filter((f) => IMPLEMENTATION[f.module].host).length;

  return (
    <section>
      <SectionHead n="4" title="Implementation" meta={`${modules.length} modules · patterns, not a patch`}
        sub="What each planned module looks like in a file. Placeholder paths — the run measured a page, it did not read your repository." />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-line bg-surface px-4 py-3">
        <span className="text-[12.5px] text-ink-soft">Host</span>
        <div className="flex flex-wrap gap-1">
          {HOSTS.map((h) => (
            <button key={h.id} onClick={() => setHost(h.id)}
              aria-pressed={host === h.id}
              className={`rounded-full px-3 py-1 font-mono text-[11.5px] transition ${
                host === h.id ? "bg-accent text-on-accent" : "border border-line text-ink-soft hover:text-ink"
              }`}>
              {h.label}
            </button>
          ))}
        </div>
        <span className="text-[11.5px] text-ink-faint">
          not detected — {hostBound} of these {hostBound === 1 ? "module is" : "modules are"} served, not shipped
        </span>
      </div>

      <div className="space-y-4">
        {modules.map((f) => {
          const impl = IMPLEMENTATION[f.module];
          const hostStep = impl.host?.[host];
          return (
            <Card key={f.module}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <code className="shrink-0 rounded bg-ink/6 px-2 py-0.5 text-[11.5px]">{f.module}</code>
                  <b className="truncate text-[13.5px]">{f.label}</b>
                </div>
                <span className="shrink-0 font-mono text-[11.5px] text-ink-faint">
                  <b className={f.points >= 0 ? "text-good" : "text-poor"}>{f.points >= 0 ? "+" : ""}{f.points} pts</b>
                  {" · risk "}{f.risk}{" · conf "}{f.confidence}
                </span>
              </div>

              <div className="space-y-3">
                {impl.steps.map((step) => (
                  <CodeBlock key={step.title} code={step.code} lang={step.lang} label={step.title} />
                ))}
                {hostStep && (
                  <CodeBlock code={hostStep.code} lang={hostStep.lang}
                    label={`${hostMeta.label} · ${hostStep.file ?? hostMeta.file}`} />
                )}
              </div>

              {/* Every one of these changes has a way of looking like it
                  worked while costing something elsewhere, so each module
                  carries both halves: the trap, and the measurement that
                  settles it. A snippet without them is a suggestion. */}
              <div className="mt-5 grid gap-3 rounded-xl border border-line bg-ink/[0.035] p-4 text-[12.5px] leading-relaxed @xl:grid-cols-2 @xl:gap-5">
                <p className="text-ink-soft">
                  <b className="mr-1.5 inline-block text-[11px] font-medium uppercase tracking-[0.14em] text-average">Watch out</b>
                  <br />
                  {impl.verify}
                </p>
                <p className="text-ink-soft">
                  <b className="mr-1.5 inline-block text-[11px] font-medium uppercase tracking-[0.14em] text-good">Confirm it worked</b>
                  <br />
                  {impl.check}
                </p>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

/* ═══════════════ 4 · what it is worth ═══════════════ */
function WhatItIsWorth({
  result, biz, job,
}: { result: RunResult; biz: boolean; job: ReturnType<typeof jobCopy> }) {
  const { plan, side } = result;
  const lcp = plan.metrics.find((m) => m.id === "lcp")!;
  const fcp = plan.metrics.find((m) => m.id === "fcp")!;
  const tbt = plan.metrics.find((m) => m.id === "tbt")!;
  const e = plan.businessEstimates;
  const w = side.weight;
  const savedKb = plan.plan.reduce((s, f) => Math.max(s, f.savedKb), 0);

  if (biz) {
    const impacts = [
      { k: "Wait before your main content shows up", v: pct(lcp.before.value, lcp.after.value),
        from: fmt(lcp, lcp.before.value), to: fmt(lcp, lcp.after.value),
        note: `${secs(lcp.before.value - lcp.after.value)} of waiting gone` },
      { k: "Time looking at a blank screen", v: pct(fcp.before.value, fcp.after.value),
        from: fmt(fcp, fcp.before.value), to: fmt(fcp, fcp.after.value), note: "they see something sooner" },
      { k: "How much a visitor downloads", v: w.total ? Math.round((savedKb / w.total) * 100) : 0,
        from: kb(w.total), to: `about ${kb(Math.max(0, w.total - savedKb))}`,
        note: `${kb(savedKb)} less off their data plan` },
    ];
    return (
      <section>
        <SectionHead biz n="1" title="What that changes for a visitor"
          sub="Your page as it loads today, and as it would load after the changes in 03. Projected from the measurement, not a target we picked." />

        <Reveal className="mb-4">
        <Card>
          <CardHead title="How long someone waits" chip="today, and after the changes" />
          <WaitLine
            fcpBefore={fcp.before.value} lcpBefore={lcp.before.value}
            fcpAfter={fcp.after.value} lcpAfter={lcp.after.value}
            thing={plan.diagnosis.lcpKind === "image" ? "your main picture" : "your words"}
          />
          <Note>
            The pale stretch is a blank screen — nothing has arrived yet. The coloured stretch is a page that is
            loading but is not yet the thing they came for. The line is the moment{" "}
            {plan.diagnosis.lcpKind === "image" ? "your main picture" : "your words"} actually appear.
          </Note>
        </Card>
        </Reveal>

        <div className="grid gap-4 @md:grid-cols-2 @2xl:grid-cols-3">
          {impacts.map((i, n) => (
            <Reveal key={i.k} delay={n * 90}>
            <Card>
              <div className="tighter text-[52px] font-semibold leading-none text-good sm:text-[64px]">
                {i.v > 0 ? `−${i.v}%` : `+${Math.abs(i.v)}%`}
              </div>
              <div className="mt-3 text-[14px] font-medium">{i.k}</div>
              <div className="mt-1 text-[13px] text-ink-soft">
                <s className="text-ink-faint">{i.from}</s> → <b className="text-ink">{i.to}</b>
              </div>
              <div className="mt-1 text-[12.5px] text-ink-faint">{i.note}</div>
            </Card>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-4">
        <Card>
          <CardHead title="What a visitor downloads to see this page" chip={`${side.weight.requests ?? "?"} files`} />
          <WeightRing weight={side.weight} />
          <Note>
            Every one of these has to arrive over a phone connection before the page is finished.{" "}
            {(() => {
              const top = [
                ["Photos", side.weight.images], ["Code", side.weight.js],
                ["Lettering", side.weight.fonts], ["Design", side.weight.css],
              ].sort((a, b) => (b[1] as number) - (a[1] as number))[0];
              const share = side.weight.total ? Math.round(((top[1] as number) / side.weight.total) * 100) : 0;
              return `${top[0]} alone is ${share}% of it.`;
            })()}
          </Note>
        </Card>
        </Reveal>

        <Reveal className="mt-4">
        <Card>
          <CardHead title={`What this could be worth — a rough estimate`} chip="the only guess in this report" />
          <div className="grid gap-6 @md:grid-cols-2 @2xl:grid-cols-3">
            <div>
              <div className="tighter text-[38px] font-semibold leading-none sm:text-[44px]">−{e.bounceReductionPct[0]}–{e.bounceReductionPct[1]}%</div>
              <div className="mt-1 text-[13px] text-ink-soft">visitors who give up before the page loads</div>
            </div>
            <div>
              <div className="tighter text-[38px] font-semibold leading-none sm:text-[44px]">+{e.conversionUpliftPct[0]}–{e.conversionUpliftPct[1]}%</div>
              <div className="mt-1 text-[13px] text-ink-soft">{job.metricName}, on a phone</div>
            </div>
            <div>
              <div className="tighter text-[38px] font-semibold leading-none sm:text-[44px]">{secs(e.loadTimeBefore - e.loadTimeAfter)}</div>
              <div className="mt-1 text-[13px] text-ink-soft">less waiting — the change both estimates rest on</div>
            </div>
          </div>
          <Note><b className="text-ink">Where these come from:</b> {e.plainBasis}</Note>
        </Card>
        </Reveal>
      </section>
    );
  }

  const maxAbs = Math.max(...plan.metrics.map((m) => Math.abs(m.points)));
  return (
    <section>
      <SectionHead n="1" title="Projection" sub="Δsubscore × weight, summing to the score delta."
        meta={`${plan.score.before} → ${plan.score.after}`} />
      <div className="grid gap-4 @2xl:grid-cols-2">
        <Card>
          <CardHead title="Score composition" chip="arc = weight · colour = rating" />
          <div className="flex flex-wrap items-center justify-center gap-6">
            <MetricRing metrics={plan.metrics} side="before" total={plan.score.before} />
            <MetricRing metrics={plan.metrics} side="after" total={plan.score.after} />
          </div>
        </Card>
        <Card>
          <CardHead title={`Where the +${plan.score.delta} comes from`} chip="projected" />
          {[...plan.metrics].sort((a, b) => b.points - a.points).map((m) => (
            <div key={m.id} className="flex items-center gap-3 py-1.5">
              <code className="w-9 shrink-0 text-[11.5px] text-ink-faint">{m.abbr}</code>
              <div className="h-2 flex-1 rounded-full bg-ink/6">
                <i className={`block h-full rounded-full ${m.points >= 0 ? "bg-good" : "bg-poor"}`}
                  style={{ width: `${maxAbs ? (Math.abs(m.points) / maxAbs) * 100 : 0}%` }} />
              </div>
              <span className={`w-16 shrink-0 text-right text-[12.5px] tabular-nums ${m.points >= 0 ? "text-good" : "text-poor"}`}>
                {m.points >= 0 ? "+" : ""}{m.points} pts
              </span>
            </div>
          ))}
          <Note>
            Deferring work past first paint moves it rather than deleting it, so TBT carries a modelled
            penalty instead of every metric only improving.
          </Note>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHead title="Metrics · before → projected" chip="subscore recomputed from raw values" />
        <div className="scroll-x">
          <table className="w-full min-w-[42rem] text-[13px]">
            <thead className="text-[11.5px] uppercase tracking-wide text-ink-faint">
              <tr className="border-b border-line">
                <th className="py-2 text-left font-medium">Metric</th>
                <th className="py-2 text-right font-medium">Before</th>
                <th className="py-2 text-right font-medium">After</th>
                <th className="py-2 text-right font-medium">Subscore</th>
                <th className="py-2 text-right font-medium">Weight</th>
                <th className="py-2 text-right font-medium">Points</th>
              </tr>
            </thead>
            <tbody>
              {plan.metrics.map((m) => (
                <tr key={m.id} className="border-b border-line last:border-0">
                  <td className="py-2.5">
                    <span className="inline-flex items-center gap-2">
                      <SevMark severity={rating(m, "after")} />
                      {m.name} <code className="text-[11px] text-ink-faint">{m.abbr}</code>
                    </span>
                  </td>
                  <td className={`py-2.5 text-right tabular-nums ${RATING_TEXT[rating(m, "before")]}`}>{fmt(m, m.before.value)}</td>
                  <td className={`py-2.5 text-right tabular-nums ${RATING_TEXT[rating(m, "after")]}`}>{fmt(m, m.after.value)}</td>
                  <td className="py-2.5 text-right tabular-nums text-ink-soft">{m.subscoreBefore} → {m.subscoreAfter}</td>
                  <td className="py-2.5 text-right tabular-nums text-ink-soft">{Math.round(m.weight * 100)}%</td>
                  <td className={`py-2.5 text-right tabular-nums ${m.points >= 0 ? "text-good" : "text-poor"}`}>
                    {m.points >= 0 ? "+" : ""}{m.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

/* ═══════════════ 5 · evidence ═══════════════ */
function Evidence({ result, biz }: { result: RunResult; biz: boolean }) {
  const { side, plan } = result;
  const spread = Math.max(...side.score.runs) - Math.min(...side.score.runs);

  return (
    <section>
      <SectionHead biz={biz} n={biz ? "4" : "5"} title={biz ? "The evidence underneath this" : "Evidence"}
        sub={biz ? "Nothing here is a stock figure — it is your page, measured." : `Median of ${side.score.runs.length} · spread ${spread}`}
        meta={side.capturedAt} />

      <div className="grid gap-4 @2xl:grid-cols-2">
        <Card>
          <CardHead title={biz ? "Your page loading, second by second" : "Filmstrip"} chip={side.strategy} />
          {side.filmstrip.length ? (
            <div className="scroll-x">
              <div className="flex gap-2">
                {side.filmstrip.slice(0, 9).map((f, i) => (
                  <figure key={i} className="shrink-0 text-center">
                    {/* Lighthouse ships these as base64 JPEG data URIs. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.data} alt="" width={52} className="rounded border border-line" loading="lazy" />
                    <figcaption className="mt-1 text-[10.5px] text-ink-faint">{(f.timing / 1000).toFixed(1)}s</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-ink-faint">No filmstrip captured on this run.</p>
          )}
          <Note>{biz ? "The empty frames at the start are your visitor staring at nothing." : "screenshot-thumbnails, from the run closest to the median."}</Note>
        </Card>

        <Card>
          <CardHead title={biz ? "We ran it more than once" : "Run variance"} chip={`spread ${spread}`} />
          <div className="space-y-1.5">
            {side.score.runs.map((v, i) => (
              <div key={i} className={`flex items-center justify-between rounded-lg px-3 py-2 text-[13px] ${
                i === Math.floor(side.score.runs.length / 2) ? "bg-ink/5 font-medium" : ""
              }`}>
                <span className="text-ink-soft">
                  Run {i + 1}{i === Math.floor(side.score.runs.length / 2) && " · median"}
                </span>
                <b className={`tabular-nums ${RATING_TEXT[band(v)]}`}>{v}</b>
              </div>
            ))}
          </div>
          <Note>
            {biz
              ? "Speed tests are noisy. We keep the middle result so one unlucky load cannot flatter or damn your page."
              : <>All runs from {side.source} ({side.capturedAt}). Median-of-scores {plan.score.reportedBefore}, score-of-median-metrics {plan.score.before} — {plan.score.reconcileNote}.</>}
          </Note>
        </Card>
      </div>

      {!biz && (
        <Card className="mt-4">
          <CardHead title="Environment" chip={`Lighthouse ${side.lighthouse}`} />
          <dl className="grid gap-x-6 gap-y-2 text-[13px] @lg:grid-cols-2">
            {[
              ["Captured", side.capturedAt],
              ["Device", side.device],
              ["Throttling", side.throttling],
              ["Source", side.source],
              ["Page weight", `${kb(side.weight.total)} · ${side.weight.requests ?? "?"} requests`],
              ["Guardrails", `a11y ${side.categories.accessibility} · BP ${side.categories.bestPractices} · SEO ${side.categories.seo}`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line py-1.5">
                <dt className="text-ink-faint">{k}</dt>
                <dd className="text-right text-ink-soft">{v}</dd>
              </div>
            ))}
          </dl>
          <Note>
            CrUX field data is not used here — this is lab data. Guardrail categories are captured so
            &quot;we gained speed without losing anything else&quot; stays checkable rather than asserted.
          </Note>
        </Card>
      )}
    </section>
  );
}

/* One heading, two registers, because the two layers are read differently.
   The business layer is read like a document: the heading is a landmark you
   find while scrolling past, so it is set large and quiet, with the step
   number demoted to a numeral beside it. The developer layer is read like a
   console: the heading is a section marker between dense blocks, so it is a
   monospace rule carrying the run's own metadata on the right. Same component,
   because they must stay in the same order and numbering. */
function SectionHead({
  n, title, sub, biz = false, meta,
}: { n: string; title: string; sub: string; biz?: boolean; meta?: string }) {
  if (!biz) {
    return (
      <div className="mb-4 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
          <h2 className="font-mono text-[13px] font-medium text-ink">
            <span className="text-ink-faint">§{n} </span>{title.toLowerCase()}
          </h2>
          {meta && <code className="text-[11px] text-ink-faint">{meta}</code>}
        </div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">{sub}</p>
      </div>
    );
  }
  return (
    <div className="mb-7 flex items-start gap-4 sm:gap-5">
      <span className="mt-1.5 shrink-0 font-mono text-[15px] text-ink-faint sm:mt-3 sm:text-[17px]">0{n}</span>
      <div className="min-w-0">
        <h2 className="tighter max-w-[18ch] text-pretty text-[30px] font-semibold leading-[1.05] sm:text-[40px]">{title}</h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-soft">{sub}</p>
      </div>
    </div>
  );
}
