import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { generateBloomScene } from './scene';
import { QUALITY_PROFILES } from './quality';
import { BACKGROUNDS, WORLD_PALETTES } from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function markup(palette: keyof typeof BACKGROUNDS = 'rose-noir', text = 'Abdul Saboor'): string {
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
    quality: QUALITY_PROFILES.high,
  }));
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('v123 flowering roses, superseded by v124 scalloped rose', () => {
  it('every head is one solid scalloped rose with swirl and lower wave', () => {
    const html = markup();
    const heads = count(html, 'data-rose="scalloped"');
    expect(heads).toBeGreaterThan(8);
    expect(count(html, 'data-swirl="true"')).toBe(heads + count(html, 'data-bud="mini-rose"'));
    expect(count(html, 'data-lower-contour="true"')).toBe(heads + count(html, 'data-bud="mini-rose"'));
    for (const gone of ['data-petal=', 'data-petal-edge', 'data-calyx', 'data-sepal', 'data-rose-centre']) {
      expect(html, gone).not.toContain(gone);
    }
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('swirl stays thin, never thick', () => {
    const html = markup();
    expect(html).toContain('stroke-opacity="0.78"');
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    expect(source).not.toContain('crayonW * 0.62');
    expect(source).toContain('crayonW * 0.14');
  });

  it('scalloped structure holds on every Bloom palette', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette, 'bloom');
      expect(count(html, 'data-rose="scalloped"') + count(html, 'data-bud="mini-rose"'), palette)
        .toBe(count(html, 'data-swirl="true"'));
      expect(html, palette).not.toMatch(/NaN|Infinity/);
    }
  });

  it('buds are miniature open roses, not closed teardrops', () => {
    const html = markup('rose-noir', 'Abdul Saboor bloom garden roses');
    expect(count(html, 'data-bud="mini-rose"')).toBeGreaterThan(0);
    expect(html).not.toContain('data-bud-fold');
  });

  it('service worker is v125', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v125'");
  });
});
