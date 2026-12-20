import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { CosmicScene } from '../components/CosmicScene';
import { BACKGROUNDS, WORLD_PALETTES } from '../themes/backgrounds';
import { generateCosmicScene } from './cosmic';
import { wrapForFrame } from './exportPanel';
import { fontEmbedCovers } from './fontEmbed';
import { generateBloomScene } from './scene';
import { sanitiseText } from './urlState';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function backdropMarkup(world: 'bloom' | 'cosmic'): string {
  const common = {
    theme: BACKGROUNDS.paper, stillIds: new Set<string>(), ghosts: [],
    displayText: 'bloom', viewBox, fit, exportFit: fit, caretStill: true,
    hideCaret: true, backdrop: 'frame' as const, artwork: false,
    styleMode: 'crayon' as const,
  };
  if (world === 'cosmic') {
    return renderToStaticMarkup(createElement(CosmicScene, {
      ...common, scene: generateCosmicScene('orbit', 7),
    }));
  }
  return renderToStaticMarkup(createElement(BloomScene, {
    ...common, scene: generateBloomScene('bloom', 7),
    prunedIds: new Set<string>(), ambientPhase: 'idle' as const,
    ambientCycle: 0, perchIndex: 0,
  }));
}

describe('v68 more', () => {
  it('renders a backdrop-only layer with no aida and no artwork', () => {
    for (const world of ['bloom', 'cosmic'] as const) {
      const markup = backdropMarkup(world);
      expect(markup).toContain('data-layer="backdrop"');
      expect(markup).not.toContain('-aida');
      expect(markup).not.toContain('scene-fit');
      expect(markup).not.toContain('<text');
      expect(markup).toContain('role="presentation"');
    }
  });

  it('keeps Reveal and Grow two-layer in preview and saved loops', () => {
    const exporter = read('../components/ExportPanel.tsx');
    const poster = read('../components/Poster.tsx');
    expect(exporter).toContain("motion === 'typed' || motion === 'grow'");
    expect(exporter).toContain("loadFrameImage('backdrop'");
    expect(exporter).toContain("'artwork', controller.signal, keyframeSize");
    expect(exporter.indexOf('export-backdrop-line'))
      .toBeLessThan(exporter.indexOf('className="export-frame-motion"'));
    expect(poster).toContain("presetId === 'typed' || presetId === 'grow-wither'");
    expect(poster).toContain("loadExportImage('backdrop'");
    expect(poster).toContain("'artwork', controller.signal, i / keyframeCount");
    expect(poster.indexOf('poster-backdrop-line'))
      .toBeLessThan(poster.indexOf('className="poster-motion"'));
  });

  it('gives eight palettes per world a full-width phone tray', () => {
    const styles = read('../styles.css');
    expect(WORLD_PALETTES.bloom).toHaveLength(8);
    expect(WORLD_PALETTES.cosmic).toHaveLength(8);
    expect(styles).toContain('grid-template-areas:');
    expect(styles).toContain('"palette palette"');
    expect(styles).toContain('.background-controls { display: contents; }');
    expect(styles).toContain('.theme-dot { flex: 1 1 0; min-width: 24px;');
    // 320px tray: 320 - 20 page padding - 6 tray padding,
    // shared by eight dots, stays above the 24px floor.
    expect((320 - 20 - 6) / WORLD_PALETTES.bloom.length).toBeGreaterThan(24);
    expect(styles).toContain('data-keyboard-open="true"] .chrome-bottom-right');
  });

  it('keeps spaceless words whole in frames, scaled (v93)', () => {
    expect(wrapForFrame('m'.repeat(20), 'screen')).toEqual(['m'.repeat(20)]);
    expect(wrapForFrame('你好世界这是一个测试短语啊', 'screen'))
      .toEqual(['你好世界这是一个测试短语啊']);
    expect(wrapForFrame('bloom garden', 'screen')).toEqual(['bloom garden']);
  });

  it('keeps Indic ZWJ after a virama', () => {
    expect(sanitiseText('क्‍षत्र')).toContain('्‍');
  });

  it('reports font coverage from the declared ranges', () => {
    const latin = '@font-face{unicode-range:U+0000-00FF,U+2000-206F}';
    expect(fontEmbedCovers('wait \u2014 \u201cyes\u201d \u2026 \u2122 \u2191', latin)).toBe(true);
    expect(fontEmbedCovers('†', latin)).toBe(false);
    expect(fontEmbedCovers('₹', latin)).toBe(false);
    expect(fontEmbedCovers('₹', `${latin}@font-face{unicode-range:U+0100-02BA,U+20B9}`))
      .toBe(true);
  });

  it('samples perches across the phrase and drops pruned roses', () => {
    const scene = generateBloomScene('bloom garden roses grow here now', 7);
    expect(scene.butterfly?.perches).toHaveLength(10);
    expect(scene.butterfly?.perches.every((perch) => perch.plantId)).toBe(true);
    const app = read('../App.tsx');
    expect(app).toContain('!prunedSet.has(perch.plantId)');
  });

  it('splits Cosmic ghost clips', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('-clip-${system.characterIndex}-${mode}-');
  });
});
