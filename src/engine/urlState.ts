import { isBackgroundId, type BackgroundId } from '../themes/backgrounds';

export interface SharedState {
  text: string;
  background: BackgroundId;
  seed: number;
}

export const MAX_TEXT_LENGTH = 48;

export function sanitiseText(value: string): string {
  // Typed words always display lowercase, so state, share links and
  // exports all carry exactly what is shown on stage.
  return value.replace(/[\r\n\t]+/g, ' ').toLowerCase().slice(0, MAX_TEXT_LENGTH);
}

export function encodeSharedState(state: SharedState, baseUrl: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set('t', state.text);
  url.searchParams.set('bg', state.background);
  url.searchParams.set('seed', String(state.seed >>> 0));
  url.hash = '';
  return url.toString();
}

export function decodeSharedState(search: string): Partial<SharedState> {
  const params = new URLSearchParams(search);
  const result: Partial<SharedState> = {};
  const text = params.get('t');
  if (text !== null) result.text = sanitiseText(text);
  const background = params.get('bg');
  if (isBackgroundId(background)) result.background = background;
  const seed = params.get('seed');
  if (seed !== null) {
    const parsed = Number.parseInt(seed, 10);
    if (Number.isFinite(parsed)) result.seed = parsed >>> 0;
  }
  return result;
}
