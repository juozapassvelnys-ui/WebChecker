"use client";
/* ============================================================================
 * Report primitives — the gauge, the weighted metric ring, severity marks and
 * the card chrome. Ported from the vanilla prototype; the maths behind them is
 * imported from the engine core rather than restated here.
 * ========================================================================== */
import type { PlanMetric, Rating } from "@/lib/types";
import { band, rating, RATING_TEXT } from "@/lib/format";

const RING_STROKE: Record<Rating, string> = {
  good: "var(--color-good)",
  average: "var(--color-average)",
  poor: "var(--color-poor)",
};

export function Gauge({
  score, size = 96, caption, sub, onDark = false, tone: toneOverride,
}: { score: number; size?: number; caption?: string; sub?: string; onDark?: boolean; tone?: Rating }) {
  const r = size / 2 - size * 0.07;
  const c = 2 * Math.PI * r;
  const fill = (score / 100) * c;
  // Lighthouse's own band, unless the caller overrides it — used for the
  // "after the plan" gauge, which reads as the outcome of the fix rather than
  // a score graded on Lighthouse's curve, so it's green even at 89.
  const tone = toneOverride ?? band(score);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative grid place-items-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={size * 0.075}
            stroke={onDark ? "rgba(255,255,255,.22)" : "var(--color-line)"} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={size * 0.075}
            strokeLinecap="round" stroke={RING_STROKE[tone]}
            strokeDasharray={`${fill.toFixed(1)} ${(c - fill).toFixed(1)}`} />
        </svg>
        {/* On the brand card the rating colours are already carried by the arc;
            the numeral goes white so it stays legible on deep blue. */}
        <span className={`absolute font-semibold tabular-nums tight ${onDark ? "text-white" : RATING_TEXT[tone]}`}
          style={{ fontSize: size * 0.34 }}>{score}</span>
      </div>
      {caption && <div className={`text-[11px] font-medium ${onDark ? "text-white/75" : "text-ink-soft"}`}>{caption}</div>}
      {sub && <div className={`text-[10px] ${onDark ? "text-white/45" : "text-ink-faint"}`}>{sub}</div>}
    </div>
  );
}

/* PSI's segmented ring: one arc per metric, arc length = Lighthouse weight,
   colour = that metric's rating. Shows at a glance which metric owns the score. */
export function MetricRing({
  metrics, side, total,
}: { metrics: PlanMetric[]; side: "before" | "after"; total: number }) {
  const size = 172, cx = size / 2, cy = size / 2, r = 56, lr = 76, gap = 0.012;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const arcs: React.ReactNode[] = [];
  const labels: React.ReactNode[] = [];
  metrics.forEach((m) => {
    const len = m.weight * c - gap * c;
    arcs.push(
      <circle key={m.id} cx={cx} cy={cy} r={r} fill="none" strokeWidth={9}
        stroke={RING_STROKE[rating(m, side)]}
        strokeDasharray={`${len.toFixed(1)} ${(c - len).toFixed(1)}`}
        strokeDashoffset={(-acc * c).toFixed(1)} />
    );
    const theta = 2 * Math.PI * (acc + m.weight / 2) - Math.PI / 2;
    labels.push(
      <text key={m.id} x={(cx + lr * Math.cos(theta)).toFixed(1)} y={(cy + lr * Math.sin(theta)).toFixed(1)}
        textAnchor="middle" dominantBaseline="middle"
        className="fill-ink-faint text-[10px] font-medium">{m.abbr}</text>
    );
    acc += m.weight;
  });
  return (
    <div className="flex flex-col items-center gap-2">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <g transform={`rotate(-90 ${cx} ${cy})`}>{arcs}</g>
        {labels}
        <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central"
          className={`text-[34px] font-semibold tabular-nums tight ${RATING_TEXT[band(total)]}`}
          fill="currentColor">{total}</text>
      </svg>
      <div className="text-[10px] text-ink-faint">arc size = Lighthouse weight</div>
    </div>
  );
}

export function SevMark({ severity }: { severity: string }) {
  const tone = severity === "poor" ? "bg-poor" : severity === "average" ? "bg-average"
    : severity === "good" ? "bg-good" : "bg-ink-faint";
  const shape = severity === "poor" ? "rounded-[2px]" : severity === "average" ? "rounded-full" : "rounded-full";
  return <i aria-hidden className={`inline-block size-2 shrink-0 ${tone} ${shape}`} />;
}

