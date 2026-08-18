/* ============================================================================
 * POST /api/analyze — run the measurement and stream progress back.
 *
 * Streams newline-delimited JSON so the UI can show each run landing rather
 * than a spinner of unknown length. On Vercel there is no Chrome in the
 * runtime, so PSI is the only live path; when it fails we serve the bundled
 * sample and say so, rather than showing the visitor nothing.
 * ========================================================================== */
import { runPsiWithRetry, classifyPsiError } from "@/engine/core/psi";
import { buildSide, summarizeRun } from "@/engine/core/extract";
import { analyze } from "@/engine/core/plan";
import { explainAudits } from "@/engine/core/explain";
import sampleRun from "@/data/sample-run.json";
import type { DataSource, Device, Plan, RunEvent, RunResult, Side, Brief } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/* PSI is slow (20–40s per run) and the platform budget is finite, so runs go
   out together rather than one after another. They are staggered slightly to
   avoid all five hitting the rate limiter in the same instant. The tradeoff is
   real and stated in the report: parallel runs sample Google's queue at one
   moment rather than the page over time. */
const STAGGER_MS = 600;
const MAX_RUNS = 5;

function normalizeUrl(raw: string): string {
  const t = raw.trim();
  const withScheme = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  const u = new URL(withScheme); // throws on nonsense; caller turns that into a 400
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("unsupported protocol");
  return u.toString();
}


/* The deterministic engine has already decided everything by this point. This
   only fills in business-layer prose for the audits whose only wording is
   Lighthouse's own — which the business layer would otherwise drop on the
   floor. No key, or any failure, and it is a no-op. */
async function attachExplanations(plan: Plan, signal?: AbortSignal) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { attempted: false, written: 0 };

  const generic = plan.audits.filter(
    (a) => a.business?.generic && ((a.savingsMs || 0) >= 50 || (a.savingsKb || 0) >= 40)
  );
  if (!generic.length) return { attempted: false, written: 0 };

  const written = await explainAudits(generic, { key, signal });
  for (const a of plan.audits) {
    const copy = written.get(a.auditId);
    if (copy) a.business = { ...copy, generic: false };
  }
  return { attempted: true, written: written.size };
}

export async function POST(req: Request) {
  let brief: Brief;
  let runs: number;
  let source: DataSource;
  try {
    const body = await req.json();
    runs = Math.min(MAX_RUNS, Math.max(1, Number(body.runs) || 5));
    source = ["auto", "live", "sample"].includes(body.source) ? body.source : "auto";
    brief = {
      url: normalizeUrl(String(body.url || "")),
      audience: body.audience === "dev" ? "dev" : "business",
      device: (body.device === "desktop" ? "desktop" : "mobile") as Device,
      job: ["sells", "leads", "informs"].includes(body.job) ? body.job : "informs",
    };
  } catch {
    return Response.json({ error: "That does not look like a web address." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: RunEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));

      /* Serve the bundled measurement, clearly labelled. Never presented as if
         it were the URL the visitor typed. */
      const serveSample = async (reason: string, fix: string) => {
        // The JSON is a real engine output; TS infers literal types from the
        // file that are narrower than the schema, hence the widening cast.
        const side = (sampleRun as unknown as { before: Side }).before;
        const plan = analyze({ before: side, generatedAt: new Date().toISOString() });
        await attachExplanations(plan, req.signal);
        const result: RunResult = {
          brief,
          side,
          plan,
          provenance: {
            live: false,
            source: `sample measurement of ${side.url}`,
            fallbackReason: reason,
            fallbackFix: fix,
            sampleRequested: source === "sample",
          },
        };
        send({ type: "result", result });
      };

      try {
        // Tester override: skip the API entirely. Instant, no quota, and the
        // same object shape the live path produces.
        if (source === "sample") {
          send({ type: "status", message: "Sample data selected — skipping the live API" });
          await serveSample(
            "Sample data was selected in the tester panel.",
            "Switch the data source to Live to measure the URL you typed."
          );
          return;
        }

        const key = process.env.PSI_API_KEY || null;
        send({
          type: "status",
          message: key
            ? `Measuring ${brief.url} — ${runs} runs on ${brief.device}`
            : `No PSI key configured — trying the shared anonymous quota`,
        });

        let done = 0;
        const settled = await Promise.allSettled(
          Array.from({ length: runs }, async (_, i) => {
            if (i) await new Promise((r) => setTimeout(r, i * STAGGER_MS));
            const lhr = await runPsiWithRetry(
              { url: brief.url, strategy: brief.device, key, signal: req.signal },
              { onRetry: () => send({ type: "status", message: "PSI rate-limited — backing off" }) }
            );
            const run = summarizeRun(lhr);
            send({ type: "run", done: ++done, total: runs, score: run.score });
            return run;
          })
        );

        const ok = settled.filter((s) => s.status === "fulfilled").map((s) => s.value);
        if (!ok.length) {
          const first = settled.find((s) => s.status === "rejected");
          const c = classifyPsiError(first?.reason);
          if (source === "live") {
            // Asked for live explicitly: report the failure rather than hiding
            // it behind the sample, so the error path is testable.
            send({ type: "error", error: c.error, fix: c.fix });
          } else {
            send({ type: "status", message: "Live measurement unavailable — showing a sample run" });
            await serveSample(c.error, c.fix);
          }
        } else {
          // A partial result is still a real measurement; say how many landed
          // rather than silently reporting a median of fewer runs than asked for.
          if (ok.length < runs) {
            send({ type: "status", message: `${ok.length} of ${runs} runs completed — using those` });
          }

          send({ type: "status", message: "Diagnosing and planning" });
          const side = buildSide(ok, {
            url: brief.url,
            strategy: brief.device,
            source: key ? "PageSpeed Insights API" : "PageSpeed Insights API (unkeyed)",
          });
          const plan = analyze({ before: side, generatedAt: new Date().toISOString() });
          await attachExplanations(plan, req.signal);

          send({
            type: "result",
            result: { brief, side, plan, provenance: { live: true, source: side.source } },
          });
        }
      } catch (e) {
        const c = classifyPsiError(e);
        if (source === "live") {
          send({ type: "error", error: c.error, fix: c.fix });
        } else {
          send({ type: "status", message: "Live measurement failed — showing a sample run" });
          await serveSample(c.error, c.fix);
        }
      } finally {
        // Exactly one close: an early return would re-enter this block and a
        // second close throws, failing the whole response after the result was
        // already enqueued.
        try { controller.close(); } catch { /* client already went away */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
