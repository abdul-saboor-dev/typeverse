import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { generateBloomScene } from './scene';
import { QUALITY_PROFILES, type QualityTier } from './quality';
import {
  BACKGROUNDS, WORLD_PALETTES, relativeLuminance, themedGarden,
  type BackgroundId,
} from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

function bloomMarkup(
  id: BackgroundId,
  backgroundMode: 'minimal' | 'themed',
  tier: QualityTier = 'high',
  width = 1280,
): string {
  return renderToStaticMarkup(createElement(BloomScene, {
    ghosts: [],
    scene: generateBloomScene('bloom', 7),
    theme: BACKGROUNDS[id],
    prunedIds: new Set<string>(),
    stillIds: new Set<string>(),
    displayText: 'bloom',
    viewBox: { x: 0, y: 0, width, height: Math.round(width * 0.62) },
    fit,
    exportFit: fit,
    caretStill: true,
    ambientPhase: 'idle',
    ambientCycle: 0,
    perchIndex: 0,
    hideCaret: true,
    backgroundMode,
    quality: QUALITY_PROFILES[tier],
  }));
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const LAYERS = [
  'sky', 'sun', 'rays', 'dapple', 'foliage-far', 'canopy',
  'hanging', 'soil', 'foliage-near', 'petals', 'pollen', 'vignette',
];

describe('v114 Bloom themed garden background', () => {
  it('renders the full garden environment in all 8 Bloom palettes', () => {
    for (const id of WORLD_PALETTES.bloom) {
      const markup = bloomMarkup(id, 'themed');
      expect(markup, id).toContain(`data-bloom-garden="${id}"`);
      for (const layer of LAYERS) {
        expect(markup, `${id} ${layer}`)
          .toContain(`data-garden-layer="${layer}"`);
      }
      const garden = themedGarden(BACKGROUNDS[id]);
      for (const colour of [
        garden.canopy, garden.foliageFar, garden.foliageNear,
        garden.sun, garden.soil, garden.petal,
      ]) {
        expect(markup, `${id} ${colour}`).toContain(colour);
      }
      // Type stays AA on the sky and canopy stops it sits over.
      for (const stop of [garden.deep, garden.horizon, garden.canopy]) {
        expect(contrast(BACKGROUNDS[id].text, stop), `${id} ${stop}`)
          .toBeGreaterThan(4.5);
      }
    }
  });

  it('keeps Minimal flat with no garden layers in any palette', () => {
    for (const id of WORLD_PALETTES.bloom) {
      const markup = bloomMarkup(id, 'minimal');
      expect(markup, id).toContain('data-background-mode="minimal"');
      expect(markup, id).toContain(`fill="${BACKGROUNDS[id].page}"`);
      expect(markup, id).not.toContain('data-garden-layer');
      expect(markup, id).not.toContain('garden-sky');
      expect(markup, id).not.toContain('garden-grain');
    }
  });

  it('has no dome, arch or trellis structure', () => {
    const markup = bloomMarkup('rose-noir', 'themed');
    for (const banned of ['dome', 'arch', 'trellis']) {
      expect(markup).not.toContain(`data-garden-layer="${banned}"`);
      expect(markup).not.toContain(`garden-${banned}`);
    }
    const source = readFileSync('src/components/BloomScene.tsx', 'utf8');
    expect(source).not.toContain('garden-dome');
    expect(source).not.toContain('garden-arch');
    expect(source).not.toContain('garden-trellis');
  });

  it('thins ambient layers and drops grain and blur on low quality', () => {
    const high = bloomMarkup('moss', 'themed', 'high');
    const low = bloomMarkup('moss', 'themed', 'low');
    const count = (markup: string, needle: string) =>
      markup.split(needle).length - 1;
    expect(count(low, 'garden-pollen-drift'))
      .toBeLessThan(count(high, 'garden-pollen-drift'));
    expect(count(low, 'garden-petal-drift'))
      .toBeLessThan(count(high, 'garden-petal-drift'));
    expect(count(low, 'garden-hanging-sway'))
      .toBeLessThan(count(high, 'garden-hanging-sway'));
    expect(high).toContain('data-garden-layer="grain"');
    expect(low).not.toContain('data-garden-layer="grain"');
    expect(low).not.toContain('garden-blur-lg"');
    // The garden itself survives on low: sky, canopy, soil stay.
    for (const layer of ['sky', 'canopy', 'soil', 'sun']) {
      expect(low).toContain(`data-garden-layer="${layer}"`);
    }
  });

  it('stills ambient garden motion under reduced motion', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    for (const cls of [
      'garden-canopy-sway', 'garden-hanging-sway', 'garden-rays',
      'garden-pollen-drift', 'garden-petal-drift',
    ]) {
      expect(css).toContain(`.${cls}`);
      expect(reduced).toContain(`.${cls}`);
    }
    expect(reduced).toContain('animation: none !important');
  });

  it('carries the garden through Poster and Export via the scene', () => {
    const poster = readFileSync('src/components/Poster.tsx', 'utf8');
    const exporter = readFileSync('src/components/ExportPanel.tsx', 'utf8');
    expect(poster).toContain('BloomScene');
    expect(exporter).toContain('backgroundMode');
    // Mobile width renders the same layers without clipping nodes.
    const mobile = bloomMarkup('butter', 'themed', 'balanced', 390);
    for (const layer of LAYERS) {
      expect(mobile, `mobile ${layer}`)
        .toContain(`data-garden-layer="${layer}"`);
    }
  });

  it('bumps the service worker to v114', () => {
    expect(readFileSync('public/sw.js', 'utf8'))
      .toContain("const CACHE = 'typeverse-v128'");
  });
});
