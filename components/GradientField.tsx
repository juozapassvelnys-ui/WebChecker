/* ============================================================================
 * GradientField — the animated blue→pale swirl. Mounted once in page.tsx and
 * shared by every stage, so moving between them never restarts the motion.
 *
 * TO CHANGE HOW IT MOVES: --swirl-speed and --swirl-spread, at the top of the
 * swirl section in globals.css. Nothing in this file needs editing for that.
 *
 * The base wash is deliberately DARK across its whole length, and every pale
 * value in the field comes from a blob. The first version had it the other way
 * round — a deep-to-pale ramp underneath, with blobs tinted deep and mid. Two
 * of the three were then within a few per cent of whatever they were passing
 * over, so they were invisible, and the one large pale area in the frame was
 * the part that never moved. The motion was running the whole time and there
 * was nothing to see it by. Keep the paleness in the blobs.
 *
 * Structure — cluster → orbit → blob — is explained in globals.css. The one
 * thing that belongs here is the geometry: each lobe is placed by an explicit
 * offset in vmax from the shared centre, rather than as a percentage of some
 * larger box. The earlier version derived the offset from an oversized orbit
 * box, which made the relationship between the spread knob and where a lobe
 * actually ended up impossible to reason about — and duly put them off-screen
 * the first time the knob was turned up. Offsets are now the number they say
 * they are, and only `spread` scales them.
 *
 * `tone` decides how hard the field is held down:
 *   hero    onboarding — display type over a live field
 *   dim     the run — the field recedes while numbers arrive
 *   report  the analysis stage — the same field, held down enough that white
 *           small text clears contrast, with the report's own surfaces
 *           re-tokenised as glass over it (see .on-field in globals.css)
 * ========================================================================== */
export type FieldTone = "hero" | "dim" | "report";

/* Two bright lobes and one dark one. The dark lobe matters as much as the
   bright ones — it is what stops the field reading as a single light source
   sliding around, and it gives the pale ones an edge to cross.
 *
 * size/dx/dy are vmax. Orbit radius is hypot(dx, dy), and every radius here is
 * roughly a third of the lobe's own radius, which is what keeps them
 * permanently overlapping instead of separating into three clouds.
 *
 * `core` is not decoration. A radial-gradient that runs colour → transparent
 * is at full strength only at its exact centre pixel and is already half gone
 * a third of the way out, so a blob at 85% opacity lands far dimmer than 85%
 * suggests and reads as haze. Holding the colour flat out to `core` before the
 * falloff starts is what gives each lobe a body you can watch change shape. */
const BLOBS = [
  { orbit: "orbit-a", blob: "blob-a", size: 42, dx: -12, dy:  -7, blur: 48, op: 0.85, color: "var(--color-webchecker-haze)",  core: "30%", stop: "72%" },
  { orbit: "orbit-b", blob: "blob-b", size: 36, dx:  11, dy: -10, blur: 44, op: 0.9,  color: "var(--color-webchecker-pale)",  core: "26%", stop: "70%" },
  { orbit: "orbit-c", blob: "blob-c", size: 46, dx:  -2, dy:  13, blur: 52, op: 0.7,  color: "var(--color-webchecker-abyss)", core: "28%", stop: "70%" },
];

export default function GradientField({ tone = "hero" }: { tone?: FieldTone }) {
  const report = tone === "report";
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-webchecker-abyss">
      {/* base wash: dark the whole way. Every pale value in the frame is a blob,
          so every pale value in the frame moves. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(122deg, var(--color-webchecker-abyss) 0%, var(--color-webchecker-deep) 46%, #17527c 100%)",
        }}
      />

      <div className="cluster">
        {BLOBS.map((b) => (
          <div key={b.orbit} className={`orbit ${b.orbit}`}>
            <div
              className={`blob ${b.blob} absolute rounded-full`}
              style={{
                width: `${b.size}vmax`,
                height: `${b.size}vmax`,
                // centre + offset, then back off by half the lobe so the offset
                // describes its centre rather than its top-left corner
                left: `calc(50% + (${b.dx}vmax * var(--_t)) - ${b.size / 2}vmax)`,
                top: `calc(50% + (${b.dy}vmax * var(--_t)) - ${b.size / 2}vmax)`,
                opacity: b.op,
                filter: `blur(${b.blur}px)`,
                background: `radial-gradient(circle at 50% 50%, ${b.color} 0%, ${b.color} ${b.core}, transparent ${b.stop})`,
              }}
            />
          </div>
        ))}
      </div>

      {/* The hold-down. The report needs the least of it, not the most: its
          cards supply their own darkening (see .on-field), so the field is
          free to stay bright between them. */}
      <div className={`absolute inset-0 ${
        report ? "bg-webchecker-abyss/45" : tone === "dim" ? "bg-webchecker-abyss/50" : "bg-webchecker-abyss/18"
      }`} />
    </div>
  );
}
