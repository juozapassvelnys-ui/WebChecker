/* ============================================================================
 * engine/core/psi.js — the PageSpeed Insights call, with retries.
 *
 * Takes the API key as an argument rather than reading .env, so the same code
 * serves the CLI (key from .env) and a serverless route (key from the platform
 * environment). No fs, no process.
 * ========================================================================== */

const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* One PSI call. Throws an Error carrying `.status` so callers can distinguish a
   blown quota (429) from a bad key (400) from a page that would not load. */
async function runPsi({ url, strategy = "mobile", key, signal }) {
  const qs = new URLSearchParams({ url, strategy });
  // Performance is the target; the other three are guardrails we must prove we
  // did not damage.
  ["performance", "accessibility", "best-practices", "seo"].forEach((c) => qs.append("category", c));
  if (key) qs.set("key", key);

  const res = await fetch(`${ENDPOINT}?${qs}`, { headers: { accept: "application/json" }, signal });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 400);
    try { msg = JSON.parse(text).error?.message || msg; } catch {}
    const err = new Error(`PSI ${res.status}: ${msg}`);
    err.status = res.status;
    err.keyed = Boolean(key);
    throw err;
  }
  return JSON.parse(text).lighthouseResult;
}

/* PSI is flaky under load and rate-limited when unkeyed. Retry only what is
   worth retrying: 5xx and 429. A 400 means the URL or the key is wrong, and
   retrying it just wastes the user's time. */
async function runPsiWithRetry(args, { attempts = 3, onRetry } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runPsi(args);
    } catch (e) {
      const retryable = !e.status || e.status >= 500 || e.status === 429;
      if (attempt >= attempts || !retryable) throw e;
      onRetry?.(attempt, e);
      await sleep(2500 * attempt);
    }
  }
}

/* Turns a thrown PSI error into something a person can act on. Shared by the
   CLI and the web route so both explain a blown quota the same way. */
function classifyPsiError(e) {
  const text = String(e?.message || e);
  if (/Quota exceeded|quota metric|429/i.test(text) || e?.status === 429) {
    return {
      reason: "psi_quota",
      error: "PageSpeed Insights quota exceeded.",
      fix: e?.keyed
        ? "This key is over its daily quota. Try again later, or raise the quota in the Google Cloud console."
        : "The anonymous quota is shared across every unkeyed caller on the internet and is normally already used up. Add a free PSI_API_KEY.",
    };
  }
  if (/API key not valid|keyInvalid|API_KEY_INVALID/i.test(text)) {
    return {
      reason: "psi_key",
      error: "That PSI_API_KEY was rejected by Google.",
      fix: "Check the key is correct and that the PageSpeed Insights API is enabled for its project.",
    };
  }
  if (/Unable to process request|FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS|NOT_HTML/i.test(text)) {
    return {
      reason: "unreachable",
      error: "Lighthouse could not load that page.",
      fix: "PSI runs from Google's network, so the URL has to be publicly reachable — localhost and password-protected pages will not work.",
    };
  }
  return { reason: "unknown", error: text.slice(0, 300), fix: "" };
}

module.exports = { ENDPOINT, runPsi, runPsiWithRetry, classifyPsiError, sleep };
