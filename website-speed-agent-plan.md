# AI Website Speed Agent — Architecture & Build Plan (v2)

**Goal:** an agent that takes a URL, measures it, explains the problems in business language,
applies real optimizations, redeploys, and proves a before/after improvement — target 90+ mobile.

**Approach:** mirror the target page → optimize locally → redeploy to a public URL →
re-measure with PageSpeed Insights.

---

## 0. What changed after the first real measurement

The v1 plan was structurally right and wrong in one important place. Both matter.

**Right:** LLM picks and explains, deterministic tools execute; mirror → optimize → redeploy →
re-measure; median of 5; visual-parity proof; two presentation layers over one result object.

**Wrong — and it would have cost you the demo:**

1. **v1 assumed images were the main LCP lever. On kodata.pro they are not.**
   The real run (Aug 17 2026, mobile, Lighthouse 13.4.1) says:

   | Metric | Value | Subscore | Weight | Points lost |
   |---|---|---|---|---|
   | LCP | **5.8 s** | **16/100** | 25% | **−21** |
   | FCP | 2.3 s | 75/100 | 10% | −2.5 |
   | TBT | 80 ms | 99/100 | 30% | −0.3 |
   | CLS | 0.078 | 95/100 | 25% | −1.3 |
   | SI  | 3.0 s | 94/100 | 10% | −0.6 |
   | **Total** | | | | **74/100** |

   Those five numbers reproduce PSI's 74 exactly (see §2). **Effectively the entire gap to 90+
   is LCP, and the LCP element is a text headline** — blocked by two stylesheets and a
   `font-display: block` web font, not by a slow image. The top insight is
   *Render-blocking requests, est. savings 1,630 ms*.

   So: **critical CSS + font-display + preload is the fix that wins the demo.** Images
   (1,727 KiB of savings) are the second act — they buy Speed Index and page weight, which is
   a real user win and a great business story, but they are worth far fewer points here.

2. **v1's priority list in §7 was generic-mobile folklore.** "Reducing JavaScript matters more
   than almost anything else" is false on this page — TBT is already 80 ms and scores 99/100.
   Chasing JS here would have burned the whole session for ~0.3 points. Replaced in §7 below.

3. **v1's `diagnose()` audit-ID list is stale.** Lighthouse 13 reports an **Insights** set, not
   the old *Opportunities*. The real run emits: *Render-blocking requests · Use efficient cache
   lifetimes · Font display · Forced reflow · Network dependency tree · Improve image delivery ·
   Layout shift culprits · Optimize DOM size · LCP breakdown · 3rd parties*, plus diagnostics
   *Reduce unused JavaScript (175 KiB) · Reduce unused CSS (53 KiB) · Image elements do not have
   explicit width and height · Avoid long main-thread tasks (3 found)*. `modern-image-formats`,
   `uses-optimized-images` and `uses-responsive-images` are consolidated into image delivery.
   **Read the audit keys out of the JSON at runtime — do not hardcode a list from memory.**

4. **The baseline is 74, not "under 70".** Say this out loud in the demo. 74 → 90 needs +16;
   74 → 95 needs +21 and all of it sits in one metric. That is a *precise* target, which is
   much better than a vague one.

5. **Guardrail numbers v1 didn't capture:** Accessibility 97, Best Practices 96, SEO 92,
   Agentic Browsing 2/2. Record these before and after. "We gained 21 speed points and did not
   lose a single a11y or SEO point" is the sentence that makes a skeptical judge trust you.

---

## 1. Mental model

The agent is **an LLM orchestrating deterministic tools**, not an AI that "speeds up sites."

- **Code** measures and optimizes (sharp, penthouse, purgecss, deploy). Must be repeatable.
- **The LLM** does the two things code can't: read the diagnostics and decide *which* fixes and
  in what order, and translate the result into business language + know when to stop.

**The LLM picks and explains; the tools execute.**

---

## 2. Know where the points are (this is the highest-leverage thing in this document)

Lighthouse 10–13 performance weights:

| Metric | Weight |
|---|---|
| Total Blocking Time | 30% |
| Largest Contentful Paint | 25% |
| Cumulative Layout Shift | 25% |
| First Contentful Paint | 10% |
| Speed Index | 10% |

