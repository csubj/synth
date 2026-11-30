## Purpose

Recognizes what the player is holding and displays harmonic relation alongside acoustic roughness, so the instrument teaches real harmony through the visual field rather than a tutorial or scoreboard.

## ADDED Requirements

### Requirement: Chord recognition

The system SHALL identify the currently held pitch-class set and report its root, chord quality, inversion-agnostic note set, and a roughness score, treating enharmonic spellings as equivalent.

#### Scenario: Common chord is recognized
- **WHEN** the player holds a pitch-class set matching a common chord quality
- **THEN** the system reports that root and quality

#### Scenario: Voicing does not change recognition
- **WHEN** the player plays the same pitch-class set in a different octave distribution
- **THEN** the system reports the same root and quality

#### Scenario: Unrecognized set still reports
- **WHEN** the player holds a set that does not match a named chord quality
- **THEN** the system still reports the note set and a roughness score rather than reporting nothing

### Requirement: Validated roughness model

The system SHALL compute acoustic roughness from interval structure using a documented dissonance model, and the model's ordering MUST be validated against an expected ranking before the guidance field is trusted.

#### Scenario: Model matches expected ranking
- **WHEN** the roughness model is run over a reference set of intervals
- **THEN** its ordering matches the expected consonance-to-dissonance ranking

#### Scenario: Model failure is visible
- **WHEN** the validation ranking does not match expectation
- **THEN** the discrepancy is reported rather than silently shipped

### Requirement: Two-layer affinity field

The system SHALL display, for every ring position, two distinct signals: harmonic relation to the held notes based on fifths proximity, and acoustic roughness based on interval class. The two signals MUST be visually distinguishable from each other.

#### Scenario: Layers are distinguishable
- **WHEN** a player views the field while holding notes
- **THEN** harmonic relation and acoustic roughness appear as separate signals rather than a single combined glow

#### Scenario: Conflicting signals are shown honestly
- **WHEN** a pitch class is harmonically near but acoustically rough
- **THEN** the field shows high harmonic relation together with high roughness rather than averaging them away

#### Scenario: Consonant regions are identifiable
- **WHEN** notes are held
- **THEN** positions forming smooth intervals are visually identifiable as smooth

#### Scenario: Tritone is marked as most rough
- **WHEN** notes are held
- **THEN** the tritone position shows the highest roughness

### Requirement: Field tracks the held chord

The system SHALL update the affinity field as the held pitch-class set changes, and SHALL clear the field when no notes are held.

#### Scenario: Adding a note updates the field
- **WHEN** the player adds a note to a held chord
- **THEN** the field updates to reflect relations to the new set

#### Scenario: Empty chord clears the field
- **WHEN** the player releases all notes
- **THEN** the field returns to an unmarked state

### Requirement: Tonal center indication

The system SHALL indicate an inferred tonal center as a marker on the fixed ring without rotating the ring itself.

#### Scenario: Center is indicated without rotation
- **WHEN** the system infers a tonal center from the held notes
- **THEN** a marker identifies that center while ring positions stay fixed

#### Scenario: Ambiguous harmony omits the marker
- **WHEN** the held notes do not support a clear tonal center
- **THEN** the system omits the marker rather than asserting a misleading center
