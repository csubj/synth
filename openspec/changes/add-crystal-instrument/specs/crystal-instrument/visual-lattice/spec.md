## Purpose

Renders the harmonic space as a crystalline 3D lattice so the player can see pitch position, chord quality, and harmonic tension as properties of physical material.

## ADDED Requirements

### Requirement: Fifths-ring spatial layout

The system SHALL place the twelve pitch classes on a fixed circular ring ordered by ascending fifths, so that adjacent positions are a perfect fifth apart and the tritone lies diametrically opposite.

#### Scenario: Adjacent positions are fifths
- **WHEN** the player sounds two pitch classes that occupy adjacent ring positions
- **THEN** those notes form a perfect fifth

#### Scenario: Tritone is opposite
- **WHEN** the player sounds a pitch class and its tritone
- **THEN** their visual notes appear at diametrically opposite ring positions

#### Scenario: Ring orientation is fixed
- **WHEN** the player moves through different tonal centers
- **THEN** the ring positions remain fixed so spatial memory is preserved

### Requirement: Octave axis

The system SHALL separate octave registers along a vertical axis, so that the same pitch class in different registers occupies a different height.

#### Scenario: Higher register appears higher
- **WHEN** the player sounds a pitch in a higher octave
- **THEN** its visual note appears at a higher position than the same pitch class in a lower octave

#### Scenario: Chord voicing is visible
- **WHEN** the player sounds a chord spread across octaves
- **THEN** the visual notes form a vertically extended structure distinguishable from a close voicing

### Requirement: Tritone fracture landmark

The system SHALL render a fixed structural fracture across the ring at the tritone axis, so the most dissonant interval has a permanent landmark.

#### Scenario: Fracture is always visible
- **WHEN** the scene is rendered, with or without notes
- **THEN** the fracture across the tritone axis is visible as part of the structure

#### Scenario: Fracture is identifiable as structural
- **WHEN** a player inspects the stage
- **THEN** the fracture reads as a permanent scar in the lattice rather than an active note effect

### Requirement: Chord quality encoded in material

The system SHALL encode chord quality in material and light behavior rather than hue alone: major chords as clear crystal with interior glow, minor chords as dark opaque material with edge light, diminished chords as fractured and separating material, and augmented chords as material that splits light into a spectrum.

#### Scenario: Major chord material
- **WHEN** the recognized chord is major
- **THEN** the affected material becomes clear and glows from within

#### Scenario: Minor chord material
- **WHEN** the recognized chord is minor
- **THEN** the affected material darkens and shows light only at its edges

#### Scenario: Diminished chord fractures
- **WHEN** the recognized chord is diminished
- **THEN** the affected material develops visible cracks and its parts begin to separate

#### Scenario: Augmented chord splits light
- **WHEN** the recognized chord is augmented
- **THEN** the affected material shows a visible spectral split

#### Scenario: Quality is readable without hue
- **WHEN** the player views a chord in a monochrome or color-vision-deficient rendering
- **THEN** chord quality remains distinguishable from material and shape alone

### Requirement: Note ignition lifecycle

The system SHALL render each note as a facet that ignites on onset, develops cracks and internal light while held, and cools on release, driven by the note's audible envelope rather than a fixed animation.

#### Scenario: Facet ignites on onset
- **WHEN** a note begins
- **THEN** its facet ignites with a visible crack and light bleed at the moment of the strike

#### Scenario: Held note evolves
- **WHEN** a note is held and blooms
- **THEN** its facet becomes more translucent and its internal light intensifies

#### Scenario: Released note cools
- **WHEN** a note is released
- **THEN** its facet dims and its cracks cool

### Requirement: Legibility under restraint

The system SHALL keep the stage readable at a glance, limiting bloom and visual density so that individual notes and chord shapes remain distinguishable when several voices are active.

#### Scenario: Dense chord stays legible
- **WHEN** the maximum voice count is active
- **THEN** each note remains visually distinguishable and the chord shape is readable

#### Scenario: Bloom does not wash out detail
- **WHEN** bloom is applied to ignited notes
- **THEN** the bloom does not obscure the geometry of the ring or the position of notes

### Requirement: Reduced motion support

The system SHALL provide a reduced-motion mode that suppresses pulsing and rapid motion while preserving pitch position and chord-quality information.

#### Scenario: Reduced motion is enabled
- **WHEN** the player enables reduced motion or the operating system requests it
- **THEN** pulsing and rapid animation are suppressed and static position and material still convey pitch and quality

### Requirement: Frame rate under load

The system SHALL maintain interactive frame rate with the maximum voice count active, and SHALL update visual note state without per-frame work that scales with voice count beyond bounded shader parameter updates.

#### Scenario: Maximum voices remain interactive
- **WHEN** the maximum voice count is active on the target hardware
- **THEN** camera movement and note animation remain responsive

#### Scenario: Visual update cost is bounded
- **WHEN** the number of active voices increases
- **THEN** the per-frame visual update cost stays within the frame budget
