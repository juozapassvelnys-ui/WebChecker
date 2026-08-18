"use client";
/* ============================================================================
 * The interstitial between onboarding and the report.
 *
 * PSI takes 20–40s per run, so this shows each run landing with its score
 * rather than a spinner of unknown length. Watching the scores arrive also
 * makes the median-of-N argument without having to explain it.
 * ========================================================================== */
import type { Brief } from "@/lib/types";

export default function Running({
  brief, status, runs, total,
}: { brief: Brief; status: string; runs: number[]; total: number }) {
  const done = runs.length;
  return (
    <main className="relative grid min-h-dvh place-items-center px-6 text-white">
      <div className="w-full max-w-2xl">
        <p className="fade text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">
          Measuring
        </p>
        <h1 className="rise tighter mt-4 break-words font-semibold leading-[0.95]"
          style={{ fontSize: "var(--text-major)" }}>
          {brief.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        </h1>

        <div className="mt-9">
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-white transition-all duration-700 ease-out"
              style={{ width: `${total ? (done / total) * 100 : 8}%` }} />
          </div>
          <p role="status" aria-live="polite" className="mt-4 text-[14px] text-white/75">{status}</p>
        </div>

        <div className="mt-8 flex flex-wrap gap-2.5">
          {Array.from({ length: total }, (_, i) => {
            const score = runs[i];
            return (
              <div key={i}
                className={`flex h-16 w-20 flex-col items-center justify-center rounded-xl border transition ${
                  score == null ? "border-white/15 text-white/30" : "border-white/40 bg-white/10 text-white"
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
      </div>
    </main>
  );
}
