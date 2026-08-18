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

/* Extraction, the PSI call and the median-of-N reduction live in core/, shared
   with the web API route so both produce the identical `side` object. */
const { runPsiWithRetry } = require("./core/psi");
const { buildSide, summarizeRun, sleep } = require("./core/extract");

/* ─────────────────── local Lighthouse ───────────────────
   Same Lighthouse JSON schema PSI returns, produced against the installed
   Chrome. No quota, ~3x faster, and what the plan recommends for the inner
   loop — but always report the final numbers from PSI. CLI-only: there is no
   Chrome in a serverless runtime, so the web app never takes this path. */
function runLocalLighthouse({ url, strategy }) {
  const tmp = path.join(os.tmpdir(), `webchecker-lh-${Date.now()}.json`);
  execFileSync("npx", ["-y", "lighthouse@12", url,
    "--quiet", "--output=json", `--output-path=${tmp}`,
    `--form-factor=${strategy}`,
    strategy === "mobile" ? "--screenEmulation.mobile" : "--screenEmulation.disabled",
    "--only-categories=performance,accessibility,best-practices,seo",
    "--chrome-flags=--headless=new --no-sandbox",
  ], { stdio: ["ignore", "ignore", "pipe"], timeout: 180000 });
  const lhr = JSON.parse(fs.readFileSync(tmp, "utf8"));
  fs.unlinkSync(tmp);
  return lhr;
}

const getLhr = async (args) =>
  args.local
    ? runLocalLighthouse(args)
    : await runPsiWithRetry(
        { url: args.url, strategy: args.strategy, key: loadEnvKey() },
        { onRetry: (n, e) => process.stdout.write(`retry(${e.status || "net"}) `) }
      );

/* ─────────────────── main ─────────────────── */

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(`\n▸ measure(${args.url}) · ${args.strategy} · ${args.runs} runs · label=${args.label} · ${args.local ? "local lighthouse" : "PSI API"}`);
  if (!args.local && !loadEnvKey()) console.log("  (no PSI_API_KEY found — the shared anonymous quota is usually exhausted)");

  const runs = [];
  for (let i = 1; i <= args.runs; i++) {
    process.stdout.write(`  run ${i}/${args.runs} … `);
    const run = summarizeRun(await getLhr(args));
    runs.push(run);
    console.log(`score ${run.score} · LCP ${run.metrics.lcp}s · TBT ${run.metrics.tbt}ms · CLS ${run.metrics.cls}`);
    if (i < args.runs) await sleep(args.delay);
  }

  const side = buildSide(runs, {
    url: args.url,
    strategy: args.strategy,
    source: args.local ? "local Lighthouse" : "PageSpeed Insights API",
    noImages: args.noImages,
  });

  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  let file = {};
  if (fs.existsSync(args.out)) {
    try { file = JSON.parse(fs.readFileSync(args.out, "utf8")); } catch {}
  }
  file[args.label] = side;
  file.generatedAt = new Date().toISOString();
  fs.writeFileSync(args.out, JSON.stringify(file, null, 2));

  const scores = side.score.raw;
  const spread = Math.max(...scores) - Math.min(...scores);
  console.log(`\n  median ${side.score.median}  (runs ${scores.join(", ")} · spread ${spread})`);
  console.log(`  LCP ${side.metrics.lcp.value}s · FCP ${side.metrics.fcp.value}s · TBT ${side.metrics.tbt.value}ms · CLS ${side.metrics.cls.value} · SI ${side.metrics.si.value}s`);
  if (side.lcpElement) console.log(`  LCP element: ${side.lcpElement.selector} — ${side.lcpElement.type || ""}`);
  console.log(`  guardrails: a11y ${side.categories.accessibility} · BP ${side.categories.bestPractices} · SEO ${side.categories.seo}`);
  console.log(`  insights ${side.insights.length} · diagnostics ${side.diagnostics.length} · ${side.filmstrip.length} filmstrip frames`);
  console.log(`\n  → ${path.relative(process.cwd(), args.out)} (${(fs.statSync(args.out).size / 1024).toFixed(0)} KB)\n`);
}

main().catch((e) => { console.error(`\n✖ ${e.message}\n`); process.exit(1); });
