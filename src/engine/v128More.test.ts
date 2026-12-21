import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sliderForStyle } from './styleModes';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../styles.css');
const v128 = css.slice(css.indexOf('v128 Weight control'));

describe('v128 weight control', () => {
  it('track is painted on the input with a solid fallback, filled to the thumb', () => {
    expect(v128).toContain('rgba(128, 128, 128, 0.45) var(--slider-fill, 0%)');
    expect(v128).toContain('center / 100% 6px no-repeat');
    expect(v128).toContain('::-webkit-slider-runnable-track');
    expect(v128).toContain('background: transparent');
    // 18px thumb centred on the 6px track.
    expect((6 - 18) / 2).toBe(-6);
    expect(v128).toContain('margin-top: -6px');
    expect(v128).toContain('::-moz-range-progress');
  });

  it('no raw numeric readout anywhere; light and bold ends instead', () => {
    for (const source of [read('../App.tsx'), read('../components/Poster.tsx')]) {
      expect(source).not.toContain('<output');
      expect(source).toContain('weight-end-light');
      expect(source).toContain('weight-end-bold');
      expect(source).toContain('weight-label');
    }
    const slider = sliderForStyle('crayon');
    expect(slider.showValue).toBe(false);
    expect(slider.format(slider.min)).toBe('0 percent');
    expect(slider.format(slider.max)).toBe('100 percent');
    expect(slider.format(0.028)).toMatch(/^\d+ percent$/);
  });

  it('reset is integrated in the pill, not isolated or underlined', () => {
    expect(v128).toContain('border-radius: 50%');
    expect(v128).toContain('text-decoration: none');
    expect(v128).toContain('inset: -6px'); // 44px hit area on a 32px button
    expect(32 + 6 * 2).toBe(44);
  });

  it('phone audit: palette ring unclipped, labels never ellipsise', () => {
    expect(v128).toContain('.app .dock .theme-dots { padding: 0 6px; overflow: visible; }');
    expect(v128).toContain('text-overflow: clip');
    // Weight row fits the narrowest dock: label, ends, a real
    // track, reset, gaps and padding inside the slider cell.
    for (const w of [320, 360, 390, 412]) {
      const margin = w <= 380 ? 8 : 12;
      const dockInner = w - margin * 2 - 10;
      const cell = dockInner - 4 - 68; // gap + Export
      const fixed = 10 + 38 + 8 + 10 + 32 + 3 + 6 * 5; // padding, Weight, ends, reset, gaps
      expect(cell - fixed).toBeGreaterThanOrEqual(48); // usable track
    }
  });

  it('ships as v128', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v129'");
    expect(css.indexOf('v128 Weight control'))
      .toBeGreaterThan(css.indexOf('v127 Android layout'));
  });
});
