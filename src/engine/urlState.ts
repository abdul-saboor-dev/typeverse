import {
  resolveBackgroundMode, resolvePaletteForWorld,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import {
  applyStyleUrl, clampStyleParams, DEFAULT_STYLE_PARAMS, parseStyleUrl,
  type StyleMode, type StyleParams,
} from './styleModes';
import { resolveWorldId, type WorldId } from './world';
import { stripLegacyMotionParams } from './authoredMotion';
import { graphemeUnits, removeLastGrapheme } from './textUnits';
import type { PosterPresetId } from './poster';
import { resolveTypefaceId, type TypefaceId } from './typefaces';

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
  // A share link carries the exact setup and nothing else:
  // tracking and unknown parameters do not ride along.
  const known = new Set(['p', 'bm', 't', 'seed', 'cut', 'w', 'style', 'spx', 'crw', 'mode', 'motion', 'f']);
  for (const key of [...url.searchParams.keys()]) {
    if (!known.has(key)) url.searchParams.delete(key);
  }
  // p is the one palette parameter. An older bg beside it went
  // stale after palette changes and won on reload, restoring the
  // wrong palette, so it is always removed here.
  url.searchParams.delete('bg');
  // Legacy style aliases never ride along in a fresh share link:
  // a stale s= or tw= beside the current style only confuses
  // anyone reading or editing the link by hand.
  for (const legacy of ['s', 'tw', 'pw', 'pen']) url.searchParams.delete(legacy);
  if (state.backgroundChosen === false) url.searchParams.delete('p');
  else url.searchParams.set('p', state.background);
  // Themed is the unmarked default, so older links keep their
  // signature backdrop. Only Minimal needs a parameter.
  if (state.backgroundMode === 'minimal') url.searchParams.set('bm', 'minimal');
  else url.searchParams.delete('bm');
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
  // World rides beside the palette: Bloom stays the unmarked
  // default so every older link keeps its meaning.
  if (state.world && state.world !== 'bloom') url.searchParams.set('w', state.world);
  else url.searchParams.delete('w');
  // Playfair is the unmarked default, so every older link
  // keeps its exact meaning and look.
  if (state.typeface && state.typeface !== 'playfair') {
    url.searchParams.set('f', state.typeface);
  } else url.searchParams.delete('f');
  // Poster share links open the studio with the same motion.
  // Type stays unmarked, and Breathe is the Poster default.
  if (state.mode === 'poster') {
    url.searchParams.set('mode', 'poster');
    if (state.posterPreset && state.posterPreset !== 'breathe') {
      url.searchParams.set('motion', state.posterPreset);
    } else url.searchParams.delete('motion');
  } else {
    url.searchParams.delete('mode');
    url.searchParams.delete('motion');
  }
  url.hash = '';
  // Older links may carry Tune parameters. They never change
  // authored timing, and rewriting a link strips them for good.
  const withControls = stripLegacyMotionParams(url.toString());
  if (state.style && state.styleParams) {
    const styled = new URL(applyStyleUrl(
      withControls,
      state.backgroundChosen === false ? null : state.background,
      state.style,
      state.styleParams,
    ));
    // Share links carry only style information that changes
    // the artwork. Default Original and the inactive slider
    // parameter are parser defaults, not link payload.
    const params = clampStyleParams(state.styleParams);
    if (state.style === 'original') {
      styled.searchParams.delete('style');
      styled.searchParams.delete('spx');
      styled.searchParams.delete('crw');
    } else if (state.style === 'cross-stitch') {
      styled.searchParams.delete('crw');
      if (params.spx === DEFAULT_STYLE_PARAMS.spx) styled.searchParams.delete('spx');
    } else {
      styled.searchParams.delete('spx');
      if (params.crw === DEFAULT_STYLE_PARAMS.crw) styled.searchParams.delete('crw');
    }
    return styled.toString();
  }
  return withControls;
}

export function decodeSharedState(search: string): Partial<SharedState> {
  const params = new URLSearchParams(search);
  const result: Partial<SharedState> = {};
  const text = params.get('t');
  // Leading spaces are stripped everywhere typing enters, so a
  // hand-edited share link lands centred too. Trailing space is
  // kept: it is part of the shared garden.
  if (text !== null) result.text = sanitiseText(text).replace(/^ +/, '');
  const styleState = parseStyleUrl(search);
  // p wins over the legacy bg when both are present: p is what
  // the app keeps current as palettes change. The palette is
  // resolved for the world the link opens in, so a retired or
  // other-world palette lands on the nearest pleasant one.
  const world = resolveWorldId(params.get('w')) ?? 'bloom';
  const palette = resolvePaletteForWorld(params.get('p'), world)
    ?? resolvePaletteForWorld(params.get('bg'), world);
  if (palette) {
    result.background = palette.id;
    if (palette.migrated) result.paletteMigrated = true;
  }
  const backgroundMode = resolveBackgroundMode(params.get('bm'));
  if (backgroundMode) result.backgroundMode = backgroundMode;
  result.style = styleState.style;
  result.styleParams = styleState.params;
  const seed = params.get('seed');
  if (seed !== null && /^\d+$/.test(seed)) {
    const parsed = Number(seed);
    if (parsed <= 0xffffffff) result.seed = parsed >>> 0;
  }
  if (params.get('w') !== null && resolveWorldId(params.get('w'))) {
    result.world = world;
  }
  if (params.get('f') !== null) result.typeface = resolveTypefaceId(params.get('f'));
  if (params.get('mode') === 'poster') result.mode = 'poster';
  if (result.mode === 'poster') {
    // Local list, not an import: Poster stays a lazy chunk and
    // its preset labels must not ride in the main bundle.
    const motion = params.get('motion');
    if (motion && ['breathe', 'grow-wither', 'typed', 'gust', 'reach', 'scatter', 'visitor'].includes(motion)) {
      result.posterPreset = motion as PosterPresetId;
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
  return new URL(encodeSharedState(
    { ...state, mode: 'type', posterPreset: undefined },
    'https://typeverse.invalid/',
  )).search;
}

export function decodeSessionDraft(value: string | null): Partial<SharedState> | null {
  if (!value) return null;
  const draft = decodeSharedState(value);
  return draft.text?.trim() ? draft : null;
}
