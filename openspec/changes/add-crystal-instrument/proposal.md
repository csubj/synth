## Why

There is no instrument that lets someone *see* harmony. Existing web toys map keys to notes or keys to colors, but none derive the visual from the actual harmonic structure of what is being played. This change builds a browser-based free-play instrument where the keyboard is a pitched instrument and the 3D canvas is an honest, physically-grounded rendering of the harmonic space the player is moving through — so the visuals teach real music theory instead of decorating arbitrary input.

## What Changes

- Add a browser-based free-play instrument: a static site with a keyboard-driven pitched synthesizer and a 3D canvas visualization.
- Map keyboard keys to pitched notes in a piano-like layout covering roughly 1.5 octaves, with hold-to-bloom as the expressive axis (binary keys cannot express velocity).
- Add a crystalline 3D lattice stage laid out as a fifths ring with an octave axis and a fixed tritone fracture landmark. Notes ignite facets on the ring.
- Encode chord quality in material rather than hue: major as clear crystal, minor as obsidian, diminished as fractured, augmented as prismatic.
- Add a two-layer harmonic guidance field that visualizes harmonic relation (fifths proximity) separately from acoustic roughness (interval class), so the ring teaches the tension between the two.
- Add struck-crystal audio synthesis: inharmonic strike transient on key press, harmonic bloom that grows while the key is held, so chords remain musically usable.
- Isolate chord recognition (root, quality, pitch-class set, roughness) as a shared seam so a future scored challenge mode can attach without rework.

Non-goals for this change: no scored challenge mode, no recording or looping, no multiple visual scenes, no mobile or touch input, no scale-locked "easy mode" beyond an optional diatonic lock, and no ring rotation.

## Capabilities

### New Capabilities

- `crystal-instrument/keyboard-input`: keyboard-to-pitch mapping, key hold and release semantics, modifier bindings, and rollover handling.
- `crystal-instrument/audio-engine`: struck-crystal synthesis, inharmonic attack and harmonic bloom, polyphony limits, and gain staging.
- `crystal-instrument/visual-lattice`: the 3D fifths-ring stage, note ignition behavior, chord-quality material mapping, and rendering constraints.
- `crystal-instrument/harmonic-guidance`: chord recognition, the roughness model, and the two-layer affinity field displayed on the ring.

### Modified Capabilities

None. This is the first change in the repository; no existing specs are affected.

## Impact

- New static web application (Vite + TypeScript, Three.js/WebGL2, Web Audio with an AudioWorklet DSP module).
- New spec files under `openspec/specs/crystal-instrument/` after archiving.
- No existing code, APIs, or dependencies are affected — the repository currently contains only OpenSpec scaffolding.
- Browser constraints that shape the design: AudioContext requires a user gesture, keyboard rollover limits chord size on some hardware, and visual work must be shader-driven to hold frame rate.
