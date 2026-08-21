"use client";
/* ============================================================================
 * The three stages, and the state that moves between them.
 *
 *   onboarding → running → analysis ⇄ conclusion
 *
 * The gradient field is mounted once for every stage, so it never restarts and
 * the product looks like one thing throughout. Only how hard it is held down
 * changes: full strength under the pitch, dimmed while the run streams in, and
 * damped almost to a tint behind the report — where it still moves, but under a
 * canvas veil, so nothing sits behind a table that could make it harder to read.
 * ========================================================================== */
import { useCallback, useRef, useState } from "react";
import GradientField, { type FieldTone } from "@/components/GradientField";
import Onboarding from "@/components/stages/Onboarding";
import Running from "@/components/stages/Running";
import Analysis from "@/components/stages/Analysis";
import Conclusion from "@/components/stages/Conclusion";
import TesterPanel, { useDataSource } from "@/components/TesterPanel";
import type { Audience, Brief, QuickCheck, QuickScanEvent, QuickScanSummary, RunEvent, RunResult } from "@/lib/types";

type Stage = "onboarding" | "running" | "analysis" | "conclusion";
const TOTAL_RUNS = 5;

export default function Page() {
  const [stage, setStage] = useState<Stage>("onboarding");
  const [brief, setBrief] = useState<Brief | null>(null);
  const [audience, setAudience] = useState<Audience>("business");
  const [result, setResult] = useState<RunResult | null>(null);
  const [status, setStatus] = useState("Starting…");
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<number[]>([]);
  const [quickChecks, setQuickChecks] = useState<QuickCheck[]>([]);
  const [quickSummary, setQuickSummary] = useState<QuickScanSummary | null>(null);
  const [dataSource, setDataSource] = useDataSource();
  const abort = useRef<AbortController | null>(null);
  const quickAbort = useRef<AbortController | null>(null);

  /* Real checks that land in a few seconds via plain HTTP requests — see
     engine/core/quickscan.js. Fired alongside the PSI run so there is
     something true on screen well before the first 20–40s Lighthouse pass
     completes. Best-effort: any failure here is silent, since the real
     report never depends on it. */
  const startQuickScan = useCallback(async (url: string) => {
    quickAbort.current?.abort();
    const ctrl = new AbortController();
    quickAbort.current = ctrl;
    try {
      const res = await fetch("/api/quickscan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as QuickScanEvent;
          if (e.type === "check") setQuickChecks((c) => [...c, e.check]);
          if (e.type === "done") setQuickSummary(e.summary);
        }
      }
    } catch { /* best-effort only — the PSI stream is the run that matters */ }
  }, []);

  const start = useCallback(async (b: Brief) => {
    setBrief(b);
    setAudience(b.audience);
    setRuns([]);
    setQuickChecks([]);
    setQuickSummary(null);
    setError(null);
    setStatus(dataSource === "sample" ? "Loading the sample run…" : "Contacting PageSpeed Insights…");
    setStage("running");
    if (dataSource !== "sample") startQuickScan(b.url);

    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...b, runs: TOTAL_RUNS, source: dataSource }),
        signal: ctrl.signal,
      });

      if (!res.ok || !res.body) {
        const msg = await res.json().catch(() => ({ error: "The run could not be started." }));
        setError(msg.error ?? "The run could not be started.");
        setStage("onboarding");
        return;
      }

      // NDJSON: one event per line, so a partial chunk is held until complete.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as RunEvent;
          if (e.type === "status") setStatus(e.message);
          if (e.type === "run" && typeof e.score === "number") {
            setRuns((r) => [...r, e.score as number]);
            setStatus(`Run ${e.done} of ${e.total} complete`);
          }
          if (e.type === "result") {
            setResult(e.result);
            setStage("analysis");
          }
          if (e.type === "error") {
            setError(`${e.error} ${e.fix}`.trim());
            setStage("onboarding");
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setError("The run failed to complete. Check the address and try again.");
      setStage("onboarding");
    }
  }, [dataSource]);

  const restart = useCallback(() => {
    abort.current?.abort();
    quickAbort.current?.abort();
    setResult(null);
    setStage("onboarding");
  }, []);

  const tone: FieldTone =
    stage === "analysis" ? "report" : stage === "onboarding" ? "hero" : "dim";

  return (
    <>
      <GradientField tone={tone} />

      {stage === "onboarding" && <Onboarding onStart={start} error={error} />}

      {stage === "running" && brief && (
        <Running brief={brief} status={status} runs={runs} total={TOTAL_RUNS}
          quickChecks={quickChecks} quickSummary={quickSummary} />
      )}

      {stage === "analysis" && result && (
        <Analysis
          result={result}
          audience={audience}
          onAudience={setAudience}
          onConclude={() => setStage("conclusion")}
          onRestart={restart}
        />
      )}

      {stage === "conclusion" && result && (
        <Conclusion
          result={result}
          audience={audience}
          onBack={() => setStage("analysis")}
          onRestart={restart}
        />
      )}

      <TesterPanel
        source={dataSource}
        onSource={setDataSource}
        lastRun={result ? { live: result.provenance.live, source: result.provenance.source } : null}
      />
    </>
  );
}
