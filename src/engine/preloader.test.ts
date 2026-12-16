import { describe, expect, it } from 'vitest';
import {
  INTRO_TIMING,
  PRELOADER_WORD,
  REPLAY_TIMING,
  preloaderDuration,
  preloaderFrame,
} from './preloader';

describe('preloader sequence', () => {
  it('types TYPEVERSE letter by letter', () => {
    expect(preloaderFrame(0, INTRO_TIMING)).toEqual({ letters: 1, phase: 'typing' });
    expect(preloaderFrame(INTRO_TIMING.typeMs * 4, INTRO_TIMING).letters).toBe(5);
    const lastType = preloaderFrame(INTRO_TIMING.typeMs * PRELOADER_WORD.length - 1, INTRO_TIMING);
    expect(lastType).toEqual({ letters: PRELOADER_WORD.length, phase: 'typing' });
  });

  it('holds the full word, then backspaces gradually to empty', () => {
    const holdStart = INTRO_TIMING.typeMs * PRELOADER_WORD.length;
    expect(preloaderFrame(holdStart, INTRO_TIMING)).toEqual({
      letters: PRELOADER_WORD.length,
      phase: 'hold',
    });
    const backspaceStart = holdStart + INTRO_TIMING.holdMs;
    expect(preloaderFrame(backspaceStart, INTRO_TIMING)).toEqual({
      letters: PRELOADER_WORD.length - 1,
      phase: 'backspacing',
    });
    expect(preloaderFrame(backspaceStart + INTRO_TIMING.backspaceMs * 4, INTRO_TIMING).letters)
      .toBe(PRELOADER_WORD.length - 5);
  });

  it('finishes on the empty stage within a deliberate total time', () => {
    const total = preloaderDuration(INTRO_TIMING);
    expect(total).toBeGreaterThanOrEqual(4000);
    expect(total).toBeLessThanOrEqual(6000);
    expect(preloaderFrame(total, INTRO_TIMING)).toEqual({ letters: 0, phase: 'done' });
    expect(preloaderFrame(total + 5000, INTRO_TIMING)).toEqual({ letters: 0, phase: 'done' });
  });

  it('replays faster on theme change than on first load', () => {
    expect(preloaderDuration(REPLAY_TIMING)).toBeLessThan(preloaderDuration(INTRO_TIMING));
    expect(preloaderDuration(REPLAY_TIMING)).toBeLessThan(3200);
  });
});
