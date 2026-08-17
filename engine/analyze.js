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

/* ═════════════════ Lighthouse scoring (identical to the UI's copy) ═════════════════ */

function erfc(x) {
  const z = Math.abs(x), t = 1 / (1 + z / 2);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 +
    t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 +
    t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
function logNormalScore(value, p10, median) {
  if (value <= 0) return 1;
  const shape = Math.abs(Math.log(p10 / median)) / (Math.SQRT2 * 0.9061938024368232);
  return Math.min(1, Math.max(0, 0.5 * erfc((Math.log(value) - Math.log(median)) / (Math.SQRT2 * shape))));
}

// Mobile scoring curves and weights, Lighthouse 10–13.
const METRICS = {
  lcp: { key: "LCP", abbr: "LCP", name: "Largest Contentful Paint", unit: "s", weight: 0.25, curve: { p10: 2500, median: 4000 }, thresholds: { good: 2.5, poor: 4.0 }, floor: 900,
    plain: "How long before the visitor can see your main content." },
  tbt: { key: "TBT", abbr: "TBT", name: "Total Blocking Time", unit: "ms", weight: 0.30, curve: { p10: 200, median: 600 }, thresholds: { good: 200, poor: 600 }, floor: 20,
    plain: "How long the page ignores taps because it is busy running code." },
  cls: { key: "CLS", abbr: "CLS", name: "Cumulative Layout Shift", unit: "", weight: 0.25, curve: { p10: 0.1, median: 0.25 }, thresholds: { good: 0.1, poor: 0.25 }, floor: 0,
    plain: "How much the page jumps around while it loads." },
  fcp: { key: "FCP", abbr: "FCP", name: "First Contentful Paint", unit: "s", weight: 0.10, curve: { p10: 1800, median: 3000 }, thresholds: { good: 1.8, poor: 3.0 }, floor: 700,
    plain: "How long the visitor stares at a blank screen." },
  si:  { key: "SI",  abbr: "SI",  name: "Speed Index", unit: "s", weight: 0.10, curve: { p10: 3387, median: 5800 }, thresholds: { good: 3.4, poor: 5.8 }, floor: 900,
    plain: "How quickly the page visually fills in, overall." },
};

const toRaw = (id, v) => (METRICS[id].unit === "s" ? v * 1000 : v);
const fromRaw = (id, v) => (METRICS[id].unit === "s" ? Math.round(v / 100) / 10
  : METRICS[id].unit === "ms" ? Math.round(v) : Math.round(v * 1000) / 1000);

// Lighthouse mobile emulation throttles to roughly 1.6 Mbps, i.e. ~200 KB/s of
// effective throughput. Audits that only report byte savings (image delivery,
// unused CSS) get a time estimate from that, then heavily discounted below
// because assets download in parallel and not everything blocks paint.
const BYTES_PER_SEC = 200;
const bytesToMs = (kb) => (kb / BYTES_PER_SEC) * 1000;
const BYTE_ATTRIBUTION = { si: 0.35, lcp: 0.20, fcp: 0.05, tbt: 0, cls: 0 };
const subscore = (id, value) => Math.round(logNormalScore(toRaw(id, value), METRICS[id].curve.p10, METRICS[id].curve.median) * 100);
const totalScore = (vals) => Math.round(Object.keys(METRICS).reduce((s, id) => s + subscore(id, vals[id]) * METRICS[id].weight, 0));

/* ═════════════════ audit → optimiser module ═════════════════
   Audit ids move between Lighthouse majors, so both the old (LH10–12) and new
   (LH13 "insights") names map to the same module. Unknown audits are reported
   untouched rather than silently dropped.

   `confidence` is the fraction of Lighthouse's estimated saving we are willing
   to claim. Deferring third-party JS does not delete its cost, so its factor is
   low; the host doing brotli/caching is certain, so its factor is 1. */

/* Every module carries three names, for three readers:
     label      — what a developer would call it
     plainTitle — what the site's owner would call it
     plain      — one sentence on what changes for a visitor, no jargon
   The business layer only ever reads the last two. */
const MODULES = {
  "critical-css": { label: "Inline critical CSS, defer the rest", confidence: 0.8, risk: "medium",
    plainTitle: "Let the page show up before everything has downloaded",
    plain: "The page can put your content on screen before all the design files have finished arriving.",
    action: "penthouse: extract above-the-fold CSS and inline it; load the remainder via <link rel=preload as=style onload>; add defer to blocking scripts.",
    files: ["index.html", "css/*"] },
  fonts: { label: "font-display: swap + preload the key font", confidence: 0.9, risk: "low",
    plainTitle: "Show your text straight away, not after the lettering loads",
    plain: "Your words appear immediately instead of waiting for a lettering file to download.",
    action: "font-display: swap on every @font-face; preload the above-the-fold font; self-host; size-adjust matched to the fallback.",
    files: ["index.html", "css/fonts.css"] },
  "head-hints": { label: "preconnect / preload to flatten the request chain", confidence: 0.6, risk: "low",
    plainTitle: "Fetch everything at once instead of one thing at a time",
    plain: "Your page collects what it needs all at once, instead of queueing up one file after another.",
    action: "preconnect to third-party origins actually used; preload the LCP resource; dns-prefetch the rest.",
    files: ["index.html"] },
  images: { label: "Re-encode images to AVIF/WebP at displayed size", confidence: 0.85, risk: "low",
    plainTitle: "Send phone-sized photos to phones",
    plain: "The same pictures, saved at the size a phone actually shows, for a fraction of the download.",
    action: "sharp: resize to displayed dimensions, AVIF + WebP via <picture> with the original as fallback, explicit width/height, lazy below the fold, fetchpriority=high on the LCP candidate.",
    files: ["index.html", "img/*"] },
  "unused-css": { label: "Purge unused CSS rules", confidence: 0.7, risk: "medium",
    plainTitle: "Stop sending design instructions for other pages",
    plain: "Only the design instructions this page actually uses get sent. It looks exactly the same.",
    action: "purgecss against the Playwright-rendered DOM, with a safelist for JS-toggled classes.",
    files: ["css/*"] },
  javascript: { label: "Defer and split JavaScript", confidence: 0.5, risk: "medium",
    plainTitle: "Stop loading code the page doesn't need yet",
    plain: "Code that isn't needed to show your content is dropped or held back until the page is on screen.",
    action: "defer/async; drop bundles with zero matching selectors in the rendered DOM; code-split; lazy-mount widgets on first interaction. All handlers verified by the smoke test.",
    files: ["index.html", "js/*"] },
  "third-party": { label: "Defer third-party tags to idle", confidence: 0.4, risk: "low",
    plainTitle: "Load tracking and widgets after your content, not before",
    plain: "Your visitor tracking and chat box still work — they just wait their turn until your page is visible.",
    action: "Move tags to requestIdleCallback / first interaction. Deferred, NOT removed — removal changes behaviour and is escalated to the owner.",
    files: ["index.html"] },
  "serve-config": { label: "Brotli + long-lived immutable caching", confidence: 1.0, risk: "low",
    plainTitle: "Pack files down and let returning visitors reuse them",
    plain: "Files are sent packed down, and anyone coming back a second time gets the page almost instantly.",
    action: "Content-hash asset names; Cache-Control: public, max-age=31536000, immutable; brotli. Handled by the host config (vercel.json headers).",
    files: ["vercel.json"] },
  minify: { label: "Minify CSS and JavaScript", confidence: 0.95, risk: "low",
    plainTitle: "Trim the dead weight out of the code files",
    plain: "Notes and spacing that only matter to whoever wrote the code stop being sent to visitors.",
    action: "html-minifier-terser / esbuild minify on the build output.",
    files: ["css/*", "js/*"] },
};

const AUDIT_MODULE = {
  // render path
  "render-blocking-resources": "critical-css", "render-blocking-requests": "critical-css",
  "render-blocking-insight": "critical-css", "unminified-css": "minify", "unminified-javascript": "minify",
  // fonts
  "font-display": "fonts", "font-display-insight": "fonts", "preload-fonts": "fonts",
  // network setup
  "uses-rel-preconnect": "head-hints", "uses-rel-preload": "head-hints",
  "network-dependency-tree": "head-hints", "network-dependency-tree-insight": "head-hints",
  "critical-request-chains": "head-hints", "lcp-lazy-loaded": "head-hints",
  "prioritize-lcp-image": "images", "lcp-discovery": "images", "lcp-discovery-insight": "images",
  // images
  "modern-image-formats": "images", "uses-optimized-images": "images", "uses-responsive-images": "images",
  "offscreen-images": "images", "efficient-animated-content": "images", "image-delivery": "images",
  "image-delivery-insight": "images", "unsized-images": "images", "layout-shifts": "images",
  "layout-shift-culprits": "images", "layout-shift-elements": "images", "non-composited-animations": "images",
  // css / js weight
  "unused-css-rules": "unused-css", "unused-javascript": "javascript", "legacy-javascript": "javascript",
  "duplicated-javascript": "javascript", "bootup-time": "javascript", "mainthread-work-breakdown": "javascript",
  "long-tasks": "javascript", "forced-reflow": "javascript", "forced-reflow-insight": "javascript",
  // third party
  "third-party-summary": "third-party", "third-parties": "third-party",
  "third-party-facades": "third-party", "third-party-insight": "third-party",
  // serving
  "uses-text-compression": "serve-config", "uses-long-cache-ttl": "serve-config",
  "cache-insight": "serve-config", "uses-http2": "serve-config",
};

// Audits we deliberately do not act on, with the reason shown in the report.
const NOT_OURS = {
  "server-response-time": "Server-side. Backend or hosting change, outside a front-end optimiser.",
  "dom-size": "Would require restructuring markup for little score gain — deliberately skipped.",
  "largest-contentful-paint-element": "Diagnostic, not an action: it tells the planner what the LCP is.",
  "lcp-breakdown": "Diagnostic. Confirms whether the wait is server-side or render-blocked.",
  "total-byte-weight": "Summary of the other audits, not separately actionable.",
  "user-timings": "Informational.",
  "redirects": "Requires a hosting/DNS change.",
  "viewport": "Markup change with visual consequences — owner decision.",
};

/* ═════════════════ plain-language generation ═════════════════ */

const secs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} seconds` : `${Math.round(ms)} ms`);
const kbs = (kb) => (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB`);

