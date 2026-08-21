/* Type surface for the CommonJS engine core. The core stays plain JS so the CLI
   can require() it directly with no build step; these declarations give the
   Next app the same types without duplicating the implementation. */
import type { Measurements, Plan, Side, MetricId, Audit, QuickCheck, QuickScanSummary } from "./types";

declare module "@/engine/core/scoring" {
  export const METRICS: Record<MetricId, {
    key: string; abbr: string; name: string; unit: "s" | "ms" | "";
    weight: number; curve: { p10: number; median: number };
    thresholds: { good: number; poor: number }; floor: number; plain: string;
  }>;
  export function logNormalScore(value: number, p10: number, median: number): number;
  export function subscore(id: MetricId, value: number): number;
  export function totalScore(vals: Record<MetricId, number>): number;
  export function toRaw(id: MetricId, v: number): number;
  export function fromRaw(id: MetricId, v: number): number;
}

declare module "@/engine/core/plan" {
  export function analyze(m: Measurements): Plan;
}

declare module "@/engine/core/psi" {
  export interface PsiError extends Error { status?: number; keyed?: boolean }
  export function runPsi(args: {
    url: string; strategy?: string; key?: string | null; signal?: AbortSignal;
  }): Promise<any>;
  export function runPsiWithRetry(
    args: { url: string; strategy?: string; key?: string | null; signal?: AbortSignal },
    opts?: { attempts?: number; onRetry?: (attempt: number, e: PsiError) => void }
  ): Promise<any>;
  export function classifyPsiError(e: unknown): { reason: string; error: string; fix: string };
  export function sleep(ms: number): Promise<void>;
}

declare module "@/engine/core/extract" {
  export function buildSide(
    runs: { score: number; metrics: Record<MetricId, number>; lhr: any }[],
    opts: { url: string; strategy: string; source: string; noImages?: boolean }
  ): Side;
  export function summarizeRun(lhr: any): { score: number; metrics: Record<MetricId, number>; lhr: any };
  export function classifyAudits(lhr: any): { insights: Audit[]; diagnostics: Audit[] };
}

declare module "@/engine/core/knowledge" {
  /** Copy-and-adapt patterns for the developer layer, keyed by optimiser
      module. `host` is present only where the change belongs to whatever is
      serving the page rather than to the application. */
  export interface ImplStep { title: string; lang: string; code: string }
  export const IMPLEMENTATION: Record<string, {
    steps: ImplStep[];
    host?: Record<string, { lang: string; code: string; file?: string }>;
    /** The trap this particular change invites. */
    verify: string;
    /** How to tell it actually worked, in the run after this one. */
    check: string;
  }>;
  export const HOSTS: { id: string; label: string; file: string }[];
}

declare module "@/engine/core/quickscan" {
  export function runQuickScan(
    url: string,
    opts?: { onCheck?: (check: QuickCheck) => void; signal?: AbortSignal }
  ): Promise<{ checks: QuickCheck[]; elapsedMs: number; ok: boolean; summary: QuickScanSummary | null }>;
  export function fmtBytes(n: number): string;
}

declare module "@/engine/core/explain" {
  export const DEFAULT_MODEL: string;
  /** Writes business-layer copy for audits the templates do not cover.
      Always resolves; never throws. Empty map when there is no key. */
  export function explainAudits(
    audits: Audit[],
    opts?: { key?: string | null; model?: string; timeoutMs?: number; signal?: AbortSignal }
  ): Promise<Map<string, { headline: string; body: string; cost: string; generated: true }>>;
}
