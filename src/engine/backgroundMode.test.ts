import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { CosmicScene } from '../components/CosmicScene';
import { generateCosmicScene } from './cosmic';
import { generateBloomScene } from './scene';
import { decodeSharedState, encodeSharedState } from './urlState';
import {
  BACKGROUND_ORDER, BACKGROUNDS, resolveBackgroundMode,
  isLightColour, themedHearth, themedGarden, themedSky,
} from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function bloomMarkup(backgroundMode: 'minimal' | 'themed'): string {
  return renderToStaticMarkup(createElement(BloomScene, {
    ghosts: [],
    scene: generateBloomScene('bloom', 7),
    theme: BACKGROUNDS.paper,
    prunedIds: new Set<string>(),
    stillIds: new Set<string>(),
    displayText: 'bloom',
    viewBox,
    fit,
    exportFit: fit,
    caretStill: true,
    ambientPhase: 'idle',
    ambientCycle: 0,
    perchIndex: 0,
    hideCaret: true,
    backgroundMode,
  }));
}

function cosmicMarkup(backgroundMode: 'minimal' | 'themed'): string {
  return renderToStaticMarkup(createElement(CosmicScene, {
    scene: generateCosmicScene('orbit', 7),
    theme: BACKGROUNDS.butter,
    stillIds: new Set<string>(),
    ghosts: [],
    displayText: 'orbit',
    viewBox,
    fit,
    exportFit: fit,
    caretStill: true,
    hideCaret: true,
    backgroundMode,
  }));
}

describe('palette background modes', () => {
  it('derives Themed motifs from every palette role', () => {
    for (const id of BACKGROUND_ORDER) {
      const theme = BACKGROUNDS[id];
      const garden = themedGarden(theme);
      const sky = themedSky(theme);
      expect(garden.roseGlow).toBe(theme.garden?.roseGlow ?? theme.flower);
      expect(garden.leafGlow).toBe(theme.garden?.leafGlow ?? theme.vine);
      expect(sky.nebulaA).toBe(theme.sky?.nebulaA ?? theme.vine);
      expect(sky.nebulaB).toBe(theme.sky?.nebulaB ?? theme.leaf);
      expect(sky.dust).toBe(theme.sky?.dust ?? theme.flower);
      const hearth = themedHearth(theme);
      expect(hearth.glowA).toBe(theme.hearth?.glowA ?? theme.flower);
      // Light stages glow warm from the flower role, never blue vine.
      expect(hearth.glowB).toBe(theme.hearth?.glowB ?? (isLightColour(theme.page) ? theme.flower : theme.vine));
    }
    expect(themedGarden(BACKGROUNDS['rose-noir'])).toBe(BACKGROUNDS['rose-noir'].garden);
    expect(themedSky(BACKGROUNDS['void-nebula'])).toBe(BACKGROUNDS['void-nebula'].sky);
    expect(themedHearth(BACKGROUNDS['ember-night'])).toBe(BACKGROUNDS['ember-night'].hearth);
    expect(resolveBackgroundMode('minimal')).toBe('minimal');
    expect(resolveBackgroundMode('themed')).toBe('themed');
    expect(resolveBackgroundMode('busy')).toBeNull();
  });

  it('persists Minimal in share links and leaves Themed unmarked', () => {
    const minimal = encodeSharedState(
      { text: 'bloom', background: 'paper', backgroundMode: 'minimal', seed: 5, world: 'cosmic' },
      'https://example.com/typeverse?bm=themed',
    );
    expect(new URL(minimal).searchParams.get('bm')).toBe('minimal');
    expect(decodeSharedState(new URL(minimal).search).backgroundMode).toBe('minimal');

    const themed = encodeSharedState(
      { text: 'bloom', background: 'paper', backgroundMode: 'themed', seed: 5 },
      'https://example.com/typeverse?bm=minimal',
    );
    expect(new URL(themed).searchParams.has('bm')).toBe(false);
    expect(decodeSharedState(new URL(themed).search).backgroundMode).toBeUndefined();
    expect(decodeSharedState('?bm=busy').backgroundMode).toBeUndefined();
  });

  it('renders flat Minimal backdrops with no motif nodes or sky filters', () => {
    const bloom = bloomMarkup('minimal');
    expect(bloom).toContain('data-background-mode="minimal"');
    expect(bloom).toContain(`fill="${BACKGROUNDS.paper.page}"`);
    expect(bloom).not.toContain('data-bloom-garden');
    expect(bloom).not.toContain('garden-base');

    const cosmic = cosmicMarkup('minimal');
    expect(cosmic).toContain('data-background-mode="minimal"');
    expect(cosmic).toContain(`fill="${BACKGROUNDS.butter.page}"`);
    expect(cosmic).not.toContain('data-cosmic-sky');
    expect(cosmic).not.toContain('sky-base');
    expect(cosmic).not.toContain('sky-blur');
    expect(cosmic).not.toContain('sky-grain');
  });

  it('renders palette-tinted Themed backdrops, Bloom without dome or trellis', () => {
    const bloom = bloomMarkup('themed');
    expect(bloom).toContain('data-background-mode="themed"');
    expect(bloom).toContain('data-bloom-garden="paper"');
    expect(bloom).toContain(BACKGROUNDS.paper.flower);
    expect(bloom).toContain(BACKGROUNDS.paper.vine);
    // Pink removed the dome/arch and the two trellis uprights.
    // Glow and the soil horizon stay in every mode and export,
    // because Poster and Export render this same backdrop.
    const bloomSource = readFileSync('src/components/BloomScene.tsx', 'utf8');
    expect(bloomSource).not.toContain('w * 0.16');
    expect(bloomSource).not.toContain('w * 0.23');
    expect(bloomSource).not.toContain('w * 0.77');
    expect(bloom).toContain('garden-rose');
    expect(bloom).toContain('garden-leaf');

    const cosmic = cosmicMarkup('themed');
    expect(cosmic).toContain('data-background-mode="themed"');
    expect(cosmic).toContain('data-cosmic-sky="derived"');
    expect(cosmic).toContain(BACKGROUNDS.butter.vine);
    expect(cosmic).toContain(BACKGROUNDS.butter.leaf);
    expect(cosmic.length).toBeGreaterThan(cosmicMarkup('minimal').length);
  });

  it('wires the single mode toggle through stage, Poster and Export', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const poster = readFileSync('src/components/Poster.tsx', 'utf8');
    const exporter = readFileSync('src/components/ExportPanel.tsx', 'utf8');
    expect(app).toContain('aria-label={`Background mode:');
    expect(app).toContain('aria-label="Background palette"');
    expect(app.match(/backgroundMode=\{state\.backgroundMode\}/g)?.length).toBe(5);
    expect(poster).toContain('aria-label={`Background mode:');
    expect(poster.match(/backgroundMode,/g)).toHaveLength(1);
    expect(exporter.match(/backdropFrame, backdropIndex: index, backgroundMode, quality,/g)).toHaveLength(1);
  });
});
