"use client";
/* ============================================================================
 * Stage 3 — Conclusion.
 *
 * Three tracks, priced by how much of the loop you hand over: keep the sheet,
 * have it re-run on a schedule, or put the agent inside your system so it
 * detects, recommends and implements. Back on the gradient, because this is the
 * one place in the report where we are asking for something.
 *
 * The choice is asked HERE and not in onboarding: by now they have seen the
 * score, the plan and the projection, so it is a decision with evidence behind
 * it rather than a preference stated blind.
 * ========================================================================== */
import { useState } from "react";
import type { Audience, RunResult } from "@/lib/types";
import { jobCopy } from "@/lib/format";

type TrackId = "keep" | "watch" | "agent";
type Cadence = "daily" | "weekly" | "monthly";

const CADENCE: { id: Cadence; label: string; sub: string }[] = [
  { id: "daily", label: "Daily", sub: "Ships most days" },
  { id: "weekly", label: "Weekly", sub: "The usual choice" },
  { id: "monthly", label: "Monthly", sub: "Stable, rarely changes" },
];

export default function Conclusion({
  result, audience, onBack, onRestart,
}: { result: RunResult; audience: Audience; onBack: () => void; onRestart: () => void }) {
  const biz = audience === "business";
  const job = jobCopy(result.brief);
  const { plan, side } = result;

  const [track, setTrack] = useState<TrackId>("watch");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [ack, setAck] = useState<string | null>(null);

  const TRACKS: Record<TrackId, {
    label: string; price: string; tagline: string;
    bestIf: string; points: string[]; cta: string; ack: string;
  }> = {
    keep: {
      label: biz ? "Keep this analysis" : "Export the run",
      price: "Free",
      tagline: biz
        ? "The spreadsheet and this report are yours. No account, nothing expires."
        : "The result object, the raw Lighthouse runs and the plan, in files you own.",
      bestIf: biz ? "You are handing this to someone else to implement." : "You are filing it as evidence or quoting the work out.",
      points: biz
        ? [
            "The full analysis as a spreadsheet — every problem, its cost, and the fix",
            "This report stays at a private link you can forward to anyone",
            "The exact list of changes, so anyone can quote you a price for the work",
            "Yours to keep and re-share — nothing expires and nothing is upsold later",
          ]
        : [
            "webchecker-result.json — the object this entire report renders from",
            `lighthouse/*.json — all ${side.score.runs.length} raw runs, unedited`,
            "plan.csv — module, audits, projected points, risk, confidence",
            "No account, no telemetry, no callback",
          ],
      cta: biz ? "Download the spreadsheet" : "Export the bundle",
      ack: "In the built product this writes webchecker-report.zip. Stubbed in this demo.",
    },
    watch: {
      label: biz ? "Re-run it on a schedule" : "Scheduled re-measurement",
      price: "Subscription",
      tagline: biz
        ? "We measure the same page the same way, and only tell you when it slips."
        : "Threshold-based regression alerting on the median, not on single runs.",
      bestIf: biz ? "The site changes and you want to know before your customers do." : "You want a regression signal without wiring CI.",
      points: biz
        ? [
            `Re-tested ${cadence}, the same way, so the numbers stay comparable over time`,
            "One email only if it slows down — silence means it is still fast",
            "Every check is kept, so you can see how the page has held up over months",
            "No work for you and nothing to install",
          ]
        : [
            `cron: measure(url, ${side.strategy}, runs=5) ${cadence}`,
            "Alert when the median drops > 5 points or LCP crosses 2,500 ms twice running",
            "Median-based thresholds so 4G noise does not page anyone",
            "Webhook out to Slack / email / PagerDuty",
          ],
      cta: biz ? `Watch this page ${cadence}` : `Schedule ${cadence} runs`,
      ack: `Watch created — ${cadence} ${side.strategy} re-check. Stubbed in this demo.`,
    },
    agent: {
      label: biz ? "Put the agent inside your site" : "Onboard the agent",
      price: "Full engagement",
      tagline: biz
        ? "It watches, it works out what to do, and it makes the change for approval."
        : "Detection → recommendation → implementation, running against your source.",
      bestIf: biz ? "You want the fix actually made — and to stay made." : "You want PRs, not a report.",
      points: biz
        ? [
            "Detects: every page watched continuously, not just this one",
            "Recommends: the same analysis you just read, page by page, ranked",
            "Implements: prepares the actual changes and opens them for approval",
            "Nothing goes live until a person on your side reads it and says yes",
          ]
        : [
            "Detect — scheduled measurement across routes, budgets enforced in CI",
            "Recommend — the planner you just read, per route, ranked by projected points",
            "Implement — optimiser modules emit a source-level PR per module",
            "Gate — pixel parity, DOM parity and a smoke test before any PR is opened",
          ],
      cta: biz ? "Talk about onboarding it" : "Connect a repository",
      ack: "Onboarding flow — stubbed in this demo.",
    },
  };

  const t = TRACKS[track];

  return (
    <main className="relative min-h-dvh text-white">
      <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-6 sm:px-10">
        <button onClick={onBack}
          className="flex items-center gap-2 text-[13px] text-white/70 transition hover:text-white">
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
            <path d="M14 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Back to the results
        </button>
        <button onClick={onRestart}
          className="rounded-full border border-white/25 px-4 py-1.5 text-[13px] text-white/80 transition hover:border-white/60 hover:text-white">
          Measure another page
        </button>
      </header>

      <div className="mx-auto w-full max-w-5xl px-6 pb-16 sm:px-10">
        <p className="fade text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">Conclusion</p>
        <h1 className="rise tighter mt-4 font-semibold leading-[0.95]" style={{ fontSize: "var(--text-major)" }}>
          {biz ? "Three ways to take this forward." : "Three destinations for one object."}
        </h1>
        <p className="rise mt-5 max-w-2xl text-[15px] leading-relaxed text-white/75 sm:text-[16px]"
          style={{ animationDelay: "120ms" }}>
          {biz
            ? `${side.url} scores ${plan.score.before} out of 100 today and ${plan.score.after} once these changes are made. You can stop here and keep everything, have us keep checking, or hand the work over. You can change your mind later either way.`
            : `The run is final: ${plan.score.before} → ${plan.score.after} projected, ${plan.plan.length} modules, ${plan.audits.length} audits classified. Everything below consumes that same object.`}
        </p>

        {/* ── track picker ── */}
        <div className="rise mt-10 grid gap-3 sm:grid-cols-3" style={{ animationDelay: "200ms" }}>
          {(Object.keys(TRACKS) as TrackId[]).map((id) => {
            const on = track === id;
            return (
              <button key={id} onClick={() => setTrack(id)} aria-pressed={on}
                className={`rounded-2xl border p-5 text-left transition ${
                  on ? "border-white bg-white/15" : "border-white/20 hover:border-white/45"
                }`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[15px] font-semibold">{TRACKS[id].label}</span>
                  {id === "agent" && (
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-webchecker-abyss">
                      Full
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[12px] uppercase tracking-wider text-white/50">{TRACKS[id].price}</div>
                <p className="mt-2.5 text-[13px] leading-relaxed text-white/70">{TRACKS[id].tagline}</p>
              </button>
            );
          })}
        </div>

        {/* ── detail ── */}
        <div className="mt-6 rounded-2xl border border-white/20 bg-webchecker-abyss/35 p-6 backdrop-blur-sm sm:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="tight text-2xl font-semibold">{t.label}</h2>
            <span className="rounded-full border border-white/25 px-3 py-1 text-[12px] text-white/70">
              best if: {t.bestIf}
            </span>
          </div>

          {track === "watch" && (
            <div className="mt-6">
              <div className="mb-2.5 text-[13px] font-medium text-white/85">How often?</div>
              <div className="flex flex-wrap gap-2.5">
                {CADENCE.map((c) => (
                  <button key={c.id} onClick={() => setCadence(c.id)} aria-pressed={cadence === c.id}
                    className={`flex-1 basis-40 rounded-xl border px-4 py-3 text-left transition ${
                      cadence === c.id ? "border-white bg-white/15" : "border-white/20 hover:border-white/45"
                    }`}>
                    <span className="block text-[14px] font-medium">{c.label}</span>
                    <span className="mt-0.5 block text-[12px] text-white/55">{c.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <ul className="mt-6 space-y-2.5">
            {t.points.map((p) => (
              <li key={p} className="flex gap-3 text-[14px] leading-relaxed text-white/80">
                <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden className="mt-0.5 shrink-0 text-white/60">
                  <path d="M4 9.5 7.2 12.5 14 5.5" stroke="currentColor" strokeWidth="1.8" fill="none"
                    strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>{p}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button onClick={() => setAck(t.ack)}
              className="rounded-full bg-white px-7 py-3 text-[15px] font-medium text-webchecker-abyss transition hover:bg-white/90 active:scale-[0.98]">
              {t.cta}
            </button>
            <span className="text-[13px] text-white/60">
              {track === "agent"
                ? biz ? "Nothing goes live until someone on your side approves it." : "No PR is opened without passing the parity gate."
                : biz ? "You can switch to having it done for you later — this report stays valid." : "You can connect a repository later — the run stays valid."}
            </span>
          </div>

          {ack && (
            <p role="status" className="mt-5 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-[13px] text-white/85">
              {ack}
            </p>
          )}
        </div>

        <p className="mt-8 max-w-2xl text-[13px] leading-relaxed text-white/55">
          {biz
            ? `Whichever you pick, the results stay available to you — this is not a trial that expires. And whatever ${job.outcome} this page is meant to produce, the projection above is a range to check against your own figures, not a promise.`
            : "Every number in the report is measured or computed from measurements, except the bounce and conversion ranges, which are modelled from published elasticities and labelled as such."}
        </p>
      </div>
    </main>
  );
}
