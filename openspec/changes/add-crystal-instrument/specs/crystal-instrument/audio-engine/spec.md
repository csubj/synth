## Purpose

Produces the instrument's struck-crystal voice and sustains chords with stable gain, so the player hears a coherent sound in which simultaneous notes remain musically usable.

## ADDED Requirements

### Requirement: Inharmonic strike on note onset

The system SHALL begin each note with a short inharmonic transient whose partials are not in integer ratio to the fundamental, lasting on the order of tens of milliseconds.

#### Scenario: Note onset produces a strike
- **WHEN** a note begins
- **THEN** the player hears a bright, brief, bell-like transient before any sustained tone

#### Scenario: Strike stays short
- **WHEN** the note is sustained
- **THEN** the inharmonic partials decay within a short window and do not persist through the sustain

### Requirement: Harmonic bloom while held

The system SHALL fade in a harmonic, chord-compatible sustained layer as a note is held, so that hold duration increases brightness, resonance, and harmonic content.

#### Scenario: Sustained note blooms
- **WHEN** a key is held beyond the onset window
- **THEN** the sustained layer rises gradually and the note becomes richer and more resonant

#### Scenario: Bloom is bounded
- **WHEN** a key is held for an extended period
- **THEN** the bloom approaches a stable maximum instead of rising without limit

#### Scenario: Short presses do not bloom
- **WHEN** a key is pressed and released quickly
- **THEN** the sustained layer contributes little and the note reads as a strike

### Requirement: Chords remain free of clipping

The system SHALL keep the summed output of all active voices below digital clipping for the full configured voice limit, using dynamic gain management rather than requiring the player to avoid chords.

#### Scenario: Maximum simultaneous voices
- **WHEN** the player holds the maximum number of voices, including low and high registers
- **THEN** the output remains free of audible clipping and the perceived loudness stays roughly stable

#### Scenario: Loud transient on a dense chord
- **WHEN** a dense chord is struck
- **THEN** the transient is controlled so that the sum does not exceed full scale

### Requirement: Polyphony limit and voice stealing

The system SHALL enforce a configurable maximum voice count and SHALL reclaim the oldest voice when the limit is exceeded, without audible clicks or dropouts.

#### Scenario: Oldest voice is reclaimed
- **WHEN** a new note begins while the voice limit is reached
- **THEN** the oldest voice is released smoothly and the new note sounds

#### Scenario: Stealing does not click
- **WHEN** a voice is reclaimed
- **THEN** the released voice fades out over a short ramp instead of cutting abruptly

### Requirement: Acoustic space

The system SHALL route voices through a shared reverberant space so that the instrument sounds like it occupies a physical environment.

#### Scenario: Notes ring in a space
- **WHEN** a note is released
- **THEN** its tail continues briefly in the shared space rather than stopping dead

### Requirement: Audio state is exposed for visualization

The system SHALL expose the live state of each active voice, including its pitch, onset, envelope level, bloom amount, and release phase, to the visualization without re-deriving that state from key events.

#### Scenario: Visual follows the audible envelope
- **WHEN** a note's audible envelope changes
- **THEN** the visualization reflects the same change within the same rendered frame

#### Scenario: Audio and visuals cannot diverge
- **WHEN** the audio engine alters a voice's level or bloom independently of key input
- **THEN** the visualization reflects the altered state
