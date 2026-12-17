import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASE_FONT_SIZE, typeFit } from './scene';
import { TYPEFACE_ORDER, TYPEFACES } from './typefaces';
import { measureGlyphs } from './glyphs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v94 layout and typeface', () => {
  it('keeps every face at a similar optical size', () => {
    const playfair = TYPEFACES.playfair;
    for (const id of TYPEFACE_ORDER) {
      const face = TYPEFACES[id];
      const x = face.xHeightEm * face.scale;
      const cap = face.capHeightEm * face.scale;
      // Rendered x-height within 5 percent of Playfair,
      // cap height within 14 percent: Cormorant caps are
      // inherently tall for its x-height, the compromise
      // scale keeps both close instead of matching one.
      expect(Math.abs(x / (playfair.xHeightEm * playfair.scale) - 1)).toBeLessThan(0.05);
      expect(Math.abs(cap / (playfair.capHeightEm * playfair.scale) - 1)).toBeLessThan(0.14);
    }
  });

  it('fits the same rendered x-height whichever face is selected', () => {
    const rendered = TYPEFACE_ORDER.map((id) => {
      const glyphs = measureGlyphs('bloom', id);
      const natural = [...'bloom'].reduce((sum, char) => sum + glyphs.widths[char], 0);
      const fit = typeFit('bloom', natural, 1920, 959, id);
      const face = TYPEFACES[id];
      return face.xHeightEm * face.scale * BASE_FONT_SIZE * fit.scale;
    });
    const spread = Math.max(...rendered) / Math.min(...rendered);
    expect(spread).toBeLessThan(1.12);
  });

  it('gives the typeface bar its own dock row and clears the hint', () => {
    const css = read('../styles.css');
    expect(css).toContain('"typeface typeface"');
    expect(css).toContain('.typeface-bar { grid-area: typeface; width: 100%; }');
    expect(css).toContain('+ 162px');
    // Aa for all, name only on the selected face.
    expect(css).toContain('.typeface-option .typeface-name { display: none; }');
    expect(css).toContain('.typeface-option.selected .typeface-name');
    expect(css).toContain('.poster-typeface-bar { flex-wrap: nowrap; }');
    const app = read('../App.tsx');
    // Stage reserve matches the three-row portrait dock.
    expect(app).toContain('viewBox.width <= 463 && viewBox.height >= 560 ? 152');
  });

  it('applies a typeface only after its real face loads', () => {
    const app = read('../App.tsx');
    expect(app).toContain('Promise.race([loaded, waited]).then(apply)');
    expect(app).toContain('for (const id of TYPEFACE_ORDER) registerTypeface(id);');
  });

  it('bumps the service worker cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v94';");
  });
});
