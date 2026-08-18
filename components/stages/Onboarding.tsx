"use client";
/* ============================================================================
 * Stage 1 — Onboarding.
 *
 * A few value-proposition slides on the animated gradient, then the brief.
 * The brief asks four things, and every one of them changes real output:
 *   url      → what gets measured
 *   device   → the actual Lighthouse run (mobile and desktop score differently)
 *   audience → which of the two report layers leads, and its whole vocabulary
 *   job      → which noun the business layer uses for what slowness costs
 * Deliberately absent: a "what do you want" selector. The pipeline always
 * measures, diagnoses and plans, so offering that as a choice would be theatre.
 * ========================================================================== */
import { useCallback, useEffect, useRef, useState } from "react";
import SlideDiagram from "@/components/onboarding/Diagrams";
import type { Audience, Brief } from "@/lib/types";

const SLIDES = [
  {
    kicker: "The problem with speed advice",
    line: ["Every slow page", "is slow for its", "own reason."],
    body: "“Compress your images” is the advice everyone gets. On the last page we measured, images were worth almost nothing — the hold-up was a text headline stuck behind a stylesheet and a font.",
  },
  {
    kicker: "So we measure first",
    line: ["Measure.", "Diagnose.", "Then decide."],
    body: "Five runs, median of every metric, and a plan built from Lighthouse's own per-audit estimates — discounted, capped and floored, because those estimates are upper bounds and unguarded they produce a fantasy score.",
  },
  {
    kicker: "One run, two languages",
    line: ["Your developer", "and your board", "see the same run."],
    body: "The same result object renders twice: once in milliseconds and audit ids, once in seconds and plain English. Neither is a summary of the other, so the two of them never end up arguing about different numbers.",
  },
];

const AUDIENCES: { id: Audience; label: string; sub: string }[] = [
  { id: "business", label: "I own or run the site", sub: "Plain English, seconds, what it costs you" },
  { id: "dev", label: "I build or maintain it", sub: "Audit ids, milliseconds, the diff" },
];

