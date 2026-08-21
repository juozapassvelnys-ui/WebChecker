/* ============================================================================
 * engine/core/extract.js — turns raw Lighthouse/PSI JSON into the structured
 * `side` object the report renders from. No fs, no CLI, no process: usable from
 * the CLI and from a serverless route handler alike.
 * ========================================================================== */

/* ─────────────────── PSI ─────────────────── */

const METRIC_AUDITS = {
  fcp: "first-contentful-paint",
  si:  "speed-index",
  lcp: "largest-contentful-paint",
  tbt: "total-blocking-time",
  cls: "cumulative-layout-shift",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* ─────────────────── extraction ─────────────────── */

const median = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
const round = (n, d = 0) => Number(n.toFixed(d));

// Lighthouse 13's "Insight" audits (ids ending -insight) never populate the
// old details.overallSavingsBytes field that pre-13 audits used — Chrome
// moved the number to details.debugData.wastedBytes, and some audits (e.g.
// image-delivery-insight) only carry it per-row in details.items[].wastedBytes
// with no aggregate at all. Reading only the old field silently reports 0 KB
// for a finding Lighthouse's own displayValue already quotes a real number
// for (e.g. "Est savings of 208 KiB").
function overallSavingsBytes(audit) {
  const det = audit.details;
  if (!det) return 0;
  if (Number.isFinite(det.overallSavingsBytes)) return det.overallSavingsBytes;
  if (Number.isFinite(det.debugData?.wastedBytes)) return det.debugData.wastedBytes;
  if (Array.isArray(det.items)) {
    const sum = det.items.reduce((t, it) => t + (Number(it.wastedBytes) || 0), 0);
    if (sum) return sum;
  }
  return 0;
}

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
      savingsKb: Math.round(overallSavingsBytes(audit) / 1024),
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

/* ─────────────────── run set → one measured side ───────────────────
   Takes the N raw Lighthouse results and reduces them to a single side:
   median of the score AND of every metric independently, with the audit detail
   taken from the run closest to the median so the narrative and the headline
   number describe the same page load. */
function buildSide(runs, { url, strategy, source, noImages = false }) {
  const scores = runs.map((r) => r.score);
  const medianScore = median(scores);
  const ref = runs.reduce(
    (best, r) => (Math.abs(r.score - medianScore) < Math.abs(best.score - medianScore) ? r : best),
    runs[0]
  );
  const lhr = ref.lhr;

  const metrics = {};
  for (const id of Object.keys(METRIC_AUDITS)) {
    const vals = runs.map((r) => r.metrics[id]);
    metrics[id] = { value: median(vals), runs: [...vals].sort((a, b) => a - b) };
  }

  const groups = classifyAudits(lhr);
  return {
    url,
    strategy,
    source,
    runCount: runs.length,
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
    passedAudits:
      (lhr.categories.performance.auditRefs || []).filter(
        (r) => lhr.audits[r.id]?.score === 1 && lhr.audits[r.id]?.scoreDisplayMode === "metricSavings"
      ).length || Object.values(lhr.audits).filter((a) => a.score === 1).length,
    lcpElement: extractLcpElement(lhr),
    weight: extractWeight(lhr),
    ...(noImages ? { filmstrip: [], finalScreenshot: null } : extractImages(lhr)),
  };
}

/* One raw Lighthouse result → the per-run summary buildSide expects. */
function summarizeRun(lhr) {
  const metrics = {};
  for (const [id, auditId] of Object.entries(METRIC_AUDITS)) {
    const raw = lhr.audits[auditId].numericValue;
    metrics[id] = id === "cls" ? round(raw, 3) : id === "tbt" ? Math.round(raw) : round(raw / 1000, 1);
  }
  return { score: Math.round(lhr.categories.performance.score * 100), metrics, lhr };
}

module.exports = {
  METRIC_AUDITS, sleep, median, round, severityOf, classifyAudits,
  extractItems, extractWeight, extractImages, extractLcpElement,
  buildSide, summarizeRun,
};
