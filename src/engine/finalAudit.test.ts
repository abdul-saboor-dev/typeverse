import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapPrunedIdsForLine } from './exportPanel';
import { fontEmbedCovers } from './fontEmbed';
import { QUALITY_PROFILES } from './quality';
import {
  caretXFor, desktopWrapLineWidth, generateBloomScene, glyphRuns,
  layoutText, mobileWrapLineWidth,
} from './scene';
import { graphemeLength, graphemeUnits, removeLastGrapheme } from './textUnits';
import { removeLastCodePoint, sanitiseText } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v64 grapheme and RTL text', () => {
  it('keeps combining marks with their letter everywhere', () => {
    const text = 'cafe\u0301';
    expect(graphemeUnits(text)).toEqual(['c', 'a', 'f', 'e\u0301']);
    expect(graphemeLength(text)).toBe(4);
    expect(removeLastGrapheme(text)).toBe('caf');
    expect(removeLastCodePoint(text)).toBe('caf');
    const anchors = layoutText(text);
    expect(anchors).toHaveLength(4);
    expect(anchors[3].char).toBe('e\u0301');
    expect(generateBloomScene(text, 7).plants).toHaveLength(4);
  });

  it('caps by grapheme and strips bidi overrides and flags', () => {
    expect(graphemeLength(sanitiseText('e\u0301'.repeat(60)))).toBe(48);
    expect(sanitiseText('a\u202eb')).toBe('ab');
    expect(sanitiseText('a\u{1f1f5}\u{1f1f0}b')).toBe('ab');
    expect(sanitiseText('a1\ufe0f\u20e3b')).toBe('a1b');
  });

  it('lays Arabic out right to left with logical indices intact', () => {
    const anchors = layoutText('سلام');
    expect(anchors.map((anchor) => anchor.index)).toEqual([0, 1, 2, 3]);
    expect(anchors[0].x).toBeGreaterThan(anchors[3].x);
    expect(anchors.every((anchor) => anchor.direction === 'rtl')).toBe(true);
    const runs = glyphRuns(anchors);
    expect(runs).toHaveLength(1);
    expect(runs[0].text).toBe('سلام');
    expect(caretXFor({ anchors, plants: [] })).toBeLessThan(anchors[3].x);
  });

  it('keeps LTR anchors in their established left-to-right order', () => {
    const anchors = layoutText('bloom');
    expect(anchors.map((anchor) => anchor.char).join('')).toBe('bloom');
    expect(anchors[0].x).toBeLessThan(anchors[4].x);
    expect(glyphRuns(anchors)).toHaveLength(5);
  });

  it('drops emoji residue and invisible format characters', () => {
    expect(sanitiseText('👨‍👩‍👧‍👦')).toBe('');
    expect(sanitiseText('a🏽b')).toBe('ab');
    expect(sanitiseText('a\u200bb\u2060c\u00add')).toBe('abcd');
    expect(sanitiseText('hello\u00a0world')).toBe('hello world');
    expect(sanitiseText('می\u200cخواهم')).toContain('\u200c');
    expect(sanitiseText('hello     ')).toBe('hello ');
    expect(sanitiseText('cafe\u0301')).toBe('café');
  });

  it('reports font embed coverage honestly outside Playfair subsets', () => {
    const css = "@font-face{unicode-range:U+0100-02BA}";
    expect(fontEmbedCovers('bloom', css)).toBe(true);
    expect(fontEmbedCovers('سلام', css)).toBe(false);
    expect(fontEmbedCovers('a\u0328', css)).toBe(false);
  });

  it('maps pruned grapheme plants into export lines', () => {
    const mapped = mapPrunedIdsForLine(
      ['plant-7-3-e\u0301'], 'cafe\u0301', ['cafe\u0301'], 0, 7,
    );
    expect(mapped.has('plant-7-3-e\u0301')).toBe(true);
  });
});

describe('v64 long text', () => {
  it('wraps long desktop phrases and widens long phone lines', () => {
    expect(desktopWrapLineWidth('short phrase', 1600, 1440))
      .toBe(Number.POSITIVE_INFINITY);
    // v93: a single spaceless word never wraps on desktop,
    // however long; it scales whole on one line.
    expect(desktopWrapLineWidth('a'.repeat(30), 4200, 1440))
      .toBe(Number.POSITIVE_INFINITY);
    expect(desktopWrapLineWidth('a'.repeat(48), 6800, 1440))
      .toBe(Number.POSITIVE_INFINITY);
    expect(desktopWrapLineWidth('a long phrase with several words here', 4200, 1440))
      .toBeLessThan(2400);
    expect(mobileWrapLineWidth('a'.repeat(20))).toBe(980);
    expect(mobileWrapLineWidth('a'.repeat(30))).toBe(1180);
    expect(mobileWrapLineWidth('a'.repeat(48))).toBe(1380);
  });

  it('builds a multi-line scene for a wrapped long phrase', () => {
    const text = 'the quick brown fox jumps over the lazy dog now';
    const width = desktopWrapLineWidth(text, 6600, 1440);
    expect(generateBloomScene(text, 7, undefined, width).lineCount)
      .toBeGreaterThan(1);
  });
});

describe('v64 comfort and performance leftovers', () => {
  it('balanced drops heavy filters but keeps the crayon warp', () => {
    expect(QUALITY_PROFILES.balanced.filters).toBe(true);
    expect(QUALITY_PROFILES.balanced.heavyFilters).toBe(false);
    expect(QUALITY_PROFILES.balanced.crayonWarp).toBe(true);
    expect(QUALITY_PROFILES.high.heavyFilters).toBe(true);
    expect(QUALITY_PROFILES.high.crayonWarp).toBe(true);
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('quality.heavyFilters');
    expect(cosmic).toContain('sky-blur-md');
    expect(read('../styles.css')).toContain('[data-quality="balanced"] .help-overlay');
  });

  it('style and slider changes live in undo history', () => {
    const app = read('../App.tsx');
    expect(app).toContain('styleMode: StyleMode;');
    expect(app).toContain('styleParams: StyleParams;');
    expect(app).toContain("updateWithHistory({ ...state, styleMode: next }, 'style')");
    expect(app).toContain('One undo step per slider gesture');
    expect(app).toContain('cancelPendingStyle();');
    expect(app).toContain('flushPendingStyle();');
  });

  it('Poster focus, draft slider and reserved slot are wired', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('focusPosterWords');
    expect(poster).toContain('sliderDraft');
    expect(poster).toContain('style-slider-slot');
    expect(poster).toContain('onStyleGestureEnd');
    expect(poster).toContain('shareButtonRef');
  });

  it('Export and Poster lines share one scale and condense', () => {
    expect(read('../components/ExportPanel.tsx')).toContain('commonScale');
    expect(read('../components/Poster.tsx')).toContain('commonScale');
    expect(read('../App.tsx')).toContain('[...event.key].length === 1');
  });

  it('More closes on typing, palettes rove, dialogs inert the stage', () => {
    const app = read('../App.tsx');
    expect(app).toContain("event.key !== 'ArrowDown' && event.key !== 'ArrowUp'");
    expect(app).toContain('data-palette-id={id}');
    expect(app).toContain('tabIndex={selected ? 0 : -1}');
    expect(app).toContain('inert={helpOpen || exportOpen || undefined}');
    expect(app).toContain('style-slider-slot');
    expect(read('../components/Poster.tsx')).toContain('data-palette-id={id}');
  });
});
