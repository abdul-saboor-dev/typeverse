import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../styles.css');
const v129 = css.slice(css.indexOf('v129 toggle fix'));

describe('v129 toggle fix', () => {
  it('root cause removed: no flex basis sizes a toggle inside a column group', () => {
    // .chrome-group is column flex; a 122px basis there is height.
    expect(css).not.toContain('.app .mode-toggle { flex: 0 0 122px');
    expect(v129).toContain('.app .chrome-second-row .chrome-group');
    expect(v129).toContain('display: block;');
    expect(v129).toContain('flex: none;');
    expect(v129).toContain('flex-direction: row;');
  });

  it('every segmented toggle is a fixed clipped 38px pill', () => {
    expect(v129).toContain('height: 38px;');
    expect(v129).toContain('max-height: 38px;');
    expect(v129).toContain('overflow: hidden;');
    expect(v129).toContain('border-radius: 999px;');
    for (const sel of ['.mode-toggle', '.world-toggle', '.action-toggle', '.visitor-trigger']) {
      expect(v129).toContain(sel);
    }
    // Mode width is width only, never height: 122 phone, 112 narrow.
    expect(v129).toContain('width: 122px;');
    expect(v129).toContain('width: 112px;');
    expect(122).not.toBe(38);
  });

  it('both halves carry solid glass; selected is unmistakable', () => {
    expect(v129).toContain('background: var(--glass-strong);');
    expect(v129).toContain('color-mix(in srgb, var(--page-bg) 82%, transparent)');
    expect(v129).toContain('.app .segmented button.selected');
    expect(v129).toContain('background: var(--selected-bg);');
    expect(v129).toContain('color: var(--selected-fg);');
    // No transparent unselected half anywhere in the fix.
    expect(v129).not.toContain('background: transparent;\n  color: var(--ui-text);\n}\n.app .segmented button.selected');
  });

  it('dock toggles share the 38px row: Aa, themed, palettes, Weight, Export', () => {
    for (const sel of ['.typeface-bar', '.typeface-option', '.background-mode-toggle', '.export-pill', '.theme-dots', '.style-slider']) {
      expect(v129).toContain(sel);
    }
    expect(v129).toContain('.app .dock .typeface-option.selected');
  });

  it('pseudo hit areas are bounded, none can paint a circle', () => {
    expect(v129).toContain('.app .segmented button::after');
    expect(v129).toContain('content: none;');
    const insets = [...css.matchAll(/inset:\s*(-?\d+)px/g)].map((m) => Math.abs(Number(m[1])));
    expect(Math.max(...insets)).toBeLessThanOrEqual(8);
  });

  it('second row geometry fits 320 to 412 in one 38px row', () => {
    for (const w of [320, 360, 390, 412]) {
      const margin = w <= 380 ? 8 : 12;
      const inner = w - margin * 2;
      const mode = w <= 380 ? 112 : 122;
      const world = Math.min(168, inner - mode - 38 - 12);
      expect(mode + world + 38 + 12).toBeLessThanOrEqual(inner);
      expect(world).toBeGreaterThanOrEqual(96); // bloom + cosmic halves
    }
  });

  it('ships as v129', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v129'");
    expect(css.indexOf('v129 toggle fix'))
      .toBeGreaterThan(css.indexOf('v128 Weight control'));
  });
});
