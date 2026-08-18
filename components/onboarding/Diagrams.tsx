"use client";
/* ============================================================================
 * Onboarding diagrams — one per pitch slide.
 *
 * These are deliberately ABSTRACT. An earlier version labelled the bars with
 * real filenames and put real millisecond figures in the cards, which read
 * well but quietly promised things: that the page being measured has a web
 * font, that its hold-up is a stylesheet, that its LCP is four seconds. None
 * of that is known until the run comes back, and a pitch that pre-empts the
 * measurement is exactly the failure mode slide one is complaining about. So
 * each panel carries the SHAPE of the idea and nothing that can be read as a
 * finding:
 *
 *   1  a dependency chain — things waiting on things, with one fat item that
 *      finishes early and holds nothing up
 *   2  several runs, the median through them, and a gain that stops short of
 *      a cap
 *   3  one result feeding two readings, in two different registers
 *
 * No panel chrome either: the diagrams stand directly on the gradient like the
 * headline does, rather than in a card. That costs the safety of a dark
 * backing, so nothing here is drawn below about 0.35 alpha — the field's pale
 * lobes pass under these and anything fainter washes out when one does.
 *
 * All motion is CSS (see the ONBOARDING DIAGRAMS block in globals.css). The
 * slide <section> is keyed by index, so switching slides remounts the panel and
 * the sequence replays itself — there is no timer here to drift out of sync
 * with the carousel, and no animation state to reset.
 * ========================================================================== */

/* ── slide 1: the chain ─────────────────────────────────────────────────── */
// One scale across the track, shared by the bars, the marker and the ticks, so
// they cannot disagree about where a moment sits.
const T0 = 96, T1 = 404, SPAN = (T1 - T0) / 4;
const at = (t: number) => T0 + t * SPAN;

// `stub` is the width of the little bar standing in for a name. Varying them
// is what makes the left column read as labels rather than as another chart.
const CHAIN = [
  { y: 24, from: 0, to: 0.55, stub: 36, color: "var(--color-res-html)", delay: 150 },
  { y: 54, from: 0.6, to: 1.9, stub: 28, color: "var(--color-res-css)", delay: 500 },
  { y: 84, from: 1.95, to: 2.9, stub: 32, color: "var(--color-res-font)", delay: 850 },
];
const MARK = 3.0;

function ChainDiagram() {
  return (
    <svg viewBox="0 0 420 176" className="w-full" role="img"
      aria-label="Three bars in a chain, each starting only once the one before it has finished, and a fourth wider bar that finishes early without holding anything up.">
      {CHAIN.map((r) => (
        <g key={r.y}>
          <rect x={88 - r.stub} y={r.y + 2} width={r.stub} height={7} rx={3.5}
            fill="rgba(255,255,255,.3)" className="dia-grow" style={{ animationDelay: `${r.delay}ms` }} />
          <rect x={at(r.from)} y={r.y} width={at(r.to) - at(r.from)} height={11} rx={5.5}
            fill={r.color} className="dia-grow" style={{ animationDelay: `${r.delay}ms` }} />
        </g>
      ))}

      {/* the elbows are the whole point: three bars in a row are three bars,
          three bars each starting where the last one stopped is a chain */}
      <path d="M140 35 V50 q0 4 4 4" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={1}
        pathLength={1} className="dia-draw" style={{ animationDelay: "420ms" }} />
      <path d="M244 65 V80 q0 4 4 4" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={1}
        pathLength={1} className="dia-draw" style={{ animationDelay: "770ms" }} />

      {/* the big early one, off the chain and dimmer for it */}
      <rect x={88 - 22} y={124} width={22} height={7} rx={3.5} fill="rgba(255,255,255,.18)"
        className="dia-grow" style={{ animationDelay: "300ms" }} />
      <rect x={at(0.7)} y={122} width={at(3.6) - at(0.7)} height={11} rx={5.5}
        fill="var(--color-res-img)" opacity={0.4} className="dia-grow"
        style={{ animationDelay: "300ms" }} />

      {/* where the chain finally lets go */}
      <g className="dia-pulse" style={{ animationDelay: "1900ms" }}>
        <g className="dia-in" style={{ animationDelay: "1250ms" }}>
          <polygon points={`${at(MARK)},13 ${at(MARK) - 4.5},4 ${at(MARK) + 4.5},4`} fill="rgba(255,255,255,.9)" />
          <line x1={at(MARK)} y1={12} x2={at(MARK)} y2={140}
            stroke="rgba(255,255,255,.6)" strokeWidth={1} strokeDasharray="3 3" />
        </g>
      </g>

      <line x1={T0} y1={158} x2={T1} y2={158} stroke="rgba(255,255,255,.22)" strokeWidth={1} />
      {[0, 1, 2, 3, 4].map((t) => (
        <line key={t} x1={at(t)} y1={155} x2={at(t)} y2={162} stroke="rgba(255,255,255,.35)" strokeWidth={1} />
      ))}
    </svg>
  );
}

