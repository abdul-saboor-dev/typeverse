import {
  resolveBackgroundMode, resolvePaletteForWorld,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import {
  clampStyleParams, DEFAULT_STYLE_PARAMS, parseStyleUrl,
  type StyleMode, type StyleParams,
} from './styleModes';
import { parseSlugPath, slugPathForState } from './slugs';
import { isRetiredWorldParam, resolveWorldId, type WorldId } from './world';
import { stripLegacyMotionParams } from './authoredMotion';
import { graphemeUnits, removeLastGrapheme } from './textUnits';
import type { PosterPresetId } from './poster';
import { resolveTypefaceId, RETIRED_TYPEFACES, type TypefaceId } from './typefaces';

export interface SharedState {
  text: string;
  background: BackgroundId;
  /** False keeps an untouched world signature implicit in the
   * link, so the recipient still gets signature switching. */
  backgroundChosen?: boolean;
  /** Decode only: the link named a retired palette or one from
   * the other world, and it landed on the nearest pleasant
   * palette. The app says so once, then rewrites the link. */
  paletteMigrated?: boolean;
  backgroundMode?: BackgroundMode;
  seed: number;
  style?: StyleMode;
  styleParams?: StyleParams;
  prunedIds?: string[];
  world?: WorldId;
  mode?: 'type' | 'poster';
  posterPreset?: PosterPresetId;
  typeface?: TypefaceId;
  typefaceChosen?: boolean;
  /** Decode only: the link named a retired world or style, or
   * a slug segment nothing knows. The app says where the
   * words landed once, then rewrites the link to slugs. */
  retiredWorld?: boolean;
  retiredStyle?: boolean;
  retiredTypeface?: boolean;
  slugInvalid?: boolean;
}

export const MAX_TEXT_LENGTH = 48;

export function sanitiseText(value: string): string {
  // Case is preserved exactly as typed, so state, share links and
  // exports all carry what is shown on stage, caps included.
  // Control characters, bidi overrides and pictographs are
  // dropped: they have no glyph in the serif, rendered as giant
  // colour emoji, or could reorder the stage against the typer.
  // Slicing by grapheme never splits a letter from its marks.
  const cleaned = value
    .normalize('NFC')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/\p{Zs}/gu, ' ')
    .replace(/[\r\n\t\u0085\u2028\u2029]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f\u00ad]/g, '')
    // Format and bidi controls grow invisible plants or reorder
    // text against the typer. ZWJ and ZWNJ stay: real words
    // need them between letters.
    .replace(/(?![\u200c\u200d])\p{Cf}/gu, '')
    // Copyright, registered and trademark signs are type, not emoji.
    .replace(/(?![\u00a9\u00ae\u2122])\p{Extended_Pictographic}/gu, '')
    .replace(/[\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}\u20e3\ufe0e\ufe0f]/gu, '')
    .replace(/\u200d{2,}/g, '\u200d')
    .replace(/(?<![\p{L}\p{Mn}])\u200d|\u200d(?!\p{L})/gu, '')
    // ZWNJ joins letters inside real words. Standalone or at a
    // boundary it plants an invisible garden that enables share
    // and export with nothing on stage.
    .replace(/\u200c{2,}/g, '\u200c')
    .replace(/(?<![\p{L}\p{Mn}])\u200c|\u200c(?!\p{L})/gu, '')
    // One trailing space pauses the runner. A run of them used
    // to shrink the whole garden around one visible letter.
    .replace(/ {2,}$/, ' ');
  return graphemeUnits(cleaned).slice(0, MAX_TEXT_LENGTH).join('');
}

/** The one normaliser both typing surfaces share: sanitise,
 * then strip leading spaces that plant nothing. */
export function normaliseTextInput(value: string): string {
  return sanitiseText(value).replace(/^ +/, '');
}

export function removeLastCodePoint(value: string): string {
  // Backspace removes the letter the typer sees, marks and all.
  return removeLastGrapheme(value);
}

const PRUNED_ID_PATTERN = /^(plant|runner|link|tail)-\d+-.+$/;

/** Compact cut tokens. A heavily pruned garden used to repeat
 * the seed and character in every id, so the share link grew
 * by about 22 characters per snip. The seed and text already
 * ride in the link, so a cut only needs its kind and index:
 * p12 plant, r3 runner, t11l/t11r tails. Ids whose seed or
 * character does not match the link keep the long form, and
 * long-form tokens from older links still decode. */
