#!/usr/bin/env node
/* ============================================================================
 * engine/measure.js — the agent's `measure()` tool.
 *
 * Hits the PageSpeed Insights API n times, takes the MEDIAN of the score and of
 * every Core Web Vital, pulls the audit list / filmstrip / byte breakdown out of
 * the run closest to that median, and merges the result into a measurements
 * file that the prototype UI renders directly.
 *
 *   node engine/measure.js https://kodata.pro/ --runs 5 --label before
 *   node engine/measure.js https://my-mirror.vercel.app/ --runs 5 --label after
 *
 * Optional but recommended: export PSI_API_KEY=... (unkeyed requests are
 * rate-limited aggressively and will start failing partway through 5 runs).
 * No dependencies — Node 18+ global fetch.
 * ========================================================================== */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

// A key is effectively required: the anonymous quota is shared across every
// unkeyed caller on the internet and is usually already exhausted.
// Free, ~2 minutes: console.cloud.google.com → enable "PageSpeed Insights API"
// → Credentials → Create API key. Then: export PSI_API_KEY=...
function loadEnvKey() {
  if (process.env.PSI_API_KEY) return process.env.PSI_API_KEY;
  for (const f of [path.join(__dirname, "..", ".env"), path.join(__dirname, "..", ".env.local")]) {
    if (!fs.existsSync(f)) continue;
    const m = fs.readFileSync(f, "utf8").match(/^\s*PSI_API_KEY\s*=\s*["']?([^"'\s#]+)/m);
    if (m) return (process.env.PSI_API_KEY = m[1]);
  }
  return null;
}

/* ─────────────────── args ─────────────────── */

function parseArgs(argv) {
  const out = { runs: 5, strategy: "mobile", label: "before", delay: 1500,
    out: path.join(__dirname, "..", "prototype", "data", "measurements.json") };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--runs") out.runs = +argv[++i];
    else if (a === "--strategy") out.strategy = argv[++i];
    else if (a === "--label") out.label = argv[++i];
    else if (a === "--delay") out.delay = +argv[++i];
    else if (a === "--out") out.out = path.resolve(argv[++i]);
    else if (a === "--no-images") out.noImages = true;
    else if (a === "--local") out.local = true;
    else if (a.startsWith("--")) throw new Error(`unknown flag ${a}`);
    else rest.push(a);
  }
  out.url = rest[0];
  if (!out.url) throw new Error("usage: measure.js <url> [--runs 5] [--strategy mobile] [--label before|after]");
  if (out.label !== "before" && out.label !== "after") throw new Error("--label must be before or after");
  return out;
}

/* ─────────────────── PSI ─────────────────── */

const METRIC_AUDITS = {
  fcp: "first-contentful-paint",
  si:  "speed-index",
  lcp: "largest-contentful-paint",
  tbt: "total-blocking-time",
  cls: "cumulative-layout-shift",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runPsi({ url, strategy }) {
  const qs = new URLSearchParams({ url, strategy });
  // Ask for every category: performance is the target, the rest are guardrails
  // we must prove we didn't damage.
  ["performance", "accessibility", "best-practices", "seo"].forEach((c) => qs.append("category", c));
  const key = loadEnvKey();
  if (key) qs.set("key", key);

  const res = await fetch(`${ENDPOINT}?${qs}`, { headers: { accept: "application/json" } });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 400);
    try { msg = JSON.parse(text).error?.message || msg; } catch {}
    if (res.status === 429 && !key) {
      msg += "\n\n  The anonymous PSI quota is shared and usually exhausted. Get a free key:\n" +
             "    1. console.cloud.google.com → APIs & Services → enable “PageSpeed Insights API”\n" +
             "    2. Credentials → Create credentials → API key\n" +
             "    3. echo 'PSI_API_KEY=your-key' >> .env   (or export PSI_API_KEY=…)\n" +
             "  Or iterate without quota using local Lighthouse: --local";
    }
    const err = new Error(`PSI ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return JSON.parse(text);
}

// Same Lighthouse JSON schema PSI returns, produced locally against the
// installed Chrome. No quota, ~3x faster, and it is what the plan recommends for
// the inner loop — but always report the final numbers from PSI.
function runLocalLighthouse({ url, strategy }) {
  const tmp = path.join(os.tmpdir(), `velo-lh-${Date.now()}.json`);
  execFileSync("npx", ["-y", "lighthouse@12", url,
    "--quiet", "--output=json", `--output-path=${tmp}`,
    `--form-factor=${strategy}`,
    strategy === "mobile" ? "--screenEmulation.mobile" : "--screenEmulation.disabled",
    "--only-categories=performance,accessibility,best-practices,seo",
    "--chrome-flags=--headless=new --no-sandbox",
  ], { stdio: ["ignore", "ignore", "pipe"], timeout: 180000 });
  const lhr = JSON.parse(fs.readFileSync(tmp, "utf8"));
  fs.unlinkSync(tmp);
  return { lighthouseResult: lhr };
}

const getLhr = async (args) =>
  (args.local ? runLocalLighthouse(args) : await runPsi(args)).lighthouseResult;

/* ─────────────────── extraction ─────────────────── */

const median = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
const round = (n, d = 0) => Number(n.toFixed(d));

function severityOf(audit) {
  if (audit.scoreDisplayMode === "informative" || audit.scoreDisplayMode === "manual") return "neutral";
  if (audit.score === null) return "neutral";
  if (audit.score >= 0.9) return "good";
  if (audit.score >= 0.5) return "average";
  return "poor";
}

// PSI/Lighthouse 13 tells us which audits belong in the "Insights" block and
// which in "Diagnostics" via the category's auditRefs groups. Read it from the
// payload instead of hardcoding audit ids — they move between LH majors.
function classifyAudits(lhr) {
  const groups = { insights: [], diagnostics: [] };
  const refs = lhr.categories?.performance?.auditRefs || [];
  for (const ref of refs) {
    const audit = lhr.audits[ref.id];
    if (!audit) continue;
    if (ref.group !== "insights" && ref.group !== "diagnostics") continue;
    const sev = severityOf(audit);
    if (sev === "good" && !audit.displayValue) continue; // passed and nothing to say
    const bucket = ref.group === "insights" ? groups.insights : groups.diagnostics;
    bucket.push({
      auditId: ref.id,
      title: audit.title,
      group: ref.group,
      savings: audit.displayValue || "",
      savingsMs: Math.round(audit.metricSavings
        ? Math.max(...Object.values(audit.metricSavings).map(Number).filter(Number.isFinite), 0)
        : audit.details?.overallSavingsMs || 0),
      savingsKb: Math.round((audit.details?.overallSavingsBytes || 0) / 1024),
      // Lighthouse's own per-metric estimate: {LCP, FCP, TBT, CLS}. This is what
      // the projection is built from — we do not invent target values.
      metricSavings: audit.metricSavings || null,
      overallSavingsMs: Math.round(audit.details?.overallSavingsMs || 0),
      severity: sev,
      detail: (audit.description || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim(),
      items: extractItems(audit),
    });
  }
  // Lighthouse < 13 has no "insights" group at all — everything lands in
  // diagnostics. Promote the audits that carry a metric saving so the UI's two
  // sections stay populated across Lighthouse majors.
  if (!groups.insights.length) {
    const scores = (a) => a.savingsMs > 0 || a.savingsKb > 0;
    groups.insights = groups.diagnostics.filter(scores);
    groups.diagnostics = groups.diagnostics.filter((a) => !scores(a));
  }

  const rank = { poor: 0, average: 1, neutral: 2, good: 3 };
  const sort = (a, b) => rank[a.severity] - rank[b.severity] || (b.savingsMs + b.savingsKb * 8) - (a.savingsMs + a.savingsKb * 8);
  groups.insights.sort(sort);
  groups.diagnostics.sort(sort);
  return groups;
}

// Audit detail tables are wildly inconsistent between audits: some are flat
// lists of URLs, some nest a node table plus a phase table one level down. Walk
// one level and label each row with whatever identifying field it actually has.
function rowLabel(it) {
  const cand = it.url || it.node?.selector || it.source?.url || it.origin || it.label ||
    it.phase || it.statistic || it.groupLabel || it.name ||
    (typeof it.entity === "string" ? it.entity : it.entity?.text);
  if (cand) return String(cand);
  const s = Object.values(it).find((v) => typeof v === "string" && v.length > 0 && v.length < 160);
  return s || "—";
}

function extractItems(audit) {
  let items = audit.details?.items;
  if (!Array.isArray(items)) return [];
  // flatten one level of nested tables (list-of-tables details)
  if (items.some((it) => Array.isArray(it?.items))) {
    items = items.flatMap((it) => (Array.isArray(it.items) ? it.items : [it]));
  }
  return items.slice(0, 6).map((it) => {
    const bytes = it.totalBytes ?? it.transferSize ?? it.wastedBytes ?? it.resourceBytes;
    const ms = it.wastedMs ?? it.duration ?? it.blockingTime ?? it.timing ?? it.mainThreadTime;
    return {
      resource: rowLabel(it).replace(/^https?:\/\/[^/]+/, "") || rowLabel(it),
      before: bytes != null ? `${Math.round(bytes / 1024)} KB` : ms != null ? `${Math.round(ms)} ms` : "",
      after: "",
      note: it.wastedBytes != null ? `${Math.round(it.wastedBytes / 1024)} KB unused`
        : it.wastedMs != null ? `${Math.round(it.wastedMs)} ms saveable` : "",
    };
  });
}

function extractWeight(lhr) {
  const map = { images: "image", css: "stylesheet", js: "script", fonts: "font", html: "document" };
  const out = { total: 0, images: 0, css: 0, js: 0, fonts: 0, html: 0 };
  const summary = lhr.audits["resource-summary"]?.details?.items;
  if (summary) {
    for (const row of summary) {
      const kb = Math.round((row.transferSize || 0) / 1024);
      if (row.resourceType === "total") { out.total = kb; continue; }
      const key = Object.keys(map).find((k) => map[k] === row.resourceType);
      if (key) out[key] = kb;
    }
  }
  const reqs = lhr.audits["network-requests"]?.details?.items || [];
  if (!out.total && reqs.length) {
    for (const r of reqs) {
      const kb = (r.transferSize || 0) / 1024;
      out.total += kb;
      const key = Object.keys(map).find((k) => map[k] === r.resourceType);
      if (key) out[key] += kb;
    }
    for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  }
  return { ...out, requests: reqs.length || null };
}

function extractImages(lhr) {
  const strip = (lhr.audits["screenshot-thumbnails"]?.details?.items || []).map((f) => ({
    timing: f.timing, data: f.data,
  }));
  const final = lhr.audits["final-screenshot"]?.details?.data || null;
  return { filmstrip: strip, finalScreenshot: final };
}

function extractLcpElement(lhr) {
  const items = lhr.audits["largest-contentful-paint-element"]?.details?.items || [];
  // LH nests a node table inside the first item
  for (const it of items) {
    const node = it.node || it.items?.[0]?.node;
    if (node) return { selector: node.selector, snippet: node.snippet, type: node.nodeLabel };
  }
  return null;
}

/* ─────────────────── main ─────────────────── */

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(`\n▸ measure(${args.url}) · ${args.strategy} · ${args.runs} runs · label=${args.label} · ${args.local ? "local lighthouse" : "PSI API"}`);
  if (!args.local && !loadEnvKey()) console.log("  (no PSI_API_KEY found — the shared anonymous quota is usually exhausted)");

  const runs = [];
  for (let i = 1; i <= args.runs; i++) {
    process.stdout.write(`  run ${i}/${args.runs} … `);
    let lhr;
    for (let attempt = 1; ; attempt++) {
      try {
        lhr = await getLhr(args);
        break;
      } catch (e) {
        if (attempt >= 3 || (e.status && e.status < 500 && e.status !== 429)) throw e;
        process.stdout.write(`retry(${e.status || "net"}) `);
        await sleep(4000 * attempt);
      }
    }
    const score = Math.round(lhr.categories.performance.score * 100);
    const metrics = {};
    for (const [id, auditId] of Object.entries(METRIC_AUDITS)) {
      const raw = lhr.audits[auditId].numericValue;
      metrics[id] = id === "cls" ? round(raw, 3) : id === "tbt" ? Math.round(raw) : round(raw / 1000, 1);
    }
    runs.push({ score, metrics, lhr });
    console.log(`score ${score} · LCP ${metrics.lcp}s · TBT ${metrics.tbt}ms · CLS ${metrics.cls}`);
    if (i < args.runs) await sleep(args.delay);
  }

  const scores = runs.map((r) => r.score);
  const medianScore = median(scores);
  // Report the audit detail from the run closest to the median, so the
  // narrative and the headline number describe the same page load.
  const ref = runs.reduce((best, r) =>
    Math.abs(r.score - medianScore) < Math.abs(best.score - medianScore) ? r : best, runs[0]);
  const lhr = ref.lhr;

  const metrics = {};
  for (const id of Object.keys(METRIC_AUDITS)) {
    const vals = runs.map((r) => r.metrics[id]);
    metrics[id] = { value: median(vals), runs: [...vals].sort((a, b) => a - b) };
  }

  const groups = classifyAudits(lhr);
  const side = {
    url: args.url,
    strategy: args.strategy,
    source: args.local ? "local Lighthouse" : "PageSpeed Insights API",
    runCount: args.runs,
    capturedAt: new Date(lhr.fetchTime).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }),
    lighthouse: lhr.lighthouseVersion,
    device: lhr.configSettings?.formFactor === "mobile" ? "Emulated mobile device" : "Desktop",
    throttling: lhr.configSettings?.throttlingMethod === "simulate" ? "Simulated slow 4G" : "Slow 4G throttling",
    userAgent: lhr.environment?.hostUserAgent || "",
    categories: {
      performance: Math.round(lhr.categories.performance.score * 100),
      accessibility: lhr.categories.accessibility ? Math.round(lhr.categories.accessibility.score * 100) : null,
      bestPractices: lhr.categories["best-practices"] ? Math.round(lhr.categories["best-practices"].score * 100) : null,
      seo: lhr.categories.seo ? Math.round(lhr.categories.seo.score * 100) : null,
    },
    score: { median: medianScore, runs: [...scores].sort((a, b) => a - b), raw: scores },
    metrics,
    insights: groups.insights,
    diagnostics: groups.diagnostics,
    passedAudits: (lhr.categories.performance.auditRefs || [])
      .filter((r) => lhr.audits[r.id]?.score === 1 && lhr.audits[r.id]?.scoreDisplayMode === "metricSavings").length
      || Object.values(lhr.audits).filter((a) => a.score === 1).length,
    lcpElement: extractLcpElement(lhr),
    weight: extractWeight(lhr),
    ...(args.noImages ? { filmstrip: [], finalScreenshot: null } : extractImages(lhr)),
  };

  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  let file = {};
  if (fs.existsSync(args.out)) {
    try { file = JSON.parse(fs.readFileSync(args.out, "utf8")); } catch {}
  }
  file[args.label] = side;
  file.generatedAt = new Date().toISOString();
  fs.writeFileSync(args.out, JSON.stringify(file, null, 2));

  const spread = Math.max(...scores) - Math.min(...scores);
  console.log(`\n  median ${medianScore}  (runs ${scores.join(", ")} · spread ${spread})`);
  console.log(`  LCP ${metrics.lcp.value}s · FCP ${metrics.fcp.value}s · TBT ${metrics.tbt.value}ms · CLS ${metrics.cls.value} · SI ${metrics.si.value}s`);
  if (side.lcpElement) console.log(`  LCP element: ${side.lcpElement.selector} — ${side.lcpElement.type || ""}`);
  console.log(`  guardrails: a11y ${side.categories.accessibility} · BP ${side.categories.bestPractices} · SEO ${side.categories.seo}`);
  console.log(`  insights ${groups.insights.length} · diagnostics ${groups.diagnostics.length} · ${side.filmstrip.length} filmstrip frames`);
  console.log(`\n  → ${path.relative(process.cwd(), args.out)} (${(fs.statSync(args.out).size / 1024).toFixed(0)} KB)\n`);
}

main().catch((e) => { console.error(`\n✖ ${e.message}\n`); process.exit(1); });
