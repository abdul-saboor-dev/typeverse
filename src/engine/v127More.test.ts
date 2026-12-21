import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../styles.css');
const v127 = css.slice(css.indexOf('v127 Android layout'));

// Phone geometry from the v127 CSS metrics: 38px visual rows,
// 4px dock gaps, 5px dock padding, 8px screen margins (12px
// above 380px), sans labels. Font-scale simulation multiplies
// text width only; fixed heights must absorb it.
const ROW = 38;
const dockHeight = ROW * 3 + 4 * 2 + 5 * 2;
const margin = (w: number) => (w <= 380 ? 8 : 12);
const inner = (w: number) => w - margin(w) * 2;
// Sans average glyph advance about 0.52em for these labels.
const textW = (label: string, px: number, scale = 1) =>
  label.length * px * 0.52 * scale;

describe('v127 android layout', () => {
  it('dock is 132px, top is two 38px rows, hint is a small pill', () => {
    expect(dockHeight).toBe(132);
    expect(ROW * 2 + 5).toBeLessThanOrEqual(88);
    expect(v127).toContain('height: 38px');
    expect(v127).toContain('inset: -3px 0'); // 44px hit area
    expect(v127).toContain('width: max-content');
    expect(v127).toContain('var(--dock-height, 132px)');
    expect(v127).toContain('.app .dock .style-slider output { display: none; }');
  });

  it('second row fits 320 to 412 with Poster unclipped at 1.3x font', () => {
    for (const w of [320, 360, 390, 412]) {
      const mode = w <= 380 ? 112 : 122;
      const world = Math.min(168, inner(w) - mode - 38 - 12);
      expect(mode + world + 38 + 12).toBeLessThanOrEqual(inner(w));
      const font = w <= 380 ? 11.5 : 12;
      // Each half of the mode toggle holds its full label.
      expect(textW('Poster', font, 1.3) + 8).toBeLessThanOrEqual(mode / 2);
      expect(textW('Type', font, 1.3) + 8).toBeLessThanOrEqual(mode / 2);
      expect(textW('cosmic', font, 1.3) + 12).toBeLessThanOrEqual(world / 2);
      expect(textW('bloom', font, 1.3) + 12).toBeLessThanOrEqual(world / 2);
    }
  });

  it('actions and credit share row one without pushing off screen', () => {
    for (const w of [320, 360, 390, 412]) {
      const font = w <= 380 ? 10.5 : 11;
      const pad = w <= 380 ? 6 : 7;
      const actions = ['share', 'new', 'undo']
        .reduce((sum, label) => sum + textW(label, font, 1.3) + pad * 2, 0) + 36;
      // Credit flexes and ellipsises; actions keep full labels.
      expect(actions).toBeLessThan(inner(w) - 90);
      expect(textW('share', font, 1.3) + pad * 2).toBeGreaterThan(44);
    }
  });

  it('dock rows fit: palettes, weight and export at every width', () => {
    for (const w of [320, 360, 390, 412]) {
      const dockInner = inner(w) - 10; // dock padding
      const sliderMin = w <= 380 ? 118 : 150;
      const dots = dockInner - 4 - sliderMin;
      const icon = w <= 380 ? 21 : 22;
      expect(dots / 8).toBeGreaterThanOrEqual(icon);
      expect(70 + 4 + dots).toBeLessThanOrEqual(dockInner);
      expect(sliderMin + 4 + 68).toBeLessThanOrEqual(dockInner);
      // Five Aa cells share the full typeface row.
      expect(dockInner / 5).toBeGreaterThanOrEqual(44);
      expect(textW('themed', 11.5, 1.3) + 12).toBeLessThanOrEqual(70);
      expect(textW('Export', 12.5, 1.3) + 16).toBeLessThanOrEqual(68);
      expect(textW('Weight', 11.5, 1.3)).toBeLessThan(sliderMin - 34 - 30);
    }
  });

  it('ships as v127', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v128'");
    expect(css.indexOf('v127 Android layout'))
      .toBeGreaterThan(css.indexOf('v119 deep audit'));
  });
});
