import type { StyleMode } from './styleModes';

/** Worlds are independent from backgrounds: a world decides what
 * grows and how it behaves, a background is the palette it grows
 * in. Switching world preserves the words, seed, background and
 * style, so the same phrase transforms live. */
export type WorldId = 'bloom' | 'cosmic' | 'ember';

export const WORLD_ORDER: WorldId[] = ['bloom', 'cosmic', 'ember'];

export const WORLD_LABELS: Record<WorldId, string> = {
  bloom: 'Bloom',
  cosmic: 'Cosmic',
  ember: 'Ember',
};

export function isWorldId(value: string | null): value is WorldId {
  return value === 'bloom' || value === 'cosmic' || value === 'ember';
}

/** Neon Rain and Ocean were deleted and replaced by Ember, so
 * their old share links land in Ember, words and seed intact. */
export function resolveWorldId(value: string | null): WorldId | null {
  if (isWorldId(value)) return value;
  if (value === 'neon-rain' || value === 'neon' || value === 'ocean') return 'ember';
  return null;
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
      crayon: 'rubs out',
    }[style];
    // Phones need a tap before the keyboard exists, so the
    // compact hint leads with it and stays one line.
    if (compact) return 'tap, type to grow · tap a rose · drag prune · enter clears';
    return `type a word to grow · tap a rose · drag to prune · backspace ${verb} · enter clears`;
  }
  if (world === 'ember') {
    const verb = {
      original: 'ashes',
      'cross-stitch': 'unstitches',
      crayon: 'rubs out',
    }[style];
    if (compact) return 'tap, type to kindle · tap a letter · drag wind · enter clears';
    return `type a word to kindle · tap a letter · drag wind · backspace ${verb} · enter clears`;
  }
  const verb = {
    original: 'collapses',
    'cross-stitch': 'unstitches',
    crayon: 'rubs out',
  }[style];
  // Phones get the short form so the hint stays one line above
  // the dock; the full verbs live in the aria label.
  if (compact) return 'tap, type to orbit · tap a planet · drag gravity · enter clears';
  return `type a word to orbit · tap a planet · drag bends gravity · backspace ${verb} · enter clears`;
}

/** After the first word the empty stage only needs the
 * invitation, not the whole lesson again. */
export function shortHintForWorld(world: WorldId, compact = false): string {
  const verb = world === 'cosmic' ? 'orbit' : world === 'ember' ? 'kindle' : 'grow';
  return compact ? `tap, type to ${verb}` : `type to ${verb}`;
}

/** True for share links from the retired worlds, so the app
 * can say where the words landed instead of migrating silently. */
export function isRetiredWorldParam(value: string | null): boolean {
  return value === 'neon-rain' || value === 'neon' || value === 'ocean';
}
