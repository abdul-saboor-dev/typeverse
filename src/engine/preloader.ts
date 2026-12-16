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

/** First load: deliberate, roughly five seconds end to end. */
export const INTRO_TIMING: PreloaderTiming = {
  typeMs: 240,
  holdMs: 950,
  backspaceMs: 175,
  settleMs: 420,
};

/** Theme change replay: same ritual, snappier so it never annoys. */
export const REPLAY_TIMING: PreloaderTiming = {
  typeMs: 125,
  holdMs: 430,
  backspaceMs: 95,
  settleMs: 220,
};

export type PreloaderPhase = 'typing' | 'hold' | 'backspacing' | 'done';

export interface PreloaderFrame {
  /** How many letters of TYPEVERSE are on stage. */
  letters: number;
  phase: PreloaderPhase;
}

export function preloaderDuration(timing: PreloaderTiming): number {
  const letters = PRELOADER_WORD.length;
  return timing.typeMs * letters + timing.holdMs + timing.backspaceMs * letters + timing.settleMs;
}

/**
 * Pure sequence logic: given elapsed time, which letters are showing.
 * Typing adds one letter per interval, the full word holds, then
 * backspacing removes one letter per interval down to the empty stage.
 */
export function preloaderFrame(elapsedMs: number, timing: PreloaderTiming): PreloaderFrame {
  const letters = PRELOADER_WORD.length;
  const typeEnd = timing.typeMs * letters;
  const holdEnd = typeEnd + timing.holdMs;
  const backspaceEnd = holdEnd + timing.backspaceMs * letters;

  if (elapsedMs < typeEnd) {
    return { letters: Math.min(letters, Math.floor(elapsedMs / timing.typeMs) + 1), phase: 'typing' };
  }
  if (elapsedMs < holdEnd) {
    return { letters, phase: 'hold' };
  }
  if (elapsedMs < backspaceEnd) {
    const removed = Math.floor((elapsedMs - holdEnd) / timing.backspaceMs) + 1;
    return { letters: Math.max(0, letters - removed), phase: 'backspacing' };
  }
  return { letters: 0, phase: 'done' };
}
