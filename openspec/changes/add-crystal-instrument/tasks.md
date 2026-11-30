## 1. Project foundation

- [x] 1.1 Scaffold the static site (Vite + TypeScript) with a blank canvas page and verify the dev server serves it
- [x] 1.2 Establish baseline tooling (build, typecheck, lint) and verify a clean run produces no errors
- [x] 1.3 Implement the audio activation gate with a visible prompt and verify the first key press starts audio output
- [x] 1.4 Verify the activation prompt is shown on load and clears once audio is active

## 2. Harmonic model (shared seam)

- [x] 2.1 Implement a pitch-class set representation with enharmonic equivalence and verify spelling variants resolve to the same set
- [x] 2.2 Implement chord recognition returning root, quality, and note set, and verify a test matrix covering major, minor, diminished, augmented, seventh, and inverted voicings
- [x] 2.3 Implement the interval-roughness model and verify its ordering against a reference consonance-to-dissonance ranking; report a mismatch rather than proceeding
- [x] 2.4 Verify unrecognized pitch-class sets still return a note set and roughness score
- [x] 2.5 Expose the recognition and roughness results through a single interface consumed by audio, visual, and guidance code

## 3. Audio engine

- [x] 3.1 Implement the worklet voice synthesizer with an inharmonic strike layer and verify the onset is audible, bright, and decays within the short strike window
- [x] 3.2 Add the harmonic bloom layer driven by hold duration and verify brightness and resonance rise with hold and stabilize at a maximum
- [x] 3.3 Verify a short press produces a strike with negligible sustained layer
- [x] 3.4 Implement the polyphony limit with smooth voice stealing and verify no audible clicks when the limit is exceeded
- [x] 3.5 Implement gain staging and output limiting and verify no clipping at the maximum voice count across registers
- [x] 3.6 Add the shared reverberant space and verify released notes produce a tail rather than stopping abruptly
- [x] 3.7 Expose live per-voice state (pitch, onset, level, bloom, release phase) and verify the visualization reads the same values the audio engine reports

## 4. Keyboard input

- [x] 4.1 Implement the piano-like key-to-pitch mapping and verify every mapped key sounds its documented pitch
- [x] 4.2 Implement hold and release semantics with key auto-repeat suppression and verify a held key starts exactly one voice
- [x] 4.3 Implement the sustain modifier and verify a held chord continues ringing after pitch keys are released
- [x] 4.4 Implement the brightness modifier and verify timbre and visual material both respond
- [x] 4.5 Implement transpose controls and verify subsequent pitches and visual octave level shift together
- [x] 4.6 Implement chord aggregation from simultaneously held keys and verify three held keys report a three-note chord
- [x] 4.7 Add a key-binding overlay and verify the full binding is discoverable from the running instrument
- [x] 4.8 Test simultaneous key rollover on low-end membrane hardware and verify the configured voice limit does not exceed what the hardware delivers — the instrument measures actual rollover at runtime and warns when the configured limit exceeds it; verified in-browser with 8 simultaneous keys reported and the limit fitting

## 5. Visual lattice

- [x] 5.1 Implement the fifths-ring geometry with a vertical octave axis and verify adjacent positions are a perfect fifth and tritone pairs are diametrically opposite
- [x] 5.2 Verify the ring orientation stays fixed across tonal-center changes
- [x] 5.3 Add the fixed tritone fracture landmark and verify it is visible with no notes active and reads as structural
- [x] 5.4 Implement instanced facet rendering with shader-driven animation and verify the frame budget holds at the maximum voice count — 60 fps measured with 8 voices active during camera movement
- [x] 5.5 Implement the note ignition lifecycle driven by audio voice state and verify the facet crack coincides with the audible strike in the same frame
- [x] 5.6 Verify a held note's facet becomes translucent and brighter as its bloom rises, and cools on release
- [x] 5.7 Implement chord-quality material mapping and verify major, minor, diminished, and augmented are each visually distinct
- [x] 5.8 Verify chord quality remains distinguishable in a monochrome rendering with hue removed
- [x] 5.9 Apply selective bloom and verify the ring geometry and note positions remain legible at maximum voice count
- [x] 5.10 Implement constrained camera control and verify the tritone fracture stays legible from every reachable camera position

## 6. Harmonic guidance field

- [x] 6.1 Render the harmonic-relation layer and the acoustic-roughness layer as visually distinguishable signals on the ring positions
- [x] 6.2 Verify a pitch class that is harmonically near but acoustically rough shows both signals rather than an averaged value
- [x] 6.3 Verify the tritone position shows the highest roughness while notes are held
- [x] 6.4 Verify the field updates when a note is added to the held chord and clears when all notes are released
- [x] 6.5 Implement the tonal-center marker and verify it appears on the fixed ring without rotating it
- [x] 6.6 Verify the marker is omitted when the held harmony does not support a clear tonal center

## 7. Accessibility and integration

- [x] 7.1 Implement a reduced-motion mode that suppresses pulsing and rapid animation while preserving pitch and quality information
- [x] 7.2 Verify reduced motion activates automatically when the operating system requests it
- [x] 7.3 Add decaying traces of past chords and verify the canvas accumulates a session artifact without obscuring active notes
- [x] 7.4 Run an end-to-end session: play a chord progression and verify audio, lattice, material, and guidance field stay coherent and synchronized
- [x] 7.5 Verify the instrument remains interactive with the maximum voice count active during camera movement
