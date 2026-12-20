import {
  BACKGROUND_ORDER, resolveBackgroundId,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import type { StyleMode } from './styleModes';
import { isTypefaceId, RETIRED_TYPEFACES, signatureTypeface, type TypefaceId } from './typefaces';
import { isWorldId, retiredWorldLanding, type WorldId } from './world';
import type { PosterPresetId } from './poster';

/** Clean look slugs. Every segment names itself, so defaults
 * can be omitted anywhere and the path stays readable:
 *   /                                    Bloom Rose noir Crayon
 *   /cosmic                              Cosmic Void Nebula
 *   /bloom/butter/minimal/cormorant
 *   /cosmic/lagoon/spectral/poster/gust
 * Text, seed, cuts and slider values stay in the query: they
 * are state, not look choices, and text belongs readable.
 * Canonical order is world, palette, background mode,
 * typeface, poster, motion. Parsing accepts any order. */

export const POSTER_MOTION_SLUGS: PosterPresetId[] = [
  'breathe', 'grow-wither', 'typed', 'gust', 'reach', 'scatter', 'visitor',
];

const RETIRED_STYLES = new Set(['original', 'cross-stitch', 'dotted', 'thread', 'ink', 'pen']);
const LEGACY_PALETTES = new Set([
  'noir', 'forest', 'tomato', 'mono', 'ember-night', 'neon-alley', 'deep-reef',
  // Autumn palettes, retired with their world.
  'maple-dusk', 'amber', 'cider', 'chestnut', 'ochre', 'russet', 'harvest', 'fog',
]);

export interface SlugLook {
  world?: WorldId;
  retiredWorld?: boolean;
  /** Living world a retired-world link lands in. */
  retiredTo?: WorldId;
  /** Raw palette token, resolved for the world by the caller
   * so other-world and retired palettes migrate with a note. */
  paletteToken?: string;
  style?: StyleMode;
  retiredStyle?: boolean;
  backgroundMode?: BackgroundMode;
  typeface?: TypefaceId;
  retiredTypeface?: boolean;
  poster?: boolean;
  posterPreset?: PosterPresetId;
  /** A segment named nothing we know. The app falls back to
   * the closest look and says so once, never blank. */
  invalid?: boolean;
  hasStyleToken?: boolean;
}

export function parseSlugPath(pathname: string): SlugLook {
  const look: SlugLook = {};
  const segments = pathname.split('/').filter(Boolean)
    .map((segment) => {
      try { return decodeURIComponent(segment).toLowerCase(); }
      catch { return segment.toLowerCase(); }
    });
  for (const segment of segments) {
    if (isWorldId(segment)) {
      look.world = segment;
      look.retiredWorld = false;
      look.retiredTo = undefined;
    }
    else if (retiredWorldLanding(segment)) {
      look.world = retiredWorldLanding(segment) ?? 'bloom';
      look.retiredWorld = true;
      look.retiredTo = look.world;
    } else if ((BACKGROUND_ORDER as string[]).includes(segment)
      || LEGACY_PALETTES.has(segment)) {
      look.paletteToken = segment;
    } else if (segment === 'crayon') {
      look.style = 'crayon';
      look.hasStyleToken = true;
    } else if (RETIRED_STYLES.has(segment)) {
      look.style = 'crayon';
      look.retiredStyle = true;
      look.hasStyleToken = true;
    } else if (segment === 'minimal' || segment === 'themed') {
      look.backgroundMode = segment;
    } else if (RETIRED_TYPEFACES.has(segment)) {
      look.typeface = 'marcellus';
      look.retiredTypeface = true;
    } else if (isTypefaceId(segment)) {
      look.typeface = segment;
      look.retiredTypeface = false;
    } else if (segment === 'poster') {
      look.poster = true;
    } else if ((POSTER_MOTION_SLUGS as string[]).includes(segment)) {
      look.posterPreset = segment as PosterPresetId;
      look.poster = true;
    } else {
      look.invalid = true;
    }
  }
  return look;
}

export interface SlugState {
  world?: WorldId;
  background?: BackgroundId;
  /** False keeps the world signature implicit: no palette
   * segment, so world switching keeps its signature rule. */
  backgroundChosen?: boolean;
  backgroundMode?: BackgroundMode;
  style?: StyleMode;
  typeface?: TypefaceId;
  /** False keeps the world signature face implicit, so a
   * world switch still lands on the other signature. */
  typefaceChosen?: boolean;
  mode?: 'type' | 'poster';
  posterPreset?: PosterPresetId;
}

/** Canonical slug path for a look. Defaults are omitted, so
 * the plain visit stays at / and Cosmic at /cosmic. */
export function slugPathForState(state: SlugState): string {
  const world = state.world ?? 'bloom';
  const segments: string[] = [];
  if (state.backgroundChosen !== false && state.background) {
    segments.push(state.background);
  }
  // Crayon is the only style and stays implicit in slugs.
  if (state.backgroundMode === 'minimal') segments.push('minimal');
  if (state.typeface
    && (state.typefaceChosen || state.typeface !== signatureTypeface(world))) {
    segments.push(state.typeface);
  }
  if (state.mode === 'poster') {
    segments.push('poster');
    if (state.posterPreset && state.posterPreset !== 'breathe') {
      segments.push(state.posterPreset);
    }
  }
  if (segments.length === 0) return world === 'cosmic' ? '/cosmic' : '/';
  // A bare Poster in the default look reads cleanest alone.
  if (world === 'bloom' && segments[0] === 'poster') {
    return `/${segments.join('/')}`;
  }
  return `/${world}/${segments.join('/')}`;
}

/** Add or remove the Poster segment on an existing URL,
 * keeping every other slug and query value. Back/Forward
 * sentinels use this so layer URLs stay slug-clean. */
export function withPosterSlug(
  baseUrl: string,
  poster: boolean,
  preset?: PosterPresetId,
): string {
  const url = new URL(baseUrl);
  const look = parseSlugPath(url.pathname);
  url.pathname = slugPathForState({
    world: look.world,
    background: look.paletteToken
      ? resolveBackgroundId(look.paletteToken) ?? undefined : undefined,
    backgroundChosen: look.paletteToken !== undefined,
    backgroundMode: look.backgroundMode,
    style: look.style,
    typeface: look.typeface,
    typefaceChosen: look.typeface !== undefined,
    mode: poster ? 'poster' : 'type',
    posterPreset: preset ?? look.posterPreset,
  });
  url.searchParams.delete('mode');
  url.searchParams.delete('motion');
  return url.toString();
}
