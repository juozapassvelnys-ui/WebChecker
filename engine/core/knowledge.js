/* ============================================================================
 * engine/core/knowledge.js — the agent's domain knowledge, separated from the
 * maths in scoring.js and the algorithm in plan.js.
 *
 *   MODULES      what an optimiser module does, its confidence factor and risk
 *   AUDIT_MODULE which Lighthouse audit ids map to which module (LH10–13)
 *   NOT_OURS     audits we deliberately do not act on, with the reason shown
 *   COPY         plain-language templates, filled from the measured savings
 *
 * Nothing here is keyed to a particular website.
 * ========================================================================== */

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

/* The owner's reading of "which metric is the binding constraint".
 *
 * The first version of this named the metric in plain words: "most of what is
 * slowing your page down comes back to one thing: how long someone waits before
 * your main content appears". Read back, that is a tautology — it says slowness
 * is waiting, and the owner already knew the page was slow before they typed
 * the URL in. A diagnosis has to hand over something they did not have.
 *
 * So the first sentence is the measured number and what the wait is FOR (the
 * report splits on it and sets it as the headline), the second is why it is
 * happening, and only the last one ranks it. `value` arrives in display units:
 * seconds for LCP/FCP/SI, milliseconds for TBT, unitless for CLS.
 */
function plainDiagnosis({ id, value, lcpKind, dominant }) {
  const lcpThing = lcpKind === "text" ? "your words appear"
    : lcpKind === "image" ? "your main picture appears"
    : "your main content appears";

  const observed = {
    lcp: `A visitor on a phone waits ${value.toFixed(1)} seconds before ${lcpThing}.`,
    fcp: `A visitor on a phone looks at an empty screen for ${value.toFixed(1)} seconds before anything at all appears.`,
    tbt: `Your page shows up, and then ignores taps for ${plainSecs(value)} while it finishes running code.`,
    cls: `Your page rearranges itself under the reader's finger while it loads, so a tap can land on the wrong thing.`,
    si: `Your page takes ${value.toFixed(1)} seconds to finish filling in, so it looks half-built for most of that time.`,
  }[id];

  // Only claimed where the measurement supports it: a text LCP behind a render
  // block genuinely was ready before it was shown.
  const cause = id === "lcp" && lcpKind === "text"
    ? " Your text was ready the whole time — it was held back by design and lettering files that loaded first."
    : id === "lcp" && lcpKind === "image"
    ? " What they are waiting for is one picture, and it is a far bigger file than it needs to be."
    : "";

  const rank = dominant
    ? " That one thing costs you more points than everything else we found put together."
    : " It is the single biggest thing costing you points.";

  return observed + cause + rank;
}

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

module.exports = {
  MODULES, AUDIT_MODULE, NOT_OURS, COPY, plainDiagnosis, fallbackCopy,
  secs, kbs, plainSecs, cap,
};