function compactCutToken(id: string, seed: number, units: string[]): string | null {
  const plant = /^plant-(\d+)-(\d+)-([\s\S]+)$/.exec(id);
  if (plant) {
    const index = Number(plant[2]);
    return Number(plant[1]) === (seed >>> 0) && units[index] === plant[3]
      ? `p${index}` : null;
  }
  const runner = /^runner-(\d+)-(\d+)$/.exec(id);
  if (runner) {
    return Number(runner[1]) === (seed >>> 0) ? `r${Number(runner[2])}` : null;
  }
  const tail = /^tail-(\d+)-(\d+)-(-?1)$/.exec(id);
  if (tail) {
    return Number(tail[1]) === (seed >>> 0)
      ? `t${Number(tail[2])}${tail[3] === '-1' ? 'l' : 'r'}` : null;
  }
  return null;
}

function expandCutToken(
  token: string,
  seed: number | undefined,
  units: string[],
): string | null {
  if (seed === undefined) return null;
  const plant = /^p(\d+)$/.exec(token);
  if (plant) {
    const index = Number(plant[1]);
    return units[index] !== undefined
      ? `plant-${seed >>> 0}-${index}-${units[index]}` : null;
  }
  const runner = /^r(\d+)$/.exec(token);
  if (runner) return `runner-${seed >>> 0}-${Number(runner[1])}`;
  const tail = /^t(\d+)([lr])$/.exec(token);
  if (tail) return `tail-${seed >>> 0}-${Number(tail[1])}-${tail[2] === 'l' ? -1 : 1}`;
  return null;
}

export function encodeSharedState(state: SharedState, baseUrl: string): string {
  const url = new URL(baseUrl);
  // Look choices live in slug segments now; the query carries
  // only state: text, seed, cuts and slider values. Tracking,
  // unknown and legacy look parameters never ride along.
  const keep = new Set(['t', 'seed', 'cut', 'spx', 'crw']);
  for (const key of [...url.searchParams.keys()]) {
    if (!keep.has(key)) url.searchParams.delete(key);
  }
  url.pathname = slugPathForState(state);
  if (state.text.trim()) {
    url.searchParams.set('t', state.text);
    url.searchParams.set('seed', String(state.seed >>> 0));
    const pruned = [...new Set(state.prunedIds ?? [])]
      .filter((id) => PRUNED_ID_PATTERN.test(id));
    if (pruned.length > 0) {
      // Decode strips leading spaces, so compact indices are
      // only safe when the shared text has none to strip.
      const units = state.text.startsWith(' ') ? null : graphemeUnits(state.text);
      // encodeURIComponent leaves '.' alone, and '.' is the
      // separator: a cut on a full-stop character used to split
      // into two invalid ids on decode and silently restore.
      url.searchParams.set('cut', pruned.slice(0, 128)
        .map((id) => (units ? compactCutToken(id, state.seed, units) : null)
          ?? encodeURIComponent(id).replace(/\./g, '%2E')).join('.'));
    }
    else url.searchParams.delete('cut');
  } else {
    url.searchParams.delete('t');
    url.searchParams.delete('seed');
    url.searchParams.delete('cut');
  }
  // Slider values ride only when they change the artwork:
  // default Original and the inactive slider are parser
  // defaults, not link payload.
  if (state.style && state.styleParams) {
    const params = clampStyleParams(state.styleParams);
    if (state.style === 'cross-stitch' && params.spx !== DEFAULT_STYLE_PARAMS.spx) {
      url.searchParams.set('spx', params.spx.toFixed(1));
    } else url.searchParams.delete('spx');
    if (state.style === 'crayon' && params.crw !== DEFAULT_STYLE_PARAMS.crw) {
      url.searchParams.set('crw', params.crw.toFixed(3));
    } else url.searchParams.delete('crw');
  }
  url.hash = '';
  // Older links may carry Tune parameters. They never change
  // authored timing, and rewriting a link strips them for good.
  return stripLegacyMotionParams(url.toString());
}

/** Decode a slug URL, an old query link, or a bare search
 * string. Slug segments win over legacy query look values;
 * both forms land on the same state, so every link ever
 * shared keeps opening. */