export default function Onboarding({
  onStart, error,
}: { onStart: (b: Brief) => void; error?: string | null }) {
  // A failed run drops back here; land straight on the form rather than making
  // someone sit through the pitch again to read the error.
  const [i, setI] = useState(error ? SLIDES.length : 0);
  const atForm = i >= SLIDES.length;

  const [url, setUrl] = useState("");
  const [audience, setAudience] = useState<Audience>("business");
  const [touched, setTouched] = useState(false);

  /* Device and the page's job used to be asked here. Device is a real
     measurement parameter, so its default is stated under the button rather
     than assumed quietly — mobile is what Lighthouse defaults to and how most
     people arrive. The job only ever picked which noun the business layer uses
     for what slowness costs; "informs" is the one option that claims nothing
     about a page nobody has measured yet. */

  const next = useCallback(() => setI((n) => Math.min(n + 1, SLIDES.length)), []);
  const prev = useCallback(() => setI((n) => Math.max(n - 1, 0)), []);

  // Auto-advance through the pitch, but stop the moment someone takes control —
  // a carousel that keeps moving under a reader is an annoyance, not a feature.
  const [auto, setAuto] = useState(!error);
  useEffect(() => {
    if (!auto || atForm) return;
    const t = setTimeout(next, 9000);
    return () => clearTimeout(t);
  }, [auto, atForm, i, next]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "Enter") { setAuto(false); next(); }
      if (e.key === "ArrowLeft") { setAuto(false); prev(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev]);

  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (atForm) inputRef.current?.focus(); }, [atForm]);

  const valid = url.trim().length > 3 && /\./.test(url);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!valid) return;
    onStart({ url: url.trim(), audience, device: "mobile", job: "informs" });
  }

  return (
    <main className="relative min-h-dvh text-white">
      {/* ── top bar ── */}
      <header className="flex items-center justify-between px-6 py-6 sm:px-10">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
            <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" fill="currentColor" />
          </svg>
          <span className="text-[15px] font-semibold tracking-tight">WebChecker</span>
          <span className="text-[13px] text-white/55">speed agent</span>
        </div>
        {!atForm && (
          <button onClick={() => { setAuto(false); setI(SLIDES.length); }}
            className="rounded-full border border-white/25 px-4 py-1.5 text-[13px] text-white/80 transition hover:border-white/60 hover:text-white">
            Skip to the analyser
          </button>
        )}
      </header>

      {/* ── slides ── */}
      {!atForm && (
        /* Keyed by index so the whole slide — text and diagram alike — remounts
           on every change and both choreographies restart together. */
        <section
          key={i}
          className="mx-auto grid min-h-[calc(100dvh-8.5rem)] w-full max-w-[1600px] content-center
                     items-center gap-10 px-6 py-6 sm:px-10
                     lg:grid-cols-[minmax(0,1fr)_minmax(380px,44%)] lg:gap-14"
        >
          <div className="min-w-0">
            <p className="fade mb-6 text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">
              {SLIDES[i].kicker}
            </p>
            <h1 className="tighter font-semibold leading-[0.92]" style={{ fontSize: "var(--text-mega)" }}>
              {/* The mask that makes the line rise into view also clips descenders
                  (the tail of "g", "p", "y") because leading is below 1. Pad the
                  clip box down past the descender, then pull the next line back
                  up by the same amount so the line spacing is unchanged. */}
              {SLIDES[i].line.map((l, n) => (
                <span key={n} className="-mb-[0.22em] block overflow-hidden pb-[0.22em]">
                  <span className="rise block" style={{ animationDelay: `${n * 110}ms` }}>{l}</span>
                </span>
              ))}
            </h1>
            <p className="rise mt-8 max-w-2xl text-[15px] leading-relaxed text-white/75 sm:text-[17px]"
              style={{ animationDelay: "380ms" }}>
              {SLIDES[i].body}
            </p>
          </div>

          {/* The claim on the left, the same claim happening on the right. The
              panel arrives after the headline has landed rather than with it —
              two sequences starting at once read as one busy flash. */}
          <div className="rise w-full min-w-0" style={{ animationDelay: "260ms" }}>
            <SlideDiagram index={i} />
            <div className="mt-5 flex items-center justify-center">
              <button
                type="button"
                onClick={() => { setAuto(false); next(); }}
                className="group inline-flex items-center gap-2.5 rounded-full bg-white px-8 py-3
                           text-[15px] font-medium text-webchecker-abyss transition
                           hover:bg-white/90 active:scale-[0.98]"
              >
                {i === SLIDES.length - 1 ? "Set up the run" : "Next"}
                <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-1">→</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ── the brief ── */}
      {atForm && (
        <section className="mx-auto flex min-h-[calc(100dvh-8.5rem)] w-full max-w-3xl flex-col justify-center px-6 py-10 sm:px-10">
          <p className="fade mb-4 text-[12px] font-medium uppercase tracking-[0.22em] text-white/60">
            Two questions, then it runs
          </p>
          <h1 className="rise tighter font-semibold leading-[0.95]" style={{ fontSize: "var(--text-major)" }}>
            Which page should we measure?
          </h1>

          <form onSubmit={submit} className="rise mt-9 space-y-8" style={{ animationDelay: "120ms" }}>
            <div>
              <input
                ref={inputRef}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                inputMode="url"
                spellCheck={false}
                autoComplete="off"
                placeholder="yoursite.com/the-page-that-matters"
                aria-label="Page to analyse"
                aria-invalid={touched && !valid}
                className="w-full border-b border-white/30 bg-transparent pb-3 text-[20px] text-white
                           placeholder:text-white/35 focus:border-white focus:outline-none sm:text-[26px]"
              />
              {touched && !valid && (
                <p className="mt-2 text-[13px] text-white/80">Enter a web address — for example <code>example.com/pricing</code>.</p>
              )}
            </div>

            <ChoiceRow label="Who is reading the report?" hint="Changes the whole report's language, not just a heading">
              {AUDIENCES.map((o) => (
                <Choice key={o.id} on={audience === o.id} onClick={() => setAudience(o.id)} {...o} />
              ))}
            </ChoiceRow>

            {error && (
              <p role="alert"
                className="rounded-xl border border-white/30 bg-poor/20 px-4 py-3 text-[13.5px] leading-relaxed text-white">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button type="submit"
                className="rounded-full bg-white px-8 py-3.5 text-[15px] font-medium text-webchecker-abyss
                           transition hover:bg-white/90 active:scale-[0.98]">
                Measure this page
              </button>
              <span className="text-[13px] text-white/60">
                Measured on a phone. Five runs, median of each metric — about a minute.
              </span>
            </div>
          </form>
        </section>
      )}

      {/* ── progress ── */}
      <footer className="flex items-center gap-2.5 px-6 pb-8 sm:px-10">
        {[...SLIDES, { kicker: "brief" }].map((_, n) => (
          <button
            key={n}
            aria-label={`Go to slide ${n + 1}`}
            onClick={() => { setAuto(false); setI(n); }}
            className={`h-[3px] rounded-full transition-all duration-500 ${
              n === i ? "w-10 bg-white" : "w-5 bg-white/30 hover:bg-white/60"
            }`}
          />
        ))}
      </footer>
    </main>
  );
}

function ChoiceRow({
  label, hint, children,
}: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1 text-[13px] font-medium text-white/90">{label}</legend>
      <p className="mb-3 text-[12px] text-white/50">{hint}</p>
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </fieldset>
  );
}

function Choice({
  on, onClick, label, sub,
}: { on: boolean; onClick: () => void; label: string; sub: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`flex-1 basis-52 rounded-xl border px-4 py-3 text-left transition ${
        on ? "border-white bg-white/15" : "border-white/20 hover:border-white/45"
      }`}>
      <span className="block text-[14px] font-medium text-white">{label}</span>
      <span className="mt-0.5 block text-[12px] text-white/55">{sub}</span>
    </button>
  );
}