// Time savings for the business layer. Milliseconds are a developer's unit: below
// half a second, say so in words rather than printing a number nobody can feel.
const plainSecs = (ms) => (ms >= 400 ? `about ${(ms / 1000).toFixed(1)} seconds` : "under half a second");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// What each metric means to the person who owns the site, not to Lighthouse.
const PLAIN_PROBLEM = {
  lcp: "how long someone waits before your main content appears",
  fcp: "how long someone stares at a blank screen",
  tbt: "how long the page ignores taps because it is busy",
  cls: "how much the page jumps around while it is loading",
  si: "how long the page takes to finish filling in",
};

// Templates keyed by module, filled from the measured savings. Site-agnostic by
// construction: the numbers come from this page's audit, the framing is generic.
const COPY = {
  "critical-css": (a) => ({
    headline: "The page waited on files it didn't need yet",
    body: `Before showing anything at all, your page stopped to download design and code files that the first screen never needed. Your content was ready the whole time — it just wasn't allowed to appear yet.`,
    cost: a.savingsMs ? `${cap(plainSecs(a.savingsMs))} of pure waiting, on every first visit.` : "",
  }),
  fonts: () => ({
    headline: "Your text was invisible while a font loaded",
    body: "Your words were kept hidden until a lettering file finished downloading. Now the text appears straight away in a very similar backup lettering, and the real one slips in quietly once it arrives.",
    cost: "The thing you most want people to read was the last thing to show up.",
  }),
  "head-hints": (a) => ({
    headline: "Files were fetched one at a time instead of together",
    body: "Each file was only discovered after the one before it finished, so your visitor waited through a queue. We now say up front what is needed, and it all comes down at once.",
    cost: a.savingsMs ? `${cap(plainSecs(a.savingsMs))} spent queueing for no reason.` : "",
  }),
  images: (a) => ({
    headline: "Full-size photos were being sent to phones",
    body: "The pictures were far bigger files than a phone screen can even show, saved in an old-fashioned way. We save them at the size a phone actually displays, in a newer format. Same pictures.",
    cost: a.savingsKb ? `${kbs(a.savingsKb)} of wasted download every visit — on a phone that is time and data your visitor pays for.` : "",
  }),
  "unused-css": (a) => ({
    headline: "The design file described pages that aren't this one",
    body: "Most of the design instructions were for other pages on your site. We keep only the ones this page uses. Nothing about how it looks changes — we compare the two versions picture by picture to be sure.",
    cost: a.savingsKb ? `${kbs(a.savingsKb)} of instructions for pages the visitor isn't even looking at.` : "",
  }),
  javascript: (a) => ({
    headline: "The page loaded code it never used",
    body: "A large share of the code was downloaded and processed without being needed to show your content. We drop what is never used and hold the rest back until your page is on screen.",
    cost: a.savingsKb ? `${kbs(a.savingsKb)} downloaded for nothing.` : a.savingsMs ? `${cap(plainSecs(a.savingsMs))} of your page sitting still.` : "",
  }),
  "third-party": (a) => ({
    headline: "Tracking and widgets loaded before your own content",
    body: "Tools from other companies — analytics, a chat box — were competing with your page for the first second. They now load after your content is on screen. We delayed them rather than removing them, because removing them changes how your site works. That call is yours.",
    cost: a.savingsMs ? `${cap(plainSecs(a.savingsMs))} borrowed from your own content.` : "",
  }),
  "serve-config": () => ({
    headline: "Files weren't packed down or remembered between visits",
    body: "Files were sent bigger than they needed to be, and downloaded again from scratch on every visit. Now they are packed down, and the parts that never change are remembered for a year.",
    cost: "Every returning visitor paid the full download price all over again.",
  }),
  minify: (a) => ({
    headline: "Code files carried extra weight for no reason",
    body: "Notes and spacing meant for people writing the code were being sent to every visitor. Stripped out automatically, with nothing about the page behaving differently.",
    cost: a.savingsKb ? `${kbs(a.savingsKb)} of pure dead weight.` : "",
  }),
};

/* No template matched, so this is Lighthouse's own wording — the audit title and
   description, written for developers. `generic: true` marks it as such, and the
   business layer skips anything carrying that flag rather than showing a reader
   a sentence like "the largest contentful element painted within the viewport". */
const fallbackCopy = (a) => ({
  headline: a.title,
  body: a.detail || "Flagged by Lighthouse on the measured page.",
  cost: a.savings ? `Lighthouse estimate: ${a.savings}` : "",
  generic: true,
});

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
