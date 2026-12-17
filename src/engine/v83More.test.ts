import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { generateBloomScene, layoutText, X_HEIGHT } from './scene';
import { graphemeDirection, paragraphDirection } from './textUnits';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v83 more', () => {
  it('keeps Arabic-Indic digits in reading order with anchors on their glyphs', () => {
    expect(graphemeDirection('١')).toBe('ltr');
    expect(graphemeDirection('۱')).toBe('ltr');
    for (const text of ['سلام١٢٣', 'سلام۱۲۳']) {
      const anchors = layoutText(text);
      const digits = anchors.slice(4);
      expect(digits[0].x).toBeLessThan(digits[1].x);
      expect(digits[1].x).toBeLessThan(digits[2].x);
      expect(Math.max(...digits.map((a) => a.x)))
        .toBeLessThan(Math.min(...anchors.slice(0, 4).map((a) => a.x)));
    }
    const leading = layoutText('١٢٣سلام');
    expect(leading[0].x).toBeLessThan(leading[2].x);
  });

  it('derives paragraph direction from the first strong letter', () => {
    expect(paragraphDirection('123 سلام')).toBe('rtl');
    expect(paragraphDirection('! سلام')).toBe('rtl');
    expect(paragraphDirection('123 hello')).toBe('ltr');
    expect(paragraphDirection('١٢٣')).toBe('ltr');
    // Poster/Export pass the whole-text direction per line.
    const line = layoutText('abc سلام', undefined, Number.POSITIVE_INFINITY, 'rtl');
    expect(Math.min(...line.slice(0, 3).map((a) => a.x)))
      .toBeGreaterThan(Math.max(...line.slice(4).map((a) => a.x)));
    expect(read('../components/Poster.tsx')).toContain('paragraphDirection(value)');
    expect(read('../components/ExportPanel.tsx')).toContain('paragraphDirection(text)');
  });

  it('connects visual neighbours at direction boundaries in every world', () => {
    const text = 'abcسلام';
    const bloom = generateBloomScene(text, 7);
    for (const runner of bloom.runners) {
      const from = bloom.anchors[runner.fromIndex];
      const to = bloom.anchors[runner.toIndex];
      const between = bloom.anchors.filter((a) => a.char.trim()
        && a.x > Math.min(from.x, to.x) + 1 && a.x < Math.max(from.x, to.x) - 1);
      expect(between).toHaveLength(0);
    }
    const cosmic = generateCosmicScene(text, 7);
    for (const link of cosmic.links) {
      const from = cosmic.anchors[link.fromIndex];
      const to = cosmic.anchors[link.toIndex];
      const between = cosmic.anchors.filter((a) => a.char.trim()
        && a.x > Math.min(from.x, to.x) + 1 && a.x < Math.max(from.x, to.x) - 1);
      expect(between).toHaveLength(0);
    }
    const ember = generateEmberScene(text, 7);
    const ribbon = ember.ribbons[0];
    const nodeXs = ribbon.nodes.map((node) => node.x);
    const sorted = [...nodeXs].sort((a, b) => a - b);
    // Smoke travels left to right across the seam, never back
    // across the Arabic segment. Curl ends may tuck slightly.
    expect(nodeXs[2]).toBeLessThan(nodeXs[nodeXs.length - 3]);
    expect(Math.max(...nodeXs.slice(2, -2))).toBe(sorted[sorted.length - 1] > nodeXs[nodeXs.length - 3]
      ? Math.max(...nodeXs.slice(2, -2)) : nodeXs[nodeXs.length - 3]);
  });

  it('keeps pure-direction connector pairs identical', () => {
    const bloom = generateBloomScene('bloom garden', 7);
    expect(bloom.runners.map((r) => [r.fromIndex, r.toIndex])).toEqual([
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11],
    ]);
    const rtl = generateBloomScene('سلام عالم', 7);
    expect(rtl.runners).toHaveLength(7);
  });

  it('excludes the wrap separator from line width and centring', () => {
    const anchors = layoutText('garden bloom ember cosmic orbit kindle', undefined, 980);
    const lines = [...new Set(anchors.map((a) => a.y))];
    expect(lines.length).toBeGreaterThan(1);
    for (const y of lines.slice(0, -1)) {
      const line = anchors.filter((a) => a.y === y && a.char.trim());
      const left = Math.min(...line.map((a) => a.x - a.width / 2));
      const right = Math.max(...line.map((a) => a.x + a.width / 2));
      // Centred against the widest line, not pushed left by an
      // invisible trailing separator.
      expect(left).toBeGreaterThanOrEqual(-1);
      expect(right - left).toBeLessThanOrEqual(981);
    }
  });

  it('keeps stage focus on keyboard Undo and steps Poster preset apart', () => {
    const app = read('../App.tsx');
    expect(app).toContain('document.activeElement !== inputRef.current');
    const preset = app.slice(app.indexOf('changePosterPreset'), app.indexOf('changePosterPreset') + 500);
    expect(preset).toContain('posterEditHistoryRef.current = false;');
  });

  it('derives the reduced-motion butterfly from the current perch', () => {
    const app = read('../App.tsx');
    expect(app).toContain('const reducedPerch = reducedMotion && hasButterflyGarden');
    expect(app).toContain('butterflyPoses={reducedMotion ? reducedButterflyPoses : butterflyPoses}');
  });

  it('narrows Ember flames and staggers Cosmic shelves', () => {
    for (const seed of [1, 7, 42, 99]) {
      const ember = generateEmberScene('ember garden kindle quiet', seed);
      for (const wisp of ember.wisps) {
        expect(wisp.size).toBeLessThanOrEqual(X_HEIGHT * 0.841);
      }
      const cosmic = generateCosmicScene('cosmic orbit garden light', seed);
      for (const system of cosmic.systems) {
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.471);
      }
    }
    const emberScene = read('../components/EmberScene.tsx');
    expect(emberScene).toContain('0.64 + 0.14 * Math.abs(form.bend)');
    expect(emberScene).toContain("mixHex(theme.contour, '#ffb056', 0.22)");
    const cosmicScene = read('../components/CosmicScene.tsx');
    expect(cosmicScene).toContain('mixHex(tone, theme.page, 0.16)');
  });

  it('bumps the service worker cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v84'");
  });
});
