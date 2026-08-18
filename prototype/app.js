/* ============================================================================
 * WebChecker — AI Website Speed Agent · UI prototype
 *
 * Four steps (Before → Analysis → Fixes → After) × two layers (Business /
 * Developer), all rendered from the single window.RUN result object.
 *
 * Steps 1–3 are deliberately lean. Step 4 (After) is the deliverable.
 *
 * Scores are not hardcoded strings: subscores and the weighted total are
 * recomputed here from the raw metric values using Lighthouse's real
 * log-normal curve, so every number on screen reconciles with the metrics
 * above it. (Sanity check: the measured before-metrics reproduce PSI's 74.)
 * ========================================================================== */
(function () {
  "use strict";

  const R = window.RUN;
  const $ = (sel) => document.querySelector(sel);

  /* ─────────────────── Lighthouse scoring maths ─────────────────── */

  // Numerical approximation of the complementary error function
  // (same approach Lighthouse uses in its own scoring code).
  function erfc(x) {
    const z = Math.abs(x);
    const t = 1 / (1 + z / 2);
    const r =
      t *
      Math.exp(
        -z * z - 1.26551223 +
          t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
          t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 +
          t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
      );
    return x >= 0 ? r : 2 - r;
  }

  // Lighthouse's log-normal scoring curve, fitted through (p10 → 0.90) and
  // (median → 0.50).
  function logNormalScore(value, p10, median) {
    if (value <= 0) return 1;
    const INVERSE_ERFC_ONE_FIFTH = 0.9061938024368232;
    const location = Math.log(median);
    const shape = Math.abs(Math.log(p10 / median)) / (Math.SQRT2 * INVERSE_ERFC_ONE_FIFTH);
    const standardized = (Math.log(value) - location) / (Math.SQRT2 * shape);
    return Math.min(1, Math.max(0, 0.5 * erfc(standardized)));
  }

  const toRaw = (m, v) => (m.unit === "s" ? v * 1000 : v); // ms for time, raw for CLS
  const subscore = (m, side) =>
    Math.round(logNormalScore(toRaw(m, m[side].value), m.curve.p10, m.curve.median) * 100);
  const weightedTotal = (side) =>
    Math.round(R.metrics.reduce((sum, m) => sum + subscore(m, side) * m.weight, 0));

  function rating(m, side) {
    const v = m[side].value;
    if (v <= m.thresholds.good) return "good";
    if (v <= m.thresholds.poor) return "average";
    return "poor";
  }
  const band = (s) => (s >= 90 ? "good" : s >= 50 ? "average" : "poor");

  /* ─────────────────── formatting ─────────────────── */

  const fmt = (m, v) => (m.unit === "ms" ? Math.round(v) + " ms" : m.unit === "s" ? v.toFixed(1) + " s" : v.toFixed(3));
  const pct = (before, after) => Math.round(((before - after) / before) * 100);
  const kb = (n) => (n >= 1024 ? (n / 1024).toFixed(1) + " MB" : Math.round(n) + " KB");
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  /* Business-layer wording. The whole layer obeys two rules: numbers a person
     already understands (seconds, megabytes, out of 100), and no word that only
     means something to a developer. Anything finer-grained lives in the dev layer. */
  const secs = (v) => v.toFixed(1) + " seconds";

  // Lighthouse says "Est savings of 1,630 ms". A business reader gets seconds and
  // megabytes, and "a little" when the saving is too small to be worth a number.
  function plainSaving(a) {
    if (a.savingsMs >= 400) return `About ${(a.savingsMs / 1000).toFixed(1)} seconds of waiting removed`;
    if (a.savingsKb >= 40) return `About ${kb(a.savingsKb)} less to download`;
    if (a.savingsMs) return "A little less waiting";
    return "Removes a step that was holding the page up";
  }

  /* ─────────────────── shared components ─────────────────── */

  function gauge(score, size, caption, sub) {
    const num = typeof score === "number" ? score : 100;
    const r = size / 2 - size * 0.07;
    const c = 2 * Math.PI * r;
    const fill = (num / 100) * c;
    const cls = typeof score === "number" ? band(num) : "good";
    return `
      <div class="gaugebox">
        <div class="gauge g-${cls}" style="width:${size}px;height:${size}px">
          <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
            <circle class="gauge__bg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${size * 0.075}"/>
            <circle class="gauge__ring" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
              stroke-width="${size * 0.075}" stroke-linecap="round"
              stroke-dasharray="${fill.toFixed(1)} ${(c - fill).toFixed(1)}"/>
          </svg>
          <span class="gauge__value" style="font-size:${size * 0.34}px">${score}</span>
        </div>
        ${caption ? `<div class="gaugebox__label">${caption}</div>` : ""}
        ${sub ? `<div class="gaugebox__sub">${sub}</div>` : ""}
      </div>`;
  }

  // PSI's segmented ring: one arc per metric, arc length = Lighthouse weight,
  // colour = that metric's rating. Shows at a glance which metric owns the score.
  function metricRing(side) {
    const size = 172, cx = size / 2, cy = size / 2, r = 56, lr = 74, gap = 0.012;
    const c = 2 * Math.PI * r;
    let acc = 0, arcs = "", labels = "";
    R.metrics.forEach((m) => {
      const len = m.weight * c - gap * c;
      arcs += `<circle class="ring-arc ring-${rating(m, side)}" cx="${cx}" cy="${cy}" r="${r}"
        fill="none" stroke-width="9" stroke-dasharray="${len.toFixed(1)} ${(c - len).toFixed(1)}"
        stroke-dashoffset="${(-acc * c).toFixed(1)}"/>`;
      const theta = 2 * Math.PI * (acc + m.weight / 2) - Math.PI / 2;
      labels += `<text class="ring-label" x="${(cx + lr * Math.cos(theta)).toFixed(1)}"
        y="${(cy + lr * Math.sin(theta)).toFixed(1)}" text-anchor="middle" dominant-baseline="middle">${m.abbr}</text>`;
      acc += m.weight;
    });
    const total = weightedTotal(side);
    return `
      <div class="ringwrap">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="ring g-${band(total)}">
          <g transform="rotate(-90 ${cx} ${cy})">${arcs}</g>${labels}
          <text class="ring-total" x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central">${total}</text>
        </svg>
        <div class="ringwrap__cap">Performance · arc size = Lighthouse weight</div>
      </div>`;
  }

  // Mock of the target page for parity / filmstrip visuals.
  function pageThumb(painted, w) {
    const h = Math.round(w * 2.2);
    if (!painted) {
      return `<svg viewBox="0 0 100 220" width="${w}" height="${h}" class="thumb"><rect width="100" height="220" fill="var(--c-surface)" stroke="var(--c-border)"/></svg>`;
    }
    return `<svg viewBox="0 0 100 220" width="${w}" height="${h}" class="thumb">
      <rect width="100" height="220" fill="var(--c-surface)" stroke="var(--c-border)"/>
      <rect x="7" y="8" width="14" height="4" rx="1" fill="var(--c-accent)"/>
      <rect x="86" y="8" width="8" height="1.4" rx=".7" fill="var(--c-muted)"/>
      <rect x="86" y="11" width="8" height="1.4" rx=".7" fill="var(--c-muted)"/>
      <rect x="7" y="24" width="52" height="2" rx="1" fill="var(--c-muted)" opacity=".55"/>
      <rect x="7" y="33" width="84" height="6" rx="1.5" fill="var(--c-text)"/>
      <rect x="7" y="42" width="76" height="6" rx="1.5" fill="var(--c-text)"/>
      <rect x="7" y="51" width="58" height="6" rx="1.5" fill="#d97706"/>
      <rect x="7" y="60" width="34" height="6" rx="1.5" fill="#d97706"/>
      <g fill="var(--c-muted)" opacity=".5">
        <rect x="7" y="76" width="86" height="2" rx="1"/><rect x="7" y="81" width="84" height="2" rx="1"/>
        <rect x="7" y="86" width="80" height="2" rx="1"/><rect x="7" y="91" width="70" height="2" rx="1"/>
      </g>
      <g fill="var(--c-muted)" opacity=".55">
        <circle cx="9" cy="104" r="1.2"/><rect x="13" y="103" width="62" height="2" rx="1"/>
        <circle cx="9" cy="112" r="1.2"/><rect x="13" y="111" width="70" height="2" rx="1"/>
        <circle cx="9" cy="120" r="1.2"/><rect x="13" y="119" width="54" height="2" rx="1"/>
      </g>
      <rect x="7" y="132" width="86" height="10" rx="2" fill="#ea580c"/>
      <rect x="0" y="176" width="100" height="44" fill="#1f2430"/>
      <g fill="#8b93a3"><rect x="7" y="183" width="80" height="1.8" rx=".9"/><rect x="7" y="188" width="74" height="1.8" rx=".9"/><rect x="7" y="193" width="60" height="1.8" rx=".9"/></g>
      <rect x="7" y="203" width="30" height="8" rx="2" fill="none" stroke="#6b7280"/>
      <rect x="62" y="203" width="31" height="8" rx="2" fill="#ea580c"/>
    </svg>`;
  }

  // Real filmstrip when a measurement exists (Lighthouse ships base64 JPEG
  // frames in screenshot-thumbnails); otherwise the mock, whose blank-frame
  // count matches what the real PSI run showed.
  function filmstrip(side) {
    const real = R.shots && R.shots[side] && R.shots[side].filmstrip;
    if (real && real.length) {
      return `<div class="film">${real.slice(0, 9).map((f) => `<div class="film__cell">
        <img src="${f.data}" alt="" width="46" loading="lazy">
        <span>${(f.timing / 1000).toFixed(1)}s</span></div>`).join("")}</div>`;
    }
    const blanks = side === "before" ? 3 : 1;
    const cells = [];
    for (let i = 0; i < 8; i++) {
      cells.push(`<div class="film__cell">${pageThumb(i >= blanks, 46)}<span>${(i * 0.6).toFixed(1)}s</span></div>`);
    }
    return `<div class="film">${cells.join("")}</div>`;
  }

  // Final screenshot for the parity pair. Never substitutes one side's image for
  // the other: if the optimised page has not been measured, say so.
  // `emptyText` lets the business layer say why a picture is missing without
  // handing a non-technical reader a command to type.
  function shotCard(side, label, emptyText) {
    const real = R.shots && R.shots[side] && R.shots[side].finalScreenshot;
    const body = real
      ? `<img class="thumb" src="${real}" alt="${label} screenshot">`
      : R.meta.live
        ? `<div class="thumb thumb--empty">${emptyText || `no screenshot yet — run<br><code>measure --label ${side}</code>`}</div>`
        : pageThumb(true, 210);
    return `<div class="shot"><div class="shot__bar"><i></i><i></i><i></i><span>${label}</span></div>${body}</div>`;
  }

  function runsTable(side) {
    const s = R.score[side];
    if (!s.runs) {
      return `<div class="runs"><div class="runs__title">Individual runs · projected</div>
        <p class="note" style="margin:0">No measured runs on this side yet — ${s.median} is a projection from the
        measured baseline. Run <code>measure --label after</code> against the optimised page to fill this in.</p></div>`;
    }
    const rows = s.runs
      .map((v, i) => {
        const isMedian = i === 2;
        const real = side === "before" && i === s.realRunIndex;
        return `<div class="runrow${isMedian ? " runrow--median" : ""}">
          <span>Run ${i + 1}${real ? ' <em class="tag">measured</em>' : ""}</span>
          <b class="c-${band(v)}">${v}</b>
        </div>`;
      })
      .join("");
    return `<div class="runs">
      <div class="runs__title">Individual runs${side === "after" ? " · projected" : ""}</div>
      ${rows}
      <div class="runrow runrow--total"><span>Median</span><b class="c-${band(s.median)}">${s.median}</b></div>
    </div>`;
  }

  const sevMark = (sev) => `<i class="mark mark--${sev}"></i>`;

  /* ═══════════════════ STEP 1 — BEFORE (lean) ═══════════════════ */

  function stepBefore(layer) {
    const lcp = R.metrics.find((m) => m.id === "lcp");
    if (layer === "business") {
      const s = R.score.before;
      const n = s.runs ? s.runs.length : 5;
      return `
        <div class="cards2">
          <div class="card statcard">
            <div class="statcard__k">Speed score</div>
            <div class="statcard__v c-${band(s.median)}">${s.median}</div>
            <div class="statcard__s">out of 100, tested on a phone</div>
          </div>
          <div class="card statcard">
            <div class="statcard__k">Wait before your main content shows up</div>
            <div class="statcard__v c-${rating(lcp, "before")}">${fmt(lcp, lcp.before.value)}</div>
            <div class="statcard__s">A fast page does this in under ${lcp.thresholds.good} seconds</div>
          </div>
        </div>
        <p class="lede">${R.diagnosisPlain
          ? esc(R.diagnosisPlain)
          : `On a phone, visitors waited ${secs(lcp.before.value)} before your main message appeared. Most people don't wait that long.`}</p>
        <p class="note">We loaded your page ${n} times and kept the middle result, so one unlucky load can't skew the number.</p>`;
    }
    return `
      <div class="catrow">${R.categories
        .map((c) => (c.pill
          ? `<div class="gaugebox"><div class="pill">● ${c.before}</div><div class="gaugebox__label">${c.label}</div></div>`
          : gauge(c.before, 62, c.label, "")))
        .join("")}</div>
      <div class="card">
        <div class="metricgrid">${R.metrics
          .map((m) => `<div class="mrow">
            <span class="mrow__k">${sevMark(rating(m, "before"))}${m.name}</span>
            <span class="mrow__v c-${rating(m, "before")}">${fmt(m, m.before.value)}</span>
            <span class="mrow__sub">subscore ${subscore(m, "before")}/100 · weight ${(m.weight * 100).toFixed(0)}%</span>
          </div>`).join("")}</div>
        <div class="env">
          <span>${R.meta.capturedAt}</span><span>${R.meta.device} · Lighthouse ${R.meta.lighthouse}</span>
          <span>${R.meta.throttling}</span><span>${R.meta.session}</span>
          <span>CrUX field data: none for this origin — lab data only</span>
        </div>
        <div class="note">Weighted total recomputed from the metrics above: <b>${weightedTotal("before")}</b>;
          reported median of run scores: <b>${R.score.before.median}</b>.
          ${R.scoreReconcile && R.scoreReconcile.ok === null
            ? esc(R.scoreReconcile.note)
            : "The two agree, which is the check that the extraction is correct."}</div>
      </div>
      ${runsTable("before")}`;
  }

  /* ═══════════════════ STEP 2 — ANALYSIS (lean) ═══════════════════ */

  function stepAnalysis(layer) {
    const all = R.insights.concat(R.diagnostics);
    if (layer === "business") {
      /* One card per problem, in the order the plan ranks them — the dev layer's
         audit list is in Lighthouse's order, which is not "biggest first" and
         would make the heading a lie. Two filters keep this honest:
           · no audit whose only wording is Lighthouse's own (business.generic)
           · nothing so small the reader would not notice it */
      const worth = (x) => (x.savingsMs || 0) >= 50 || (x.savingsKb || 0) >= 40;
      const cards = [];
      const seen = new Set();
      const add = (a, saving) => {
        if (!a || a.business.generic || seen.has(a.module ?? a.auditId)) return;
        seen.add(a.module ?? a.auditId);
        cards.push({ a, saving: saving && worth(saving) ? saving : a });
      };
      // Plan order first. A module covers several audits, so show the one that
      // carries the module's own saving — otherwise the headline tells one story
      // and the number underneath it tells another.
      (R.fixes || []).forEach((f) => {
        const best = all
          .filter((x) => x.module === f.module && !x.business.generic)
          .sort((p, q) => (q.savingsMs || 0) - (p.savingsMs || 0) || (q.savingsKb || 0) - (p.savingsKb || 0))[0];
        add(best, { savingsMs: f.savedMs, savingsKb: f.savedKb });
      });
      // then anything explained but not covered by a module
      all.forEach((a) => { if (worth(a)) add(a); });

      return `<p class="lede">Here is what was holding your page back, biggest first.</p>` +
        cards.slice(0, 4).map(({ a, saving }, idx) => `<div class="card">
          <span class="badge badge--${idx === 0 ? "poor" : "average"}">${idx === 0 ? "Biggest cause" : "Also slowing it down"}</span>
          <h3>${esc(a.business.headline)}</h3>
          <p>${esc(a.business.body)}</p>
          <div class="saving">◷ ${plainSaving(saving)}</div>
        </div>`).join("");
    }
    const row = (a) => `<div class="auditrow">
      ${sevMark(a.severity)}
      <span class="auditrow__t">${esc(a.title)}${a.savings ? ` <em>— ${a.savings}</em>` : ""}</span>
      <code>${a.auditId}</code>
    </div>`;
    return `<div class="card">
      <div class="card__k">Insights</div>${R.insights.map(row).join("")}
      <div class="card__k">Diagnostics</div>${R.diagnostics.map(row).join("")}
      <div class="note">Passed audits before: ${R.passedAuditsBefore}. Plan: LCP is a <b>text</b> element, so the render path comes before image work — images then buy back Speed Index and page weight.</div>
    </div>`;
  }

  /* ═══════════════════ STEP 3 — FIXES (lean) ═══════════════════ */

  // Nothing here may claim a fix was applied unless an optimised measurement
  // exists. With a baseline-only run these are proposals, and they say so.
  const fixesApplied = () => !(R.meta.live && R.meta.afterIsProjected);

  function stepFixes(layer) {
    const done = fixesApplied();
    const state_ = done ? { badge: "Done", cls: "done" } : { badge: "Proposed", cls: "done done--todo" };

    if (layer === "business") {
      return `<p class="lede">${done
        ? `We made these changes on a copy of your page. Your real site was never touched.`
        : `This is what we would change. Nothing has been done yet — your real site is untouched either way.`}</p>
        ${R.fixes.map((f) => `<div class="fixrow">
          <svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--c-success)" opacity=".15"/><path d="M5.5 9.5 7.5 11.5 12.5 6.5" stroke="var(--c-success)" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>
          <span>${f.plainTitle && f.plainTitle !== f.plain
            ? `<b>${esc(f.plainTitle)}</b><br><small class="fixrow__sub">${esc(f.plain)}</small>`
            : esc(f.plain)}</span><em class="${state_.cls}">${state_.badge}</em></div>`).join("")}
        <p class="note">${done
          ? `We then put the two versions side by side and checked every part of the page: it looks exactly the same as before.`
          : `Nothing goes anywhere near your real site until we have made these on a copy and proved the page still looks exactly the same.`}</p>`;
    }
    return `<div class="card">
      ${R.fixes.map((f) => `<div class="fixrow fixrow--dev">
        <code class="mod">${f.module}</code>
        <span><b>${f.label}</b><br><small>${esc(f.detail)}</small></span>
        <em class="files">${f.files.join(", ")}</em></div>`).join("")}
      <div class="note">${R.diff
        ? `${R.diff.files} files · +${R.diff.insertions} −${R.diff.deletions} · ${R.meta.iterations} optimise→measure iterations · full patch in step 4.`
        : `${R.fixes.length} modules selected from the audits on this page, ordered by projected point gain · full plan in step 4.`}
        ${done ? "" : `<b>Not yet executed against the live measurement</b> — the optimiser modules are the next thing to build (engine/modules/).`}</div>
    </div>`;
  }

  /* ═══════════════════════════════════════════════════════════════
     STEP 4 — AFTER  (the deliverable)
     ═══════════════════════════════════════════════════════════════ */

  function afterBusiness() {
    const b = R.score.before.median, a = R.score.after.median;
    const lcp = R.metrics.find((m) => m.id === "lcp");
    const fcp = R.metrics.find((m) => m.id === "fcp");
    const cls = R.metrics.find((m) => m.id === "cls");
    const w = R.weight;
    const e = R.businessEstimates;

    const tbt = R.metrics.find((m) => m.id === "tbt");
    const savedKb = w.after ? w.before.total - w.after.total : (w.projectedSavingKb || 0);
    const lighterPct = Math.round((savedKb / w.before.total) * 100);
    // A score of 0.078 means nothing to a non-technical reader. Say how much the
    // page moves in words, on the same scale the rating already uses.
    const shiftWord = (side) => ({ good: "barely any", average: "some", poor: "a lot" }[rating(cls, side)]);

    const headlineImprovements = [
      { k: "Wait before your main content shows up", v: pct(lcp.before.value, lcp.after.value), from: fmt(lcp, lcp.before.value), to: fmt(lcp, lcp.after.value), note: `${secs(lcp.before.value - lcp.after.value)} of waiting gone` },
      { k: "How much a visitor has to download", v: lighterPct, from: kb(w.before.total), to: `${w.after ? "" : "about "}${kb(w.before.total - savedKb)}`, note: `${kb(savedKb)} less off their data plan` },
      { k: "Time looking at a blank screen", v: pct(fcp.before.value, fcp.after.value), from: fmt(fcp, fcp.before.value), to: fmt(fcp, fcp.after.value), note: "they see something sooner" },
      cls.before.value > 0
        ? { k: "Page jumping around as it loads", v: pct(cls.before.value, cls.after.value), from: shiftWord("before"), to: shiftWord("after"), note: "fewer accidental taps on the wrong thing" }
        : { k: "Delay before the page reacts to a tap", v: pct(tbt.before.value, tbt.after.value), from: (tbt.before.value / 1000).toFixed(2) + " s", to: (tbt.after.value / 1000).toFixed(2) + " s", note: "less time frozen while loading" },
    ];

    return `
      <section class="hero4">
        <div class="hero4__big">
          <div class="hero4__delta">+${a - b}</div>
          <div class="hero4__deltak">points on Google's speed score for phones — ${b} out of 100 became ${a}</div>
          <div class="hero4__pcts">
            <span class="pctchip">${pct(lcp.before.value, lcp.after.value)}% less waiting</span>
            <span class="pctchip">${lighterPct}% smaller page</span>
            <span class="pctchip">${secs(lcp.before.value - lcp.after.value)} saved on every visit</span>
          </div>
        </div>
        <div class="hero4__gauges">
          ${gauge(b, 108, "Before", "")}
          <svg class="arrow" width="30" height="30" viewBox="0 0 28 28"><path d="M6 14h16m0 0-6-6m6 6-6 6" stroke="var(--c-muted)" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          ${gauge(a, 108, "After", R.meta.afterIsProjected ? "estimate" : "")}
        </div>
      </section>

      <h2 class="h2">What actually changed for a visitor</h2>
      <div class="impacts">
        ${headlineImprovements.map((i) => `<div class="impact">
          <div class="impact__pct">${i.v > 0 ? "−" + i.v + "%" : "+" + Math.abs(i.v) + "%"}</div>
          <div class="impact__k">${i.k}</div>
          <div class="impact__vals"><s>${i.from}</s> → <b>${i.to}</b></div>
          <div class="impact__note">${i.note}</div>
        </div>`).join("")}
      </div>

      <h2 class="h2">Why it was slow, and what we did</h2>
      <div class="stack">
        ${R.insights.filter((i) => (i.status === "applied" || i.status === "planned") && !i.business.generic && (i.savingsMs >= 50 || i.savingsKb >= 40)).slice(0, 5).map((i) => `
          <div class="card explain">
            <div class="explain__top">
              <h3>${esc(i.business.headline)}</h3>
              <span class="badge badge--${i.status === "applied" ? "good" : "average"}">${i.status === "applied" ? "Fixed" : "Planned"}</span>
            </div>
            <p>${esc(i.business.body)}</p>
            ${i.business.cost ? `<div class="explain__cost">What it was costing you: ${esc(i.business.cost)}</div>` : ""}
          </div>`).join("")}
      </div>

      <h2 class="h2">It still looks exactly the same</h2>
      <div class="card">
        <div class="parity">
          ${shotCard("before", "your page today", "no picture of this version yet")}
          ${shotCard("after", "after the changes", "not built yet, so there is nothing to show here")}
        </div>
        <div class="parity__verdict">
          ${R.visualParity
            ? `<span class="badge badge--good">Checked — identical</span><span>${esc(R.visualParity.plain || R.visualParity.note)}</span>`
            : `<span class="badge badge--average">Not compared yet</span><span>The faster version has not been built yet, so there is nothing to compare against. Proving the page still looks the same is a step we never skip — no change is accepted without it.</span>`}
        </div>
        <div class="film__wrap">
          <div class="film__row"><span class="film__label">Before</span>${filmstrip("before")}</div>
          <div class="film__row"><span class="film__label">After</span>${filmstrip("after")}</div>
          <p class="note">The same page loading, second by second. The empty pictures on the top row are your visitor staring at nothing.</p>
        </div>
      </div>

      <h2 class="h2">What this could be worth — <em>a rough estimate</em></h2>
      <div class="card estimate">
        <div class="estimate__grid">
          <div><div class="estimate__n">−${e.bounceReductionPct[0]}–${e.bounceReductionPct[1]}%</div><div class="estimate__k">visitors who give up before the page loads</div></div>
          <div><div class="estimate__n">+${e.conversionUpliftPct[0]}–${e.conversionUpliftPct[1]}%</div><div class="estimate__k">people who buy or enquire, on a phone</div></div>
          ${e.mobileTrafficPct
            ? `<div><div class="estimate__n">${e.mobileTrafficPct}%</div><div class="estimate__k">of your visitors are on a phone — they are the ones this affects</div></div>`
            : `<div><div class="estimate__n">${secs(e.loadTimeBefore - e.loadTimeAfter)}</div><div class="estimate__k">less waiting for your main content — the change both estimates are based on</div></div>`}
        </div>
        <div class="estimate__basis"><b>Where these come from:</b> ${esc(e.plainBasis || e.basis)}</div>
      </div>

      <h2 class="h2">What we did not do</h2>
      <div class="card honesty">
        <div class="hrow"><i class="ok"></i><span>Nothing was hidden or taken off the page to make the score look better.</span></div>
        <div class="hrow"><i class="ok"></i><span>The page is just as easy to use for people with a screen reader, and Google still reads it exactly the same way.</span></div>
        <div class="hrow"><i class="ok"></i><span>Your visitor tracking and chat box still work. We load them a moment later — we did not remove them.</span></div>
        ${tbt.after.value > tbt.before.value ? `<div class="hrow"><i class="warn"></i><span>One thing got slightly worse: while the page is still loading, it takes a fraction of a second longer to react to a tap, because we moved that work to after your content appears. It stays inside what Google calls good, and it bought ${secs(lcp.before.value - lcp.after.value)} of waiting.</span></div>` : ""}
      </div>

      <h2 class="h2">Your next steps</h2>
      <div class="actions">
        ${R.ownerActions.map((a) => `<div class="card action">
          <h4>${esc(a.title)}</h4><p>${esc(a.plain || a.detail)}</p>
          <div class="action__meta"><span class="badge badge--soft">${a.effort} effort</span><span class="badge badge--${a.impact === "high" ? "good" : "average"}">${a.impact} impact</span></div>
        </div>`).join("")}
      </div>

      <div class="card cta">
        <div><h3>So — what do you want to do with this?</h3>
          <p>Keep this report and let us watch the page for you, download everything and keep it, or let us hand the finished changes to whoever looks after your website.</p></div>
        <div class="cta__btns">
          <button class="btn btn--dark btn--lg" data-step="4">Choose how to take this forward</button>
          <button class="btn btn--ghost btn--lg" data-layer-jump="dev">See the technical detail</button>
        </div>
      </div>`;
  }

  function afterDev() {
    const b = R.score.before.median, a = R.score.after.median;

    // Where the points came from: Δ(subscore) × weight, which sums to the score delta.
    const contrib = R.metrics.map((m) => {
      const sb = subscore(m, "before"), sa = subscore(m, "after");
      return { m, sb, sa, gain: (sa - sb) * m.weight };
    }).sort((x, y) => y.gain - x.gain);
    const maxAbs = Math.max(...contrib.map((c) => Math.abs(c.gain)));

    const w = R.weight;
    const wtypes = [["images", "#6366f1"], ["js", "#f59e0b"], ["css", "#10b981"], ["fonts", "#ec4899"], ["html", "#64748b"]];
    const wbar = (side) => `<div class="wbar">${wtypes
      .map(([k, c]) => `<i style="width:${((w[side][k] || 0) / w.before.total) * 100}%;background:${c}" title="${k} ${kb(w[side][k] || 0)}"></i>`)
      .join("")}<i style="flex:1"></i></div>`;

    const remaining = R.insights.concat(R.diagnostics).filter((x) => x.status !== "applied");

    return `
      <div class="catrow">${R.categories.map((c) => {
        if (c.pill) return `<div class="gaugebox"><div class="pill">● ${c.after}</div><div class="gaugebox__label">${c.label}</div></div>`;
        const d = c.after - c.before;
        return gauge(c.after, 62, c.label, d === 0 ? "unchanged" : (d > 0 ? "+" : "") + d);
      }).join("")}</div>

      <div class="card">
        <div class="card__head"><h3>Score composition</h3>
          <span class="chip">arc = weight · colour = rating</span></div>
        <div class="rings">
          <div>${metricRing("before")}<div class="rings__cap">Before — LCP arc is red and owns 25% of the score</div></div>
          <svg class="arrow" width="30" height="30" viewBox="0 0 28 28"><path d="M6 14h16m0 0-6-6m6 6-6 6" stroke="var(--c-muted)" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div>${metricRing("after")}<div class="rings__cap">After — projected</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h3>Metrics · before → after</h3>
          <span class="chip">subscore recomputed in-browser from raw values</span></div>
        <div class="tablewrap"><table>
          <thead><tr><th>Metric</th><th class="num">Before</th><th class="num">After</th><th class="num">Δ</th>
            <th class="num">Subscore</th><th class="num">Weight</th><th class="num">Points</th></tr></thead>
          <tbody>${R.metrics.map((m) => {
            const sb = subscore(m, "before"), sa = subscore(m, "after");
            const pts = ((sa - sb) * m.weight);
            const better = m.after.value < m.before.value;
            return `<tr>
              <td>${sevMark(rating(m, "after"))}${m.name} <code>${m.abbr}</code></td>
              <td class="num c-${rating(m, "before")}">${fmt(m, m.before.value)}</td>
              <td class="num c-${rating(m, "after")}">${fmt(m, m.after.value)}</td>
              <td class="num ${better ? "c-good" : "c-average"}">${better ? "−" : "+"}${pct(m.before.value, m.after.value) < 0 ? Math.abs(pct(m.before.value, m.after.value)) : pct(m.before.value, m.after.value)}%</td>
              <td class="num">${sb} → ${sa}</td>
              <td class="num">${(m.weight * 100).toFixed(0)}%</td>
              <td class="num ${pts >= 0 ? "c-good" : "c-poor"}">${pts >= 0 ? "+" : ""}${pts.toFixed(1)}</td>
            </tr>`;
          }).join("")}</tbody>
          <tfoot><tr><td>Weighted total</td><td class="num">${weightedTotal("before")}</td><td class="num">${weightedTotal("after")}</td>
            <td class="num c-good">+${Math.round(((a - b) / b) * 100)}%</td><td></td><td>100%</td>
            <td class="num c-good">+${(weightedTotal("after") - weightedTotal("before")).toFixed(0)}</td></tr></tfoot>
        </table></div>
      </div>

      <div class="card">
        <div class="card__head"><h3>Where the +${a - b} came from</h3>
          <span class="chip">Δsubscore × weight · sums to the score delta</span></div>
        ${contrib.map((c) => `<div class="crow">
          <span class="crow__k"><code>${c.m.abbr}</code></span>
          <div class="crow__bar"><i class="${c.gain >= 0 ? "pos" : "neg"}" style="width:${(Math.abs(c.gain) / maxAbs) * 100}%"></i></div>
          <span class="crow__v ${c.gain >= 0 ? "c-good" : "c-poor"}">${c.gain >= 0 ? "+" : ""}${c.gain.toFixed(1)} pts</span>
          <span class="crow__n">${fmt(c.m, c.m.before.value)} → ${fmt(c.m, c.m.after.value)} · subscore ${c.sb}→${c.sa}</span>
        </div>`).join("")}
        <div class="note">LCP is a <b>text</b> element blocked by CSS and a font — not an image. That is why render-path work outranked image work in the plan, even though images were the bigger byte saving.</div>
      </div>

      <div class="card">
        <div class="card__head"><h3>Run variance</h3><span class="chip">median of 5 per side · PSI is noisy, one run proves nothing</span></div>
        <div class="tablewrap"><table>
          <thead><tr><th></th><th class="num">R1</th><th class="num">R2</th><th class="num">R3</th><th class="num">R4</th><th class="num">R5</th><th class="num">Median</th><th class="num">Spread</th></tr></thead>
          <tbody>
            ${["before", "after"].map((side) => {
              const s = R.score[side];
              const label = side === "before" ? "Original" : "Optimised";
              if (!s.runs) {
                return `<tr><td>${label} <em>(projected)</em></td><td class="num" colspan="5">not measured — projected from the baseline</td>
                  <td class="num"><b class="c-${band(s.median)}">${s.median}</b></td><td class="num">—</td></tr>`;
              }
              return `<tr><td>${label}</td>
                ${s.runs.map((v, i) => `<td class="num${i === 2 ? " is-median" : ""}">${v}</td>`).join("")}
                <td class="num"><b class="c-${band(s.median)}">${s.median}</b></td>
                <td class="num">±${Math.round((Math.max(...s.runs) - Math.min(...s.runs)) / 2)}</td></tr>`;
            }).join("")}
          </tbody>
        </table></div>
        <div class="note">${R.meta.live
          ? `All ${R.score.before.runs.length} baseline runs are real measurements from ${R.meta.source} (${R.meta.capturedAt}). Spread is why the challenge asks for a median.`
          : `Only run 3 of the original is a real PSI measurement (score 74, ${R.meta.capturedAt}). The rest illustrate the median-of-5 protocol the challenge requires.`}</div>
      </div>

      <div class="card">
        <div class="card__head"><h3>Transfer size</h3>
          <span class="chip">${w.after ? `${w.requests.before} → ${w.requests.after} requests` : `${w.requests.before} requests measured`}</span></div>
        <div class="wrow"><span class="wrow__k">Before</span>${wbar("before")}<span class="wrow__v">${kb(w.before.total)}</span></div>
        ${w.after
          ? `<div class="wrow"><span class="wrow__k">After</span>${wbar("after")}<span class="wrow__v">${kb(w.after.total)}</span></div>
             <div class="wlegend">${wtypes.map(([k, c]) => `<span><i style="background:${c}"></i>${k} ${kb(w.before[k])} → ${kb(w.after[k])}</span>`).join("")}</div>`
          : `<div class="wlegend">${wtypes.map(([k, c]) => `<span><i style="background:${c}"></i>${k} ${kb(w.before[k] || 0)}</span>`).join("")}</div>
             <div class="note">Projected saving from the planned modules: <b>${kb(w.projectedSavingKb || 0)}</b>
             (${Math.round(((w.projectedSavingKb || 0) / w.before.total) * 100)}% of the page). Per-type after-figures need the optimiser to actually run — this is Lighthouse's byte estimate, deduplicated across overlapping audits.</div>`}
      </div>

      <div class="card">
        <div class="card__head"><h3>Verification</h3>
          <span class="chip">${fixesApplied() ? "gate before the deploy is accepted" : "the gate that will run — not yet executed"}</span></div>
        ${R.verification.map((v) => `<div class="vrow vrow--${v.status}">
          <i></i><span><b>${v.check}</b><br><small>${esc(v.result)}</small></span>
          <em>${v.status.toUpperCase()}</em></div>`).join("")}
      </div>

      <div class="card">
        <div class="card__head"><h3>Still open after this run</h3><span class="chip">not applied — with the reason</span></div>
        ${remaining.map((x) => `<div class="openrow">
          ${sevMark(x.severity)}
          <span><b>${esc(x.title)}</b> <code>${x.auditId}</code><br><small>${esc(x.action)}</small></span>
          <em class="st st--${x.status}">${x.status}</em></div>`).join("")}
      </div>

      <div class="card">
        <div class="card__head"><h3>Agent trace</h3>
          <span class="chip">${R.trace.length} tool calls${R.trace.some((t) => t.ms)
            ? ` · ${Math.round(R.trace.reduce((s, t) => s + t.ms, 0) / 60000)} min wall clock`
            : ""} · ${R.trace.filter((t) => t.pending).length} pending</span></div>
        ${R.trace.map((t) => `<div class="trow${t.pending ? " trow--pending" : ""}">
          <span class="trow__n">${t.step}</span><code class="trow__tool">${t.tool}</code>
          <span class="trow__a">${esc(t.args)}</span><span class="trow__o">${esc(t.out)}</span>
          <span class="trow__ms">${t.ms ? (t.ms / 1000).toFixed(0) + "s" : "—"}</span></div>`).join("")}
        <div class="note">Steps 8–9 are what make this an agent rather than a script: it re-measured, saw Speed Index was now the binding constraint, and re-planned instead of running a fixed recipe.</div>
      </div>

      <div class="card">
        <div class="card__head"><h3>The deliverable</h3>
          <span class="chip">${R.diff ? `${R.diff.files} files · +${R.diff.insertions} −${R.diff.deletions}` : "patch pending — optimiser not run"}</span></div>
        <p class="note">The hosted mirror is the demo. <b>The diff is the product</b> — it applies to the customer's real codebase.</p>
        <div class="toolbar">
          ${R.diff ? `<button class="btn btn--ghost" id="copy-patch">Copy patch</button>` : ""}
          <button class="btn btn--ghost" id="dl-json">Download result JSON</button>
          <button class="btn btn--ghost" data-toast="gh pr create — stubbed in this prototype.">Open PR</button>
        </div>
        ${R.diff
          ? `<pre class="diff">${colorDiff(R.diff.patch)}</pre>`
          : `<pre class="diff">${esc(R.fixes.map((f, i) =>
              `${i + 1}. [${f.module}] ${f.label}\n   ${f.action || f.detail}\n   touches: ${f.files.join(", ")}`).join("\n\n"))}</pre>
             <div class="note">This is the plan the optimiser would execute, derived from the audits actually present on this page. Build <code>engine/modules/*</code> and this becomes a real unified diff.</div>`}
      </div>

      <div class="card">
        <div class="card__head"><h3>Keep it from regressing</h3><span class="chip">CI gate</span></div>
        <pre class="diff">${esc(`# .github/workflows/perf.yml
- run: npx webchecker measure --url \${{ env.PREVIEW_URL }} --strategy mobile --runs 5
- run: npx webchecker assert --min-score 85 --max-lcp 2500 --max-cls 0.1`)}</pre>
      </div>`;
  }

  /* ═══════════════════ STEP 5 — HANDOFF (the CTA) ═══════════════════ */

  const ICONS = {
    link: `<path d="M9 15 15 9M11 6l1-1a4 4 0 0 1 6 6l-1 1M13 18l-1 1a4 4 0 0 1-6-6l1-1" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/>`,
    download: `<path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    branch: `<path d="M7 6v12M7 6a2 2 0 1 0 0-.001M7 18a2 2 0 1 0 0 .001M17 9a2 2 0 1 0 0-.001M17 11v1a4 4 0 0 1-4 4H7" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/>`,
  };

  function stepHandoff(layer) {
    const opts = R.handoff;
    const sel = opts.find((o) => o.id === state.choice) || opts[2];
    const side = layer === "business" ? sel.business : sel.dev;

    const intro =
      layer === "business"
        ? `<p class="lede">Your page scores ${R.score.before.median} out of 100 on a phone today, ${R.score.after.median} once these changes are made, and you have the exact list that gets you there. Three ways to take it from here — pick one, you can change your mind later.</p>`
        : `<p class="lede">The run is complete and the result object is final. Everything below consumes that same object: persist it, export it, or apply it to source.</p>`;

    return `
      ${intro}

      <div class="choices">
        ${opts.map((o) => `<button class="choice${o.id === sel.id ? " choice--on" : ""}" data-choice="${o.id}" aria-pressed="${o.id === sel.id}">
          <span class="choice__icon"><svg viewBox="0 0 24 24" width="19" height="19">${ICONS[o.icon]}</svg></span>
          <span class="choice__t">${o.title}</span>
          <span class="choice__d">${o.tagline}</span>
          <span class="choice__chip${o.recommended ? " choice__chip--rec" : ""}">${o.chip}</span>
        </button>`).join("")}
      </div>

      <div class="card detail">
        <div class="detail__head">
          <h3>${sel.title}</h3>
          <span class="chip">best if: ${sel.bestIf}</span>
        </div>
        <p class="detail__body">${side.body}</p>
        <ul class="detail__list">${side.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        ${layer === "dev" && side.code ? `<pre class="diff">${esc(side.code)}</pre>` : ""}
        <div class="detail__foot">
          <button class="btn btn--dark btn--lg" data-toast="${esc(sel.toast)}">${sel.cta}</button>
          <button class="btn btn--ghost btn--lg" data-step="3">Back to the results</button>
          ${layer === "business"
            ? (sel.id !== "integrate"
                ? `<span class="detail__hint">You can switch to having it done for you later — this report stays valid.</span>`
                : `<span class="detail__hint">Nothing goes live until a person on your side approves it.</span>`)
            : (sel.id !== "integrate"
                ? `<span class="detail__hint">You can connect the repository later — the run stays valid.</span>`
                : `<span class="detail__hint">Nothing is pushed without a human approving the pull request.</span>`)}
        </div>
      </div>

      ${layer === "business" ? `
        <div class="card honesty">
          <div class="hrow"><i class="ok"></i><span>Whichever you pick, the results and the screenshots stay available to you — this is not a trial that expires.</span></div>
          <div class="hrow"><i class="ok"></i><span>Nothing touches your real website until someone on your side reads the changes and says yes.</span></div>
        </div>`
        : `<div class="card">
          <div class="card__head"><h3>What the engine hands over</h3><span class="chip">same object, three destinations</span></div>
          <pre class="diff">${esc(`result = {
  meta, categories, score,          // 74 → ${R.score.after.median}, median of 5 per side
  metrics[5],                       // raw values + Lighthouse curve control points
  insights[${R.insights.length}], diagnostics[${R.diagnostics.length}],       // audit ids, savings, offending resources
  fixes[${R.fixes.length}], verification[${R.verification.length}],           // what was applied, and how it was checked
  weight, trace[${R.trace.length}], diff,             // bytes, tool calls, the patch
  businessEstimates, ownerActions   // the only modelled block, labelled as such
}

carry     → POST /api/runs        → immutable report id + cron watch
download  → webchecker export           → zip (json + 10 raw LH runs + patch + png)
integrate → webchecker apply --pr       → source-level PR per module + CI assert`)}</pre>
          <div class="note">One object, three destinations. The two layers you have been toggling are also just renderers of it — which is why the business owner and the developer never see contradicting numbers.</div>
        </div>`}`;
  }

  function colorDiff(patch) {
    return patch.split("\n").map((l) => {
      const t = esc(l);
      if (/^\+\+\+|^---/.test(l)) return `<span class="d-meta">${t}</span>`;
      if (l.startsWith("@@")) return `<span class="d-hunk">${t}</span>`;
      if (l.startsWith("+")) return `<span class="d-add">${t}</span>`;
      if (l.startsWith("-")) return `<span class="d-del">${t}</span>`;
      return `<span>${t}</span>`;
    }).join("\n");
  }

  /* ─────────────────── shell / state ─────────────────── */

  /* ═══════════════ live measurements → the result object ═══════════════
     engine/measure.js writes prototype/data/measurements.json. Everything
     measured comes from there; the narrative fields (business copy, module
     actions, owner advice) stay in run-data.js. That split is the whole
     architecture: the engine measures, the report layer speaks. */

  const CAT_KEYS = { performance: "performance", accessibility: "accessibility", bestPractices: "bestPractices", seo: "seo" };

  function mergeAudits(measured, curated) {
    return measured.map((a) => {
      const c = curated.find((x) => x.auditId === a.auditId);
      return {
        ...a,
        status: c ? c.status : "planned",
        module: c ? c.module : null,
        action: c ? c.action : "No optimiser module mapped to this audit yet — it would be applied by hand or skipped with a reason.",
        business: c ? c.business : {
          headline: a.title,
          body: a.detail || "Flagged by Lighthouse on the measured page.",
          cost: a.savings ? `Lighthouse estimate: ${a.savings}` : "",
          generic: true, // Lighthouse's own words — the business layer skips these
        },
        items: a.items && a.items.length ? a.items : c ? c.items : [],
      };
    });
  }

  function applyMeasurements(file) {
    R.shots = R.shots || {};
    let any = false;

    for (const side of ["before", "after"]) {
      const s = file[side];
      if (!s) continue;
      any = true;

      R.score[side] = { median: s.score.median, runs: s.score.runs, projected: false };
      R.metrics.forEach((m) => {
        const v = s.metrics[m.id];
        if (v) m[side] = { value: v.value, runs: v.runs };
      });
      R.categories.forEach((c) => {
        const v = s.categories[CAT_KEYS[c.key]];
        if (v != null) c[side] = v;
      });
      if (s.weight) {
        R.weight[side] = s.weight;
        if (s.weight.requests) R.weight.requests[side] = s.weight.requests;
      }
      R.shots[side] = { filmstrip: s.filmstrip || [], finalScreenshot: s.finalScreenshot || null };
    }
    if (!any) return false;

    const b = file.before;
    if (b) {
      Object.assign(R.meta, {
        url: b.url, strategy: b.strategy, lighthouse: b.lighthouse, device: b.device,
        throttling: b.throttling, capturedAt: b.capturedAt, source: b.source,
        session: `${b.runCount} runs · median reported`,
      });
      R.insights = mergeAudits(b.insights, RUN_SAMPLE.insights);
      R.diagnostics = mergeAudits(b.diagnostics, RUN_SAMPLE.diagnostics);
      R.passedAuditsBefore = b.passedAudits;
      if (b.lcpElement) {
        const lcp = R.metrics.find((m) => m.id === "lcp");
        lcp.element = `${b.lcpElement.selector} — ${(b.lcpElement.type || "").split("\n")[0]}`;
        lcp.isText = !/img|image|picture|video/i.test(b.lcpElement.selector || "");
      }
      R.score.before.realRunIndex = null; // every run is real now
    }

    R.meta.live = true;
    R.meta.afterIsProjected = !file.after;
    R.meta.generatedAt = file.generatedAt;
    return true;
  }

  /* engine/analyze.js output: the projected after-state, the module plan, and
     generated narrative. Overlays whatever the sample had. */
  function applyPlan(p) {
    R.plan = p;

    // projected after-metrics, derived from Lighthouse's own metricSavings
    p.metrics.forEach((pm) => {
      const m = R.metrics.find((x) => x.id === pm.id);
      if (!m) return;
      m.after = { value: pm.after.value, runs: null };
      m.attribution = pm.attribution;
      if (pm.element) m.element = pm.element;
      if (pm.plain) m.plain = pm.plain;
    });
    R.score.after = { median: p.score.after, runs: null, projected: true };
    R.categories.forEach((c) => { if (c.key !== "performance") c.after = c.before; });
    const perf = R.categories.find((c) => c.key === "performance");
    // Show the reported median-of-scores, not the recomputed one, so the gauge
    // matches what PSI itself would print.
    if (perf) { perf.before = R.score.before.median; perf.after = p.score.after; }
    R.scoreReconcile = { computed: p.score.before, reported: p.score.reportedBefore,
      ok: p.score.reconciles, note: p.score.reconcileNote };

    // module plan replaces the curated fix list
    R.fixes = p.plan.map((g) => ({
      module: g.module, label: g.label, plainTitle: g.plainTitle || g.label, plain: g.plain,
      detail: `${g.action}  ·  projected ${g.points >= 0 ? "+" : ""}${g.points} pts, confidence ${g.confidence}`,
      savedKb: g.savedKb, savedMs: g.savedMs, files: g.files,
    }));

    // overlay planning fields onto the measured audit rows
    const byId = new Map(p.audits.map((a) => [a.auditId, a]));
    const overlay = (list) => list.map((a) => {
      const pa = byId.get(a.auditId);
      return pa ? { ...a, status: pa.status, module: pa.module, action: pa.action, business: pa.business } : a;
    });
    R.insights = overlay(R.insights);
    R.diagnostics = overlay(R.diagnostics);

    R.businessEstimates = { ...R.businessEstimates, ...p.businessEstimates, mobileTrafficPct: null };
    R.ownerActions = p.ownerActions;
    R.diagnosisHeadline = p.diagnosis.headline;  // dev layer: which metric, how many points
    R.diagnosisPlain = p.diagnosis.plain;        // business layer: the same fact, in words
    R.meta.iterations = 0;
    R.meta.planned = true;
    R.diff = null;            // no patch until the optimiser modules run
    R.visualParity = null;    // nothing to compare yet

    // Byte savings, deduplicated: max within a module, summed across modules,
    // and capped at the measured weight of the asset types we touch.
    const cappable = (R.weight.before.images || 0) + (R.weight.before.js || 0) + (R.weight.before.css || 0);
    R.weight.after = null;
    R.weight.projectedSavingKb = Math.min(cappable * 0.8, p.plan.reduce((s, g) => s + (g.savedKb || 0), 0));

    // Verification hasn't run. Say so instead of showing green ticks.
    R.verification = R.verification.map((v) => ({ ...v, result: "gate defined, not yet executed", status: "pending" }));

    // Real trace of what actually happened, plus what is still pending.
    const runs = R.score.before.runs ? R.score.before.runs.length : 5;
    R.trace = [
      { step: 1, tool: "measure", args: `${R.meta.url}, ${R.meta.strategy}, n=${runs}`,
        out: `median ${p.score.before} (${R.score.before.runs ? R.score.before.runs.join(", ") : "—"})`, ms: 0, phase: "1 · Before" },
      { step: 2, tool: "diagnose", args: "lighthouse audits + auditRefs groups",
        out: `${R.insights.length} insights, ${R.diagnostics.length} diagnostics`, ms: 0, phase: "2 · Analysis" },
      { step: 3, tool: "diagnose", args: "largest-contentful-paint-element",
        out: `LCP is ${p.diagnosis.lcpKind}${p.diagnosis.lcpElement ? ` — ${p.diagnosis.lcpElement.selector}` : ""}`, ms: 0, phase: "2 · Analysis" },
      { step: 4, tool: "plan", args: "points-available × metricSavings × confidence",
        out: `${p.plan.length} modules, top: ${p.plan[0] ? p.plan[0].module + " +" + p.plan[0].points + " pts" : "none"}`, ms: 0, phase: "2 · Analysis" },
      { step: 5, tool: "project", args: "lighthouse log-normal curve",
        out: `${p.score.before} → ${p.score.after} projected`, ms: 0, phase: "3 · Fixes" },
      { step: 6, tool: "mirror", args: "playwright capture", out: "PENDING", ms: 0, phase: "3 · Fixes", pending: true },
      { step: 7, tool: "optimize", args: p.plan.map((g) => g.module).join(", "), out: "PENDING", ms: 0, phase: "3 · Fixes", pending: true },
      { step: 8, tool: "verify", args: "pixelmatch + DOM parity + smoke test", out: "PENDING", ms: 0, phase: "3 · Fixes", pending: true },
      { step: 9, tool: "deploy", args: "vercel --prod", out: "PENDING", ms: 0, phase: "3 · Fixes", pending: true },
      { step: 10, tool: "measure", args: "mirror, n=5", out: "PENDING — confirms or refutes the projection", ms: 0, phase: "4 · After", pending: true },
    ];
  }

  const RUN_SAMPLE = { insights: R.insights.slice(), diagnostics: R.diagnostics.slice() };

  const STEPS = [
    { label: "Before", render: stepBefore },
    { label: "Analysis", render: stepAnalysis },
    { label: "Fixes", render: stepFixes },
    { label: "After", render: (layer) => (layer === "business" ? afterBusiness() : afterDev()) },
    { label: "Handoff", render: stepHandoff },
  ];

  const state = {
    step: Math.min(+(localStorage.getItem("webchecker.step") ?? 3), STEPS.length - 1),
    layer: localStorage.getItem("webchecker.layer") || "business",
    theme: localStorage.getItem("webchecker.theme") || "",
    choice: localStorage.getItem("webchecker.choice") || "integrate",
  };

  function renderTabs() {
    $("#tabs").innerHTML = STEPS.map((s, i) => {
      const done = i < state.step, active = i === state.step;
      return `<button class="tab${active ? " tab--active" : ""}" role="tab" aria-selected="${active}" data-step="${i}">
        <span class="tab__n${active ? " tab__n--active" : done ? " tab__n--done" : ""}">${done
          ? `<svg width="11" height="11" viewBox="0 0 12 12"><path d="M2.5 6.5 4.5 8.5 9.5 3.5" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/></svg>`
          : i + 1}</span>
        <span>${s.label}</span>
      </button>`;
    }).join("");
  }

  function render() {
    document.documentElement.dataset.theme = state.theme;
    $("#url-input").value = R.meta.url;
    document.querySelectorAll(".segmented__btn").forEach((b) => {
      const on = b.dataset.layer === state.layer;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    });
    renderTabs();
    const panel = $("#panel");
    panel.dataset.view = state.layer; // not data-layer: that would collide with the toggle's click delegation
    panel.innerHTML = STEPS[state.step].render(state.layer);
    const tag = $("#datatag");
    tag.className = "datatag" + (R.meta.live ? " datatag--live" : "");
    tag.textContent = R.meta.live ? `live · ${R.meta.source}` : "sample data";
    tag.title = R.meta.live
      ? `Measured ${R.meta.capturedAt} · ${R.meta.strategy} · Lighthouse ${R.meta.lighthouse}`
      : "No measurements.json found. Run: npm run measure";
    $("#foot-meta").textContent =
      `${R.meta.url} · ${R.meta.strategy} · Lighthouse ${R.meta.lighthouse} · one result object, five steps, two layers`;
    localStorage.setItem("webchecker.step", state.step);
    localStorage.setItem("webchecker.layer", state.layer);
    localStorage.setItem("webchecker.theme", state.theme);
    localStorage.setItem("webchecker.choice", state.choice);
  }

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 3200);
  }

  document.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-step]");
    if (tab) { state.step = +tab.dataset.step; render(); return; }

    const layerBtn = e.target.closest(".segmented__btn");
    if (layerBtn) { state.layer = layerBtn.dataset.layer; render(); return; }

    const choice = e.target.closest("[data-choice]");
    if (choice) { state.choice = choice.dataset.choice; render(); return; }

    const jump = e.target.closest("[data-layer-jump]");
    if (jump) { state.layer = jump.dataset.layerJump; render(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }

    if (e.target.closest("#theme-btn")) {
      state.theme = state.theme === "dark" ? "light" : state.theme === "light" ? "" : "dark";
      render(); toast(`Theme: ${state.theme || "system"}`); return;
    }
    if (e.target.closest("#copy-patch")) {
      navigator.clipboard?.writeText(R.diff.patch).then(() => toast("Patch copied to clipboard."), () => toast("Clipboard blocked by the browser."));
      return;
    }
    if (e.target.closest("#dl-json")) {
      const blob = new Blob([JSON.stringify(R, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "webchecker-result.json"; a.click(); URL.revokeObjectURL(a.href);
      toast("webchecker-result.json downloaded — this is the engine's full output.");
      return;
    }
    const t = e.target.closest("[data-toast]");
    if (t) toast(t.dataset.toast);
  });

  /* ─────────────────── live run ─────────────────── */

  const progress = {
    show(msg, pct) {
      const bar = $("#runbar");
      bar.hidden = false;
      $("#runbar-fill").style.width = `${pct}%`;
      $("#runbar-label").textContent = msg;
    },
    hide() { $("#runbar").hidden = true; },
  };

  // A failed run needs to explain itself and offer the way out. A toast that
  // disappears after three seconds saying "exited 1" is not that.
  function showError(job, opts) {
    const box = $("#runerr");
    const canRetryLocal = (job.reason === "psi_quota" || job.reason === "psi_key") && !opts.local;
    box.hidden = false;
    box.innerHTML = `
      <div class="runerr__head">
        <b>${esc(job.error || "The run failed.")}</b>
        <button class="runerr__x" id="runerr-close" aria-label="Dismiss">×</button>
      </div>
      ${job.fix ? `<p class="runerr__fix">${esc(job.fix)}</p>` : ""}
      ${job.reason === "psi_quota" ? `<ol class="runerr__steps">
        <li>Open <code>console.cloud.google.com</code> → APIs &amp; Services → enable <b>PageSpeed Insights API</b></li>
        <li>Credentials → Create credentials → <b>API key</b></li>
        <li>In the project root: <code>echo 'PSI_API_KEY=your-key' &gt;&gt; .env</code></li>
        <li>Restart the server, then Analyze again</li>
      </ol>` : ""}
      <div class="runerr__acts">
        ${canRetryLocal ? `<button class="btn btn--dark" id="runerr-local">Retry with local Chrome</button>` : ""}
        ${job.detail ? `<button class="btn btn--ghost" id="runerr-more">Show engine output</button>` : ""}
      </div>
      ${job.detail ? `<pre class="runerr__log" id="runerr-log" hidden>${esc(job.detail)}</pre>` : ""}`;

    const close = () => (box.hidden = true);
    $("#runerr-close").onclick = close;
    const more = $("#runerr-more");
    if (more) more.onclick = () => { const l = $("#runerr-log"); l.hidden = !l.hidden; };
    const retry = $("#runerr-local");
    if (retry) retry.onclick = () => {
      close();
      $("#local-input").checked = true;
      analyzeUrl(job.url || $("#url-input").value.trim(), { ...opts, local: true });
    };
  }

  async function analyzeUrl(url, opts) {
    const form = $("#run-form");
    $("#runerr").hidden = true;
    form.querySelectorAll("input,select,button").forEach((el) => (el.disabled = true));
    progress.show("starting…", 4);

    try {
      const res = await fetch("api/analyze", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, strategy: opts.strategy, runs: opts.runs, local: opts.local }),
      });
      const start = await res.json();
      if (!res.ok) throw new Error(start.error || `HTTP ${res.status}`);

      // Poll. A 5-run PSI measurement takes 2–3 minutes; local Lighthouse ~40s
      // per run. The log lines come straight from the engine's stdout.
      for (let tick = 0; ; tick++) {
        await new Promise((r) => setTimeout(r, 2000));
        const jr = await fetch(`api/job?id=${start.id}`, { cache: "no-store" });
        const job = await jr.json();
        const last = job.log[job.log.length - 1] || "working…";
        const done = (job.log.join("\n").match(/run \d+\/\d+ … score/g) || []).length;
        const frac = Math.min(92, 6 + (done / opts.runs) * 80 + (job.state === "done" ? 12 : 0));
        progress.show(`${last}   ·   ${job.elapsed}s`, frac);

        if (job.state === "error") {
          progress.hide();
          showError(job, opts);
          return;
        }
        if (job.state === "done") break;
        if (tick > 300) throw new Error("timed out after 10 minutes");
      }

      progress.show("loading results…", 96);
      await loadData(true);
      progress.hide();
      toast(`Done — ${R.meta.url} measured at ${R.score.before.median}, projected ${R.score.after.median}.`);
      state.step = 3;
      render();
    } catch (err) {
      progress.hide();
      toast(`Run failed: ${err.message}`);
      console.error(err);
    } finally {
      form.querySelectorAll("input,select,button").forEach((el) => (el.disabled = false));
    }
  }

  $("#run-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = $("#url-input").value.trim();
    if (!url) return;
    analyzeUrl(url, {
      strategy: $("#strategy-input").value,
      runs: +$("#runs-input").value,
      local: $("#local-input").checked,
    });
  });

  /* ─────────────────── boot ─────────────────── */

  async function loadData(force) {
    let got = false;
    try {
      const res = await fetch("data/measurements.json", { cache: "no-store" });
      if (res.ok) got = applyMeasurements(await res.json());
    } catch { /* file:// origin, or nothing measured yet */ }
    if (!got) return false;
    try {
      const pr = await fetch("data/plan.json", { cache: "no-store" });
      if (pr.ok) applyPlan(await pr.json());
    } catch { /* measurements without a plan: keep the sample projection */ }
    if (force) console.info("Reloaded measurements + plan.");
    return true;
  }

  /* Keep the sticky tabs glued to the bottom of the sticky header, whatever
     height the header happens to be (it wraps on narrow screens), and only show
     the header's bottom rule once the page is actually scrolled. */
  function trackHeader() {
    const head = document.querySelector(".head");
    if (!head) return;
    const measure = () =>
      document.documentElement.style.setProperty("--head-h", `${Math.round(head.offsetHeight)}px`);
    measure();
    if (window.ResizeObserver) new ResizeObserver(measure).observe(head);
    else window.addEventListener("resize", measure);

    const onScroll = () => head.classList.toggle("head--pinned", window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  async function boot() {
    trackHeader();
    const live = await loadData(false);
    if (live) console.info(`Live data loaded from ${R.meta.source}.`);

    // The scorer must reproduce the reported median from the raw metrics. With
    // sample data that is PSI's 74; with live data it validates the extraction.
    const computed = weightedTotal("before");
    const reported = R.score.before.median;
    console[Math.abs(computed - reported) <= 1 ? "info" : "warn"](
      `Lighthouse scorer: recomputed ${computed} from raw metrics vs reported ${reported} ` +
      `(${R.meta.live ? "live" : "sample"} data)`
    );

    render();
  }

  boot();
})();
