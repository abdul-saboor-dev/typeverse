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

describe('v123 flowering roses', () => {
  it('every head carries layered cup petals, petal edges and a calyx', () => {
    const html = markup();
    const heads = count(html, 'data-rose-centre="true"');
    expect(heads).toBeGreaterThan(8);
    for (const layer of ['shade', 'lit', 'inner']) {
      expect(count(html, `data-petal="${layer}"`), layer).toBe(heads);
    }
    expect(count(html, 'data-petal-edge="true"')).toBe(heads);
    expect(count(html, 'data-calyx="true"')).toBe(heads);
    expect(count(html, 'data-sepal="true"')).toBeGreaterThanOrEqual(heads);
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('petal layers are strong enough to read, edges stay hairline', () => {
    const html = markup();
    const shade = html.match(/<path data-petal="shade"[^>]*>/)?.[0] ?? '';
    const lit = html.match(/<path data-petal="lit"[^>]*>/)?.[0] ?? '';
    const inner = html.match(/<path data-petal="inner"[^>]*>/)?.[0] ?? '';
    expect(shade).toContain('fill-opacity="0.45"');
    expect(lit).toContain('fill-opacity="0.22"');
    expect(inner).toContain('fill-opacity="0.34"');
    // Petal bodies carry no stroke, so no citrus slice lines.
    for (const tag of [shade, lit, inner]) expect(tag).not.toContain('stroke=');
    const edge = html.match(/<path data-petal-edge="true"[^>]*>/)?.[0] ?? '';
    expect(edge).toContain('stroke-opacity="0.45"');
    // Thin swirl kept, never thick.
    expect(html).toContain('stroke-opacity="0.62"');
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    expect(source).not.toContain('crayonW * 0.62');
    expect(source).toContain('crayonW * 0.26');
  });

  it('sepals and calyx are green on every Bloom palette', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette, 'bloom');
      const calyx = html.match(/<path data-calyx="true"[^>]*fill="([^"]+)"/)?.[1] ?? '';
      expect(calyx, palette).toMatch(/^rgb\(|^#/);
      const rgb = calyx.startsWith('#')
        ? [1, 3, 5].map((i) => Number.parseInt(calyx.slice(i, i + 2), 16))
        : calyx.match(/\d+/g)!.map(Number);
      // Green channel leads or nearly leads: recognisably green
      // even on the blue-vine signatures.
      expect(rgb[1], palette).toBeGreaterThanOrEqual(rgb[0]);
      expect(rgb[1], palette).toBeGreaterThanOrEqual(rgb[2] - 30);
    }
  });

  it('buds carry folded petal layers', () => {
    const html = markup('rose-noir', 'Abdul Saboor bloom garden roses');
    expect(count(html, 'data-bud-petal="shade"')).toBeGreaterThan(0);
    expect(count(html, 'data-bud-petal="shade"'))
      .toBe(count(html, 'data-bud-petal="lit"'));
  });

  it('service worker is v123', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v123'");
  });
});
