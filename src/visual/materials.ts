/**
 * Chord-quality material mapping.
 *
 * Quality is encoded in material and light behavior, not hue alone: clear crystal
 * with interior glow (major), dark opaque with edge light (minor), fractured and
 * separating (diminished), and light-splitting (augmented). Every quality has a
 * distinct non-hue signature — opacity, crack amount, interior glow, edge light,
 * spectral split — so it stays readable in monochrome and with color-vision
 * deficiency.
 */

import type { MaterialKind } from '../harmony/chords';

export interface MaterialParameters {
  readonly interiorGlow: number;
  readonly edgeLight: number;
  readonly crackAmount: number;
  readonly spectralSplit: number;
  readonly separation: number;
  readonly opacity: number;
  readonly roughness: number;
  readonly metalness: number;
  /** Stable shader id for the material. */
  readonly qualityId: number;
  readonly label: string;
}

export const MATERIAL_PARAMETERS: Readonly<Record<MaterialKind, MaterialParameters>> = {
  'clear-crystal': {
    interiorGlow: 0.95,
    edgeLight: 0.25,
    crackAmount: 0.08,
    spectralSplit: 0,
    separation: 0,
    opacity: 0.5,
    roughness: 0.05,
    metalness: 0,
    qualityId: 0,
    label: 'clear crystal',
  },
  obsidian: {
    interiorGlow: 0.12,
    edgeLight: 0.95,
    crackAmount: 0.18,
    spectralSplit: 0,
    separation: 0.05,
    opacity: 0.96,
    roughness: 0.42,
    metalness: 0.35,
    qualityId: 1,
    label: 'obsidian',
  },
  fractured: {
    interiorGlow: 0.4,
    edgeLight: 0.55,
    crackAmount: 1,
    spectralSplit: 0,
    separation: 0.75,
    opacity: 0.82,
    roughness: 0.62,
    metalness: 0.08,
    qualityId: 2,
    label: 'fractured',
  },
  prismatic: {
    interiorGlow: 0.7,
    edgeLight: 0.4,
    crackAmount: 0.22,
    spectralSplit: 1,
    separation: 0.15,
    opacity: 0.7,
    roughness: 0.12,
    metalness: 0.18,
    qualityId: 3,
    label: 'prismatic',
  },
  frosted: {
    interiorGlow: 0.2,
    edgeLight: 0.3,
    crackAmount: 0.25,
    spectralSplit: 0,
    separation: 0.05,
    opacity: 0.85,
    roughness: 0.55,
    metalness: 0.04,
    qualityId: 4,
    label: 'frosted',
  },
};

export function materialFor(kind: MaterialKind): MaterialParameters {
  return MATERIAL_PARAMETERS[kind];
}

/**
 * Non-hue signature used to prove qualities stay distinguishable without color.
 * Hue is deliberately excluded.
 */
export function materialSignature(kind: MaterialKind): number[] {
  const parameters = materialFor(kind);
  return [
    parameters.interiorGlow,
    parameters.edgeLight,
    parameters.crackAmount,
    parameters.spectralSplit,
    parameters.separation,
    parameters.opacity,
    parameters.roughness,
  ];
}

/** Two qualities are distinguishable without hue when some channel differs. */
export function distinguishableWithoutHue(a: MaterialKind, b: MaterialKind): boolean {
  const left = materialSignature(a);
  const right = materialSignature(b);
  return left.some((value, index) => Math.abs(value - (right[index] as number)) > 0.15);
}

export function qualityIdForKind(kind: MaterialKind): number {
  return materialFor(kind).qualityId;
}

export const QUALITY_MATERIAL_KINDS: readonly MaterialKind[] = [
  'clear-crystal',
  'obsidian',
  'fractured',
  'prismatic',
];