/* ── slide 2: runs, median, a capped gain ───────────────────────────────── */
// A 0–100 axis, so the dots, the bands and the arrow are all measured against
// the same rule. The positions are shape, not a forecast — no value is labelled.
const S0 = 44, S1 = 396;
const px = (v: number) => S0 + (v / 100) * (S1 - S0);

const RUNS = [41, 48, 44, 52, 45];
const MEDIAN = 45, PROJECTED = 68, CAP = 78;

// The rating scale itself — the one place these three colours appear in the
// onboarding, because here they are the only thing that carries a verdict.
const BANDS = [
  { from: 0, to: 49, fill: "var(--color-poor)" },
  { from: 50, to: 89, fill: "var(--color-average)" },
  { from: 90, to: 100, fill: "var(--color-good)" },
];

function RunsDiagram() {
  return (
    <svg viewBox="0 0 420 170" className="w-full" role="img"
      aria-label="Several runs scattered along a scale, a median drawn through them, and an arrow of improvement that stops short of a marked cap.">
      {RUNS.map((v, n) => (
        <g key={n}>
          {/* a rail per run, so the left of the axis is not dead space and the
              dots read as separate measurements rather than one loose cloud */}
          <line x1={S0} y1={22 + n * 16} x2={px(v) - 8} y2={22 + n * 16}
            stroke="rgba(255,255,255,.16)" strokeWidth={1} className="dia-grow"
            style={{ animationDelay: `${180 + n * 130}ms` }} />
          <circle cx={px(v)} cy={22 + n * 16} r={5.5} fill="rgba(255,255,255,.85)"
            className="dia-drop" style={{ animationDelay: `${180 + n * 130}ms` }} />
        </g>
      ))}

      <line x1={px(MEDIAN)} y1={10} x2={px(MEDIAN)} y2={100} stroke="#fff" strokeWidth={1.5}
        className="dia-in" style={{ animationDelay: "900ms" }} />

      {BANDS.map((b) => (
        <rect key={b.from} x={px(b.from)} y={112} width={px(b.to) - px(b.from) - 2} height={9} rx={4.5}
          fill={b.fill} opacity={0.6} className="dia-grow" style={{ animationDelay: "120ms" }} />
      ))}

      {/* the gain, and the line it is not allowed past */}
      <g className="dia-in" style={{ animationDelay: "1450ms" }}>
        <line x1={px(MEDIAN)} y1={146} x2={px(PROJECTED) - 7} y2={146}
          stroke="var(--color-good)" strokeWidth={2.5} strokeLinecap="round" />
        <polygon points={`${px(PROJECTED)},146 ${px(PROJECTED) - 9},141 ${px(PROJECTED) - 9},151`}
          fill="var(--color-good)" />
        <line x1={px(CAP)} y1={134} x2={px(CAP)} y2={158}
          stroke="rgba(255,255,255,.5)" strokeWidth={1} strokeDasharray="2 3" />
      </g>
    </svg>
  );
}

