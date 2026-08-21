/* ============================================================================
 * lib/types.ts — the shapes the engine produces and the UI renders.
 * Mirrors what engine/core actually emits; see engine/core/extract.js.
 * ========================================================================== */

export type Severity = "good" | "average" | "poor" | "neutral";
export type Rating = "good" | "average" | "poor";
export type MetricId = "lcp" | "tbt" | "cls" | "fcp" | "si";

/* ── the three onboarding choices, each of which changes real output ── */
export type Audience = "business" | "dev";
export type Device = "mobile" | "desktop";
export type PageJob = "sells" | "leads" | "informs";

export interface Brief {
  url: string;
  audience: Audience;
  device: Device;
  job: PageJob;
}

/* Tester control over where the run's data comes from.
     auto   — try the live API, fall back to the sample (what a visitor gets)
     live   — live only; surface the failure instead of falling back, so the
              error path can actually be exercised
     sample — skip the API entirely: instant, no quota, deterministic */
export type DataSource = "auto" | "live" | "sample";

export interface AuditItem {
  resource: string;
  before: string;
  after: string;
  note: string;
}

export interface Audit {
  auditId: string;
  title: string;
  group: "insights" | "diagnostics";
  savings: string;
  savingsMs: number;
  savingsKb: number;
  metricSavings: Record<string, number> | null;
  overallSavingsMs: number;
  severity: Severity;
  detail: string;
  items: AuditItem[];
  /* added by the planner */
  status?: "planned" | "applied" | "skipped" | "info";
  module?: string | null;
  action?: string;
  business?: { headline: string; body: string; cost: string; generic?: boolean };
}

export interface MeasuredMetric { value: number; runs: number[] }

export interface Weight {
  total: number; images: number; css: number; js: number; fonts: number; html: number;
  requests: number | null;
}

export interface Side {
  url: string;
  strategy: Device;
  source: string;
  runCount: number;
  capturedAt: string;
  lighthouse: string;
  device: string;
  throttling: string;
  userAgent: string;
  categories: { performance: number; accessibility: number | null; bestPractices: number | null; seo: number | null };
  score: { median: number; runs: number[]; raw: number[] };
  metrics: Record<MetricId, MeasuredMetric>;
  insights: Audit[];
  diagnostics: Audit[];
  passedAudits: number;
  lcpElement: { selector: string; snippet: string; type: string } | null;
  weight: Weight;
  filmstrip: { timing: number; data: string }[];
  finalScreenshot: string | null;
}

export interface Measurements { before: Side; after?: Side; generatedAt: string }

export interface PlanMetric {
  id: MetricId; abbr: string; name: string; unit: "s" | "ms" | "";
  weight: number;
  curve: { p10: number; median: number };
  thresholds: { good: number; poor: number };
  plain: string;
  before: { value: number; runs: number[] };
  after: { value: number; runs: number[] | null; projected: boolean };
  subscoreBefore: number;
  subscoreAfter: number;
  points: number;
  attribution: { module: string; ms: number; derived: boolean }[];
  element: string | null;
}

export interface PlanModule {
  module: string; label: string; plainTitle: string; plain: string; action: string;
  risk: "low" | "medium"; confidence: number; files: string[];
  points: number; savedKb: number; savedMs: number;
  audits: string[];
  business: { headline: string; body: string; cost: string; generic?: boolean };
}

export interface Plan {
  generatedAt: string;
  engine: { scorer: string; version: string };
  target: { url: string; strategy: Device; source: string; lighthouse: string };
  diagnosis: {
    pointsAvailable: { id: MetricId; abbr: string; subscore: number; lost: number }[];
    binding: { id: MetricId; abbr: string; subscore: number; lost: number };
    lcpKind: "text" | "image" | "unknown";
    lcpElement: Side["lcpElement"];
    headline: string;
    plain: string;
  };
  score: {
    before: number; after: number; delta: number;
    reportedBefore: number; runCount: number;
    reconciles: boolean | null; reconcileNote: string;
  };
  metrics: PlanMetric[];
  plan: PlanModule[];
  audits: Audit[];
  businessEstimates: {
    loadTimeBefore: number; loadTimeAfter: number;
    bounceReductionPct: [number, number];
    conversionUpliftPct: [number, number];
    basis: string; plainBasis: string;
  };
  ownerActions: { title: string; detail: string; plain: string; effort: string; impact: string }[];
}

/* What the API route hands back: the measurement, the plan, and how we got it. */
export interface RunResult {
  brief: Brief;
  side: Side;
  plan: Plan;
  provenance: {
    live: boolean;
    source: string;
    /* set when the live run failed and the sample was served instead */
    fallbackReason?: string;
    fallbackFix?: string;
    /* true when the sample was asked for rather than fallen back to */
    sampleRequested?: boolean;
  };
}

/* Progress frames streamed while the run is in flight. */
export type RunEvent =
  | { type: "status"; message: string }
  | { type: "run"; done: number; total: number; score?: number }
  | { type: "result"; result: RunResult }
  | { type: "error"; error: string; fix: string };

/* ── quick scan: real HTTP checks that land in seconds, while the PSI run
   above is still in flight. See engine/core/quickscan.js. ── */
export type CheckStatus = "pass" | "warn" | "fail" | "skip";

export interface QuickCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface QuickScanSummary {
  passed: number; warned: number; failed: number; total: number;
  verdict: "good" | "average" | "poor";
}

export type QuickScanEvent =
  | { type: "check"; check: QuickCheck }
  | { type: "done"; elapsedMs: number; summary: QuickScanSummary | null };
