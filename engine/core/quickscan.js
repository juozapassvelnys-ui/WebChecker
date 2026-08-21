/* ============================================================================
 * engine/core/quickscan.js — a real, fast audit for the moment between the
 * brief and the full PSI report.
 *
 * PSI takes 20–40s per run (see engine/core/psi.js), so there is nothing
 * honest to show in the first ten seconds from Lighthouse itself. This runs
 * a handful of plain HTTP requests against the actual URL instead — no
 * Lighthouse, no throttling simulation, no score that could be mistaken for
 * the real one — and reports what they really found while the full
 * measurement keeps running behind it.
 *
 * Every number here comes from a real response: a status code, a header, a
 * byte count. Nothing is estimated or invented. A check that cannot complete
 * in time is reported as skipped, never guessed at.
 *
 * No fs, no process: usable from a serverless route exactly like extract.js.
 * ========================================================================== */

const UA = "Mozilla/5.0 (compatible; WebCheckerQuickScan/1.0; +https://webchecker.dev)";
const BUDGET_MS = 9000; // the whole scan, so it lands inside the promised 2-10s window

function timed(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout: ${label}`)), ms)),
  ]);
}

function fmtBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB`
    : n >= 1024 ? `${Math.round(n / 1024)} KB`
    : `${Math.round(n)} B`;
}

function describeFetchError(e) {
  const msg = String(e?.message || e);
  if (/^timeout/i.test(msg)) return "The page did not respond in time.";
  if (/ENOTFOUND|EAI_AGAIN/i.test(msg)) return "That domain does not resolve.";
  if (/ECONNREFUSED/i.test(msg)) return "The connection was refused.";
  if (/certificate|SSL|TLS/i.test(msg)) return "The site's TLS certificate could not be verified.";
  return msg.slice(0, 200);
}

async function fetchText(url, { signal, timeoutMs }) {
  const startedAt = Date.now();
  const res = await timed(
    fetch(url, { headers: { "user-agent": UA, accept: "text/html,*/*" }, signal, redirect: "follow" }),
    timeoutMs, "fetch"
  );
  const ttfb = Date.now() - startedAt;
  const text = await res.text();
  return { res, text, ttfb, decodedBytes: Buffer.byteLength(text) };
}

// Content-Length on a compressed response describes the bytes actually sent,
// which is what "transferred" means here. Falls back to the decoded size
// when the header is missing (some hosts stream without one).
function transferBytes(page) {
  const len = page.res.headers.get("content-length");
  return len ? +len : page.decodedBytes;
}

/* ─────────────────── individual checks ───────────────────
   Each returns { id, label, status: pass|warn|fail|skip, detail }. `detail`
   always quotes the real number or header it found — no filler sentences. */

function checkCompression(page) {
  const enc = page.res.headers.get("content-encoding");
  return enc && /\b(br|gzip)\b/.test(enc)
    ? { id: "compression", label: "Text compression", status: "pass",
        detail: `Served with ${enc} encoding.` }
    : { id: "compression", label: "Text compression", status: "warn",
        detail: enc ? `Encoding is "${enc}", not brotli or gzip.` : "No content-encoding header — the HTML is sent uncompressed." };
}

