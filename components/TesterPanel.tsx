"use client";
/* ============================================================================
 * TesterPanel — a demo control, not product UI.
 *
 * Lets whoever is driving the demo pick where the run's data comes from:
 *   Auto   — what a visitor gets: try live, fall back to the sample
 *   Live   — live only; failures surface instead of falling back, so the error
 *            path can actually be exercised
 *   Sample — skip the API entirely: instant, no quota, deterministic
 *
 * Collapsed to a small pill by default and dismissible for the session, so it
 * stays out of the way when the demo is being shown to a client.
 * ========================================================================== */
import { useEffect, useState } from "react";
import type { DataSource } from "@/lib/types";

const OPTIONS: { id: DataSource; label: string; sub: string }[] = [
  { id: "auto", label: "Auto", sub: "Live, falling back to sample — what a visitor gets" },
  { id: "live", label: "Live API", sub: "PageSpeed Insights only; failures are shown, not hidden" },
  { id: "sample", label: "Sample", sub: "Skip the API — instant, no quota, always the same" },
];

const KEY = "webchecker.tester.source";

export function useDataSource(): [DataSource, (s: DataSource) => void] {
  const [source, setSource] = useState<DataSource>("sample");
  // Read after mount: localStorage is not available during SSR, and seeding
  // state from it directly would mismatch the server-rendered markup.
  useEffect(() => {
    const saved = localStorage.getItem(KEY) as DataSource | null;
    if (saved && ["auto", "live", "sample"].includes(saved)) setSource(saved);
  }, []);
  const set = (s: DataSource) => {
    setSource(s);
    localStorage.setItem(KEY, s);
  };
  return [source, set];
}

export default function TesterPanel({
  source, onSource, lastRun,
}: {
  source: DataSource;
  onSource: (s: DataSource) => void;
  lastRun?: { live: boolean; source: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;

  const active = OPTIONS.find((o) => o.id === source)!;

  return (
    <div className="fixed bottom-4 left-4 z-50 print:hidden">
      {open ? (
        <div className="w-72 rounded-2xl border border-white/15 bg-webchecker-abyss/92 p-4 text-white shadow-2xl backdrop-blur-md">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/55">
              Tester · data source
            </span>
            <button onClick={() => setOpen(false)} aria-label="Collapse tester panel"
              className="text-white/50 transition hover:text-white">
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="space-y-1.5">
            {OPTIONS.map((o) => (
              <button key={o.id} onClick={() => onSource(o.id)} aria-pressed={source === o.id}
                className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                  source === o.id ? "border-white bg-white/15" : "border-white/15 hover:border-white/40"
                }`}>
                <span className="block text-[13px] font-medium">{o.label}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-white/55">{o.sub}</span>
              </button>
            ))}
          </div>

          {lastRun && (
            <p className="mt-3 border-t border-white/15 pt-3 text-[11px] leading-snug text-white/55">
              Last run: <b className={lastRun.live ? "text-good" : "text-average"}>
                {lastRun.live ? "live" : "sample"}
              </b> · {lastRun.source}
            </p>
          )}

          <button onClick={() => setHidden(true)}
            className="mt-3 text-[11px] text-white/40 underline underline-offset-2 transition hover:text-white/70">
            Hide for this session
          </button>
        </div>
      ) : (
        <button onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full border border-white/20 bg-webchecker-abyss/85 px-3.5 py-2 text-[12px] text-white/80 shadow-lg backdrop-blur-md transition hover:border-white/50 hover:text-white">
          <i className={`size-2 rounded-full ${
            source === "sample" ? "bg-average" : source === "live" ? "bg-good" : "bg-webchecker-sky"
          }`} />
          {active.label}
        </button>
      )}
    </div>
  );
}
