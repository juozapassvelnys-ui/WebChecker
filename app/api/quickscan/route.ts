/* ============================================================================
 * POST /api/quickscan — the fast, real check that lands while the full PSI
 * run in /api/analyze is still measuring. Streams one NDJSON line per check
 * as it resolves (see engine/core/quickscan.js), so the UI can show findings
 * arriving live instead of a spinner.
 * ========================================================================== */
import { runQuickScan } from "@/engine/core/quickscan";
import type { QuickCheck, QuickScanEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

function normalizeUrl(raw: string): string {
  const t = raw.trim();
  const withScheme = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  const u = new URL(withScheme); // throws on nonsense; caller turns that into a 400
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("unsupported protocol");
  return u.toString();
}

export async function POST(req: Request) {
  let url: string;
  try {
    const body = await req.json();
    url = normalizeUrl(String(body.url || ""));
  } catch {
    return Response.json({ error: "That does not look like a web address." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: QuickScanEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        const { elapsedMs, summary } = await runQuickScan(url, {
          signal: req.signal,
          onCheck: (check: QuickCheck) => send({ type: "check", check }),
        });
        send({ type: "done", elapsedMs, summary });
      } catch {
        // Best-effort by construction — a failure here just means fewer checks
        // landed, never an error the UI needs to surface over the real report.
        send({ type: "done", elapsedMs: 0, summary: null });
      } finally {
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
