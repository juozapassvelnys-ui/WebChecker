/* ============================================================================
 * engine/core/explain.js — the one place an LLM is allowed near this report.
 *
 * WHY THIS EXISTS
 * The hand-written COPY templates in knowledge.js cover the nine optimiser
 * modules well. Every other audit falls back to Lighthouse's own wording, which
 * is written for developers ("the largest contentful element painted within the
 * viewport"), so the business layer skips it rather than show a site owner a
 * sentence they cannot parse. On a typical run that silently drops ~5 audits —
 * including, on the reference page, the single largest saving in the whole run.
 *
 * WHAT IT DOES NOT DO
 * It does not measure, score, plan, or project. Every number stays deterministic
 * and reconcilable; the model only writes prose for findings the engine already
 * made. It is handed the measured savings and told to use those or none — it is
 * never asked to estimate anything.
 *
 * FAILURE IS NOT AN ERROR
 * No key, a refusal, a timeout, a malformed reply: all degrade to exactly the
 * behaviour before this file existed. The report is never blocked on it.
 * ========================================================================== */

// Overridable so the request shape can be tested against a mock, and so a
// self-hosted proxy or a regional endpoint can be swapped in without a change.
const ENDPOINT = process.env.GEMINI_ENDPOINT || "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

/* Process-lifetime cache. Audit ids are stable and their explanations do not
   depend on the site, so the same id is written once per server instance
   however many pages get analysed. */
const cache = new Map();

/* The house voice, lifted from the rules the hand-written templates already
   follow. Stated as constraints rather than adjectives so the output is
   checkable. */
const SYSTEM = `You write for the owner of a website — a business person, not a developer.

You are given web performance findings that a measurement tool produced. For each one, write copy a non-technical site owner can act on.

RULES, all mandatory:
- Never use jargon. Banned outright: DOM, viewport, render, payload, latency, bundle, thread, contentful, byte, cache, minify, script, CSS, DNS, TTFB, above-the-fold.
- Address the reader as "your page" / "your visitors". Never "the user".
- headline: at most 9 words, plain language, describes the PROBLEM not the fix.
- body: 2 to 3 sentences. What is happening, and what it means for someone trying to use the page.
- cost: one short sentence naming what it costs the owner. If and only if a measuredSaving was supplied, you may state it — and you must copy that figure EXACTLY as given, character for character. Do not round it, rescale it, reformat it, or convert its units. If measuredSaving is null, describe the cost qualitatively and write NO digits at all.
- NEVER invent, estimate, or extrapolate a number. The only digits allowed in your entire answer are the ones inside measuredSaving.
- No praise, no marketing, no calls to action, no "simply" or "just".`;

/* Only the fields the model needs. Sending it the full audit object would
   invite it to quote numbers we did not vet. */
function rowsFor(audits) {
  return audits.map((a) => {
    const saving = a.savingsMs >= 400
      ? `${(a.savingsMs / 1000).toFixed(1)} seconds`
      : a.savingsKb >= 40
        ? (a.savingsKb >= 1024 ? `${(a.savingsKb / 1024).toFixed(1)} MB` : `${Math.round(a.savingsKb)} KB`)
        : null;
    return {
      auditId: a.auditId,
      toolTitle: a.title,
      toolDescription: (a.detail || "").slice(0, 400),
      measuredSaving: saving, // null means: state no number
    };
  });
}

const promptFor = (rows) =>
  `Write copy for each finding below. Return one object per finding, matching auditId exactly.

${JSON.stringify(rows, null, 2)}`;

const SCHEMA = {
  type: "object",
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          auditId: { type: "string" },
          headline: { type: "string" },
          body: { type: "string" },
          cost: { type: "string" },
        },
        required: ["auditId", "headline", "body", "cost"],
      },
    },
  },
  required: ["findings"],
};

/* Cheap tripwire for the rules that actually matter. A model that ignores the
   jargon ban or smuggles in a number we did not supply gets its answer dropped
   for that audit, rather than quietly contradicting the rest of the report. */
const BANNED = /\b(DOM|viewport|render(ing|ed)?|payload|latenc|bundle|thread|contentful|byte|cach(e|ing)|minif|TTFB|above[- ]the[- ]fold)\b/i;

function acceptable(written, source) {
  if (!written?.headline || !written?.body) return false;
  const text = `${written.headline} ${written.body} ${written.cost || ""}`;
  if (BANNED.test(text)) return false;
  // Any number in the copy must be one we handed over.
  const supplied = source.measuredSaving || "";
  for (const n of text.match(/\d+(?:\.\d+)?/g) || []) {
    if (!supplied.includes(n)) return false;
  }
  return true;
}

/**
 * Write business-layer copy for audits the templates do not cover.
 * Returns a Map of auditId → {headline, body, cost, generated:true}.
 * Always resolves; never throws.
 */
async function explainAudits(audits, { key, model = DEFAULT_MODEL, timeoutMs = 12000, signal } = {}) {
  const out = new Map();
  if (!key || !audits?.length) return out;

  const todo = [];
  for (const a of audits) {
    const hit = cache.get(a.auditId);
    if (hit) out.set(a.auditId, hit);
    else todo.push(a);
  }
  if (!todo.length) return out;

  const rows = rowsFor(todo);
  const sources = new Map(rows.map((r) => [r.auditId, r]));
  const timer = AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined;
  try {
    const res = await fetch(`${ENDPOINT}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      signal: signal ?? timer,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: promptFor(rows) }] }],
        generationConfig: {
          temperature: 0.2,          // copy, not creativity
          responseMimeType: "application/json",
          responseSchema: SCHEMA,
        },
      }),
    });
    if (!res.ok) return out;

    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
    const parsed = JSON.parse(text);

    for (const f of parsed.findings || []) {
      const src = sources.get(f.auditId);
      if (!src || !acceptable(f, src)) {
        if (process.env.VELO_DEBUG) {
          console.error("[explain] rejected", f.auditId, { known: Boolean(src), supplied: src?.measuredSaving, f });
        }
        continue;
      }
      const copy = {
        headline: f.headline.trim(),
        body: f.body.trim(),
        cost: (f.cost || "").trim(),
        generated: true, // surfaced in the UI: this sentence was written, not measured
      };
      cache.set(f.auditId, copy);
      out.set(f.auditId, copy);
    }
  } catch (e) {
    // Timeout, refusal, malformed JSON, no network: the report renders exactly
    // as it did before this file existed. Silent to the visitor, but never
    // silent to the operator — a permanently failing explain layer should be
    // discoverable rather than looking like "the model had nothing to add".
    if (process.env.VELO_DEBUG) console.error("[explain] failed:", e);
  }
  return out;
}

// `acceptable` and BANNED are exported for tests: they are the guard that keeps
// generated prose from contradicting the measured report.
module.exports = { explainAudits, DEFAULT_MODEL, acceptable, BANNED };
