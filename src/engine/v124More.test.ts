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

describe('v124 scalloped rose, option 4', () => {
  it('every head is one solid scalloped rose, spiral and lower wave only', () => {
    const html = markup();
    const heads = count(html, 'data-rose="scalloped"');
    expect(heads).toBeGreaterThan(8);
    const minis = count(html, 'data-bud="mini-rose"');
    expect(count(html, 'data-swirl="true"')).toBe(heads + minis);
    expect(count(html, 'data-lower-contour="true"')).toBe(heads + minis);
    // The bacteria layers are gone completely.
    for (const gone of [
      'data-petal=', 'data-petal-edge', 'data-calyx', 'data-sepal',
      'data-rose-centre', 'data-bud-petal',
    ]) {
      expect(html, gone).not.toContain(gone);
    }
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    for (const gone of ['petalPaths', 'sepalPath', 'calyxPath']) {
      expect(source, gone).not.toContain(gone);
    }
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('swirl is present but thin, about 1.5 turns', () => {
    const html = markup();
    const swirl = html.match(/<path data-swirl="true"[^>]*>/)?.[0] ?? '';
    const width = Number(swirl.match(/stroke-width="([\d.]+)"/)?.[1] ?? 99);
    expect(width).toBeGreaterThan(0);
    expect(width).toBeLessThanOrEqual(3);
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    expect(source).toContain('turns * 360 * t');
    expect(source).toContain('crayonW * 0.14');
    expect(source).not.toContain('crayonW * 0.62');
  });

  it('holds on every Bloom palette and at low tier with fewer nodes', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette, 'high', 'bloom');
      expect(count(html, 'data-rose="scalloped"') + count(html, 'data-bud="mini-rose"'), palette)
        .toBe(count(html, 'data-swirl="true"'));
      expect(html, palette).not.toMatch(/NaN|Infinity/);
    }
    const low = markup('rose-noir', 'low');
    const high = markup('rose-noir', 'high');
    expect(count(low, 'data-rose="scalloped"'))
      .toBe(count(high, 'data-rose="scalloped"'));
    expect(count(low, 'data-swirl="true"'))
      .toBe(count(high, 'data-swirl="true"'));
    expect(count(low, '<path')).toBeLessThan(count(high, '<path'));
  });

  it('Poster and Export share the same BloomScene heads', () => {
    const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
    expect(poster).toContain("from './BloomScene'");
    expect(poster).toContain('<BloomScene');
  });

  it('service worker is v125', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v125'");
  });
});