export function decodeSharedState(input: string): Partial<SharedState> {
  let pathname = '/';
  let search = input;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    const url = new URL(input);
    pathname = url.pathname;
    search = url.search;
  } else if (input.startsWith('/')) {
    const queryAt = input.indexOf('?');
    pathname = queryAt >= 0 ? input.slice(0, queryAt) : input;
    search = queryAt >= 0 ? input.slice(queryAt) : '';
  }
  const params = new URLSearchParams(search);
  const slug = parseSlugPath(pathname);
  const result: Partial<SharedState> = {};
  const text = params.get('t');
  // Leading spaces are stripped everywhere typing enters, so a
  // hand-edited share link lands centred too. Trailing space is
  // kept: it is part of the shared garden.
  if (text !== null) result.text = sanitiseText(text).replace(/^ +/, '');
  const styleState = parseStyleUrl(search);
  // p wins over the legacy bg when both are present: p is what
  // the app kept current as palettes changed. The palette is
  // resolved for the world the link opens in, so a retired or
  // other-world palette lands on the nearest pleasant one.
  const world = slug.world ?? resolveWorldId(params.get('w')) ?? 'bloom';
  const palette = resolvePaletteForWorld(slug.paletteToken ?? null, world)
    ?? resolvePaletteForWorld(params.get('p'), world)
    ?? resolvePaletteForWorld(params.get('bg'), world);
  if (palette) {
    result.background = palette.id;
    if (palette.migrated) result.paletteMigrated = true;
  }
  const backgroundMode = slug.backgroundMode
    ?? resolveBackgroundMode(params.get('bm'));
  if (backgroundMode) result.backgroundMode = backgroundMode;
  result.style = slug.style ?? styleState.style;
  result.styleParams = styleState.params;
  const seed = params.get('seed');
  if (seed !== null && /^\d+$/.test(seed)) {
    const parsed = Number(seed);
    if (parsed <= 0xffffffff) result.seed = parsed >>> 0;
  }
  if (slug.world || (params.get('w') !== null && resolveWorldId(params.get('w')))) {
    result.world = world;
  }
  if (slug.retiredWorld || isRetiredWorldParam(params.get('w'))) result.retiredWorld = true;
  if (slug.retiredStyle || params.get('style') === 'thread'
    || params.get('style') === 'ink' || params.get('s') === 'thread'
    || params.get('s') === 'ink') result.retiredStyle = true;
  if (slug.invalid) result.slugInvalid = true;
  if (slug.retiredTypeface || RETIRED_TYPEFACES.has(params.get('f') ?? '')) {
    result.typeface = 'marcellus';
    result.typefaceChosen = true;
    result.retiredTypeface = true;
  } else if (slug.typeface) {
    result.typeface = slug.typeface;
    result.typefaceChosen = true;
  } else if (params.get('f') !== null) {
    result.typeface = resolveTypefaceId(params.get('f'));
    result.typefaceChosen = true;
  }
  if (slug.poster || params.get('mode') === 'poster') result.mode = 'poster';
  if (result.mode === 'poster') {
    if (slug.posterPreset) result.posterPreset = slug.posterPreset;
    else {
      // Local list, not an import: Poster stays a lazy chunk and
      // its preset labels must not ride in the main bundle.
      const motion = params.get('motion');
      if (motion && ['breathe', 'grow-wither', 'typed', 'gust', 'reach', 'scatter', 'visitor'].includes(motion)) {
        result.posterPreset = motion as PosterPresetId;
      }
    }
  }
  const cut = params.get('cut');
  if (cut) {
    const units = graphemeUnits(result.text ?? '');
    result.prunedIds = [...new Set(cut.split('.').map((part) => {
      let token = '';
      try { token = decodeURIComponent(part); } catch { return ''; }
      return expandCutToken(token, result.seed, units) ?? token;
    }).filter((id) => PRUNED_ID_PATTERN.test(id)))].slice(0, 128);
  }
  return result;
}

/** Same-tab draft for plain typing. A reload in the tab that
 * typed the words restores them; a new tab still opens blank
 * with the intro, and the address bar stays free of t until
 * Share or Poster. The draft reuses share encoding, so seed,
 * palette, style and pruned growth restore exactly. */
export const SESSION_DRAFT_KEY = 'typeverse-session-draft-v1';

export function encodeSessionDraft(state: SharedState): string | null {
  if (!state.text.trim()) return null;
  const url = new URL(encodeSharedState(
    { ...state, mode: 'type', posterPreset: undefined },
    'https://typeverse.invalid/',
  ));
  return `${url.pathname}${url.search}`;
}

export function decodeSessionDraft(value: string | null): Partial<SharedState> | null {
  if (!value) return null;
  const draft = decodeSharedState(value);
  return draft.text?.trim() ? draft : null;
}
