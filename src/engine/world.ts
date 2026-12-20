import type { StyleMode } from './styleModes';

/** Worlds are independent from backgrounds: a world decides what
 * grows and how it behaves, a background is the palette it grows
 * in. Switching world preserves the words, seed, background and
 * style, so the same phrase transforms live. */
export type WorldId = 'bloom' | 'cosmic' | 'autumn';

export const WORLD_ORDER: WorldId[] = ['bloom', 'cosmic', 'autumn'];

export const WORLD_LABELS: Record<WorldId, string> = {
  bloom: 'Bloom',
  cosmic: 'Cosmic',
  autumn: 'Autumn',
};

export function isWorldId(value: string | null): value is WorldId {
  return value === 'bloom' || value === 'cosmic' || value === 'autumn';
}

/** Retired worlds land in Cosmic, words and seed intact, so old
 * share links and same-tab drafts keep opening. */
const RETIRED_WORLDS = new Set(['ember', 'neon-rain', 'neon', 'ocean']);

export function resolveWorldId(value: string | null): WorldId | null {
  if (isWorldId(value)) return value;
  if (value !== null && RETIRED_WORLDS.has(value)) return 'cosmic';
  return null;
}

/** Runtime guard for snapshots: an undo entry somehow carrying a
 * retired world restores as Cosmic instead of a missing scene. */
export function guardWorldId(value: string | null | undefined): WorldId {
  return resolveWorldId(value ?? null) ?? 'bloom';
}

/** Stage hint per world and style. Bloom keeps its exact wording;
 * Cosmic names its own verbs: space leaves an orbital gap,
 * backspace settles a system back to its anchor, and the
 * planets revolve constantly around the word. */
export function hintForWorldStyle(world: WorldId, _style: StyleMode, compact = false): string {
  if (world === 'bloom') {
    const verb = 'rubs out';
    // Phones need a tap before the keyboard exists, so the
    // compact hint leads with it and stays one line.
    if (compact) return 'tap, type to grow · drag prune · enter clears';
    return `type a word to grow · drag to prune · backspace ${verb} · enter clears`;
  }
  if (world === 'autumn') {
    if (compact) return 'tap, type to fall · enter clears';
    return 'type a word to fall · leaves keep falling · backspace crumbles · enter clears';
  }
  const verb = 'rubs out';
  // Phones get the short form so the hint stays one line above
  // the dock; the full verbs live in the aria label.
  if (compact) return 'tap, type to orbit · enter clears';
  return `type a word to orbit · planets keep revolving · backspace ${verb} · enter clears`;
}

/** After the first word the empty stage only needs the
 * invitation, not the whole lesson again. */
export function shortHintForWorld(world: WorldId, compact = false): string {
  const verb = world === 'cosmic' ? 'orbit' : world === 'autumn' ? 'fall' : 'grow';
  return compact ? `tap, type to ${verb}` : `type to ${verb}`;
}

/** True for share links from the retired worlds, so the app
 * can say where the words landed instead of migrating silently. */
export function isRetiredWorldParam(value: string | null): boolean {
  return value !== null && RETIRED_WORLDS.has(value);
}
