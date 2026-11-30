# Crystal Instrument

A browser-based free-play instrument: the keyboard is a pitched instrument and the
3D canvas is a physically-grounded rendering of the harmonic space being played.

## Run

```bash
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build
npm run typecheck
npm run lint
npm test           # vitest suite
```

Or use the Makefile: `make help` lists targets, `make dev` runs the dev server, and
`make verify` runs typecheck, lint, tests and the production build.

Audio requires a user gesture; the page shows an activation prompt until the first
key press.

## Deploy

Every push to `main` runs `.github/workflows/deploy-pages.yml`, which lints, tests
and builds the app, then publishes `dist/` to GitHub Pages.

One-time setup (already done for this repository): set **Settings → Pages →
Source** to **GitHub Actions**. Equivalent API call:

```bash
gh api -X POST repos/OWNER/REPO/pages -f build_type=workflow
```

The site is served at `https://<owner>.github.io/<repo>/`. Vite's `base` is
relative (`./`), so the build works from a project subpath without extra config.

## Playing

- Natural notes: `A S D F G H J K L ;` (C4 to E5)
- Remaining pitch classes: `W E T Y U O P`
- `Shift` hold: sustain — freezes the held chord
- `B` hold: brightness — brighter timbre and material
- `Z` / `X`: transpose down / up an octave
- `Q`: key-binding overlay, `M`: reduced motion

Pointer input moves the camera only; it never produces sound.

## Architecture

- `src/harmony/` — the shared harmonic seam: pitch-class sets with enharmonic
  equivalence, chord recognition, the documented interval-class roughness model,
  the two-layer field and tonal-center inference. Audio, visual and guidance code
  all consume this one model.
- `src/audio/` — AudioWorklet DSP for the struck-crystal voice (inharmonic strike,
  harmonic bloom, smooth voice stealing, limiter) plus the main-thread graph with
  a shared reverberant space.
- `src/input/` — piano-like key mapping, hold/release and modifier semantics,
  rollover diagnostics.
- `src/visual/` — fixed fifths ring with a vertical octave axis, instanced facet
  rendering with shader-driven animation, chord-quality material mapping, the
  two-layer guidance field, the tritone fracture landmark, decaying traces,
  constrained camera and reduced-motion support.
- `tests/` — verification for every specified behavior, including the roughness
  ranking validation (a mismatch fails the suite rather than shipping silently).

The roughness model is documented in `src/harmony/roughness.ts` and validated
against the reference ranking in `src/harmony/reference-ranking.ts`.
