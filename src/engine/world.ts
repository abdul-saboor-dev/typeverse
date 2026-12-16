import type { StyleMode } from './styleModes';

/** Worlds are independent from backgrounds: a world decides what
 * grows and how it behaves, a background is the palette it grows
 * in. Switching world preserves the words, seed, background and
 * style, so the same phrase transforms live. */
export type WorldId = 'bloom' | 'cosmic';

export const WORLD_ORDER: WorldId[] = ['bloom', 'cosmic'];

export const WORLD_LABELS: Record<WorldId, string> = {
  bloom: 'Bloom',
  cosmic: 'Cosmic',
};

export function isWorldId(value: string | null): value is WorldId {
  return value === 'bloom' || value === 'cosmic';
}

/** Stage hint per world and style. Bloom keeps its exact wording;
 * Cosmic names its own verbs: space leaves an orbital gap,
 * backspace collapses a system into stardust, drag is a gravity
 * well instead of scissors. */
export function hintForWorldStyle(world: WorldId, style: StyleMode, compact = false): string {
  if (world === 'bloom') {
    const verb = {
      original: 'withers',
      'cross-stitch': 'unstitches',
      ink: 'erases',
      crayon: 'rubs out',
    }[style];
    return `type to grow      space cuts      backspace ${verb}      enter clears`;
  }
  const verb = {
    original: 'collapses',
    'cross-stitch': 'unstitches',
    ink: 'erases',
    crayon: 'rubs out',
  }[style];
  // Phones get the short form so the hint stays one line above
  // the dock; the full verbs live in the aria label.
  if (compact) return 'type to orbit    space gaps    drag gravity    enter clears';
  return `type to orbit      space gaps      backspace ${verb}      drag bends gravity      enter clears`;
}
