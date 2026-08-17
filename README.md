# Velo — AI Website Speed Agent

Measures any page, explains what's slow in both business and developer language, plans the fixes
it would apply, and projects the score. Built for Challenge 4.

```bash
npm run serve          # → http://localhost:4173
```

Then paste **any URL** into the input and press **Analyze**. The button runs the real engine:
5 measurement runs → median → diagnose → plan → projection, with live progress. Results land in
`prototype/data/` and the UI reloads itself.

Or from the CLI:

```bash
node engine/measure.js https://example.com/ --runs 5            # PageSpeed Insights API
node engine/measure.js https://example.com/ --runs 5 --local    # local Chrome, no quota
node engine/analyze.js                                          # diagnose + plan + project
```

## You need a PageSpeed Insights API key

The anonymous PSI quota is shared across every unkeyed caller on the internet and is normally
already exhausted (`429 Quota exceeded … Queries per day`). Free, about two minutes:

1. [console.cloud.google.com](https://console.cloud.google.com) → APIs & Services → enable
   **PageSpeed Insights API**
2. Credentials → Create credentials → **API key**
3. `echo 'PSI_API_KEY=your-key' >> .env`

Without a key, tick **local** in the UI (or pass `--local`) to run Lighthouse against your own
Chrome instead. Same JSON schema, no quota, roughly 3× faster.

**The two sources do not agree, and you should not mix them in one table.** The same page
measured 74 on PSI and 57–58 locally, because PSI simulates throttling on Google's hardware while
a local run really throttles a busy laptop. Iterate locally; report from PSI.

## What's here

| Path | What it does |
|---|---|
| `engine/measure.js` | `measure()`. PSI or local Lighthouse ×N, median of the score **and** every metric, audit extraction via `auditRefs` groups, filmstrip, byte breakdown, LCP element. |
| `engine/analyze.js` | `diagnose()` + `plan()` + `report()`. Maps audits → optimiser modules, projects the after-state, generates the plain-language copy. Site-agnostic. |
| `engine/serve.js` | Static server + job API (`POST /api/analyze`, `GET /api/job`) so the UI can run the engine. |
| `prototype/` | The report UI: 5 steps × 2 layers, rendered from one result object. |
| `website-speed-agent-plan.md` | Architecture, corrections after the first real measurement, build order. |

## How the projection works

Nothing is a made-up target. For each audit Lighthouse reports `metricSavings` — its own estimate
of the LCP/FCP/TBT/CLS milliseconds that audit is costing. `analyze.js`:

1. Groups audits into optimiser modules (both LH 10–12 and LH 13 audit ids are mapped).
2. Takes the **max** per metric within a module, not the sum — audits overlap heavily
   (`unused-javascript`, `bootup-time`, `long-tasks` and `mainthread-work-breakdown` all describe
   the same main-thread work; `uses-responsive-images` and `modern-image-formats` the same pixels).
3. Discounts by a per-module **confidence factor**: `serve-config` 1.0 (the host really does it),
   `fonts` 0.9, `images` 0.85, `critical-css` 0.8, `javascript` 0.5, `third-party` 0.4
   (deferring moves cost, it doesn't delete it).
4. Guards: no module may claim more than half a metric; no metric may fall below 30% of its
   measured value. Lighthouse's savings are upper bounds — unguarded they bottom out every metric
   and produce a fantasy score.
5. Adds a **TBT penalty** when work is deferred past first paint, so not every metric only improves.
6. Recomputes the score with Lighthouse's real log-normal curve.

Byte-only audits (no `metricSavings`) get a time estimate from ~200 KB/s of emulated throughput,
attributed mostly to Speed Index, and are flagged `derived: true`.

## Honesty rules the code enforces

- The report never claims a fix was applied unless an optimised measurement exists — with a
  baseline-only run, step 3 says **Proposed** and verification says **not yet executed**.
- The "after" side is labelled **projected** in both layers until it is measured.
- The one modelled block (bounce / conversion ranges) says so, and shows its basis.
- Guardrail categories (accessibility, best practices, SEO) are captured before and after, so
  "we gained speed without losing anything else" is checkable rather than asserted.
- Both "before" scores are reported: median-of-run-scores *and* score-recomputed-from-median-metrics.
  They agree at odd run counts; the drift at even counts is shown rather than hidden.

## Two things the data proved, against expectation

- **kodata.pro's LCP is a text headline** (`h1.hero-headline`), blocked by stylesheets and a
  web font — not a slow image. So critical CSS + `font-display` is the fix, and the usual
  "compress the images" advice would have won almost no points.
- **On the offerilla product page, image work is worth ~0 points.** Its images are already fine;
  the problem is 726 KB of unused JavaScript and 550 ms of blocking time. The planner reordered
  itself accordingly.

That reordering is the whole argument for the agent: the right fix is page-specific, and it is
decided by the measurement rather than by a fixed recipe.

## Not built yet

`engine/mirror.js` (Playwright capture) and `engine/modules/*` (the transforms) — that is what
turns the projected score into a measured one, and the plan into a real diff.