function checkViewport(html) {
  const has = /<meta[^>]+name=["']viewport["']/i.test(html);
  return has
    ? { id: "viewport", label: "Mobile viewport", status: "pass", detail: "A viewport meta tag is present." }
    : { id: "viewport", label: "Mobile viewport", status: "fail",
        detail: "No viewport meta tag — mobile browsers will render at desktop width and zoom out." };
}

function headOf(html) {
  const m = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  return m ? m[1] : html.slice(0, 6000);
}

function checkRenderPath(html) {
  const head = headOf(html);
  const stylesheets = head.match(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi) || [];
  const blockingCss = stylesheets.filter((l) => !/media=["']print["']/i.test(l) && !/rel=["']preload["']/i.test(l));
  const scripts = head.match(/<script[^>]+src=["'][^"']+["'][^>]*>/gi) || [];
  const blockingJs = scripts.filter((s) => !/\b(defer|async)\b/i.test(s) && !/type=["']module["']/i.test(s));
  const total = blockingCss.length + blockingJs.length;
  return total === 0
    ? { id: "render-path", label: "Render-blocking resources", status: "pass",
        detail: "No blocking stylesheets or scripts in <head>." }
    : { id: "render-path", label: "Render-blocking resources", status: total > 2 ? "fail" : "warn",
        detail: `${blockingCss.length} blocking stylesheet${blockingCss.length === 1 ? "" : "s"} and ` +
          `${blockingJs.length} blocking script${blockingJs.length === 1 ? "" : "s"} found in <head>.` };
}

function extractExternalHosts(html, ownHost) {
  const hosts = new Set();
  const re = /\b(?:src|href)=["']((?:https?:)?\/\/[^"'/]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const h = new URL(m[1], "https://_").host;
      if (h && h !== ownHost) hosts.add(h);
    } catch { /* not a real host, skip */ }
  }
  return hosts;
}

function checkHeadHints(html, ownHost) {
  const external = extractExternalHosts(html, ownHost);
  if (!external.size) {
    return { id: "head-hints", label: "Third-party connections", status: "pass", detail: "No third-party origins referenced." };
  }
  const hinted = new Set();
  const re = /<link[^>]+rel=["'](?:preconnect|dns-prefetch)["'][^>]+href=["']((?:https?:)?\/\/[^"'/]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    try { hinted.add(new URL(m[1], "https://_").host); } catch { /* skip */ }
  }
  const missing = [...external].filter((h) => !hinted.has(h));
  return missing.length === 0
    ? { id: "head-hints", label: "Third-party connections", status: "pass",
        detail: `${external.size} external origin${external.size === 1 ? "" : "s"}, all preconnected or dns-prefetched.` }
    : { id: "head-hints", label: "Third-party connections", status: "warn",
        detail: `${missing.length} of ${external.size} external origin${external.size === 1 ? "" : "s"} ` +
          `${missing.length === 1 ? "has" : "have"} no preconnect/dns-prefetch hint (e.g. ${missing[0]}).` };
}

async function checkImages(html, baseUrl, { signal, timeoutMs }) {
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  if (!imgs.length) return { id: "images", label: "Images", status: "pass", detail: "No <img> elements found." };

  const missingDims = imgs.filter((t) => !/\bwidth=["']/.test(t) || !/\bheight=["']/.test(t)).length;
  const missingLazy = imgs.slice(2).filter((t) => !/loading=["']lazy["']/.test(t)).length;

  let sizeNote = "";
  // data: URIs (blur placeholders, inline SVGs) aren't a real network fetch —
  // skip to the first src that actually points at a resource.
  const firstSrc = imgs
    .map((t) => t.match(/\bsrc=["']([^"']+)["']/)?.[1])
    .find((s) => s && !/^data:/i.test(s));
  if (firstSrc) {
    try {
      const abs = new URL(firstSrc, baseUrl).href;
      const res = await timed(
        fetch(abs, { headers: { "user-agent": UA, range: "bytes=0-0" }, signal }),
        timeoutMs, "image"
      );
      // A rejected range request (some image proxies 400/403 rather than
      // honouring it) still carries headers — trusting them unconditionally
      // would report whatever error body came back as if it were the image.
      if (res.status === 200 || res.status === 206) {
        const rangeTotal = res.headers.get("content-range")?.split("/")[1];
        const len = rangeTotal ? +rangeTotal : +(res.headers.get("content-length") || 0);
        const type = res.headers.get("content-type") || "";
        const modern = /avif|webp/.test(type);
        if (len && /^image\//.test(type)) {
          sizeNote = ` First image is ${fmtBytes(len)}${modern ? ", already a modern format." : `, served as ${type.replace("image/", "")}.`}`;
        }
      }
    } catch { /* best-effort: omit the byte count rather than block the check */ }
  }

  const status = missingDims > 2 ? "fail" : missingDims > 0 ? "warn" : "pass";
  return { id: "images", label: "Images", status,
    detail: `${imgs.length} image${imgs.length === 1 ? "" : "s"} found, ${missingDims} missing width/height` +
      `${missingLazy ? `, ${missingLazy} below-the-fold without loading="lazy"` : ""}.${sizeNote}` };
}

async function checkFonts(html, baseUrl, { signal, timeoutMs }) {
  const preloadFont = /<link[^>]+rel=["']preload["'][^>]+as=["']font["']/i.test(html);
  const inline = html.match(/@font-face\s*{[^}]*}/gi) || [];

  if (inline.length) {
    const swapped = inline.filter((b) => /font-display\s*:\s*swap/i.test(b)).length;
    return { id: "fonts", label: "Font loading", status: swapped === inline.length ? "pass" : "fail",
      detail: `${swapped}/${inline.length} inline @font-face rule${inline.length === 1 ? "" : "s"} use font-display: swap.` +
        (preloadFont ? " Key font is preloaded." : "") };
  }

  const cssHref = html.match(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/i)?.[1];
  if (!cssHref) return { id: "fonts", label: "Font loading", status: "skip", detail: "No stylesheet found to check for @font-face rules." };

  try {
    const abs = new URL(cssHref, baseUrl).href;
    const res = await timed(fetch(abs, { headers: { "user-agent": UA }, signal }), timeoutMs, "css");
    const css = await res.text();
    const rules = css.match(/@font-face\s*{[^}]*}/gi) || [];
    if (!rules.length) return { id: "fonts", label: "Font loading", status: "pass", detail: "No @font-face rules found — no custom web fonts to block text." };
    const swapped = rules.filter((b) => /font-display\s*:\s*swap/i.test(b)).length;
    return { id: "fonts", label: "Font loading", status: swapped === rules.length ? "pass" : "fail",
      detail: `${swapped}/${rules.length} @font-face rule${rules.length === 1 ? "" : "s"} in ${cssHref.split("/").pop()} use font-display: swap.` +
        (preloadFont ? " Key font is preloaded." : "") };
  } catch {
    return { id: "fonts", label: "Font loading", status: "skip", detail: "Could not fetch the stylesheet in time to check it." };
  }
}

/* ─────────────────── orchestration ───────────────────
   The page fetch gates everything else; the six checks that follow read the
   already-downloaded HTML or make at most one extra request each, so they
   run concurrently against whatever time is left in the budget. `onCheck`
   fires the instant each one settles, so a caller streaming this to a UI
   gets them landing one at a time rather than all together at the end. */
async function runQuickScan(url, { onCheck, signal } = {}) {
  const startedAt = Date.now();
  const checks = [];
  const record = (check) => { checks.push(check); onCheck?.(check); return check; };

  let page;
  try {
    page = await fetchText(url, { signal, timeoutMs: 6000 });
  } catch (e) {
    record({ id: "connect", label: "Fetching the page", status: "fail", detail: describeFetchError(e) });
    return { checks, elapsedMs: Date.now() - startedAt, ok: false, summary: null };
  }
  record({ id: "connect", label: "Fetching the page", status: "pass",
    detail: `HTTP ${page.res.status} · first byte in ${page.ttfb} ms · ${fmtBytes(transferBytes(page))} of HTML` });

  const html = page.text;
  let host = "";
  try { host = new URL(url).host; } catch { /* url already validated by the caller */ }
  const remaining = Math.max(1500, BUDGET_MS - (Date.now() - startedAt));

  const named = [
    ["compression", () => Promise.resolve(checkCompression(page))],
    ["viewport", () => Promise.resolve(checkViewport(html))],
    ["render-path", () => Promise.resolve(checkRenderPath(html))],
    ["head-hints", () => Promise.resolve(checkHeadHints(html, host))],
    ["images", () => checkImages(html, url, { signal, timeoutMs: Math.min(4000, remaining) })],
    ["fonts", () => checkFonts(html, url, { signal, timeoutMs: Math.min(4000, remaining) })],
  ];

  await Promise.allSettled(named.map(([id, run]) =>
    run().then(record, () => record({ id, label: id, status: "skip", detail: "Timed out before this check could complete." }))
  ));

  const passed = checks.filter((c) => c.status === "pass").length;
  const warned = checks.filter((c) => c.status === "warn").length;
  const failed = checks.filter((c) => c.status === "fail").length;
  const verdict = failed > 0 ? "poor" : warned > 1 ? "average" : "good";

  return {
    checks, elapsedMs: Date.now() - startedAt, ok: true,
    summary: { passed, warned, failed, total: checks.length, verdict },
  };
}

module.exports = { runQuickScan, fmtBytes };