Each metric's 0–100 subscore comes from a **log-normal curve** with two control points per
metric (mobile): FCP 1800/3000 ms, SI 3387/5800 ms, LCP 2500/4000 ms, TBT 200/600 ms,
CLS 0.10/0.25. p10 → score 0.90, median → score 0.50.

```js
// Lighthouse's own curve. 40 lines gets you a local score simulator.
function logNormalScore(value, p10, median) {
  const INVERSE_ERFC_ONE_FIFTH = 0.9061938024368232;
  const location = Math.log(median);
  const shape = Math.abs(Math.log(p10 / median)) / (Math.SQRT2 * INVERSE_ERFC_ONE_FIFTH);
  return 0.5 * erfc((Math.log(value) - location) / (Math.SQRT2 * shape));
}
```

Why this matters more than it sounds:

- It tells the planner **which metric is actually worth attacking** (LCP here, −21 points).
- It lets you **predict the score of a fix before deploying and waiting 2.5 minutes** for
  5 PSI runs. Enormous during a time-boxed session.
- It makes the report defensible: every number reconciles with the metric above it.
  `prototype/app.js` implements it and asserts the recomputed baseline equals PSI's 74.

---

## 3. The core flow

```
INPUT url
  → MEASURE (baseline, median of 5, mobile)
  → DIAGNOSE (pull audits + which element is the LCP, from the JSON)
  → PLAN (LLM ranks by points-available × confidence ÷ risk)
  → MIRROR (clone rendered page + assets)
  → OPTIMIZE (apply the selected modules)
  → VERIFY (DOM parity, pixel diff, click smoke test) ── fail → revert the module
  → DEPLOY (public URL)
  → MEASURE (after, median of 5)
  → COMPARE → below target and iterations left? → DIAGNOSE the new result → loop
  → REPORT (business layer + developer layer)
```

The **loop** is what makes it an agent. In the prototype's trace, iteration 1 (render path)
gets to 88 and the agent then re-diagnoses and sees Speed Index has become the binding
constraint — so iteration 2 does images. A fixed recipe wouldn't have known that.

---

## 4. Tools

### `measure(url, strategy="mobile", runs=5)`
- PSI REST API. Free; get an API key for volume (unkeyed requests are rate-limited hard).
- **Median of 5, mobile.** Required by the challenge, and PSI variance is ±3–4 points.
- Budget reality: 5 runs ≈ **2–3 minutes**. Three measurements per full cycle ≈ 8 minutes of
  pure waiting. **Use local `lighthouse` (npm) for the inner loop and PSI only for the numbers
  you report.** Local runs also give you the JSON without quota.
- Capture the whole `categories` block, not just performance — those are your guardrails.

### `diagnose(lighthouseJson)`
Do these three things, in this order:

1. **Read `audits['largest-contentful-paint-element']`.** Is the LCP an image or text?
   This single fact decides whether you reach for `sharp` or for `penthouse`. v1 skipped it and
   would have guessed wrong on kodata.pro.
2. Enumerate whatever audit keys the JSON actually contains with
   `score < 1 && details.items?.length`, sorted by `details.overallSavingsMs`.
3. Compute **points available per metric** with §2, so the planner ranks by score impact
   rather than by the size of the savings banner.

### `mirror(url)`
Playwright headless Chromium: load, wait for network idle, capture rendered HTML plus every
network request. Beats `wget`/`httrack` — it gets what the browser actually loaded, including
JS-injected assets. Rewrite asset URLs to relative paths. Pick a mostly-static page; stub
dynamic bits inert, never delete visible content.

### `optimize(folder, plan)`
Generic, diagnostic-driven modules — no per-site selectors:

| Module | Does | Wins here |
|---|---|---|
| `critical-css` | penthouse: inline above-the-fold CSS, `preload`+`onload` the rest, `defer` scripts | **LCP, FCP — the big one** |
| `fonts` | `font-display: swap`, preload the LCP font, self-host, `size-adjust` | **LCP** |
| `head-hints` | preconnect/preload to flatten the critical request chain | **LCP** |
| `images` | sharp: resize to displayed size, AVIF/WebP via `<picture>`, `width`/`height`, lazy below fold, `fetchpriority=high` on the LCP candidate | SI, page weight, CLS |
| `unused-css` | purgecss against the rendered DOM + safelist for JS-toggled classes | weight |
| `javascript` | `defer`/`async`, drop bundles with zero matching selectors, lazy-mount widgets on first interaction | TBT |
| `serve-config` | brotli, 1-year immutable Cache-Control on hashed assets | free on Vercel |

### `verify(folder)` — v1 had this buried in guardrails; promote it to a tool
Run after every module, before the deploy is accepted: DOM parity (element count, text nodes,
heading order), `pixelmatch` full-page diff, and a click smoke test (nav, mobile menu, form,
any widget). **A module that fails verification is reverted, not shipped.** This is what lets
you claim "we didn't break it" instead of hoping.

### `deploy(folder)`
Vercel or Netlify. Public is mandatory — PSI tests from Google's infrastructure, not your
laptop. You get brotli, HTTP/2 and caching for free, which closes several audits by itself.

### `report(result)`
One structured result object; two renderers. See §6.

---

## 5. Guardrails (challenge rules, made checkable)

| Rule | How you prove it |
|---|---|
| Don't break the page | DOM parity + click smoke test in `verify()` |
| Visual appearance unchanged | pixelmatch diff, report the % (0.4% here, all inside re-compressed photos) |
| No tricks | no UA branching, no HTTPS downgrade, no `display:none` additions, no content swaps — state it explicitly in the report |
| Not tailored to one site | every module reads from Lighthouse output; zero hardcoded selectors |
| Don't trade other categories | a11y/BP/SEO scores recorded before and after, asserted unchanged |

Two more that buy you credibility:

- **Report the metric that got worse.** Deferring work past paint moved TBT 80 → 110 ms. Say
  so. A report with one honest regression reads as real; a report where everything improved
  reads as marketing.
- **Deferring third-party scripts is legitimate; removing them changes behaviour.** Defer, then
  escalate removal to the owner as a decision. Don't quietly strip.

---

## 6. Two layers, one engine

The engine emits one result object: `{meta, categories, score, metrics, insights, diagnostics,
fixes, verification, weight, trace, diff, businessEstimates, visualParity, ownerActions}`.
Both layers are **presentation only**. Never branch the engine per audience.

**Business layer** — money and outcomes. Score delta, % improvements, plain-language cause and
fix, filmstrip showing three blank frames before vs. one after, visual-parity pair, estimated
impact **explicitly labelled as modelled**, next steps, one approve button. Hides audit IDs.

**Developer layer** — the segmented score ring, per-metric before/after with recomputed
subscores and points contributed, the median-of-5 variance table, the full insight/diagnostic
list with offending resources, verification results, what's still open and why, the agent
trace, and **the exportable diff**.

**The mirror is the demo; the diff is the deliverable.** For a customer who owns their site,
the valuable output isn't "we host a faster copy" — it's "here's the PR."
The dev layer's transparency is what makes the business layer's claims believable.

---

## 7. What actually moves the score (corrected, and generalizable)

Do not use a fixed order. Use this decision procedure:

1. **Compute points available per metric** (§2). Attack the biggest number. On kodata.pro
   that is LCP at −21; everything else combined is −4.7.
2. **Find out what the LCP element is.**
   - *Text* → render path: inline critical CSS, defer the rest, `font-display: swap`, preload
     the font, preconnect. ← kodata.pro
   - *Image* → `sharp` resize + AVIF/WebP + `fetchpriority="high"` + preload.
3. **TBT high (>200 ms)?** Then cut/defer JS — it is 30% of the score. TBT already good? Leave
   JS alone beyond deferring third parties, and *watch it doesn't regress*.
4. **CLS high?** Explicit image dimensions, reserve space for injected banners.
5. **Speed Index / page weight** → images. Fewer points, but the biggest business-story lever
   (1.7 MB less on mobile data).
6. **Compression + caching** → free from the host. Take it.

The generic-advice version of this list ("JS matters most on mobile") is true across the whole
web and false on any specific page. The agent's job is to be right about *this* page.

---

