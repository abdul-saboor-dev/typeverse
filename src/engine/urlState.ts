import { resolveBackgroundId, type BackgroundId } from '../themes/backgrounds';
import { applyStyleUrl, parseStyleUrl, type StyleMode, type StyleParams } from './styleModes';

export interface SharedState {
  text: string;
  background: BackgroundId;
  seed: number;
  style?: StyleMode;
  styleParams?: StyleParams;
  prunedIds?: string[];
}

export const MAX_TEXT_LENGTH = 48;

export function sanitiseText(value: string): string {
  // Case is preserved exactly as typed, so state, share links and
  // exports all carry what is shown on stage, caps included.
  // Control characters and pictographs are dropped: they have no
  // glyph in the serif and rendered as giant colour emoji that
  // broke the line layout. Slicing by code point never splits a
  // surrogate pair at the length cap.
  const cleaned = value
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\ufe0f/g, '');
  return [...cleaned].slice(0, MAX_TEXT_LENGTH).join('');
}

export function removeLastCodePoint(value: string): string {
  return [...value].slice(0, -1).join('');
}

const PRUNED_ID_PATTERN = /^(plant|runner|link|tail)-\d+-.+$/;

export function encodeSharedState(state: SharedState, baseUrl: string): string {
  const url = new URL(baseUrl);
  // p is the one palette parameter. An older bg beside it went
  // stale after palette changes and won on reload, restoring the
  // wrong palette, so it is always removed here.
  url.searchParams.delete('bg');
  url.searchParams.set('p', state.background);
  if (state.text.trim()) {
    url.searchParams.set('t', state.text);
    url.searchParams.set('seed', String(state.seed >>> 0));
    const pruned = (state.prunedIds ?? []).filter((id) => PRUNED_ID_PATTERN.test(id));
    if (pruned.length > 0) url.searchParams.set('cut', pruned.map(encodeURIComponent).join('.'));
    else url.searchParams.delete('cut');
  } else {
    url.searchParams.delete('t');
    url.searchParams.delete('seed');
    url.searchParams.delete('cut');
  }
  url.hash = '';
  if (state.style && state.styleParams) {
    return applyStyleUrl(url.toString(), state.background, state.style, state.styleParams);
  }
  return url.toString();
}

export function decodeSharedState(search: string): Partial<SharedState> {
  const params = new URLSearchParams(search);
  const result: Partial<SharedState> = {};
  const text = params.get('t');
  if (text !== null) result.text = sanitiseText(text);
  const styleState = parseStyleUrl(search);
  // p wins over the legacy bg when both are present: p is what
  // the app keeps current as palettes change.
  const resolved = styleState.background ?? resolveBackgroundId(params.get('bg'));
  if (resolved) result.background = resolved;
  result.style = styleState.style;
  result.styleParams = styleState.params;
  const seed = params.get('seed');
  if (seed !== null && /^\d+$/.test(seed)) {
    const parsed = Number(seed);
    if (parsed <= 0xffffffff) result.seed = parsed >>> 0;
  }
  const cut = params.get('cut');
  if (cut) {
    result.prunedIds = cut.split('.').map((part) => {
      try { return decodeURIComponent(part); } catch { return ''; }
    }).filter((id) => PRUNED_ID_PATTERN.test(id)).slice(0, 96);
  }
  return result;
}
