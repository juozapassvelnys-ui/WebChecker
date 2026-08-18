/* Shared formatting and rating helpers. The scoring maths itself lives in
   engine/core/scoring.js — imported, never re-implemented. */
import type { PlanMetric, Rating, Brief, PageJob } from "./types";

export const band = (s: number): Rating => (s >= 90 ? "good" : s >= 50 ? "average" : "poor");

export function rating(m: PlanMetric, side: "before" | "after"): Rating {
  const v = m[side].value;
  if (v <= m.thresholds.good) return "good";
  if (v <= m.thresholds.poor) return "average";
  return "poor";
}

export const fmt = (m: PlanMetric, v: number) =>
  m.unit === "ms" ? `${Math.round(v)} ms` : m.unit === "s" ? `${v.toFixed(1)} s` : v.toFixed(3);

export const secs = (v: number) => `${v.toFixed(1)} seconds`;
export const kb = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(1)} MB` : `${Math.round(n)} KB`);
export const pct = (before: number, after: number) => Math.round(((before - after) / before) * 100);

export const RATING_TEXT: Record<Rating, string> = {
  good: "text-good",
  average: "text-average",
  poor: "text-poor",
};
export const RATING_BG: Record<Rating, string> = {
  good: "bg-good",
  average: "bg-average",
  poor: "bg-poor",
};

/* Lighthouse says "Est savings of 1,630 ms". A business reader gets seconds and
   megabytes, and "a little" when the saving is too small to be worth a number. */
export function plainSaving(a: { savingsMs?: number; savingsKb?: number }) {
  const ms = a.savingsMs || 0, kbs = a.savingsKb || 0;
  if (ms >= 400) return `About ${(ms / 1000).toFixed(1)} seconds of waiting removed`;
  if (kbs >= 40) return `About ${kb(kbs)} less to download`;
  if (ms) return "A little less waiting";
  return "Removes a step that was holding the page up";
}

/* ── the page's job, the one onboarding answer that only changes wording ──
   It never touches the engine. It decides which noun the business layer uses
   for the thing a slow page costs you. */
export const JOB_COPY: Record<PageJob, {
  noun: string; verb: string; outcome: string; metricName: string;
}> = {
  sells:   { noun: "a sale",    verb: "buy",     outcome: "sales",       metricName: "people who buy" },
  leads:   { noun: "an enquiry", verb: "enquire", outcome: "enquiries",   metricName: "people who get in touch" },
  informs: { noun: "a reader",  verb: "read on", outcome: "readers kept", metricName: "people who stay to read" },
};

export const jobCopy = (b: Brief) => JOB_COPY[b.job];

/* The engine writes its diagnosis as one paragraph: a claim, then the detail
   behind it. Set whole, at headline size, it reads as a wall — the reader has
   to finish four lines of display type before anything lands. Split at the
   first sentence break so the claim can be the headline and the rest can sit
   under it at reading size. The lookbehind rules out decimals ("3.5 s.") and
   the lookahead rules out an initial that happens to be followed by a space. */
export function splitLead(text: string): [string, string | null] {
  const m = /^([\s\S]*?[^\d\s][.!?])\s+(?=[A-Z])/.exec(text.trim());
  if (!m) return [text.trim(), null];
  return [m[1], text.trim().slice(m[0].length)];
}