## 8. Known gotchas

- **PSI variance** — median of 5, mobile, always. Report the spread too.
- **No field data** — a fresh mirror URL has no CrUX history, so lab data only. kodata.pro
  itself shows "No Data" for field metrics. Say so rather than being asked.
- **PSI caches** — vary the URL or space out runs so you aren't handed the same report 5 times.
- **Dynamic content** — the mirror has no backend. Static-ish page; stub inert, never delete.
- **Third parties** are the honest-work boundary. Defer freely, remove only with permission.
- **Lighthouse version drift** — audit keys move between majors (13 renamed most of them).
  Key off the JSON, never off a memorized list.
- **The score you demo is the mirror's, not the live site's.** Show the diff in the same breath,
  or a judge will (rightly) ask.

---

## 9. Build order for the remaining session

1. ✅ **UI prototype** — `prototype/` (5 steps × 2 layers, live-data aware).
2. ✅ **`engine/measure.js`** — PSI fetch ×5, median of score and every metric, audit
   classification from `auditRefs` groups, filmstrip + final screenshot, byte breakdown, LCP
   element. Writes `prototype/data/measurements.json`, which the UI renders directly.

   **You need a PSI API key.** The anonymous quota is shared across the whole internet and was
   already exhausted when tested (`429 Quota exceeded … Queries per day`). Free, ~2 min:
   console.cloud.google.com → enable *PageSpeed Insights API* → Credentials → API key →
   `echo 'PSI_API_KEY=…' >> .env`. Then `npm run measure`.

   `--local` runs Lighthouse against local Chrome instead: no quota, ~3× faster, same JSON
   schema — the right tool for the inner loop. **But the numbers differ substantially**: the
   same page measured 57 locally (LCP 6.9 s, TBT 466 ms) versus 74 on PSI (LCP 5.8 s, TBT
   80 ms), because PSI simulates throttling on Google's hardware while local runs really
   throttle a busy laptop. Iterate locally, **report from PSI**, never mix the two in one table.

   Measured baseline, 5 local runs: **median 57, spread 1** — and
   `largest-contentful-paint-element` resolves to `h1.hero-headline`
   ("Turn marketing and sales signals into clear revenue decisions"), which **confirms from data
   that the LCP is text, not an image.** §0's correction holds.
3. `engine/mirror.js` — Playwright capture of kodata.pro.
4. `engine/modules/critical-css.js` + `fonts.js` + `head-hints.js` — the LCP fix. This is the
   one that produces the 90+ headline.
5. `engine/verify.js` — pixelmatch + DOM parity. Cheap, and it's what makes the claim safe.
6. `engine/deploy.js` — `vercel --prod`, return the URL.
7. `engine/modules/images.js` — the byte story and the business slide.
8. `agent.js` — the tool-calling loop (below). Wire the real result object into
   `prototype/run-data.js` and the UI needs no changes.

```js
// agent.js — the whole orchestrator, roughly
const tools = { measure, mirror, diagnose, optimize, verify, deploy, compare };
// System prompt states: target 90+ mobile; never change visible content or behaviour;
// never trade a11y/SEO for speed; prefer the metric with the most points available;
// report any regression; stop at 90+ or when the last iteration gained < 3 points.
let result = { baseline: await measure(url) };
for (let i = 0; i < MAX_ITERATIONS; i++) {
  const plan = await llm.plan(diagnose(result.latest));   // LLM picks modules + order
  await optimize(folder, plan);
  if (!(await verify(folder)).pass) { revert(plan.lastModule); continue; }
  result.latest = await measure(await deploy(folder));
  if (result.latest.score >= 90 || gain(result) < 3) break;
}
result.report = await llm.report(result);                  // business + dev narrative
```

Start with **one** site end-to-end. The reusable pipeline falls out naturally, because every
module reads Lighthouse output rather than the page.

---

## 10. Stack

Measure: PSI REST + local `lighthouse` · Mirror/verify: `playwright` · Optimize: `sharp`,
`penthouse`, `purgecss`, `html-minifier-terser` · Diff: `pixelmatch` + `pngjs` ·
Deploy: Vercel CLI · Orchestrate: any tool-calling LLM SDK.
