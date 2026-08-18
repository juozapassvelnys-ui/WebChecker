#!/usr/bin/env node
/* ============================================================================
 * engine/analyze.js — the agent's `diagnose()` + `plan()` + `report()` tools.
 *
 * Reads a measurements file and derives, for ANY site:
 *   · which optimiser modules apply, from the audits actually present
 *   · a projected after-state, built from Lighthouse's own per-audit
 *     metricSavings discounted by a per-module confidence factor
 *   · the projected score, via Lighthouse's real log-normal scoring curve
 *   · plain-language explanations, owner actions, and business estimates
 *     derived from the measured numbers
 *
 * Nothing here is keyed to a particular website. Everything comes from the
 * measurement, which is the challenge's "reusable approach" requirement.
 *
 *   node engine/analyze.js                     # uses prototype/data/measurements.json
 *   node engine/analyze.js --in x.json --out y.json
 * ========================================================================== */

const fs = require("node:fs");
const path = require("node:path");

const DATA = path.join(__dirname, "..", "prototype", "data");

/* The maths, the domain knowledge and the planner itself now live in core/, so
   the CLI, the web API route and the browser report all share one copy. */
const { METRICS, subscore, totalScore } = require("./core/scoring");
const { analyze } = require("./core/plan");

/* ═════════════════ CLI ═════════════════ */

if (require.main === module) {
  const argv = process.argv.slice(2);
  const get = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };
  const inFile = path.resolve(get("--in", path.join(DATA, "measurements.json")));
  const outFile = path.resolve(get("--out", path.join(DATA, "plan.json")));

  const m = JSON.parse(fs.readFileSync(inFile, "utf8"));
  const out = analyze(m);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2));

  console.log(`\n▸ analyze(${out.target.url})`);
  console.log(`  ${out.diagnosis.headline}`);
  console.log(`\n  points available:`);
  out.diagnosis.pointsAvailable.forEach((p) => console.log(`    ${p.abbr.padEnd(4)} subscore ${String(p.subscore).padStart(3)}  −${p.lost} pts`));
  console.log(`\n  plan (ordered by projected gain):`);
  out.plan.forEach((g, i) => console.log(`    ${i + 1}. ${g.module.padEnd(13)} ${g.points >= 0 ? "+" : ""}${String(g.points).padStart(4)} pts  risk=${g.risk}  conf=${g.confidence}  [${g.audits.join(", ")}]`));
  console.log(`\n  projection: ${out.score.before} → ${out.score.after}  (${out.score.delta >= 0 ? "+" : ""}${out.score.delta})`);
  out.metrics.forEach((mt) => console.log(`    ${mt.abbr.padEnd(4)} ${String(mt.before.value).padEnd(6)} → ${String(mt.after.value).padEnd(6)} subscore ${mt.subscoreBefore}→${mt.subscoreAfter} (${mt.points >= 0 ? "+" : ""}${mt.points} pts)`));
  console.log(`  median of run scores:        ${out.score.reportedBefore}`);
  console.log(`  score of median metrics:     ${out.score.before}`);
  console.log(`  reconciles: ${out.score.reconciles === null ? "n/a — " : out.score.reconciles ? "yes — " : "NO — "}${out.score.reconcileNote}`);
  console.log(`\n  → ${path.relative(process.cwd(), outFile)}\n`);
}

module.exports = { analyze, totalScore, subscore, METRICS };
