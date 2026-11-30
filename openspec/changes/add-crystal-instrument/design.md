## Context

See `proposal.md` for motivation. This is a greenfield repository containing only OpenSpec scaffolding — no commits, no specs, no code. Every architectural choice below is being made from scratch.

The constraints that shape the approach are external and non-negotiable:

- Browser audio requires a user gesture before output is allowed, so the instrument needs an activation gate that doubles as an entry point.
- Computer keyboards are binary input with no velocity or pressure, so all expression must come from hold duration and modifier keys.
- Keyboard rollover limits simultaneous keys on some hardware, which caps practical chord size independently of any software limit.
- Audio and visual work must stay within a frame budget on integrated GPUs, and both must share one clock or they will visibly desynchronize.

## Goals / Non-Goals

**Goals:**

- A free-play instrument that is satisfying with no goal, score, or tutorial.
- Visual output derived from actual harmonic structure, not an authored per-key mapping.
- One shared chord-recognition model that feeds audio quality, visual material, and the guidance field, so all three agree.
- An isolated seam so a scored challenge mode can attach later without rework.

**Non-Goals:**

- Scored challenge mode, recording/looping, multiple scenes, mobile/touch input, MIDI input.
- Rotating the ring. Modulation is shown by a marker, not by reorienting the space.
- Photoreal rendering. The lattice is stylized physical material, not a simulation.

## Decisions

### Spatial model: fifths ring, not chromatic ring or Tonnetz

The ring is ordered by ascending fifths so adjacency is a perfect fifth and the tritone is diametrically opposite. This makes harmonic proximity a real spatial distance and lets the guidance field derive from geometry rather than from an authored table.

Alternatives considered:

- **Chromatic ring** — gives clean mirror symmetry between major and minor triad shapes, but places maximally dissonant intervals adjacent to each other and offers no natural distance-means-tension metaphor.
- **Tonnetz lattice** — music-theoretically purest (triads are literal triangles, progressions are paths), but hard to read without prior theory knowledge. Kept as a possible advanced view, not the starting space.

### Octave maps to vertical axis

Pitch class determines ring angle; register determines height. This makes the 3D canvas do real work: a chord spread across octaves becomes a vertically extended structure that is genuinely distinguishable from a close voicing.

Alternative: octave as radial distance, which produces a flat mandala where the third dimension is mostly decorative.

### Two-layer guidance field, not a single glow

Walking the fifths ring outward from a held C, harmonic distance and acoustic roughness disagree:

```
  pos  interval  acoustic roughness   harmonic relation
  ---  --------  -------------------   -----------------
   1   P5        smooth                closely related
   2   M2        rough                 closely related
   3   M6        smooth                related
   4   M3        smooth                related
   5   M7        rough                 distant
   6   TT        worst possible        opposite pole
   7   m2        harsh                 distant
   8   m6        smooth                distant
   9   m3        smooth                distant
  10   m7        rough                 distant
  11   P4        smooth                closely related
```

A single "warm equals near" field would therefore misrepresent roughly half the ring. The design renders harmonic relation (fifths proximity) and acoustic roughness (interval class) as two separately legible signals, and shows them together rather than blending them. The player sees the real tension between "harmonically related" and "acoustically smooth", which is the core insight the instrument exists to teach.

Alternative rejected: a single composite score, which averages away exactly the interesting case.

### Chord quality encoded as material, not hue

Quality maps to structural integrity of matter: major as clear crystal with interior glow, minor as dark opaque material lit only at edges, diminished as fractured and separating, augmented as material that splits light spectrally. This is honest (augmented chords genuinely behave prismatically, diminished chords genuinely destabilize) and accessible (survives color-vision deficiency and monochrome rendering because position, shape, and material carry the signal).

Alternative rejected: hue per chord quality. Hue-only encoding is the least legible channel at small scale and collapses under color-vision deficiency.

### Inharmonic attack, harmonic sustain

Inharmonic partials sound beautiful alone and turn to mud in chords — a real acoustic property, not a taste preference. The voice therefore splits into two layers:

```
  level
    ^
    |  #
    | # \
    |#   \
    |     \______ bloom: harmonic partials fade in,
    |            \ brightness and resonance rise with hold
    |             \______
    |                    \__ release
    +-----------------------------> t
     strike (~80ms)      hold
```

The strike provides the physical, percussive identity; the harmonic sustain is what makes chords usable. The same envelope drives the facet lifecycle, so the visual and the audio cannot tell different stories.