export function Card({
  children, className = "",
}: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-line bg-surface p-5 sm:p-6 ${className}`}>{children}</div>
  );
}

export function CardHead({ title, chip }: { title: string; chip?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-[15px] font-semibold tight">{title}</h3>
      {chip && <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-faint">{chip}</span>}
    </div>
  );
}

export function Badge({
  tone = "soft", children,
}: { tone?: "good" | "average" | "poor" | "soft"; children: React.ReactNode }) {
  const map = {
    good: "bg-good/12 text-good",
    average: "bg-average/12 text-average",
    poor: "bg-poor/12 text-poor",
    soft: "bg-ink/6 text-ink-soft",
  } as const;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ${map[tone]}`}>
      {children}
    </span>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 text-[12.5px] leading-relaxed text-ink-faint">{children}</p>;
}

/* ── code, for the developer layer ─────────────────────────────────────────
   A deliberately small highlighter. Everything it renders is written in this
   repository — the snippets in engine/core/knowledge.js and nothing else — so
   it does not have to survive arbitrary input, and a real tokenizer would be
   ~40 KB of dependency for eight code blocks. It colours comments, strings,
   numbers and tag/attribute names, and leaves the rest alone; a mis-colour is
   a cosmetic bug rather than a wrong instruction.

   Colours come from the categorical --color-res-* palette. That scale carries
   no verdict, which is exactly right here: nothing about a string being green
   should read as "good". */
const CODE_COLOR = {
  comment: "text-[color:var(--color-res-html)] opacity-70",
  string: "text-[color:var(--color-res-css)]",
  number: "text-[color:var(--color-res-font)]",
  tag: "text-[color:var(--color-res-js)]",
  attr: "text-[color:var(--color-res-img)]",
} as const;

type Piece = { t: string; c?: keyof typeof CODE_COLOR };

function tokenize(line: string, lang: string): Piece[] {
  const trimmed = line.trimStart();
  const lineComment =
    (lang === "bash" || lang === "nginx" || lang === "toml" || lang === "text") ? "#"
    : (lang === "js" || lang === "css") ? "//" : null;

  if (trimmed.startsWith("<!--") || (lineComment && trimmed.startsWith(lineComment)) ||
      trimmed.startsWith("/*") || trimmed.startsWith("*")) {
    return [{ t: line, c: "comment" }];
  }

  // One pass, alternating between the matched token and the text before it, so
  // the pieces always reassemble into the original line.
  const re = lang === "html"
    ? /("[^"]*")|(<\/?[a-zA-Z][\w-]*)|(\b[a-z-]+(?==))|(\b\d+(\.\d+)?\b)/g
    : /("[^"]*"|'[^']*')|(\b\d+(\.\d+)?\b)/g;

  const out: Piece[] = [];
  let last = 0;
  for (const m of line.matchAll(re)) {
    if (m.index! > last) out.push({ t: line.slice(last, m.index) });
    const t = m[0];
    out.push({
      t,
      c: t.startsWith('"') || t.startsWith("'") ? "string"
        : t.startsWith("<") ? "tag"
        : /^\d/.test(t) ? "number"
        : "attr",
    });
    last = m.index! + t.length;
  }
  if (last < line.length) out.push({ t: line.slice(last) });
  return out;
}

export function CodeBlock({ code, lang, label }: { code: string; lang: string; label?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-ink/[0.045]">
      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2">
        <span className="truncate text-[11.5px] text-ink-soft">{label}</span>
        <span className="shrink-0 rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[10.5px] uppercase tracking-wide text-ink-faint">
          {lang}
        </span>
      </div>
      <pre className="scroll-x px-3.5 py-3 font-mono text-[12px] leading-[1.65]">
        <code>
          {code.split("\n").map((line, i) => (
            <span key={i} className="block">
              {tokenize(line, lang).map((p, j) =>
                p.c ? <span key={j} className={CODE_COLOR[p.c]}>{p.t}</span> : <span key={j}>{p.t}</span>
              )}
              {line === "" ? " " : ""}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
