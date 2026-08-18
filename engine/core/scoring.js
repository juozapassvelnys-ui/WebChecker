/* ============================================================================
 * engine/core/scoring.js — Lighthouse's scoring curve and the mobile metric
 * table. Single source of truth: the CLI, the web API route and the browser
 * report all import this, so the numbers can never drift apart.
 * ========================================================================== */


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

module.exports = {
  erfc, logNormalScore, METRICS, toRaw, fromRaw,
  BYTES_PER_SEC, bytesToMs, BYTE_ATTRIBUTION, subscore, totalScore,
};
