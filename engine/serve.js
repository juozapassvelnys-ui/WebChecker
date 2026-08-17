#!/usr/bin/env node
/* ============================================================================
 * engine/serve.js — static server for the prototype + a small job API so the
 * Analyze button in the UI actually runs the engine.
 *
 *   POST /api/analyze  {url, strategy, runs, local}  → {id}
 *   GET  /api/job?id=… → {state, log[], error?}
 *
 * Runs measure.js then analyze.js, writing prototype/data/{measurements,plan}.json
 * which the UI then reloads. No dependencies.  →  node engine/serve.js [port]
 * ========================================================================== */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "prototype");
const DATA = path.join(ROOT, "data");
const PORT = +(process.argv[2] || process.env.PORT || 4173);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };

const jobs = new Map();
let running = null; // one at a time: PSI quota and local Chrome are both serial

function send(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(obj));
}

function startJob({ url, strategy = "mobile", runs = 5, local = false }) {
  const id = Math.random().toString(36).slice(2, 10);
  const job = { id, url, state: "running", log: [], startedAt: Date.now() };
  jobs.set(id, job);
  running = id;

  const step = (label, args) => new Promise((resolve, reject) => {
    job.log.push(`▸ ${label}`);
    const p = spawn(process.execPath, args, { cwd: path.join(__dirname, "..") });
    const onData = (buf) => String(buf).split("\n").map((l) => l.trim()).filter(Boolean)
      .forEach((l) => { job.log.push(l); if (job.log.length > 200) job.log.shift(); });
    p.stdout.on("data", onData);
    p.stderr.on("data", onData);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${label} exited ${code}`))));
    p.on("error", reject);
  });

  (async () => {
    try {
      const measureArgs = [path.join(__dirname, "measure.js"), url,
        "--runs", String(runs), "--strategy", strategy, "--label", "before"];
      if (local) measureArgs.push("--local");
      await step(`measure · ${runs} runs · ${local ? "local Lighthouse" : "PageSpeed Insights"}`, measureArgs);
      await step("diagnose + plan", [path.join(__dirname, "analyze.js")]);
      job.state = "done";
      job.log.push("✓ complete");
    } catch (e) {
      job.state = "error";
      // "exited 1" tells the user nothing. Classify the failure from the log the
      // child actually produced, and hand the UI something actionable.
      const text = job.log.join("\n");
      if (/Quota exceeded|quota metric|429/i.test(text)) {
        job.reason = "psi_quota";
        job.error = "PageSpeed Insights quota exceeded. The anonymous quota is shared across every unkeyed caller and is normally already used up.";
        job.fix = "Add a free PSI_API_KEY to .env, or tick “local” to measure with your own Chrome instead.";
      } else if (/API key not valid|keyInvalid|API_KEY_INVALID/i.test(text)) {
        job.reason = "psi_key";
        job.error = "That PSI_API_KEY was rejected by Google.";
        job.fix = "Check the key is correct and that the PageSpeed Insights API is enabled for its project.";
      } else if (/Unable to process request|FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS/i.test(text)) {
        job.reason = "unreachable";
        job.error = "Lighthouse could not load that page.";
        job.fix = "Check the URL is publicly reachable — PSI runs from Google's network, so localhost and password-protected pages will not work.";
      } else if (/lighthouse|chrome|CHROME_PATH|NO_FCP/i.test(text) && local) {
        job.reason = "local_chrome";
        job.error = "Local Lighthouse failed to run.";
        job.fix = "It needs a working Chrome install. Untick “local” and use the PSI API with a key instead.";
      } else {
        job.error = e.message;
      }
      // The last few real lines from the child, for the developer view.
      job.detail = job.log.filter((l) => !/^▸/.test(l)).slice(-8).join("\n");
      job.log.push(`✖ ${job.error}`);
    } finally {
      if (running === id) running = null;
    }
  })();

  return job;
}

http.createServer((req, res) => {
  const [pathname, query] = req.url.split("?");

  if (pathname === "/api/analyze" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on("end", () => {
      let payload;
      try { payload = JSON.parse(body || "{}"); } catch { return send(res, 400, { error: "bad JSON" }); }
      let u;
      try { u = new URL(payload.url); } catch { return send(res, 400, { error: "not a valid URL" }); }
      if (u.protocol !== "https:" && u.protocol !== "http:") return send(res, 400, { error: "url must be http(s)" });
      if (running) return send(res, 409, { error: "a run is already in progress", id: running });
      const runs = Math.min(5, Math.max(1, +payload.runs || 5));
      const job = startJob({ url: u.href, strategy: payload.strategy === "desktop" ? "desktop" : "mobile", runs, local: !!payload.local });
      return send(res, 202, { id: job.id });
    });
    return;
  }

  if (pathname === "/api/job") {
    const id = new URLSearchParams(query || "").get("id");
    const job = jobs.get(id);
    if (!job) return send(res, 404, { error: "no such job" });
    return send(res, 200, { id: job.id, state: job.state, log: job.log,
      error: job.error || null, reason: job.reason || null, fix: job.fix || null, detail: job.detail || null,
      url: job.url, elapsed: Math.round((Date.now() - job.startedAt) / 1000) });
  }

  // static
  const rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end("forbidden"); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}'); return; }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-store",
    }).end(buf);
  });
}).listen(PORT, () => {
  fs.mkdirSync(DATA, { recursive: true });
  console.log(`\n  Velo prototype  →  http://localhost:${PORT}`);
  console.log(`  Analyze any URL from the UI, or:  node engine/measure.js <url> --runs 5\n`);
});
