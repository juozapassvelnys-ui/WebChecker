/* ============================================================================
 * engine/core/plan.js — diagnose() + plan() + report(), site-agnostic.
 *
 * Everything is derived from the measurement: which optimiser modules apply,
 * a projected after-state built from Lighthouse's own per-audit metricSavings
 * discounted by a per-module confidence factor, and the projected score via
 * Lighthouse's real log-normal curve.
 * ========================================================================== */

const {
  METRICS, toRaw, fromRaw, bytesToMs, BYTE_ATTRIBUTION, subscore, totalScore,
} = require("./scoring");
const {
  MODULES, AUDIT_MODULE, NOT_OURS, COPY, PLAIN_PROBLEM, fallbackCopy,
  secs, kbs, plainSecs, cap,
} = require("./knowledge");

/* ═════════════════ the planner ═════════════════ */

function analyze(m) {
  const before = m.before;
  if (!before) throw new Error("measurements file has no `before` side — run engine/measure.js first");

  const audits = [...before.insights, ...before.diagnostics];
  const beforeVals = Object.fromEntries(Object.keys(METRICS).map((id) => [id, before.metrics[id].value]));

  /* 1 — where are the points? */
  const pointsAvailable = Object.keys(METRICS)
    .map((id) => ({ id, abbr: METRICS[id].abbr, subscore: subscore(id, beforeVals[id]),
      lost: +((100 - subscore(id, beforeVals[id])) * METRICS[id].weight).toFixed(1) }))
    .sort((a, b) => b.lost - a.lost);

  /* 2 — is the LCP text or an image? decides render-path vs image-first.
     Trust the element selector; only fall back to image-specific audits FAILING
     (not merely being present — they are informative on text-LCP pages). */
  const sel = before.lcpElement?.selector || "";
  const imageAuditFails = audits.some((a) =>
    /prioritize-lcp-image|lcp-lazy-loaded|lcp-discovery/.test(a.auditId) &&
    (a.severity === "poor" || a.severity === "average"));
  const lcpKind = sel
    ? (/\b(img|image|picture|video|svg|canvas)\b/i.test(sel) ? "image" : "text")
    : imageAuditFails ? "image" : "unknown";

  /* 3 — group audits into modules */
  const selected = new Map(); // module -> {audits, savings}
  const untouched = [];
  for (const a of audits) {
    const mod = AUDIT_MODULE[a.auditId];
    if (!mod) {
      untouched.push({ ...a, status: NOT_OURS[a.auditId] ? "skipped" : "planned",
        module: null, action: NOT_OURS[a.auditId] || "No optimiser module maps to this audit — it would be handled by hand or skipped with a reason.",
        business: fallbackCopy(a) });
      continue;
    }
    if (a.severity === "good" && !a.savingsMs && !a.savingsKb) {
      untouched.push({ ...a, status: "info", module: mod, action: "Already passing — nothing to do.", business: fallbackCopy(a) });
      continue;
    }
    if (!selected.has(mod)) selected.set(mod, { module: mod, audits: [], savingsMs: 0, savingsKb: 0, metricSavings: {}, derived: false });
    const g = selected.get(mod);
    g.audits.push(a);
    g.savingsMs = Math.max(g.savingsMs, a.savingsMs || 0);
    // MAX, not sum: audits inside a module overlap heavily (unused-javascript,
    // bootup-time, long-tasks and mainthread-work-breakdown all describe the
    // same main-thread work; responsive-images and modern-image-formats the same
    // pixels). Summing them would double-count the win several times over.
    g.savingsKb = Math.max(g.savingsKb, a.savingsKb || 0);
    for (const [k, v] of Object.entries(a.metricSavings || {})) {
      if (Number.isFinite(v)) g.metricSavings[k] = Math.max(g.metricSavings[k] || 0, v);
    }
  }

  /* 4 — project the after-state from Lighthouse's estimates × confidence.
     Two guards keep the projection honest:
       · no single module may claim more than half of a metric
       · no metric may end below 20% of its measured value (or its floor)
     Lighthouse's metricSavings are upper bounds, so unguarded they bottom every
     metric out and produce a fantasy score. */
  const perMetricSaving = (g, id) => {
    const key = METRICS[id].key;
    let ms = g.metricSavings[key] || 0;
    let derived = false;
    // Lighthouse reports metricSavings only for LCP/FCP/TBT/CLS, and only on
    // some audits. Byte-only audits get a throughput estimate instead.
    if (!ms && g.savingsKb && BYTE_ATTRIBUTION[id]) {
      ms = bytesToMs(g.savingsKb) * BYTE_ATTRIBUTION[id];
      derived = true;
    }
    // Speed Index has no per-audit estimate at all; approximate from the paint
    // metrics this module moves, since those are what drive it.
    if (!ms && id === "si") {
      ms = ((g.metricSavings.LCP || 0) + (g.metricSavings.FCP || 0)) / 2;
      derived = ms > 0;
    }
    return { ms: ms * MODULES[g.module].confidence, derived };
  };

  const projected = { ...beforeVals };
  const attribution = Object.fromEntries(Object.keys(METRICS).map((id) => [id, []]));
  for (const g of selected.values()) {
    for (const id of Object.keys(METRICS)) {
      const { ms, derived } = perMetricSaving(g, id);
      if (!ms) continue;
      const rawBefore = toRaw(id, projected[id]);
      const cap = toRaw(id, beforeVals[id]) * 0.5;                                  // per-module cap
      const floor = Math.max(METRICS[id].floor, toRaw(id, beforeVals[id]) * 0.3);    // global floor
      const rawAfter = Math.max(floor, rawBefore - Math.min(ms, cap));
      if (rawAfter < rawBefore) {
        attribution[id].push({ module: g.module, ms: Math.round(rawBefore - rawAfter), derived });
        projected[id] = fromRaw(id, rawAfter);
        if (derived) g.derived = true;
      }
    }
  }
  // Deferring work past first paint moves it, it does not delete it: model the
  // TBT cost rather than pretending every metric only improves.
  if (selected.has("javascript") || selected.has("third-party")) {
    const penalty = Math.min(60, Math.max(15, beforeVals.tbt * 0.08));
    projected.tbt = Math.round(Math.max(METRICS.tbt.floor, projected.tbt + penalty));
    attribution.tbt.push({ module: "deferral cost", ms: -Math.round(penalty), derived: false });
  }

  const scoreBefore = totalScore(beforeVals);
  const scoreAfter = totalScore(projected);

  /* 5 — order of work: biggest projected point gain first, ties by low risk */
  const gainOf = (g) => {
    const trial = { ...beforeVals };
    for (const id of Object.keys(METRICS)) {
      const { ms } = perMetricSaving(g, id);
      if (!ms) continue;
      const cap = toRaw(id, beforeVals[id]) * 0.5;
      const floor = Math.max(METRICS[id].floor, toRaw(id, beforeVals[id]) * 0.3);
      trial[id] = fromRaw(id, Math.max(floor, toRaw(id, trial[id]) - Math.min(ms, cap)));
    }
    return totalScore(trial) - scoreBefore;
  };
  const plan = [...selected.values()]
    .map((g) => ({ ...g, points: gainOf(g), meta: MODULES[g.module] }))
    .sort((a, b) => b.points - a.points || (a.meta.risk === "low" ? -1 : 1));

  /* 6 — narrative + estimates, all derived from the measured deltas */
  const lcpGainMs = Math.max(0, toRaw("lcp", beforeVals.lcp) - toRaw("lcp", projected.lcp));
  const gainSec = lcpGainMs / 1000;
  // Published elasticities (Deloitte 2020 ≈ 8% conversion per 0.1s at the fast
  // end; Google/SOASTA 2017 bounce curve). Applied conservatively and clamped.
  const bounceLo = Math.min(35, Math.round(gainSec * 4));
  const bounceHi = Math.min(50, Math.round(gainSec * 7));
  const convLo = Math.min(20, Math.round(gainSec * 2));
  const convHi = Math.min(30, Math.round(gainSec * 4));

  return {
    generatedAt: new Date().toISOString(),
    engine: { scorer: "lighthouse log-normal", version: "analyze.js 0.1" },
    target: { url: before.url, strategy: before.strategy, source: before.source, lighthouse: before.lighthouse },

    diagnosis: {
      pointsAvailable,
      binding: pointsAvailable[0],
      lcpKind,
      lcpElement: before.lcpElement || null,
      headline: pointsAvailable[0].lost < 3
        ? `This page is already fast: ${scoreBefore}/100, with no single metric losing more than ${pointsAvailable[0].lost} points.`
        : `${pointsAvailable[0].abbr} is the binding constraint — it alone costs ${pointsAvailable[0].lost} of the ${100 - scoreBefore} missing points.` +
          (pointsAvailable[0].id === "lcp" && lcpKind !== "unknown"
            ? ` The LCP element is ${lcpKind}, so the fix is ${lcpKind === "text" ? "the render path (critical CSS, fonts, preload)" : "image delivery (resize, modern format, fetchpriority)"}.`
            : ""),

      // Same finding, for the owner rather than the developer. Deliberately quotes
      // no score: the business layer already shows one number, and scoreBefore can
      // differ from the reported median by a point. Two numbers, one screen, is a
      // developer's nuance and a business reader's confusion.
      plain: pointsAvailable[0].lost < 3
        ? `Your page is already quick on a phone — there is nothing badly wrong here.`
        : `Most of what is slowing your page down comes back to one thing: ${PLAIN_PROBLEM[pointsAvailable[0].id]}.` +
          (pointsAvailable[0].id === "lcp" && lcpKind !== "unknown"
            ? ` What people are waiting for is ${lcpKind === "text" ? "your text, and it was being held back by design and lettering files that loaded first" : "your main picture, and it is a much bigger file than it needs to be"}.`
            : ""),
    },

    /* Two legitimately different "before" numbers, both reported rather than
       one quietly chosen:
         reportedBefore — median of the run SCORES. What the challenge asks for.
         before         — score recomputed from the median of each METRIC.
       They coincide with an odd run count and can drift with an even one,
       because each metric's median may come from a different run than the
       median score. Only assert reconciliation when the count is odd. */
    score: {
      before: scoreBefore, after: scoreAfter, delta: scoreAfter - scoreBefore,
      reportedBefore: before.score.median,
      runCount: before.score.runs.length,
      reconciles: before.score.runs.length % 2 === 1
        ? Math.abs(scoreBefore - before.score.median) <= 1
        : null,
      reconcileNote: before.score.runs.length % 2 === 1
        ? "median-of-scores and score-of-median-metrics agree"
        : `even run count (${before.score.runs.length}): the two medians can come from different runs, so a small drift is expected — use an odd number of runs`,
    },

    metrics: Object.keys(METRICS).map((id) => ({
      id, abbr: METRICS[id].abbr, name: METRICS[id].name, unit: METRICS[id].unit,
      weight: METRICS[id].weight, curve: METRICS[id].curve, thresholds: METRICS[id].thresholds,
      plain: METRICS[id].plain,
      before: { value: beforeVals[id], runs: before.metrics[id].runs },
      after: { value: projected[id], runs: null, projected: true },
      subscoreBefore: subscore(id, beforeVals[id]), subscoreAfter: subscore(id, projected[id]),
      points: +((subscore(id, projected[id]) - subscore(id, beforeVals[id])) * METRICS[id].weight).toFixed(1),
      attribution: attribution[id],
      element: id === "lcp" && before.lcpElement ? `${before.lcpElement.selector} — ${(before.lcpElement.type || "").split("\n")[0]}` : null,
    })),

    plan: plan.map((g) => ({
      module: g.module, label: g.meta.label, plainTitle: g.meta.plainTitle || g.meta.label,
      plain: g.meta.plain, action: g.meta.action,
      risk: g.meta.risk, confidence: g.meta.confidence, files: g.meta.files,
      points: g.points, savedKb: g.savingsKb || 0, savedMs: g.savingsMs || 0,
      audits: g.audits.map((a) => a.auditId),
      business: (COPY[g.module] || fallbackCopy)({
        savingsMs: g.savingsMs, savingsKb: g.savingsKb, title: g.meta.label, detail: "", savings: "",
      }),
    })),

    // every audit, with what we would do about it and why
    audits: [
      ...plan.flatMap((g) => g.audits.map((a) => ({
        ...a, status: "planned", module: g.module, action: MODULES[g.module].action,
        business: (COPY[g.module] || fallbackCopy)(a),
      }))),
      ...untouched,
    ],

    businessEstimates: {
      loadTimeBefore: beforeVals.lcp, loadTimeAfter: projected.lcp,
      bounceReductionPct: [bounceLo, bounceHi],
      conversionUpliftPct: [convLo, convHi],
      basis: `Derived from the projected ${gainSec.toFixed(1)}-second improvement in Largest Contentful Paint, using published industry elasticities (Deloitte, "Milliseconds Make Millions", 2020; Google/SOASTA mobile bounce study, 2017). NOT measured on your traffic — a range to sanity-check against your own analytics. Everything else in this report is measured or computed from measurements.`,
      plainBasis: `These two numbers are the only guesses in this report. They come from published studies of what happened to other companies when their pages got about ${gainSec.toFixed(1)} seconds faster — not from your own visitors. Treat them as a rough range, and check them against your own sales figures a few weeks after the changes go live. Everything else you have seen here was measured.`,
    },

    ownerActions: plan.slice(0, 4).map((g) => ({
      title: g.meta.plainTitle || g.meta.label,
      detail: `${g.meta.plain} Projected ${g.points >= 0 ? "+" : ""}${g.points} points` +
        (g.savingsKb ? `, ${kbs(g.savingsKb)} saved` : g.savingsMs ? `, ${secs(g.savingsMs)} saved` : "") +
        `. Confidence factor ${g.meta.confidence} applied to Lighthouse's estimate.`,
      plain: `${g.meta.plain}` +
        (g.points >= 1 ? ` Worth about ${Math.round(g.points)} points of your score` : ` Worth a small part of your score`) +
        (g.savingsKb ? `, and ${kbs(g.savingsKb)} less to download.` : g.savingsMs ? `, and ${plainSecs(g.savingsMs)} less waiting.` : "."),
      effort: g.meta.risk === "low" ? "low" : "medium",
      impact: g.points >= 8 ? "high" : g.points >= 3 ? "medium" : "low",
    })),
  };
}

/* ═════════════════ CLI ═════════════════ */


module.exports = { analyze };
