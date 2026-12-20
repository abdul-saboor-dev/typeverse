import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { CosmicScene } from '../components/CosmicScene';
import { BACKGROUNDS, WORLD_PALETTES } from '../themes/backgrounds';
import { generateCosmicScene } from './cosmic';
import { generateBloomScene } from './scene';
import { STYLE_ORDER, sliderForStyle } from './styleModes';
import { slugPathForState } from './slugs';
import { decodeSharedState, encodeSharedState } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

describe('v108 crayon only', () => {
  it('offers crayon only, with its slider, in both worlds', () => {
    expect(STYLE_ORDER).toEqual(['crayon']);
    expect(sliderForStyle('crayon').label).toBe('Crayon');
    for (const source of [read('../App.tsx'), read('../components/Poster.tsx')]) {
      expect(source).toContain('style-indicator');
      expect(source).toContain('Crayon style');
      expect(source).not.toContain('Cross-stitch');
      expect(source).not.toContain('Original style');
    }
  });

  it('legacy style slugs and query values land on crayon with migration flag', () => {
    for (const legacy of ['original', 'cross-stitch', 'dotted', 'thread', 'ink']) {
      expect(decodeSharedState(`/bloom/${legacy}?t=hi`))
        .toMatchObject({ style: 'crayon', retiredStyle: true });
      expect(decodeSharedState(`?style=${legacy}&t=hi`))
        .toMatchObject({ style: 'crayon', retiredStyle: true });
      expect(decodeSharedState(`/cosmic/${legacy}?t=hi`).style).toBe('crayon');
    }
    expect(decodeSharedState('/bloom/crayon?t=hi'))
      .toMatchObject({ style: 'crayon' });
    expect(decodeSharedState('/bloom/crayon?t=hi').retiredStyle).toBeUndefined();
  });

  it('slugs never emit a style segment', () => {
    expect(slugPathForState({ style: 'crayon' })).toBe('/');
    expect(slugPathForState({ world: 'cosmic', style: 'crayon' })).toBe('/cosmic');
    for (const world of ['bloom', 'cosmic'] as const) {
      for (const background of WORLD_PALETTES[world]) {
        const url = encodeSharedState(
          { text: 'hi', seed: 1, world, background, style: 'crayon', styleParams: { crw: 0.04 } },
          'https://example.test/',
        );
        expect(new URL(url).pathname).not.toContain('crayon');
        expect(new URL(url).searchParams.get('crw')).toBe('0.040');
        expect(decodeSharedState(url).style).toBe('crayon');
      }
    }
  });

  it('renders crayon grain in Bloom and Cosmic, desktop and mobile widths', () => {
    for (const width of [1280, 390]) {
      const viewBox = { x: 0, y: 0, width, height: 600 };
      const bloom = renderToStaticMarkup(createElement(BloomScene, {
        scene: generateBloomScene('bloom', 7), theme: BACKGROUNDS['rose-noir'],
        prunedIds: new Set<string>(), stillIds: new Set<string>(), ghosts: [],
        displayText: 'bloom', viewBox, fit, exportFit: fit, caretStill: true, hideCaret: true,
        ambientPhase: 'idle' as const, ambientCycle: 0, perchIndex: 0,
      }));
      const cosmic = renderToStaticMarkup(createElement(CosmicScene, {
        scene: generateCosmicScene('orbit', 7), theme: BACKGROUNDS['void-nebula'],
        stillIds: new Set<string>(), ghosts: [], displayText: 'orbit',
        viewBox, fit, exportFit: fit, caretStill: true, hideCaret: true,
      }));
      for (const markup of [bloom, cosmic]) {
        expect(markup).toContain('-crayon-grain');
        expect(markup).not.toContain('-aida');
        expect(markup).not.toContain('stitch-');
      }
    }
  });

  it('sitemap, README and help copy carry no removed style', () => {
    expect(read('../../public/sitemap.xml')).not.toContain('cross-stitch');
    expect(read('../../public/sitemap.xml')).not.toContain('/crayon');
    expect(read('../../index.html')).not.toContain('cross-stitch');
    expect(read('../../README.md')).toContain('drawn in **Crayon** only');
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v108'");
  });
});