/* ── slide 3: one result, two readings ──────────────────────────────────
   The two columns differ in TEXTURE, not in content, because content would be
   a claim. The left is syntax-coloured and ragged with indentation, the way
   code looks from across a room; the right is even prose lines and rings of
   proportion, the way a summary looks from the same distance. Neither is
   readable, which is the point — you should recognise the register without
   being told anything about a page nobody has measured yet. */

// Categorical only. The rating scale means good/average/poor everywhere in
// this product, so the syntax tokens borrow the resource palette instead —
// those hues are explicitly defined as carrying no verdict.
const TOK = {
  key: "var(--color-res-js)",
  val: "var(--color-res-img)",
  str: "var(--color-res-css)",
  num: "var(--color-res-font)",
  dim: "rgba(255,255,255,.32)",
  punc: "rgba(255,255,255,.5)",
};

/* A row is chips and punctuation mixed: `w` makes a coloured chip standing in
   for an identifier, `t` prints an actual glyph. The punctuation is what tips
   the block from "coloured bars" to "code" — nothing here spells a word, but
   the brackets, commas and angle brackets do the recognising for you. They
   stay muted, as they would in an editor, so the colour keeps carrying the
   structure. */
type Tok = { dx: number; w?: number; t?: string; c: string };

const CODE: Tok[][] = [
  [{ dx: 0, t: "<", c: TOK.punc }, { dx: 10, w: 30, c: TOK.key }, { dx: 46, w: 46, c: TOK.dim }, { dx: 98, t: "/>", c: TOK.punc }],
  [{ dx: 12, w: 26, c: TOK.str }, { dx: 44, t: ":", c: TOK.punc }, { dx: 54, w: 56, c: TOK.dim }, { dx: 116, t: ",", c: TOK.punc }],
  [{ dx: 12, t: "{", c: TOK.punc }, { dx: 24, w: 28, c: TOK.val }, { dx: 58, t: ",", c: TOK.punc }, { dx: 68, w: 22, c: TOK.num }, { dx: 96, t: "}", c: TOK.punc }],
  [{ dx: 24, w: 34, c: TOK.dim }, { dx: 64, t: "=>", c: TOK.punc }, { dx: 84, w: 40, c: TOK.str }, { dx: 128, t: ";", c: TOK.punc }],
  [{ dx: 12, t: "(", c: TOK.punc }, { dx: 22, w: 24, c: TOK.num }, { dx: 52, t: ",", c: TOK.punc }, { dx: 62, w: 44, c: TOK.dim }, { dx: 112, t: ")", c: TOK.punc }],
  [{ dx: 0, t: "</", c: TOK.punc }, { dx: 16, w: 26, c: TOK.dim }, { dx: 46, t: ">", c: TOK.punc }],
];

const PROSE = [178, 152];
// Proportions, not findings: three rings at three different fills, unlabelled.
const RINGS = [
  { arc: 0.62, color: "var(--color-res-img)" },
  { arc: 0.38, color: "var(--color-res-font)" },
  { arc: 0.81, color: "var(--color-res-css)" },
];

const LX = 8, RX = 230;
const LEFT = "M196 15 C 196 42, 96 34, 96 60";
const RIGHT = "M224 15 C 224 42, 324 34, 324 60";