Alternatives rejected: bell-only (chords muddy), pad-only (loses the strike anchor the crack-on-onset visual depends on).

### Custom DSP via an audio worklet, not stock nodes

Inharmonic partials with per-partial envelopes and a controllable bloom are beyond what stock Web Audio nodes do cleanly. The engine uses a custom DSP module for voice synthesis, with stock nodes only for the master chain (limiter and reverberant space). Gain staging and limiting are non-optional because summed voices clip otherwise.

Alternative rejected: oscillator banks with per-partial gain nodes, which is workable but expensive in node count and awkward to modulate per voice.

### Visual state driven by the audio graph

The visualization reads live voice state — onset, envelope level, bloom amount, release phase — from the audio engine rather than re-deriving it from key events. Driving from key events desynchronizes the strike from the crack by a frame or two, which reads as broken.

### Instanced facets with shader-driven animation

Notes render as instanced facets with per-instance parameters, and animation lives in shaders. Per-frame CPU work over voices is bounded to parameter uploads, so voice count does not scale CPU cost.

Rendering targets WebGL2 with a selective bloom pass rather than WebGPU, which is still the experimental path. Bloom is applied selectively to ignited notes so the ring structure stays readable.

### Piano-like key layout, not a chromatic perimeter

The layout uses one row for natural notes and an adjacent row for remaining pitch classes, giving roughly one and a half octaves.

Alternative considered: a 4x4 perimeter block holding twelve pitch classes in chromatic order, which would make the keyboard literally congruent with the ring. Rejected because a perimeter places notes at opposite corners, and chord ergonomics (fingers within hand span) matters more than spatial congruence.

### Hold-to-bloom as the expressive axis

Since keys are binary, hold duration drives bloom (brightness, resonance, harmonic content) and the corresponding visual evolution. This gives real dynamics without velocity-sensitive hardware.

### Chord recognition is a single shared seam

One model identifies the held pitch-class set, root, quality, and roughness. Audio uses it for material selection and voice shaping, the visual uses it for material and shape, and the guidance field uses it for relations. A future challenge mode compares against targets using the same model. Keeping this isolated is the main structural commitment of the design.

### Roughness model is gated on validation

The guidance field is only as honest as its dissonance model. Before the field is trusted, the model is run over a reference interval set and its ordering is compared to an expected consonance ranking. A mismatch is reported rather than shipped, because a badly tuned curve teaches nonsense with full confidence.

### Fixed ring orientation with tonal-center marker

Rotating the ring visualizes modulation beautifully but destroys spatial memory of where notes live. The ring stays fixed; an inferred tonal center is shown as a marker, and the marker is omitted when the held harmony does not support a clear center.

## Risks / Trade-offs

- **Chord mud** from inharmonic partials → mitigated by the strike/bloom split, but the bloom's partial set still needs tuning per quality.
- **Keyboard rollover ceiling** caps practical chord size on cheap hardware → test on low-end membrane keyboards early; the software voice limit must not exceed what hardware can actually deliver.
- **Bloom washes out the lattice** → selective bloom, few large elements, calm palette, and a legibility check at maximum voice count.
- **Roughness model mistuned** → validation gate before the field ships; treat the curve as a tunable artifact with a test.
- **Worklet complexity** (aliasing, voice stealing, parameter smoothing) → keep DSP scope minimal: strike, bloom, release; reuse one partial bank per voice.
- **Audio-visual desync** → single envelope source, same clock, no key-event-driven visuals.
- **Discoverability** → the ring must teach itself; the field and the tritone fracture are the primary affordances, plus a key-binding overlay.
- **Scope creep** (recording, scenes, game mode, Tonnetz view) → staged delivery where each stage is independently playable.

## Migration Plan

Greenfield, so there is no migration. Delivery is staged so each step is independently usable and earlier steps de-risk later ones:

```
  S1   audio engine + keyboard input + bare constellation
  S2   fifths lattice visual, material/quality mapping
  S3   hold-to-bloom + two-layer affinity field
  S4   traces, reduced motion, accessibility, polish
  --   challenge mode attaches at the chord-recognition seam, later
```

S1 alone answers whether the sound is worth building the rest around. Rollback for any stage is simply not shipping it: the stages share the recognition seam but not each other's features.

## Open Questions

- Exact voice limit: proposed eight, but the real ceiling is hardware rollover. Tune after testing on target keyboards.
- Whether the optional diatonic lock ships in v1 or waits until after free play is validated.
- Whether camera control should be free orbit or constrained to an arc that keeps the tritone fracture legible.
