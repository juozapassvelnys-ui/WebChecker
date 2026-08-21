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
  "legacy-javascript-insight": "javascript",
  "duplicated-javascript": "javascript", "duplicated-javascript-insight": "javascript",
  "bootup-time": "javascript", "mainthread-work-breakdown": "javascript",
  "long-tasks": "javascript", "forced-reflow": "javascript", "forced-reflow-insight": "javascript",
  // third party
  "third-party-summary": "third-party", "third-parties": "third-party",
  "third-party-facades": "third-party", "third-parties-insight": "third-party",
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

/* ═════════════════ implementation, for the developer layer ═════════════════
 *
 * What the business layer gets as a promise ("send phone-sized photos to
 * phones"), the developer layer gets as the diff. These are patterns, not a
 * patch: the run measures a page, it does not read the repository, so a snippet
 * that pretended to know the build system would be a guess wearing a monospace
 * font. Paths are obvious placeholders for that reason.
 *
 * `host` exists because a third of this list is not application code at all —
 * compression, cache lifetimes and image transforms are decided by whatever is
 * serving the page. Lighthouse does not report the host and neither do we, so
 * the platform is picked in the UI rather than detected and asserted.
 */
const HOSTS = [
  { id: "vercel", label: "Vercel", file: "vercel.json" },
  { id: "netlify", label: "Netlify", file: "netlify.toml" },
  { id: "cloudflare", label: "Cloudflare", file: "public/_headers" },
  { id: "nginx", label: "nginx", file: "nginx.conf" },
];

