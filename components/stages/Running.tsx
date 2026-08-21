"use client";
/* ============================================================================
 * The interstitial between onboarding and the report.
 *
 * PSI takes 20–40s per run, so the run-score boxes below show each one
 * landing with its score rather than a spinner of unknown length. Watching
 * the scores arrive also makes the median-of-N argument without having to
 * explain it.
 *
 * Above that: a live checklist from engine/core/quickscan.js, a handful of
 * real HTTP checks against the actual URL that land within a few seconds —
 * see the module comment there. It exists because the first 20–40s of a PSI
 * run has nothing true to show yet; this does, and it is real, not staged.
 * ========================================================================== */
import type { Brief, CheckStatus, QuickCheck, QuickScanSummary } from "@/lib/types";

/* Fixed display order, independent of arrival order — the six checks after
   "connect" run concurrently and can settle in any sequence, but a row that
   jumps position every time one lands would read as glitchy rather than
   alive. Ids match engine/core/quickscan.js. */
const EXPECTED: { id: string; label: string }[] = [
  { id: "connect", label: "Fetching the page" },
  { id: "compression", label: "Text compression" },
  { id: "viewport", label: "Mobile viewport" },
  { id: "render-path", label: "Render-blocking resources" },
  { id: "head-hints", label: "Third-party connections" },
  { id: "images", label: "Images" },
  { id: "fonts", label: "Font loading" },
];

const DOT: Record<CheckStatus, string> = {
  pass: "bg-good", warn: "bg-average", fail: "bg-poor", skip: "bg-white/30",
};
const VERDICT_LABEL: Record<QuickScanSummary["verdict"], string> = {
  good: "No obvious issues found", average: "A few things worth a look", poor: "Several issues found",
};
const VERDICT_COLOR: Record<QuickScanSummary["verdict"], string> = {
  good: "text-good", average: "text-average", poor: "text-poor",
};

function CheckRow({ id, label, check, index }: { id: string; label: string; check?: QuickCheck; index: number }) {
  const landed = Boolean(check);
  return (
    <li
      className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
        landed ? "border-white/15 bg-white/[0.04]" : "border-white/5"
      } ${landed ? "check-landed" : ""}`}
      style={{ "--check-delay": `${index * 40}ms` } as React.CSSProperties}
    >
      <span className="relative mt-1 grid size-3.5 shrink-0 place-items-center">
        {landed ? (
          <span aria-hidden className={`dot-landed size-2 rounded-full ${DOT[check!.status]}`} />
        ) : (
          <span aria-hidden className="check-spinner" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[13px] font-medium ${landed ? "text-white" : "text-white/40"}`}>
          {label}
        </span>
        <span className="mt-0.5 block text-[12px] leading-snug text-white/55">
          {landed ? check!.detail : "Checking…"}
        </span>
      </span>
    </li>
  );
}

export default function Running({
  brief, status, runs, total, quickChecks, quickSummary,
}: {
  brief: Brief; status: string; runs: number[]; total: number;
  quickChecks: QuickCheck[]; quickSummary: QuickScanSummary | null;
}) {
  const done = runs.length;
  const byId = new Map(quickChecks.map((c) => [c.id, c]));

  return (
    <main className="relative grid min-h-dvh place-items-center px-6 py-16 text-white">
      <div className="w-full max-w-2xl">
        <p className="fade text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">
          Measuring
        </p>
        <h1 className="rise tighter mt-4 break-words font-semibold leading-[0.95]"
          style={{ fontSize: "var(--text-major)" }}>
          {brief.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        </h1>

        <div className="mt-9">
          <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/20">
            <div className="relative h-full overflow-hidden rounded-full bg-white transition-[width] duration-700 ease-out"
              style={{ width: `${total ? (done / total) * 100 : 8}%` }}>
              <span aria-hidden className="progress-shimmer absolute inset-0" />
            </div>
          </div>
          <p role="status" aria-live="polite" className="mt-4 text-[14px] text-white/75">{status}</p>
        </div>

        <div className="mt-8 flex flex-wrap gap-2.5">
          {Array.from({ length: total }, (_, i) => {
            const score = runs[i];
            const landed = score != null;
            return (
              <div key={i}
                className={`flex h-16 w-20 flex-col items-center justify-center rounded-xl border transition-colors duration-500 ${
                  landed ? "score-landed border-white/40 bg-white/10 text-white" : "border-white/15 text-white/30"
                }`}>
                <span className="text-[19px] font-semibold tabular-nums">{score ?? "··"}</span>
                <span className="text-[10.5px] text-white/50">run {i + 1}</span>
              </div>
            );
          })}
        </div>

        <p className="mt-8 max-w-lg text-[13px] leading-relaxed text-white/55">
          Five runs, then the median of the score and of every metric independently. A single
          Lighthouse run is noisy enough that it proves very little on its own.
        </p>

        {/* Live quick scan — real HTTP checks, landing in the meantime. */}
        <div className="mt-10 border-t border-white/10 pt-8">
          <div className="flex items-baseline justify-between gap-4">
            <p className="fade text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">
              While that runs
            </p>
            {quickSummary && (
              <p className={`fade text-[12px] font-medium ${VERDICT_COLOR[quickSummary.verdict]}`}>
                {VERDICT_LABEL[quickSummary.verdict]}
              </p>
            )}
          </div>
          <ul className="mt-4 space-y-1.5">
            {EXPECTED.map((e, i) => (
              <CheckRow key={e.id} id={e.id} label={e.label} check={byId.get(e.id)} index={i} />
            ))}
          </ul>
          <p className="mt-4 text-[11.5px] leading-relaxed text-white/40">
            Plain HTTP requests against the real page — not Lighthouse, not a projection. The full
            measurement above is what the report is built from.
          </p>
        </div>
      </div>
    </main>
  );
}
