import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CAP_HEIGHT,
  generateBloomScene,
  layoutText,
  MOBILE_LINE_HEIGHT,
  mobileWrapLineWidth,
} from './scene';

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

describe('v84 line break and preloader', () => {
  it('keeps Typeverse on one mobile line instead of orphaning the e', () => {
    const width = mobileWrapLineWidth('Typeverse');
    expect(lineLetters('Typeverse', width)).toEqual(['Typeverse']);
    // Typing the ninth letter refits the same single line, it
    // never jumps to a second line.
    expect(lineLetters('Typevers', width)).toEqual(['Typevers']);
    expect(generateBloomScene('Typeverse', 7, undefined, width).lineCount).toBe(1);
  });

  it('keeps a slightly wide word whole inside a phrase', () => {
    expect(lineLetters('hello Typeverse', 980)).toEqual(['hello', 'Typeverse']);
  });

  it('balances genuinely long spaceless words with no orphan chunk', () => {
    const lines = lineLetters('a'.repeat(20), 980);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(line.length).toBeGreaterThanOrEqual(5);
    const counts = lines.map((line) => line.length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);

    const word = 'antidisestablishmentarianism';
    const chunks = lineLetters(word, 980);
    expect(chunks.join('')).toBe(word);
    for (const chunk of chunks) expect(chunk.length).toBeGreaterThanOrEqual(4);
  });

  it('wraps phrases by word with no glyph squash', () => {
    expect(lineLetters('bloom garden', 980)).toEqual(['bloom', 'garden']);
    const anchors = layoutText('ABDUL SABOOR', undefined, 980);
    const natural = layoutText('ABDUL SABOOR');
    // Wrapped anchors keep their natural advances, only the
    // whole block scales at fit time.
    anchors.forEach((anchor, i) => expect(anchor.width).toBe(natural[i].width));
    const rtl = lineLetters('سلام عالم مرحبا', 980);
    expect(rtl.join('')).toContain('سلام');
    for (const line of rtl) expect(line.length).toBeGreaterThan(1);
  });

  it('keeps wrapped lines within about two cap heights', () => {
    expect(MOBILE_LINE_HEIGHT).toBeLessThanOrEqual(CAP_HEIGHT * 2.2);
    expect(MOBILE_LINE_HEIGHT).toBeGreaterThanOrEqual(CAP_HEIGHT * 2);
    const anchors = layoutText('bloom garden', undefined, 980);
    const ys = [...new Set(anchors.map((anchor) => anchor.y))].sort((a, b) => a - b);
    expect(ys).toHaveLength(2);
    expect(ys[1] - ys[0]).toBe(MOBILE_LINE_HEIGHT);
  });

  it('has no visible boot preloader before the typing preloader', () => {
    const html = read('../../index.html');
    expect(html).not.toContain('boot-fallback');
    expect(html).toContain('<div id="root"></div>');
    // First paint is the palette colour alone, noscript stays.
    expect(html).toContain("style.textContent = 'body{background:' + bg + '}'");
    expect(html).toContain('<noscript>');
    expect(html).toContain('noscript-fallback');
  });

  it('bumps the service worker cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v85'");
  });
});
