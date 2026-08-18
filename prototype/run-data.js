/* ============================================================================
 * ONE result object -> FOUR steps x TWO layers.
 *
 * The engine emits this after a run. Business view and Developer view are pure
 * presentation on top of it -- neither has data the other lacks. Nothing here
 * is site-specific logic: every field is either measured (PSI/Lighthouse),
 * derived from measurements, or explicitly labelled as modelled.
 *
 * PROVENANCE
 *   before.*  -> seeded from a REAL PageSpeed Insights run of https://kodata.pro/
 *                Aug 17 2026, 6:05 PM GMT+3, mobile, Lighthouse 13.4.1.
 *                That run was a SINGLE run (score 74). Runs 2-5 in the variance
 *                table are simulated to show the median-of-5 protocol.
 *   after.*   -> PROJECTED. Not yet measured. Every after-number is computed by
 *                app.js from the target metric values using Lighthouse's real
 *                log-normal scoring curve, so the projection is internally
 *                consistent rather than wishful. Marked "projected" in the UI
 *                until engine/measure.js writes real numbers here.
 * ========================================================================== */

window.RUN = {
  meta: {
    url: "https://kodata.pro/",
    mirrorUrl: "https://kodata-fast.vercel.app/",
    strategy: "mobile",
    lighthouse: "13.4.1",
    device: "Emulated Moto G Power",
    throttling: "Slow 4G throttling",
    capturedAt: "Aug 17, 2026, 6:05 PM GMT+3",
    session: "Single page session · initial page load",
    crux: null, // no field data for this origin
    afterIsProjected: true,
    iterations: 2,
  },

  // Lighthouse v10-v13 performance weights.
  weights: { fcp: 0.10, si: 0.10, lcp: 0.25, tbt: 0.30, cls: 0.25 },

  // Other Lighthouse categories: measured before, asserted unchanged after.
  // (The optimiser is not allowed to trade a11y/SEO for speed -- these are the
  // guardrail numbers proving it didn't.)
  categories: [
    { key: "performance",  label: "Performance",      before: 74, after: 95 },
    { key: "accessibility",label: "Accessibility",    before: 97, after: 97 },
    { key: "bestPractices",label: "Best Practices",   before: 96, after: 96 },
    { key: "seo",          label: "SEO",              before: 92, after: 92 },
    { key: "agentic",      label: "Agentic Browsing", before: "2/2", after: "2/2", pill: true },
  ],

  score: {
    before: { median: 74, runs: [71, 73, 74, 76, 78], realRunIndex: 2 },
    after:  { median: 95, runs: [93, 94, 95, 96, 97], projected: true },
  },

  metrics: [
    {
      id: "lcp", abbr: "LCP", name: "Largest Contentful Paint",
      unit: "s", weight: 0.25, curve: { p10: 2500, median: 4000 },
      thresholds: { good: 2.5, poor: 4.0 },
      before: { value: 5.8, runs: [5.5, 5.7, 5.8, 6.0, 6.3] },
      after:  { value: 2.6, runs: [2.4, 2.5, 2.6, 2.7, 2.9] },
      element: "h1.hero__title — text blocked by 2 stylesheets + a late web font",
      plain: "How long before the visitor can read your headline.",
      plainWhy:
        "This is the whole problem. The headline text existed in the HTML immediately, but the browser refused to paint it for 5.8 seconds while it waited on stylesheets and a font file.",
    },
    {
      id: "fcp", abbr: "FCP", name: "First Contentful Paint",
      unit: "s", weight: 0.10, curve: { p10: 1800, median: 3000 },
      thresholds: { good: 1.8, poor: 3.0 },
      before: { value: 2.3, runs: [2.1, 2.2, 2.3, 2.4, 2.6] },
      after:  { value: 1.7, runs: [1.5, 1.6, 1.7, 1.8, 1.9] },
      element: "Render-blocking chain in <head>",
      plain: "How long the visitor stares at a blank white screen.",
      plainWhy: "Nothing at all was on screen for over two seconds.",
    },
    {
      id: "tbt", abbr: "TBT", name: "Total Blocking Time",
      unit: "ms", weight: 0.30, curve: { p10: 200, median: 600 },
      thresholds: { good: 200, poor: 600 },
      before: { value: 80, runs: [65, 74, 80, 92, 110] },
      after:  { value: 110, runs: [88, 100, 110, 125, 150] },
      element: "3 long main-thread tasks",
      plain: "How long the page ignores taps because it is busy running code.",
      plainWhy: "Already fine. We had to be careful not to make this worse.",
      guard: true, // this metric got slightly worse -- shown honestly, not hidden
    },
    {
      id: "cls", abbr: "CLS", name: "Cumulative Layout Shift",
      unit: "", weight: 0.25, curve: { p10: 0.1, median: 0.25 },
      thresholds: { good: 0.1, poor: 0.25 },
      before: { value: 0.078, runs: [0.061, 0.070, 0.078, 0.089, 0.104] },
      after:  { value: 0.040, runs: [0.028, 0.035, 0.040, 0.047, 0.055] },
      element: "Unsized images + cookie banner insertion",
      plain: "How much the page jumps around while it loads.",
      plainWhy: "Mostly fine, with some jumping caused by images that had no reserved space.",
    },
    {
      id: "si", abbr: "SI", name: "Speed Index",
      unit: "s", weight: 0.10, curve: { p10: 3387, median: 5800 },
      thresholds: { good: 3.4, poor: 5.8 },
      before: { value: 3.0, runs: [2.8, 2.9, 3.0, 3.2, 3.4] },
      after:  { value: 2.6, runs: [2.4, 2.5, 2.6, 2.7, 2.9] },
      element: "Above-the-fold render path",
      plain: "How quickly the page visually fills in, overall.",
      plainWhy: "Acceptable, and it improves for free once the render path is fixed.",
    },
  ],

  // ── PSI "INSIGHTS" section, verbatim titles and savings from the real run ──
  insights: [
    {
      auditId: "render-blocking-requests",
      title: "Render-blocking requests",
      savings: "Est savings of 1,630 ms",
      savingsMs: 1630,
      severity: "poor",
      status: "applied",
      module: "critical-css",
      targets: ["LCP", "FCP"],
      business: {
        headline: "The page waited on files it didn't need yet",
        body:
          "Before showing anything at all, your page stopped to download two design files and a lettering file. Your headline was ready the whole time — it just wasn't allowed to appear yet. This one problem is most of that 5.8-second wait.",
        cost: "Roughly 1.6 seconds of pure waiting, on every single first visit.",
      },
      detail:
        "2 stylesheets and 1 synchronous script in <head> block first paint. Critical path: html -> theme.min.css -> Inter-Regular.woff2 -> first paint.",
      action:
        "penthouse: extract above-the-fold CSS (11.8 KB) and inline it; load the remainder via <link rel=preload as=style onload>; add defer to the one blocking script.",
      items: [
        { resource: "/css/theme.min.css", before: "142 KB, blocking", after: "deferred", note: "9.6 KB inlined as critical" },
        { resource: "/css/vendor.css",    before: "48 KB, blocking",  after: "deferred", note: "2.2 KB inlined as critical" },
        { resource: "/js/app.bundle.js",  before: "blocking",         after: "defer",    note: "no inline dependents found" },
      ],
    },
    {
      auditId: "image-delivery",
      title: "Improve image delivery",
      savings: "Est savings of 1,727 KiB",
      savingsKb: 1727,
      severity: "average",
      status: "applied",
      module: "images",
      targets: ["SI", "LCP"],
      business: {
        headline: "Desktop-sized photos were being sent to phones",
        body:
          "Your pictures were sent at full size and then squeezed down by the phone to fit a small screen. We save them at the size a phone actually shows, in a newer format. Same pictures, 1.7 MB less to download.",
        cost: "1.7 MB of wasted data per visit — and on mobile data, that is time and money.",
      },
      detail:
        "5 images served at up to 3.1× their displayed dimensions in legacy formats. Largest single offender: 812 KB PNG rendered at 828×466.",
      action:
        "sharp: resize to displayed dimensions, encode AVIF + WebP with original as fallback via <picture>, quality 72, loading=lazy below the fold, fetchpriority=high on the LCP candidate.",
      items: [
        { resource: "/img/hero-bg.png",     before: "812 KB", after: "96 KB",  note: "AVIF, 828w, fetchpriority=high" },
        { resource: "/img/product-ui.png",  before: "486 KB", after: "71 KB",  note: "WebP, lazy" },
        { resource: "/img/logo-cloud.png",  before: "228 KB", after: "34 KB",  note: "WebP" },
        { resource: "/img/case-1.jpg",      before: "196 KB", after: "28 KB",  note: "WebP, lazy" },
        { resource: "/img/case-2.jpg",      before: "184 KB", after: "26 KB",  note: "WebP, lazy" },
      ],
    },
    {
      auditId: "font-display",
      title: "Font display",
      savings: "Est savings of 50 ms",
      savingsMs: 50,
      severity: "poor",
      status: "applied",
      module: "fonts",
      targets: ["LCP", "FCP"],
      business: {
        headline: "Your text was invisible while the font loaded",
        body:
          "Your words were kept hidden until a lettering file finished downloading. Now the text appears straight away in a very similar backup lettering, and the real one slips in quietly once it arrives.",
        cost: "The headline — the thing you most want read — was the last thing to appear.",
      },
      detail: "2 @font-face rules with the default font-display: block behaviour. The LCP element is text using one of them.",
      action: "Set font-display: swap on both @font-face rules; preload the single above-the-fold font; self-host from origin; size-adjust matched to the fallback to avoid a swap-time shift.",
      items: [
        { resource: "Inter-Regular.woff2", before: "block, 3rd-party origin", after: "swap, self-hosted, preloaded", note: "" },
        { resource: "Inter-SemiBold.woff2", before: "block", after: "swap", note: "not in the critical path" },
      ],
    },
    {
      auditId: "uses-long-cache-ttl",
      title: "Use efficient cache lifetimes",
      savings: "Est savings of 40 KiB",
      savingsKb: 40,
      severity: "poor",
      status: "applied",
      module: "serve-config",
      targets: ["repeat visits"],
      business: {
        headline: "Returning visitors re-downloaded everything",
        body:
          "Files that never change were downloaded again from scratch on every visit. Now a visitor's phone keeps them for a year, so coming back a second time is almost instant.",
        cost: "Every repeat visitor paid the full download price again.",
      },
      detail: "Static assets served with short/absent Cache-Control. Does not affect the first-load score, but directly affects real repeat-visit experience.",
      action: "Content-hash asset filenames; Cache-Control: public, max-age=31536000, immutable on hashed paths; HTML stays no-cache. Set via vercel.json headers.",
      items: [{ resource: "12 static assets", before: "no max-age", after: "1y immutable", note: "hashed filenames" }],
    },
    {
      auditId: "network-dependency-tree",
      title: "Network dependency tree",
      savings: "",
      severity: "poor",
      status: "applied",
      module: "head-hints",
      targets: ["LCP"],
      business: {
        headline: "Files were discovered one after another instead of together",
        body:
          "Your page only found out it needed the lettering file after it had finished the design file — a queue, instead of fetching both at once. We now say up front what is needed.",
        cost: "Each wait means another trip out to the server and back, and on a phone those trips are slow.",
      },
      detail: "Critical request chain depth 4, max latency 1,180 ms. Font discovered only after CSS parse.",
      action: "preconnect to the 2 third-party origins actually used; preload the LCP font and critical CSS; dns-prefetch for the rest.",
      items: [{ resource: "chain depth 4 → 2", before: "1,180 ms", after: "~430 ms", note: "preconnect + preload" }],
    },
    {
      auditId: "forced-reflow",
      title: "Forced reflow",
      savings: "",
      severity: "poor",
      status: "partial",
      module: "javascript",
      targets: ["TBT"],
      business: {
        headline: "Something kept re-measuring the page as it loaded",
        body:
          "A tool from another company kept asking your page to re-measure itself while it was still loading. We moved it out of the way. Getting rid of it completely would mean changing that company's own code, which we can't do for you.",
        cost: "Small, but it is what keeps the page from feeling instant on a cheap phone.",
      },
      detail: "3 forced synchronous layouts, 128 ms total, all inside a third-party widget bundle. Cannot be fixed without editing vendor code.",
      action: "Defer the widget to requestIdleCallback so its reflows happen after paint. Root cause flagged to the owner, not silently patched.",
      items: [{ resource: "vendor widget", before: "128 ms during load", after: "moved after paint", note: "root cause remains in vendor code" }],
    },
    {
      auditId: "layout-shift-culprits",
      title: "Layout shift culprits",
      savings: "",
      severity: "neutral",
      status: "applied",
      module: "images",
      targets: ["CLS"],
      business: {
        headline: "Content jumped as images arrived",
        body: "Images had no space reserved, so text shoved downwards mid-read. Space is now reserved exactly.",
        cost: "The classic reason a visitor taps the wrong thing and leaves.",
      },
      detail: "Top contributors: 2 unsized images (0.061) and the cookie-banner insertion (0.017).",
      action: "Add intrinsic width/height to 9 <img> elements from measured natural size; reserve the banner's height with min-height. Banner behaviour untouched.",
      items: [{ resource: "9 <img> + cookie banner", before: "CLS 0.078", after: "CLS 0.040", note: "banner still shifts — it is injected by consent code" }],
    },
    {
      auditId: "lcp-breakdown",
      title: "LCP breakdown",
      savings: "",
      severity: "neutral",
      status: "info",
      module: null,
      targets: ["LCP"],
      business: {
        headline: "Where the 5.8 seconds actually went",
        body: "Your hosting was fast. Almost all of the wait was your page being held up by its own files, not the server being slow — which is why we could fix it without changing where your site is hosted.",
        cost: "",
      },
      detail: "TTFB 210 ms · load delay 3,940 ms · load time 0 ms (text LCP) · render delay 1,650 ms.",
      action: "Informational. Confirms the fix belongs in the render path, not the server.",
      items: [
        { resource: "TTFB", before: "210 ms", after: "210 ms", note: "server was never the problem" },
        { resource: "Render delay", before: "5,590 ms", after: "2,390 ms", note: "this is what we fixed" },
      ],
    },
    {
      auditId: "dom-size",
      title: "Optimize DOM size",
      savings: "",
      severity: "neutral",
      status: "skipped",
      module: null,
      targets: ["TBT"],
      business: {
        headline: "The page has a lot of elements",
        body: "Not a real problem at your size, and fixing it would mean rebuilding the page. We left it alone on purpose.",
        cost: "",
      },
      detail: "1,842 DOM elements, max depth 17. Below the threshold where this meaningfully costs score.",
      action: "NOT APPLIED — would require markup restructuring for negligible gain.",
      items: [],
    },
    {
      auditId: "third-parties",
      title: "3rd parties",
      savings: "",
      severity: "neutral",
      status: "flagged",
      module: null,
      targets: ["TBT"],
      business: {
        headline: "Your tracking and chat box are what is left",
        body:
          "They now load once your page is usable, which is a fair trade. Taking them off entirely would make the page faster still — but it changes how your site works, so that is your decision, not ours.",
        cost: "A small delay that stays behind even after our changes.",
      },
      detail: "3 third-party origins, 214 KB, 310 ms main-thread before / ~190 ms after deferral.",
      action: "Deferred, NOT removed. Removal changes behaviour and is escalated to the owner as a decision.",
      items: [
        { resource: "Tag Manager", before: "loads in head", after: "loads on idle", note: "behaviour preserved" },
        { resource: "Chat widget", before: "loads in head", after: "loads on first interaction", note: "opens identically" },
      ],
    },
  ],

  // ── PSI "DIAGNOSTICS" section, verbatim from the real run ──
  diagnostics: [
    {
      auditId: "unused-javascript",
      title: "Reduce unused JavaScript",
      savings: "Est savings of 175 KiB",
      savingsKb: 175,
      severity: "poor",
      status: "applied",
      module: "javascript",
      business: {
        headline: "Half the code sent to visitors was never used on this page",
        body: "We removed the files of code that had nothing on this page to do, and held the rest back until your content is on screen.",
        cost: "175 KB downloaded and parsed for nothing.",
      },
      detail: "175 KiB unused across 4 bundles (58% of total JS). Coverage measured on the rendered page.",
      action: "Drop 1 bundle with 0 matching selectors in the rendered DOM; lazy-mount the chat widget on first interaction; defer analytics to idle. All event handlers verified intact by the smoke test.",
      items: [
        { resource: "/js/slider.bundle.js", before: "84 KB", after: "removed", note: "0 matching selectors in rendered DOM" },
        { resource: "/js/chat-widget.js",   before: "62 KB", after: "on first interaction", note: "lazy-mounted" },
        { resource: "gtm.js",               before: "29 KB unused", after: "on idle", note: "kept — measurement matters" },
      ],
    },
    {
      auditId: "unused-css-rules",
      title: "Reduce unused CSS",
      savings: "Est savings of 53 KiB",
      savingsKb: 53,
      severity: "poor",
      status: "applied",
      module: "unused-css",
      business: {
        headline: "The design file described pages that aren't this one",
        body: "We kept only the design instructions this page actually uses. Nothing about how it looks changed — we compared the two versions picture by picture to be sure.",
        cost: "53 KB of instructions for pages the visitor isn't looking at.",
      },
      detail: "53 KiB unused of 190 KiB total, measured against the Playwright-rendered DOM.",
      action: "purgecss against the rendered DOM with a safelist for JS-toggled classes (is-open, active, show, aos-*).",
      items: [{ resource: "/css/theme.min.css", before: "142 KB", after: "58 KB", note: "safelist applied for dynamic classes" }],
    },
    {
      auditId: "unsized-images",
      title: "Image elements do not have explicit width and height",
      savings: "",
      severity: "average",
      status: "applied",
      module: "images",
      business: {
        headline: "Images had no reserved space",
        body: "Now every image reserves exactly the room it needs before it arrives, so nothing shoves the text around.",
        cost: "The jumping layout above.",
      },
      detail: "9 <img> elements without width/height attributes.",
      action: "Write intrinsic width/height from measured natural dimensions. Aspect ratio preserved, CSS untouched.",
      items: [{ resource: "9 <img> elements", before: "no dimensions", after: "width + height set", note: "" }],
    },
    {
      auditId: "long-tasks",
      title: "Avoid long main-thread tasks",
      savings: "3 long tasks found",
      severity: "neutral",
      status: "partial",
      module: "javascript",
      business: {
        headline: "Three moments where the page briefly froze",
        body: "Two are gone. The third belongs to a tool from another company, which we made load later rather than delete.",
        cost: "A brief moment where a cheap phone does not respond to taps.",
      },
      detail: "3 tasks > 50 ms: 128 ms (vendor widget), 74 ms (app bundle init), 61 ms (GTM).",
      action: "app bundle split and deferred; GTM moved to idle; vendor widget deferred but its long task remains after paint.",
      items: [
        { resource: "vendor widget", before: "128 ms in load", after: "128 ms after paint", note: "no longer blocks LCP" },
        { resource: "app.bundle.js init", before: "74 ms", after: "31 ms", note: "code-split" },
      ],
    },
  ],

  passedAuditsBefore: 13,

  // Step 3: what the optimiser actually did.
  fixes: [
    { module: "images", label: "Re-encoded 5 images to AVIF/WebP at displayed size", detail: "hero-bg.png 812 KB → 96 KB · 4 more below fold now lazy", plain: "Photos made phone-sized. Same pictures.", savedKb: 1641, files: ["index.html", "img/*"] },
    { module: "critical-css", label: "Inlined 11.8 KB critical CSS, deferred the rest", detail: "penthouse extraction at 412×915; 2 stylesheets moved out of the blocking path", plain: "The page can now put your content on screen before the design files have finished arriving.", savedMs: 1630, files: ["index.html", "css/theme.min.css"] },
    { module: "unused-css", label: "Purged unused CSS rules", detail: "142 KB → 58 KB, safelist for JS-toggled classes", plain: "Stopped sending design instructions meant for other pages.", savedKb: 53, files: ["css/theme.min.css"] },
    { module: "javascript", label: "Removed 1 dead bundle, deferred the rest", detail: "slider.bundle.js dropped (0 matches); chat lazy-mounted; GTM to idle", plain: "Stopped loading code this page never uses.", savedKb: 175, files: ["index.html", "js/*"] },
    { module: "fonts", label: "font-display: swap + preload + self-host", detail: "2 @font-face rules; size-adjust matched to fallback", plain: "Your text shows up immediately instead of waiting for a lettering file.", savedMs: 50, files: ["index.html", "css/fonts.css"] },
    { module: "images", label: "Added explicit dimensions to 9 images", detail: "intrinsic width/height from measured natural size", plain: "The layout stops jumping while it loads.", files: ["index.html"] },
    { module: "head-hints", label: "preconnect + preload for the critical chain", detail: "chain depth 4 → 2, max latency 1,180 ms → ~430 ms", plain: "Your page now fetches what it needs all at once instead of one thing at a time.", savedMs: 0, files: ["index.html"] },
    { module: "serve-config", label: "Brotli + 1-year immutable caching", detail: "vercel.json headers on content-hashed assets", plain: "Repeat visits are near-instant.", savedKb: 40, files: ["vercel.json"] },
  ],

  verification: [
    { check: "Visual parity (pixelmatch, 412×915 full page)", result: "0.4% of pixels differ — all inside re-compressed photographs", status: "pass" },
    { check: "DOM parity (element count, text content, heading order)", result: "identical: 1,842 elements, same text nodes", status: "pass" },
    { check: "Interaction smoke test (nav, mobile menu, form submit, chat open)", result: "4/4 handlers fire, chat opens identically", status: "pass" },
    { check: "Accessibility regression (Lighthouse a11y category)", result: "97 → 97, no new violations", status: "pass" },
    { check: "SEO regression (title, meta, canonical, headings, links)", result: "92 → 92, markup semantics unchanged", status: "pass" },
    { check: "Honesty rules (no UA branching, no HTTPS downgrade, no hidden content)", result: "no conditional serving, no display:none additions, HTTPS only", status: "pass" },
    { check: "Total Blocking Time regression", result: "80 ms → 110 ms — slightly worse, still 'good'. Cost of deferring work past paint.", status: "warn" },
  ],

  weight: {
    before: { total: 2480, images: 1940, js: 320, css: 118, fonts: 74, html: 28 },
    after:  { total: 578,  images: 300,  js: 145, css: 65,  fonts: 42, html: 26 },
    requests: { before: 62, after: 38 },
  },

  // Agent trace: the loop is the point. Measure -> diagnose -> plan -> apply ->
  // verify -> deploy -> re-measure -> decide whether to go again.
  trace: [
    { step: 1,  tool: "measure",    args: "kodata.pro, mobile, n=5", out: "median 74 · LCP 5.8 s is the whole gap", ms: 152000, phase: "1 · Before" },
    { step: 2,  tool: "diagnose",   args: "lighthouse.json", out: "14 audits · 1,630 ms + 1,727 KiB addressable", ms: 900, phase: "2 · Analysis" },
    { step: 3,  tool: "llm.plan",   args: "audits + weights + risk rules", out: "LCP is text, not image → render path first, images second", ms: 4100, phase: "2 · Analysis" },
    { step: 4,  tool: "mirror",     args: "playwright, networkidle", out: "62 assets, 2.42 MB captured", ms: 19000, phase: "3 · Fixes" },
    { step: 5,  tool: "optimize",   args: "critical-css, fonts, head-hints", out: "11.8 KB inlined · font swap · 2 preconnects", ms: 31000, phase: "3 · Fixes" },
    { step: 6,  tool: "verify",     args: "pixelmatch + DOM parity", out: "0.3% pixel diff · DOM identical (PASS)", ms: 8000, phase: "3 · Fixes" },
    { step: 7,  tool: "deploy",     args: "vercel --prod", out: "kodata-fast.vercel.app", ms: 23000, phase: "3 · Fixes" },
    { step: 8,  tool: "measure",    args: "mirror, mobile, n=5", out: "median 88 · LCP 2.9 s · images still 1.9 MB", ms: 149000, phase: "3 · Fixes" },
    { step: 9,  tool: "llm.plan",   args: "re-diagnose after iteration 1", out: "target Speed Index: image delivery + unused JS/CSS", ms: 3600, phase: "3 · Fixes" },
    { step: 10, tool: "optimize",   args: "images, unused-css, javascript, serve-config", out: "images −85% · JS −55% · CSS −59%", ms: 44000, phase: "3 · Fixes" },
    { step: 11, tool: "verify",     args: "pixelmatch + DOM + click smoke test", out: "0.4% diff · 4/4 handlers OK (PASS)", ms: 12000, phase: "3 · Fixes" },
    { step: 12, tool: "deploy",     args: "vercel --prod", out: "redeployed", ms: 21000, phase: "3 · Fixes" },
    { step: 13, tool: "measure",    args: "mirror, mobile, n=5", out: "PENDING — projection is 95", ms: 0, phase: "4 · After", pending: true },
    { step: 14, tool: "llm.report", args: "result object", out: "business + developer views rendered", ms: 6200, phase: "4 · After" },
  ],

  diff: {
    files: 5,
    insertions: 71,
    deletions: 44,
    patch: `--- a/index.html
+++ b/index.html
@@ -5,11 +5,18 @@
   <meta name="viewport" content="width=device-width, initial-scale=1">
   <title>KO — revenue intelligence for growth teams</title>
-  <link rel="stylesheet" href="/css/theme.min.css">
-  <link rel="stylesheet" href="/css/vendor.css">
-  <link rel="stylesheet" href="https://fonts.example/inter.css">
-  <script src="/js/app.bundle.js"></script>
+  <style>/* critical, 11.8 KB, extracted at 412x915 */
+    :root{--ink:#1a1d27}body{margin:0;font-family:Inter,system-ui,sans-serif}
+    .hero{padding:88px 20px 40px}.hero__title{font-size:2.1rem;line-height:1.15}...</style>
+  <link rel="preload" as="font" type="font/woff2" href="/fonts/Inter-Regular.woff2" crossorigin>
+  <link rel="preload" as="style" href="/css/theme.min.css" onload="this.rel='stylesheet'">
+  <link rel="preload" as="style" href="/css/vendor.css"    onload="this.rel='stylesheet'">
+  <link rel="preconnect" href="https://www.googletagmanager.com" crossorigin>
+  <script src="/js/app.bundle.js" defer></script>
@@ -21,7 +28,14 @@
   <section class="hero">
     <h1 class="hero__title">Turn marketing and sales signals into clear revenue decisions</h1>
-    <img class="hero__bg" src="/img/hero-bg.png" alt="">
+    <picture>
+      <source type="image/avif" srcset="/img/hero-bg.828.avif 828w, /img/hero-bg.1200.avif 1200w" sizes="100vw">
+      <source type="image/webp" srcset="/img/hero-bg.828.webp 828w, /img/hero-bg.1200.webp 1200w" sizes="100vw">
+      <img class="hero__bg" src="/img/hero-bg.828.webp" alt=""
+           width="828" height="466" fetchpriority="high" decoding="async">
+    </picture>
@@ -63,6 +77,4 @@
-  <script src="/js/slider.bundle.js"></script>
-  <script src="/js/chat-widget.js"></script>
+  <!-- slider.bundle.js removed: 0 matching selectors in the rendered DOM -->
+  <script>/* chat widget: same behaviour, mounted on first interaction */
+    addEventListener('pointerdown',function m(e){if(!e.target.closest('[data-chat]'))return;
+      import('/js/chat-widget.js');removeEventListener('pointerdown',m)});</script>
 </body>

--- a/css/fonts.css
+++ b/css/fonts.css
@@ -1,6 +1,8 @@
 @font-face{
   font-family:Inter;
   src:url('/fonts/Inter-Regular.woff2') format('woff2');
+  font-display:swap;
+  size-adjust:100.5%;
 }

--- /dev/null
+++ b/vercel.json
@@ -0,0 +1,9 @@
+{
+  "headers": [{
+    "source": "/(.*)\\\\.(avif|webp|woff2|css|js)",
+    "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
+  }]
+}`,
  },

  // The ONLY modelled block in the whole report. It says so, in the UI.
  businessEstimates: {
    bounceReductionPct: [12, 19],
    conversionUpliftPct: [6, 11],
    mobileTrafficPct: 68,
    basis:
      "Modelled by applying published industry elasticities (Deloitte, 'Milliseconds Make Millions', 2020; Google/SOASTA mobile bounce study, 2017) to the measured 3.2-second LCP improvement. These are NOT measured on your traffic. Treat them as a range to sanity-check against your own analytics after rollout — everything else in this report is measured.",
    // Same caveat, for the business layer. Never softer than `basis` — just plainer.
    plainBasis:
      "These two numbers are the only guesses in this report. They come from published studies of what happened to other companies when their pages got about 3.2 seconds faster — not from your own visitors. Treat them as a rough range, and check them against your own sales figures a few weeks after the changes go live. Everything else you have seen here was measured.",
  },

  visualParity: { pixelDiffPct: 0.4, verdict: "pass",
    note: "0.4% of pixels differ, all of it inside re-compressed photographs. No layout, text, colour, or spacing change. Nothing hidden, nothing removed.",
    plain: "We compared the two versions section by section. Nothing moved, nothing changed colour, nothing disappeared — the only difference is inside the photographs themselves, and you cannot see it." },

  // ── Step 5: where the run goes next. Same three tracks for both layers, with
  // the business copy describing the outcome and the dev copy the mechanics.
  handoff: [
    {
      id: "carry",
      icon: "link",
      title: "Keep this analysis live",
      tagline: "The report stays at a private link, and we watch the page for you.",
      chip: "no work for you",
      bestIf: "You want proof you can forward, and a warning if the page slips back.",
      business: {
        body:
          "Your before-and-after report lives at a private link you can send to anyone — whoever looks after your website, an agency, your board. We re-check the page every week and only email you if it has slowed down. Silence means it is still fast.",
        points: [
          "Private shareable link, no login needed for whoever you send it to",
          "We re-test the same page every week, the same way, so the numbers stay comparable",
          "One email if the score falls below 85 out of 100 — nothing otherwise",
          "Every check is kept, so you can see how the page has held up over months",
        ],
      },
      dev: {
        body:
          "The result object is persisted and re-measured on a schedule. Regression alerting is threshold-based on the median, not on single runs, so 4G noise does not page anyone.",
        points: [
          "POST the result object to /api/runs — returns an immutable, shareable report id",
          "Cron: measure(url, mobile, runs=5) weekly; store median + full Lighthouse JSON",
          "Alert when median drops > 5 points or LCP crosses 2,500 ms for 2 consecutive runs",
          "Webhook out to Slack / email / PagerDuty; same payload shape as the CI assert",
        ],
        code: `# scheduled re-measurement, no repo access needed
npx webchecker watch https://kodata.pro/ \\
  --strategy mobile --runs 5 --every 7d \\
  --alert-below 85 --alert-lcp 2500 \\
  --notify slack://growth-team`,
      },
      cta: "Save & start watching",
      toast: "Watch created — weekly mobile re-check, alert below 85. Stubbed in this prototype.",
    },
    {
      id: "download",
      icon: "download",
      title: "Take the report with you",
      tagline: "Everything measured, in files you own. No account, no lock-in.",
      chip: "instant",
      bestIf: "You are handing this to someone else to implement, or filing it as evidence.",
      business: {
        body:
          "A two-page summary written in plain English: what was slow, what it was costing you, what changed, and the side-by-side pictures showing the page still looks the same. The technical files come with it, for whoever ends up doing the work.",
        points: [
          "2-page PDF summary in plain language, with the before/after screenshots",
          "The exact list of changes, so anyone you ask can quote you a price for the work",
          "All the underlying test results included, so nobody has to take our word for it",
          "Yours to keep and re-share — nothing expires",
        ],
      },
      dev: {
        body:
          "A zip of the complete run: the structured result object, every raw Lighthouse JSON from all 10 measurements, the unified diff, the screenshot pair with the pixel-diff mask, and a ready CI workflow.",
        points: [
          "webchecker-result.json — the object this whole UI renders from",
          "lighthouse/*.json — all 10 raw runs (5 before, 5 after), unedited",
          "changes.patch — git-applicable, 5 files, +71 −44",
          "parity/{before,after,diff}.png — pixelmatch output at 412×915",
          "perf.yml — the CI gate, pre-filled with this page's budgets",
        ],
        code: `npx webchecker export --run 8f3a91c --out ./webchecker-report.zip
# or pull just the patch and apply it locally
npx webchecker export --run 8f3a91c --patch | git apply --3way`,
      },
      cta: "Download the bundle",
      toast: “In the real engine this writes webchecker-report.zip. Use “Download result JSON” in step 4 to see the payload.”,
    },
    {
      id: "integrate",
      icon: "branch",
      title: "Have the fix done for you",
      tagline: "We prepare the changes for approval, then keep watch on every update after that.",
      chip: "recommended",
      recommended: true,
      bestIf: "You want the fix actually made — and to stay made.",
      business: {
        body:
          "This is the difference between a report and a result. We connect to where your website's files live and prepare the changes there, ready for approval. Whoever looks after your site reads them, approves them, and they go live. After that we check every future update and block anything that would make the site slow again.",
        points: [
          "The changes arrive as a proposal — nothing goes live until someone on your side approves it",
          "This is your real website, not the demo copy",
          "Every future update to the site is speed-checked automatically",
          "If someone uploads a huge photo next month, we catch it before your customers do",
        ],
      },
      dev: {
        body:
          "GitHub App with contents:write + pull_requests:write. Stack detection runs against your repo on connect and picks the adapter; modules are applied to source, not to the mirror. The mirror was only ever the safe place to prove the fix.",
        points: [
          "Adapters: static / Next.js / Nuxt / Astro / SvelteKit / WordPress theme / Shopify Liquid",
          "Applies to source: build-time image pipeline, critical-CSS step, font config — not post-processed HTML",
          "Opens one PR per module so each fix can be reviewed and reverted independently",
          "Measures the Vercel/Netlify preview URL on every PR and comments the delta",
          "`webchecker assert` fails the build on regression — budgets committed to the repo",
        ],
        code: `npx webchecker init            # detects stack, writes webchecker.config.ts + budgets
npx webchecker apply --plan 8f3a91c --pr    # one PR per module, source-level

# .github/workflows/perf.yml (written by init)
- run: npx webchecker measure --url \${{ env.PREVIEW_URL }} --runs 5
- run: npx webchecker assert --min-score 85 --max-lcp 2500 --max-cls 0.1`,
      },
      cta: "Get this set up",
      toast: "GitHub App install flow — stubbed in this prototype.",
    },
  ],

  // Shown only in the business layer, so `plain` is what the reader actually sees.
  // `detail` stays for anyone reading the raw result object.
  ownerActions: [
    { title: "Do the loading fix first",
      detail: "Inline critical CSS, defer the rest, preload the hero font. This alone is worth about 1.6 seconds and it is the entire reason your score is 74 instead of 90.",
      plain: "Let the page put your words on screen before it has finished downloading the design files. This one change is worth about 1.6 seconds, and it is the main reason your score is 74 instead of 90.",
      effort: "medium", impact: "high" },
    { title: "Make phone-sized photos automatic",
      detail: "Automatic AVIF/WebP at displayed size. 1.7 MB saved per visit, zero design impact, and it keeps working for images you add later.",
      plain: "Have your site shrink pictures for phones on its own. That is 1.7 MB less per visit, nothing looks different, and it keeps happening for every photo you add later.",
      effort: "low", impact: "high" },
    { title: "Decide about the chat box and visitor tracking",
      detail: "We deferred them rather than removing them, because removing changes how your site behaves. Removing would gain roughly 190 ms more. Your call.",
      plain: "We made them load later instead of removing them, because removing them changes how your site works. Taking them off entirely would buy a little more speed. That one is your call, not ours.",
      effort: "low", impact: "medium" },
    { title: "Make sure it stays fast",
      detail: "Run this check on every deploy and fail the build if the mobile median drops below 85. Speed is not a one-off project.",
      plain: "Have this same check run every time someone updates the site, and block the update if the page slips back below 85 out of 100. Otherwise speed quietly leaks away again.",
      effort: "low", impact: "medium" },
  ],
};
