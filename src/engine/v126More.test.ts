import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { generateBloomScene } from './scene';
import { QUALITY_PROFILES, type QualityTier } from './quality';
import { BACKGROUNDS, WORLD_PALETTES } from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function markup(
  palette: keyof typeof BACKGROUNDS = 'rose-noir',
  tier: QualityTier = 'high',
  text = 'Abdul Saboor',
): string {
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


describe('v126 original theme flower', () => {
  it('every head is a petal rosette with centre and stamens, no reference lines', () => {
    const html = markup();
    const heads = count(html, 'data-flower="rosette"');
    expect(heads).toBeGreaterThan(8);
    expect(count(html, 'data-petal="outer"')).toBe(heads * 6);
    expect(count(html, 'data-petal="inner"')).toBe(heads * 5);
    expect(count(html, 'data-petal="heart"')).toBe(heads * 3);
    expect(count(html, 'data-flower-centre="true"')).toBe(heads);
    expect(count(html, 'data-stamen="true"')).toBe(heads * 5);
    for (const gone of ['data-swirl', 'data-lower-contour', 'data-rose="scalloped"', 'data-bud="mini-rose"']) {
      expect(html, gone).not.toContain(gone);
    }
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('buds are closed wrapped petals over a calyx', () => {
    const html = markup('rose-noir', 'high', 'Abdul Saboor bloom garden roses');
    expect(count(html, 'data-bud="closed"')).toBeGreaterThan(0);
    expect(count(html, 'data-bud-sepal="true"')).toBe(count(html, 'data-bud="closed"') * 2);
  });

  it('holds on every Bloom palette; low tier keeps flower read with fewer nodes', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette, 'high', 'bloom');
      const heads = count(html, 'data-flower="rosette"');
      expect(count(html, 'data-petal="outer"'), palette).toBe(heads * 6);
      expect(count(html, 'data-flower-centre="true"'), palette).toBe(heads);
      expect(html, palette).not.toMatch(/NaN|Infinity/);
    }
    const low = markup('rose-noir', 'low');
    const high = markup('rose-noir', 'high');
    expect(count(low, 'data-petal="outer"')).toBe(count(high, 'data-petal="outer"'));
    expect(count(low, 'data-petal="inner"')).toBe(count(high, 'data-petal="inner"'));
    expect(count(low, '<path')).toBeLessThan(count(high, '<path'));
  });

  it('Poster and Export share the same BloomScene flower', () => {
    const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
    expect(poster).toContain('<BloomScene');
  });

  it('service worker is v126', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v127'");
  });
});
