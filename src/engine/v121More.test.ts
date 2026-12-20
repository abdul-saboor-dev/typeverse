import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { generateBloomScene } from './scene';
import { QUALITY_PROFILES, type QualityTier } from './quality';
import { BACKGROUNDS, WORLD_PALETTES } from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function markup(palette: keyof typeof BACKGROUNDS, tier: QualityTier = 'high', text = 'bloom garden'): string {
  return renderToStaticMarkup(createElement(BloomScene, {
    ghosts: [],
    scene: generateBloomScene(text, 7),
    theme: BACKGROUNDS[palette],
    prunedIds: new Set<string>(),
    stillIds: new Set<string>(),
    displayText: text,
    viewBox,
    fit,
    exportFit: fit,
    caretStill: true,
    ambientPhase: 'idle',
    ambientCycle: 0,
    perchIndex: 0,
    hideCaret: true,
    backgroundMode: 'themed',
    quality: QUALITY_PROFILES[tier],
  }));
}

const count = (html: string, needle: string) => html.split(needle).length - 1;
const heads = (text = 'bloom garden') => generateBloomScene(text, 7).plants
  .reduce((sum, plant) => sum + (plant.flower ? 1 : 0) + plant.extraHeads.length, 0);

describe('v121 flower structure, superseded by v124 scalloped rose', () => {
  it('every rose head is a scalloped head with thin swirl and lower wave', () => {
    const html = markup('rose-noir');
    const total = heads();
    expect(total).toBeGreaterThan(4);
    expect(count(html, 'data-rose="scalloped"')).toBe(total);
    const minis = count(html, 'data-bud="mini-rose"');
    expect(count(html, 'data-swirl="true"')).toBe(total + minis);
    expect(count(html, 'data-lower-contour="true"')).toBe(total + minis);
    expect(html).not.toContain('data-petal=');
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('leaves are lanceolate with one central vein only', () => {
    const html = markup('rose-noir');
    expect(count(html, 'data-leaf-vein="true"')).toBeGreaterThan(4);
    expect(html).not.toContain('data-leaf-fold');
    expect(html).not.toContain('data-leaf-veins');
    expect(html).not.toContain('data-petiole');
  });

  it('structure holds on every Bloom palette, light and dark', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette);
      expect(count(html, 'data-rose="scalloped"'), palette).toBe(heads());
      expect(html, palette).not.toMatch(/NaN|Infinity/);
    }
  });

  it('low tier keeps scalloped structure but drops shadow and vein detail', () => {
    const low = markup('rose-noir', 'low');
    const high = markup('rose-noir', 'high');
    expect(count(low, 'data-rose="scalloped"')).toBe(heads());
    expect(count(low, 'data-swirl="true"'))
      .toBe(heads() + count(low, 'data-bud="mini-rose"'));
    expect(low).not.toContain('data-artwork-shadow');
    expect(count(low, 'data-leaf-vein="true"')).toBeGreaterThan(0);
    // Node budget: low renders materially fewer paths than high.
    expect(count(low, '<path')).toBeLessThan(count(high, '<path') * 0.85);
  });

  it('long phrases stay finite with structure on every head', () => {
    const text = 'muhammad arsalan mughal ansari and baloch';
    const html = markup('paper', 'balanced', text);
    expect(count(html, 'data-rose="scalloped"')).toBe(heads(text));
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});
