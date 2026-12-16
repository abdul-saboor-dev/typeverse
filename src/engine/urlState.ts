import { resolveBackgroundId, type BackgroundId } from '../themes/backgrounds';
import { applyStyleUrl, parseStyleUrl, type StyleMode, type StyleParams } from './styleModes';

export interface SharedState {
  text: string;
  background: BackgroundId;
  seed: number;
  style?: StyleMode;
  styleParams?: StyleParams;
}

export const MAX_TEXT_LENGTH = 48;

export function sanitiseText(value: string): string {
  // Case is preserved exactly as typed, so state, share links and
  // exports all carry what is shown on stage, caps included.
  return value.replace(/[\r\n\t]+/g, ' ').slice(0, MAX_TEXT_LENGTH);
}

export function encodeSharedState(state: SharedState, baseUrl: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set('t', state.text);
  url.searchParams.set('bg', state.background);
  url.searchParams.set('seed', String(state.seed >>> 0));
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
  const background = params.get('bg');
  const resolved = resolveBackgroundId(background);
  if (resolved) result.background = resolved;
  const styleState = parseStyleUrl(search);
  if (!result.background && styleState.background) result.background = styleState.background;
  result.style = styleState.style;
  result.styleParams = styleState.params;
  const seed = params.get('seed');
  if (seed !== null) {
    const parsed = Number.parseInt(seed, 10);
    if (Number.isFinite(parsed)) result.seed = parsed >>> 0;
  }
  return result;
}