function LanguagesDiagram() {
  return (
    <svg viewBox="0 0 420 196" className="w-full" role="img"
      aria-label="One result at the top feeding two columns: a developer view of syntax-coloured code, and an administrator or owner view of prose lines and proportion rings.">
      <rect x={178} y={6} width={64} height={9} rx={4.5} fill="rgba(255,255,255,.85)"
        className="dia-pop" style={{ animationDelay: "120ms" }} />

      {/* drawn once on entry, then a short dash keeps travelling both paths —
          the only looping motion in any of the three panels, and the thing that
          says these two columns are one source rather than two reports */}
      {[LEFT, RIGHT].map((d, n) => (
        <g key={n}>
          <path d={d} fill="none" stroke="rgba(255,255,255,.28)" strokeWidth={1.5} pathLength={1}
            className="dia-draw" style={{ animationDelay: `${450 + n * 90}ms` }} />
          <path d={d} fill="none" stroke="rgba(255,255,255,.8)" strokeWidth={2.5} strokeLinecap="round"
            pathLength={1} className="dia-flow" style={{ animationDelay: `${1600 + n * 400}ms` }} />
        </g>
      ))}

      <line x1={210} y1={70} x2={210} y2={190} stroke="rgba(255,255,255,.16)" strokeWidth={1}
        className="dia-in" style={{ animationDelay: "1100ms" }} />

      {/* ── developer view: syntax, indentation, ragged right ── */}
      <g className="dia-rise" style={{ animationDelay: "1000ms" }}>
        <text x={LX} y={82} fontSize={11} fill="rgba(255,255,255,.72)">Developer view</text>
        {CODE.map((row, r) =>
          row.map((tok, n) => {
            const delay = `${1250 + r * 90 + n * 30}ms`;
            // glyphs fade rather than grow: scaleX on a bracket stretches it
            return tok.t ? (
              <text key={`${r}-${n}`} x={LX + tok.dx} y={109.5 + r * 16} fontSize={11}
                fontFamily="var(--font-mono)" fill={tok.c} className="dia-in"
                style={{ animationDelay: delay }}>{tok.t}</text>
            ) : (
              <rect key={`${r}-${n}`} x={LX + tok.dx} y={102 + r * 16} width={tok.w} height={7} rx={3.5}
                fill={tok.c} className="dia-grow" style={{ animationDelay: delay }} />
            );
          })
        )}
      </g>

      {/* ── owner view: prose, then proportions ── */}
      <g className="dia-rise" style={{ animationDelay: "1150ms" }}>
        <text x={RX} y={82} fontSize={11} fill="rgba(255,255,255,.72)">Administrator / owner view</text>
        {PROSE.map((w, n) => (
          <rect key={n} x={RX} y={102 + n * 18} width={w} height={8} rx={4} fill="rgba(255,255,255,.32)"
            className="dia-grow" style={{ animationDelay: `${1400 + n * 110}ms` }} />
        ))}
        {RINGS.map((ring, n) => {
          const cx = RX + 21 + n * 62, cy = 158, r = 17;
          return (
            <g key={n}>
              <circle cx={cx} cy={cy} r={r} fill="none" strokeWidth={5} stroke="rgba(255,255,255,.18)" />
              {/* rotated so the sweep starts at twelve o'clock, which is where a
                  reader expects a proportion to begin */}
              <circle cx={cx} cy={cy} r={r} fill="none" strokeWidth={5} strokeLinecap="round"
                stroke={ring.color} pathLength={1} transform={`rotate(-90 ${cx} ${cy})`}
                className="dia-sweep"
                style={{ "--dia-arc": ring.arc, animationDelay: `${1600 + n * 150}ms` } as React.CSSProperties} />
              {/* a stub where a ring's label would go: it keeps the row reading
                  as a chart, and squares the column off against the code block */}
              <rect x={cx - 13} y={181} width={26} height={6} rx={3} fill="rgba(255,255,255,.26)"
                className="dia-grow" style={{ animationDelay: `${1750 + n * 150}ms` }} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/* ── the panel ──────────────────────────────────────────────────────────
   No frame and no caption: the diagram is a figure on the field, and its
   aria-label carries for a screen reader what the eyebrow used to carry on
   screen. */
const PANELS = [ChainDiagram, RunsDiagram, LanguagesDiagram];

export default function SlideDiagram({ index }: { index: number }) {
  const Diagram = PANELS[index];
  if (!Diagram) return null;
  /* on-field swaps the rating colours for their bright variants: the
     light-theme green and red go muddy against deep blue. */
  return (
    <figure className="on-field w-full">
      <Diagram />
    </figure>
  );
}
