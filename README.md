# AI Website Speed Agent

Measures any page, explains what's slow in both business and developer language, plans the fixes
it would apply, and projects the score.

A Next.js app in three stages: an onboarding pitch that collects the brief, one merged analysis
report, and a conclusion that asks what you want to do about it.

```bash
npm install
npm run dev            # → http://localhost:3000
```

## The three stages

| Stage | What happens |
|---|---|
| **Onboarding** | A few value-proposition slides on an animated gradient, then the brief: **url**, **device**, **audience**, and what the page is **for**. Every one of the four changes real output — there is deliberately no "what do you want out of this" selector, because the pipeline always measures, diagnoses and plans, so offering that as a choice would be theatre. |
| **Analysis** | The old Before / Analysis / Fixes / After steps merged into one document. Read top to bottom it argues in one line: here is the score, here is what is costing it, here is what we would change, here is what that is worth, here is the evidence. The Business ⇄ Developer toggle is not summary-vs-detail — both layers render the same run in different vocabularies. |
| **Conclusion** | Three tracks, by how much of the loop you hand over: keep the analysis, re-run it daily/weekly/monthly, or onboard the agent as a detect → recommend → implement layer. Asked *here* rather than in onboarding, so it is a decision made with the evidence already on screen. |

## You need a PageSpeed Insights API key

The anonymous PSI quota is shared across every unkeyed caller on the internet and is normally
already exhausted (`429 Quota exceeded`). Free, about two minutes:

1. [console.cloud.google.com](https://console.cloud.google.com) → APIs & Services → enable
   **PageSpeed Insights API**
2. Credentials → Create credentials → **API key**
3. `echo 'PSI_API_KEY=your-key' >> .env.local`

**Without a key the app still works**: the run falls back to a bundled real measurement, labelled
as a sample in the report header and in a banner, naming the URL it actually measured. The demo
degrades to something honest rather than to nothing.

## Deploying to Vercel

Set `PSI_API_KEY` in the project's environment variables. That is the whole configuration.

Two constraints worth knowing:

- **Local Lighthouse cannot run on Vercel** — there is no Chrome in the serverless runtime, so PSI
  is the only live path there. `--local` remains available in the CLI for iterating without quota.
- **The runs go out in parallel**, staggered slightly, because PSI takes 20–40s each and the
  platform budget is finite. The tradeoff is real: parallel runs sample Google's queue at one
  moment rather than the page over time. Sequential runs (the CLI default) are the stricter
  protocol.

## What's here

| Path | What it does |
|---|---|
| `engine/core/scoring.js` | Lighthouse's log-normal curve and the mobile metric table. **One copy**, imported by the CLI, the API route and the report. |
| `engine/core/knowledge.js` | Optimiser modules with their confidence factors, the audit→module map (LH 10–13), and the plain-language templates. |
| `engine/core/plan.js` | `analyze()` — diagnose + plan + project. Site-agnostic. |
| `engine/core/extract.js` | Lighthouse JSON → the structured `side` object. `buildSide()` does the median-of-N reduction. No fs, no CLI: usable from a serverless route. |
| `engine/core/psi.js` | The PSI call with retries, and error classification shared by the CLI and the web route. |
| `engine/measure.js` | CLI wrapper. PSI or local Lighthouse ×N. |
| `engine/analyze.js` | CLI wrapper around `core/plan`. |
| `app/api/analyze/route.ts` | Runs the measurement and streams NDJSON progress so the UI shows each run landing. |
| `components/stages/` | The three stages. |
| `data/sample-run.json` | A real measurement, used as the fallback. The plan is recomputed from it at request time, never stored, so it cannot drift from the engine. |
| `prototype/` | The original vanilla-JS UI, kept for reference. `npm run serve:legacy`. |

The CLI still works standalone:

```bash
node engine/measure.js https://example.com/ --runs 5          # PageSpeed Insights API
node engine/measure.js https://example.com/ --runs 5 --local  # local Chrome, no quota
node engine/analyze.js                                        # diagnose + plan + project
```

**PSI and local Lighthouse do not agree, and should not be mixed in one table.** The same page
measured 74 on PSI and 57–58 locally, because PSI simulates throttling on Google's hardware while
a local run really throttles a busy laptop. Iterate locally; report from PSI.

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

## The one place an LLM is used

`engine/core/explain.js`, and nowhere else.

The nine hand-written templates in `knowledge.js` cover the optimiser modules well. Every other
audit falls back to Lighthouse's own wording — written for developers — so the business layer
skips it rather than show a site owner "the largest contentful element painted within the
viewport". On the reference page that silently drops **5 of 25 audits, including the single
largest saving in the run** (4,350 ms). With `GEMINI_API_KEY` set, those findings get copy
written for them instead of being dropped, and are marked *explained* in the UI.

What it deliberately does not do:

- It never measures, scores, plans or projects. Every number stays deterministic and
  reconcilable — the model only writes prose for findings the engine already made.
- It is handed the measured saving and told to copy it verbatim or write no digits at all.
  A guard then **discards any answer** containing banned jargon or a number that was not
  supplied to it. A rejected answer falls back to today's behaviour: the audit is dropped.
- No key, a timeout, a refusal, or malformed JSON all degrade to exactly the behaviour before
  the file existed. The report is never blocked on it.

Explanations are cached by audit id for the life of the process — audit ids are stable and
site-independent, so each one is written once however many pages get analysed.

## Honesty rules the code enforces

- The report never claims a fix was applied unless an optimised measurement exists — with a
  baseline-only run the plan is labelled **Proposed** and **not yet executed**.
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

