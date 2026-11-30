## Purpose

Maps physical keyboard input to pitched notes and expressive hold gestures, so a player can perform chords on a desktop browser without MIDI hardware.

## ADDED Requirements

### Requirement: Chromatic key mapping

The system SHALL map keyboard keys to a fixed chromatic pitch layout spanning approximately one and a half octaves, using a piano-like arrangement in which one key row carries natural notes and an adjacent row carries the remaining pitch classes.

#### Scenario: Pressing a mapped key sounds its pitch
- **WHEN** the player presses a key that is bound to a pitch
- **THEN** the system sounds that pitch in the current octave register

#### Scenario: Unmapped keys are ignored
- **WHEN** the player presses a key that is not bound to a pitch
- **THEN** no new voice is started and no visual note appears

#### Scenario: The binding is discoverable
- **WHEN** the instrument is idle or the player requests help
- **THEN** the system displays the complete key-to-pitch binding

### Requirement: Held keys sustain and released keys release

The system SHALL sustain a voice for as long as its key is held and begin the voice's release phase when the key is released, and SHALL NOT retrigger the voice while the key is held.

#### Scenario: Holding a key extends the note
- **WHEN** the player holds a key continuously
- **THEN** the voice remains active and its bloom progresses for the entire hold

#### Scenario: Releasing a key ends the note
- **WHEN** the player releases a held key
- **THEN** the voice enters its release phase and its visual note begins to cool

#### Scenario: Key auto-repeat does not retrigger
- **WHEN** the operating system emits repeated keydown events for a held key
- **THEN** the system starts exactly one voice for that key press

### Requirement: Simultaneous keys form a chord

The system SHALL treat the set of simultaneously held pitch keys as a chord and SHALL keep every held note audible within the configured voice limit.

#### Scenario: Three held keys sound together
- **WHEN** the player holds three distinct pitch keys within a short onset window
- **THEN** all three voices sound simultaneously and the system reports a three-note chord

#### Scenario: Voice limit is exceeded
- **WHEN** the player holds more keys than the configured voice limit
- **THEN** the system stops the oldest active voice and sounds the new note, and the visual shows the voice was replaced

### Requirement: Expression modifiers

The system SHALL provide keyboard modifiers for expression and navigation: a sustain modifier that freezes the current chord, a brightness modifier that changes timbre, and transpose controls that shift the pitch register.

#### Scenario: Sustain modifier freezes the chord
- **WHEN** the player engages the sustain modifier while notes are held
- **THEN** the held chord continues to ring after the pitch keys are released

#### Scenario: Brightness modifier changes timbre
- **WHEN** the player engages the brightness modifier
- **THEN** the audible timbre and the corresponding visual material both become brighter

#### Scenario: Transpose shifts the register
- **WHEN** the player presses a transpose control
- **THEN** subsequent pitches sound in the shifted register and the visual octave level moves accordingly

### Requirement: Audio activation gate

The system SHALL NOT produce audio until the player has interacted with the page, and SHALL indicate the pending activation state.

#### Scenario: First interaction activates audio
- **WHEN** the player presses any key on a freshly loaded page
- **THEN** the system activates audio output and sounds the first note

#### Scenario: Activation state is visible
- **WHEN** audio has not yet been activated
- **THEN** the system displays a clear prompt to press a key to begin

### Requirement: Pointer input is visual only

The system SHALL bind pointer input to camera movement only, so no pointer interaction produces sound.

#### Scenario: Dragging the canvas
- **WHEN** the player drags the pointer across the canvas
- **THEN** the camera moves and no voice is started or altered
