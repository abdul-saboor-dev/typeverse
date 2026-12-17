export const PRELOADER_WORD = 'TYPEVERSE';

export interface PreloaderTiming {
  /** Milliseconds between typed letters. */
  typeMs: number;
  /** How long the full word rests before backspacing. */
  holdMs: number;
  /** Milliseconds between backspaced letters. */
  backspaceMs: number;
  /** Quiet beat on the empty stage before handing over. */
  settleMs: number;
}

/** First load only: deliberate, roughly three seconds end to end. */
export const INTRO_TIMING: PreloaderTiming = {
  typeMs: 170,
  holdMs: 650,
  backspaceMs: 120,
  settleMs: 300,
};

export type PreloaderPhase = 'typing' | 'hold' | 'backspacing' | 'done';

export interface PreloaderFrame {
  /** How many letters of TYPEVERSE are on stage. */
  letters: number;
  phase: PreloaderPhase;
  /**
   * Whether the corner chrome is on screen. While TYPEVERSE types the
   * stage is completely blank. The moment the word is fully typed the
   * whole screen UI pops up, and it stays through the backspacing.
   */
  chromeVisible: boolean;
}

/**
 * Whether the intro runs on this load. Shared garden links (a t
 * parameter) and Poster links land straight on their artwork, and reduced motion
 * lands on the stage. Palette and style parameters never skip it:
 * the app writes those into the address bar itself, so skipping on
 * them made every reload lose the preloader.
 */
export function shouldRunPreloader(input: string, reducedMotion: boolean): boolean {
  if (reducedMotion) return false;
  const queryAt = input.indexOf('?');
  const pathname = input.startsWith('/')
    ? (queryAt >= 0 ? input.slice(0, queryAt) : input) : '/';
  const params = new URLSearchParams(
    queryAt >= 0 ? input.slice(queryAt) : input.startsWith('/') ? '' : input,
  );
  const shared = params.get('t');
  const poster = params.get('mode') === 'poster'
    || pathname.split('/').filter(Boolean).includes('poster');
  return !shared?.trim() && !poster;
}

export function preloaderDuration(timing: PreloaderTiming): number {
  const letters = PRELOADER_WORD.length;
  return timing.typeMs * letters + timing.holdMs + timing.backspaceMs * letters + timing.settleMs;
}

/**
 * Pure sequence logic: given elapsed time, which letters are showing.
 * The stage starts blank, one letter lands per interval, the full word
 * holds with the chrome popped in, then backspacing removes one letter
 * per interval down to the empty stage.
 */
export function preloaderFrame(elapsedMs: number, timing: PreloaderTiming): PreloaderFrame {
  const letters = PRELOADER_WORD.length;
  const typeEnd = timing.typeMs * letters;
  const holdEnd = typeEnd + timing.holdMs;
  const backspaceEnd = holdEnd + timing.backspaceMs * letters;

  if (elapsedMs < typeEnd) {
    return {
      letters: Math.min(letters - 1, Math.floor(elapsedMs / timing.typeMs)),
      phase: 'typing',
      chromeVisible: false,
    };
  }
  if (elapsedMs < holdEnd) {
    return { letters, phase: 'hold', chromeVisible: true };
  }
  if (elapsedMs < backspaceEnd) {
    const removed = Math.floor((elapsedMs - holdEnd) / timing.backspaceMs) + 1;
    return { letters: Math.max(0, letters - removed), phase: 'backspacing', chromeVisible: true };
  }
  return { letters: 0, phase: 'done', chromeVisible: true };
}