const IMPLEMENTATION = {
  "critical-css": {
    steps: [
      { title: "Inline the first screen, defer the rest", lang: "html", code:
`<head>
  <!-- what the first viewport needs, extracted from the rendered page -->
  <style>/* critical rules, ~8-14 KB */</style>

  <!-- the full sheet stops blocking the render -->
  <link rel="preload" href="/css/site.css" as="style"
        onload="this.rel='stylesheet'">
  <noscript><link rel="stylesheet" href="/css/site.css"></noscript>
</head>` },
    ],
    verify: "Inline more than the first viewport needs and the HTML becomes the blocker instead of the stylesheet — the document grows by whatever you pasted into it, uncached, on every page load. Extract against the rendered page at the width you actually care about, not against the source.",
    check: "In the waterfall the full sheet should leave the critical path: nothing between the HTML arriving and first paint. FCP and LCP should move together — if only FCP improves, the text was never what was waiting.",
  },

  fonts: {
    steps: [
      { title: "Never hide text behind a download", lang: "css", code:
`@font-face {
  font-family: "Site";
  src: url("/fonts/site.woff2") format("woff2");
  font-display: swap;   /* paint in the fallback now, swap when it lands */
  size-adjust: 97%;     /* matched to the fallback so the swap does not shift */
  ascent-override: 90%;
}` },
      { title: "Preload only the face the first screen uses", lang: "html", code:
`<link rel="preload" href="/fonts/site.woff2" as="font"
      type="font/woff2" crossorigin>` },
    ],
    verify: "font-display is declared per @font-face, so one face without it still blocks text for up to three seconds — and it is almost always the italic or the bold nobody remembers declaring. size-adjust and ascent-override are what stop the swap itself becoming a layout shift.",
    check: "Throttle to slow 4G and reload: the words should be readable in the fallback before the woff2 finishes. Watch CLS across the swap — if the line count changes when the real font lands, you have traded one metric for another.",
  },

  "head-hints": {
    steps: [
      { title: "Flatten the chain the run measured", lang: "html", code:
`<!-- open the socket while the HTML is still parsing -->
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="dns-prefetch" href="https://cdn.example.com">

<!-- the LCP resource, discovered from markup instead of from CSS -->
<link rel="preload" href="/img/hero.avif" as="image" fetchpriority="high">` },
    ],
    verify: "A hint is a promise you make to the browser at the cost of a connection. preconnect to an origin the page never uses holds a socket for nothing, and preloading a resource the parser would have found anyway only reorders the queue.",
    check: "critical-request-chains should get shorter, not merely different. Chrome logs 'preloaded but not used within a few seconds' — treat that line as a failed hint rather than a warning.",
  },

  images: {
    steps: [
      { title: "Displayed size, modern format, explicit box", lang: "html", code:
`<picture>
  <source type="image/avif" sizes="100vw"
          srcset="/img/hero-480.avif 480w, /img/hero-960.avif 960w">
  <source type="image/webp" sizes="100vw"
          srcset="/img/hero-480.webp 480w, /img/hero-960.webp 960w">
  <img src="/img/hero-960.jpg" width="960" height="540" alt=""
       fetchpriority="high" decoding="async">
</picture>

<!-- below the fold, and only below it -->
<img src="/img/later.jpg" width="800" height="600" alt="" loading="lazy">` },
    ],
    host: {
      vercel: { file: "next/image", lang: "js", code:
`// next/image transforms on request — no build step, no committed derivatives
import Image from "next/image";
<Image src="/img/hero.jpg" width={960} height={540} priority alt="" />` },
      netlify: { file: "Netlify Image CDN", lang: "html", code:
`<!-- Netlify Image CDN: query params, original stays untouched -->
<img src="/.netlify/images?url=/img/hero.jpg&w=960&fm=avif&q=70"
     width="960" height="540" alt="" fetchpriority="high">` },
      cloudflare: { file: "/cdn-cgi/image", lang: "html", code:
`<!-- Cloudflare Image Resizing, via the /cdn-cgi path -->
<img src="/cdn-cgi/image/width=960,format=auto,quality=70/img/hero.jpg"
     width="960" height="540" alt="" fetchpriority="high">` },
      nginx: { file: "build step", lang: "bash", code:
`# no transform layer: generate the derivatives in the build
npx sharp-cli -i img/hero.jpg -o img/hero-960.avif resize 960 -f avif
npx sharp-cli -i img/hero.jpg -o img/hero-960.webp resize 960 -f webp` },
    },
    verify: "Lazy-loading the LCP image is the classic own goal: it delays the one paint the score is built on. loading=lazy belongs below the fold only, and fetchpriority=high belongs on exactly one image — give it to two and you have prioritised neither.",
    check: "uses-responsive-images and modern-image-formats should fall towards zero savings. Then check the layout at 320px: explicit width and height on every img is what keeps CLS from coming back with the new files.",
  },

  "unused-css": {
    steps: [
      { title: "Purge against the rendered DOM, not the source", lang: "js", code:
`// purgecss.config.js
export default {
  content: ["dist/**/*.html", "dist/**/*.js"],
  // classes toggled at runtime never appear in the markup
  safelist: [/^is-/, /^has-/, /^js-/, "open", "active"],
};` },
    ],
    verify: "Purging is measured against a snapshot of the rendered page, so any class a script adds later — a modal, an open menu, an is-active state — is invisible to it and gets deleted. The safelist is not a nicety; it is the whole safety mechanism.",
    check: "Screenshot-diff the purged build against the original at three widths, then click through every state the safelist names. The visual diff is the test — the byte count is only the reward.",
  },

  javascript: {
    steps: [
      { title: "Nothing blocking, nothing loaded before it is needed", lang: "html", code:
`<script src="/js/app.js" defer></script>` },
      { title: "Mount the heavy widget on intent", lang: "js", code:
`const slot = document.querySelector("#chat");
const load = () => import("/js/chat.js").then((m) => m.mount(slot));

// whichever comes first: the browser is idle, or the user asks for it
requestIdleCallback(load, { timeout: 4000 });
slot.addEventListener("pointerenter", load, { once: true });` },
    ],
    verify: "Deferred work is moved, not deleted. Defer everything at once and it lands in a single burst just after first paint, which is precisely what TBT measures — the page can paint sooner and still feel worse under the thumb.",
    check: "Watch TBT and long-tasks, not only LCP. A change that buys LCP points and gives back more in TBT is a regression, and the score will say so even when the filmstrip looks better.",
  },

  "third-party": {
    steps: [
      { title: "Tags wait for your content, not the other way round", lang: "js", code:
`// after first paint, and never on the critical path
addEventListener("load", () => {
  requestIdleCallback(() => {
    const s = document.createElement("script");
    s.src = "https://cdn.example.com/analytics.js";
    s.async = true;
    document.head.append(s);
  });
});` },
    ],
    verify: "Deferring a tag changes when its events fire. Analytics that miss the first pageview reads as a traffic drop rather than a timing change, and a consent script that now runs after the thing it gates is a compliance problem rather than a performance one.",
    check: "Confirm the first pageview still records, and that anything gating other scripts still runs before them. This is a behaviour change — it belongs in the release note, not only in the diff.",
  },

  "serve-config": {
    steps: [
      { title: "Content-hash the filenames first", lang: "bash", code:
`# immutable caching is only safe once the name changes with the bytes
# esbuild: --entry-names=[name]-[hash]   vite/next: default` },
    ],
    host: {
      vercel: { lang: "json", code:
`{
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        { "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable" }
      ]
    }
  ]
}` },
      netlify: { lang: "toml", code:
`[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"` },
      cloudflare: { lang: "text", code:
`/assets/*
  Cache-Control: public, max-age=31536000, immutable` },
      nginx: { lang: "nginx", code:
`location /assets/ {
  add_header Cache-Control "public, max-age=31536000, immutable";
}

brotli on;
brotli_types text/css application/javascript image/svg+xml;` },
    },
    verify: "immutable is a year-long promise about a URL, and it is safe only once the filename changes with the bytes. Ship it on /style.css and returning visitors keep the stale file until their cache evicts it, with no way for you to call it back.",
    check: "curl -I one hashed asset and one HTML document: the asset should carry max-age=31536000, immutable, the document should not, and both should come back with content-encoding: br.",
  },

  minify: {
    steps: [
      { title: "Minify the output, keep the sources readable", lang: "bash", code:
`npx esbuild js/app.js --bundle --minify --target=es2020 \\
  --outfile=dist/js/app.js` },
    ],
    verify: "Minifying an already-minified vendor bundle buys nothing measurable, and name mangling breaks anything that reads a function or class name at runtime — some DI containers, some analytics, some error reporters key off exactly that.",
    check: "unminified-css and unminified-javascript should drop out of the audit list entirely. Smoke-test whatever depends on Function.prototype.name before shipping it.",
  },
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
  MODULES, AUDIT_MODULE, NOT_OURS, COPY, IMPLEMENTATION, HOSTS, plainDiagnosis, fallbackCopy,
  secs, kbs, plainSecs, cap,
};
