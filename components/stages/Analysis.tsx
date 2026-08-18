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
import { useMemo } from "react";
import type { Audience, RunResult } from "@/lib/types";
import { Badge, Card, CardHead, MetricRing, Note, SevMark } from "@/components/report/Primitives";
import Overview from "@/components/report/Overview";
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
            <div role="tablist" aria-label="Report layer" className="flex rounded-full border border-line bg-webchecker-abyss/45 p-0.5">
              {(["business", "dev"] as Audience[]).map((a) => (
                <button key={a} role="tab" aria-selected={audience === a} onClick={() => onAudience(a)}
                  className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition ${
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
            <WhatIsSlow result={result} biz={biz} />
            <ThePlan result={result} biz={biz} />
            <WhatItIsWorth result={result} biz={biz} job={job} />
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
function Verdict({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan, side } = result;
  const lcp = plan.metrics.find((m) => m.id === "lcp")!;
  const before = plan.score.before, after = plan.score.after;
  // Claim as the headline, the sentence that backs it at reading size beneath.
  const [claim, detail] = splitLead(biz ? plan.diagnosis.plain : plan.diagnosis.headline);

  return (
    <section>
      {!result.provenance.live && (
        <div className="mb-6 rounded-xl border border-average/35 bg-average/15 p-4 text-[13px] leading-relaxed text-ink-soft">
          <b className="text-ink">This is a sample run, not your page.</b>{" "}
          {result.provenance.fallbackReason} {result.provenance.fallbackFix}{" "}
          Everything below is a real measurement of <code>{side.url}</code> — it just is not the URL you typed.
        </div>
      )}

      <div className="rounded-2xl border border-line bg-surface p-7 sm:p-9">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-ink-faint">
            {biz ? "Where you are" : `Baseline · median of ${side.score.runs.length} runs`}
          </p>
          <h1 className="tighter mt-3 max-w-[20ch] text-pretty text-[29px] font-semibold leading-[1.1] sm:max-w-[34ch] sm:text-[38px]">
            {claim}
          </h1>
          {detail && (
            <p className="mt-4 max-w-2xl text-[16px] leading-[1.6] text-ink-soft sm:text-[17px]">{detail}</p>
          )}
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Badge tone={band(before)}>{before} / 100 today</Badge>
            <Badge tone={band(after)}>{after} / 100 projected</Badge>
            {/* In the business layer the headline already states this wait when
                LCP is the binding constraint — printing it again two lines later
                reads as a stutter, not as emphasis. */}
            {(!biz || plan.diagnosis.binding.id !== "lcp") && (
              <Badge tone="soft">
                {biz ? `${secs(lcp.before.value)} before your content shows` : `LCP ${fmt(lcp, lcp.before.value)} · ${side.device}`}
              </Badge>
            )}
          </div>
          {biz && (
            <p className="mt-5 max-w-xl text-[14px] leading-relaxed text-ink-soft">
              We loaded your page {side.score.runs.length} times and kept the middle result, so one unlucky
              load cannot skew the number.
            </p>
          )}
        </div>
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
        <SectionHead n="1" title="What was holding your page back" sub="Biggest first." />
        <div className="grid gap-4 @lg:grid-cols-2">
          {cards.map((c, i) => (
            <Card key={i}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={i === 0 ? "poor" : "average"}>{i === 0 ? "Biggest cause" : "Also slowing it down"}</Badge>
                {c.generated && (
                  <span title="The measurement is ours; this explanation was written from it by a language model."
                    className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-faint">
                    explained
                  </span>
                )}
              </div>
              <h3 className="tight mt-3 text-lg font-semibold">{c.headline}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{c.body}</p>
              <div className="mt-4 text-[13px] font-medium text-ink">◷ {plainSaving(c.saving)}</div>
            </Card>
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
      <SectionHead n="1" title="Diagnosis" sub={`${plan.diagnosis.binding.abbr} is the binding constraint.`} />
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

/* ═══════════════ 3 · the plan ═══════════════ */
function ThePlan({ result, biz }: { result: RunResult; biz: boolean }) {
  const { plan } = result;
  return (
    <section>
      <SectionHead
        n="2"
        title={biz ? "What we would change" : "Plan"}
        sub={biz
          ? "Nothing has been done yet — your real site is untouched either way."
          : `${plan.plan.length} modules, ordered by projected point gain. Not yet executed.`}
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
        <SectionHead n="3" title="What that changes for a visitor" sub="Projected from the measurement, not a target we picked." />
        <div className="grid gap-4 @md:grid-cols-2 @2xl:grid-cols-3">
          {impacts.map((i) => (
            <Card key={i.k}>
              <div className="tighter text-4xl font-semibold text-good">
                {i.v > 0 ? `−${i.v}%` : `+${Math.abs(i.v)}%`}
              </div>
              <div className="mt-2 text-[13.5px] font-medium">{i.k}</div>
              <div className="mt-1 text-[13px] text-ink-soft">
                <s className="text-ink-faint">{i.from}</s> → <b className="text-ink">{i.to}</b>
              </div>
              <div className="mt-1 text-[12.5px] text-ink-faint">{i.note}</div>
            </Card>
          ))}
        </div>

        <Card className="mt-4">
          <CardHead title={`What this could be worth — a rough estimate`} chip="the only guess in this report" />
          <div className="grid gap-6 @md:grid-cols-2 @2xl:grid-cols-3">
            <div>
              <div className="tighter text-3xl font-semibold">−{e.bounceReductionPct[0]}–{e.bounceReductionPct[1]}%</div>
              <div className="mt-1 text-[13px] text-ink-soft">visitors who give up before the page loads</div>
            </div>
            <div>
              <div className="tighter text-3xl font-semibold">+{e.conversionUpliftPct[0]}–{e.conversionUpliftPct[1]}%</div>
              <div className="mt-1 text-[13px] text-ink-soft">{job.metricName}, on a phone</div>
            </div>
            <div>
              <div className="tighter text-3xl font-semibold">{secs(e.loadTimeBefore - e.loadTimeAfter)}</div>
              <div className="mt-1 text-[13px] text-ink-soft">less waiting — the change both estimates rest on</div>
            </div>
          </div>
          <Note><b className="text-ink">Where these come from:</b> {e.plainBasis}</Note>
        </Card>
      </section>
    );
  }

  const maxAbs = Math.max(...plan.metrics.map((m) => Math.abs(m.points)));
  return (
    <section>
      <SectionHead n="3" title="Projection" sub="Δsubscore × weight, summing to the score delta." />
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
      <SectionHead n="4" title={biz ? "The evidence underneath this" : "Evidence"}
        sub={biz ? "Nothing here is a stock figure — it is your page, measured." : `Median of ${side.score.runs.length} · spread ${spread}`} />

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

function SectionHead({ n, title, sub }: { n: string; title: string; sub: string }) {
  return (
    <div className="mb-6">
      <div className="flex items-center gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-medium text-on-accent sm:size-8 sm:text-[13px]">{n}</span>
        <h2 className="tight text-[26px] font-semibold sm:text-[32px]">{title}</h2>
      </div>
      <p className="mt-2 text-[14px] text-ink-soft">{sub}</p>
    </div>
  );
}
