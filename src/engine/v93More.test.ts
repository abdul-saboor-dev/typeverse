import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  desktopWrapLineWidth, layoutText, mobileWrapLineWidth, typeFit,
} from './scene';
import { wrapForFrame } from './exportPanel';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** Visible letters per wrapped line, top line first. */
function lineLetters(text: string, maxLineWidth: number): string[] {
  const anchors = layoutText(text, undefined, maxLineWidth);
  const ys = [...new Set(anchors.map((anchor) => anchor.y))].sort((a, b) => a - b);
  return ys.map((y) => anchors
    .filter((anchor) => anchor.y === y && anchor.char.trim())
    .map((anchor) => anchor.char)
    .join(''));
}

describe('v93 never break inside a word', () => {
  it('single words of 20, 28 and 48 chars stay one line', () => {
    for (const length of [20, 28, 48]) {
      const word = 'w'.repeat(length);
      expect(lineLetters(word, mobileWrapLineWidth(word)), `${length} mobile`)
        .toEqual([word]);
      expect(lineLetters(word, 980), `${length} narrow`).toEqual([word]);
      expect(desktopWrapLineWidth(word, length * 120, 1920))
        .toBe(Number.POSITIVE_INFINITY);
    }
    const word = 'antidisestablishmentarianism';
    expect(word).toHaveLength(28);
    expect(lineLetters(word, mobileWrapLineWidth(word))).toEqual([word]);
  });

  it('typing a growing word never jumps to two lines', () => {
    const word = 'antidisestablishmentarianism';
    for (let length = 1; length <= word.length; length += 1) {
      const partial = word.slice(0, length);
      expect(lineLetters(partial, mobileWrapLineWidth(partial)), partial)
        .toEqual([partial]);
    }
  });

  it('a long word inside a phrase gets its own line whole', () => {
    const long = 'antidisestablishmentarianism';
    expect(lineLetters(`go ${long} now`, 980)).toEqual(['go', long, 'now']);
    expect(lineLetters(`hello ${long}`, 980)).toEqual(['hello', long]);
    // Ordinary phrases still balance by whole words.
    expect(lineLetters('bloom garden everywhere', 980).join(' '))
      .toBe('bloom garden everywhere');
  });

  it('an RTL long word stays one line', () => {
    const word = 'السلامعليكمورحمةاللهوبركاته';
    const lines = lineLetters(word, 980);
    expect(lines).toHaveLength(1);
    expect([...lines[0]].sort().join('')).toBe([...word].sort().join(''));
  });

  it('a single long word scales down with no squash', () => {
    const word = 'w'.repeat(28);
    const natural = layoutText(word)
      .reduce((sum, anchor) => sum + anchor.width, 0);
    const fit = typeFit(word, natural, 1920, 959);
    expect(fit.condense).toBeGreaterThanOrEqual(0.94);
    expect(natural * fit.scale * fit.condense).toBeLessThanOrEqual(1920 * 0.797 + 1);
    // Phone fit likewise: gentle condense floor, no squash.
    const phone = typeFit(word, natural, 390, 844);
    expect(phone.condense).toBeGreaterThanOrEqual(0.94);
    expect(natural * phone.scale * phone.condense).toBeLessThanOrEqual(390 * 0.86 + 1);
    // Growth is smooth: each added letter shrinks scale a
    // little, never a jump.
    let previous = Number.POSITIVE_INFINITY;
    for (let length = 8; length <= 28; length += 1) {
      const partial = 'w'.repeat(length);
      const width = layoutText(partial)
        .reduce((sum, anchor) => sum + anchor.width, 0);
      const scale = typeFit(partial, width, 390, 844).scale;
      expect(scale).toBeLessThanOrEqual(previous + 1e-9);
      previous = scale;
    }
  });

  it('Poster and Export frames scale long words whole', () => {
    const word = 'antidisestablishmentarianism';
    for (const frame of ['1:1', '9:16', '4:5', 'screen'] as const) {
      expect(wrapForFrame(word, frame), frame).toEqual([word]);
      expect(wrapForFrame('w'.repeat(48), frame), frame)
        .toEqual(['w'.repeat(48)]);
    }
    // Phrase breaks land on spaces only.
    const lines = wrapForFrame(`go ${word} now`, '1:1');
    expect(lines.join(' ')).toBe(`go ${word} now`);
    expect(lines).toContain(word);
  });

  it('bumps the service worker cache to v93', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v111'");
  });
});
