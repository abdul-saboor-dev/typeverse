import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { generateBloomScene } from './scene';
import { QUALITY_PROFILES } from './quality';
import { BACKGROUNDS } from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function markup(text = 'Abdul Saboor'): string {
  return renderToStaticMarkup(createElement(BloomScene, {
    ghosts: [],
    scene: generateBloomScene(text, 7),
    theme: BACKGROUNDS['rose-noir'],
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

describe('v122 flower fix', () => {
  it('roses are soft wider-than-tall scalloped clouds, no boxy lobes', () => {
    const scene = generateBloomScene('Abdul Saboor', 7);
    const heads = scene.plants.flatMap((plant) => [plant.flower, ...plant.extraHeads]).filter(Boolean);
    expect(heads.length).toBeGreaterThan(8);
    for (const head of heads) {
      expect(head!.squash).toBeGreaterThanOrEqual(0.72);
      expect(head!.squash).toBeLessThanOrEqual(0.85);
      expect(head!.lobes.length).toBeGreaterThanOrEqual(6);
      for (const lobe of head!.lobes) {
        expect(lobe.radius).toBeGreaterThanOrEqual(0.75);
        expect(lobe.radius).toBeLessThanOrEqual(1.16);
        expect(lobe.valley).toBeGreaterThanOrEqual(0.85);
      }
      // Elegant thin swirl stays: partial arcs only, never a
      // full-turn thick white target.
      expect(head!.contours.length).toBeGreaterThanOrEqual(2);
      for (const arc of head!.contours) {
        expect(arc.sweep).toBeLessThanOrEqual(240);
        expect(arc.sweep).toBeGreaterThanOrEqual(85);
      }
    }
  });

  it('petal crescents carry no slice strokes and contours are hairline', () => {
    const html = markup();
    expect(html).toContain('data-petal="shade"');
    // No stroke on petal layers: tonal crescents, not citrus slices.
    for (const layer of ['shade', 'lit', 'inner']) {
      const tag = html.match(new RegExp(`<path data-petal="${layer}"[^>]*>`))?.[0] ?? '';
      expect(tag, layer).not.toContain('stroke=');
    }
    // Contour group is pale and translucent, stroke hairline.
    expect(html).toContain('stroke-opacity="0.62"');
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('vine paints thinner than the old flat rope', () => {
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    expect(source).not.toContain('crayonW * 0.72');
    expect(source).toContain('crayonW * 0.3');
    expect(source).not.toContain('crayonW * 0.62');
  });

  it('service worker is v122', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v122'");
  });
});
