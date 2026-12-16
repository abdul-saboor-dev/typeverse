import { describe, expect, it } from 'vitest';
import {
  INTRO_TIMING,
  PRELOADER_WORD,
  preloaderDuration,
  preloaderFrame,
  shouldRunPreloader,
} from './preloader';

describe('preloader sequence', () => {
  it('starts on a blank stage and types TYPEVERSE letter by letter', () => {
    expect(preloaderFrame(0, INTRO_TIMING)).toEqual({
      letters: 0,
      phase: 'typing',
      chromeVisible: false,
    });
    expect(preloaderFrame(INTRO_TIMING.typeMs, INTRO_TIMING).letters).toBe(1);
    expect(preloaderFrame(INTRO_TIMING.typeMs * 4, INTRO_TIMING).letters).toBe(4);
    const lastType = preloaderFrame(INTRO_TIMING.typeMs * PRELOADER_WORD.length - 1, INTRO_TIMING);
    expect(lastType).toEqual({
      letters: PRELOADER_WORD.length - 1,
      phase: 'typing',
      chromeVisible: false,
    });
  });

  it('keeps the chrome hidden while typing, then pops it up whole', () => {
    const typeEnd = INTRO_TIMING.typeMs * PRELOADER_WORD.length;
    for (let t = 0; t < typeEnd; t += 60) {
      expect(preloaderFrame(t, INTRO_TIMING).chromeVisible).toBe(false);
    }
    // The moment TYPEVERSE is fully typed, the whole screen appears.
    expect(preloaderFrame(typeEnd, INTRO_TIMING)).toEqual({
      letters: PRELOADER_WORD.length,
      phase: 'hold',
      chromeVisible: true,
    });
  });

  it('holds the full word, then backspaces gradually to empty with chrome up', () => {
    const holdStart = INTRO_TIMING.typeMs * PRELOADER_WORD.length;
    const backspaceStart = holdStart + INTRO_TIMING.holdMs;
    expect(preloaderFrame(backspaceStart, INTRO_TIMING)).toEqual({
      letters: PRELOADER_WORD.length - 1,
      phase: 'backspacing',
      chromeVisible: true,
    });
    const mid = preloaderFrame(backspaceStart + INTRO_TIMING.backspaceMs * 4, INTRO_TIMING);
    expect(mid.letters).toBe(PRELOADER_WORD.length - 5);
    expect(mid.chromeVisible).toBe(true);
  });

  it('finishes on the empty stage within a deliberate total time', () => {
    const total = preloaderDuration(INTRO_TIMING);
    expect(total).toBeGreaterThanOrEqual(3000);
    expect(total).toBeLessThanOrEqual(4000);
    expect(preloaderFrame(total, INTRO_TIMING)).toEqual({
      letters: 0,
      phase: 'done',
      chromeVisible: true,
    });
    expect(preloaderFrame(total + 5000, INTRO_TIMING).phase).toBe('done');
  });

  it('runs on plain loads and on palette or style links', () => {
    expect(shouldRunPreloader('', false)).toBe(true);
    // The app writes these parameters itself after the first load,
    // so a reload carrying them must still get the intro.
    expect(shouldRunPreloader('?p=rose-noir&style=original&spx=20.0&crw=0.018&tw=0.0220&pw=0.0110', false)).toBe(true);
    expect(shouldRunPreloader('?p=midnight&style=crayon&crw=0.040', false)).toBe(true);
  });

  it('skips shared garden links and reduced motion', () => {
    expect(shouldRunPreloader('?t=bloom&bg=midnight&seed=7', false)).toBe(false);
    // An empty shared parameter is not a shared garden.
    expect(shouldRunPreloader('?t=&p=midnight', false)).toBe(true);
    expect(shouldRunPreloader('?t=%20%20', false)).toBe(true);
    expect(shouldRunPreloader('', true)).toBe(false);
  });
});
