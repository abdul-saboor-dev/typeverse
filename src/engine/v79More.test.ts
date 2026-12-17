import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { livePrunedIds } from './typing';
import { mapPrunedIdsForLine } from './exportPanel';
import { generateEmberScene } from './ember';
import { generateCosmicScene } from './cosmic';
import { layoutText } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v79 more', () => {
  it('keeps inner wrapped tails and expires only displaced outer tails', () => {
    expect(livePrunedIds(['tail-7-4-1', 'tail-7-6--1'], 'bloom garden', 'bloom gardens', 7))
      .toEqual(['tail-7-4-1', 'tail-7-6--1']);
    expect(livePrunedIds(['tail-7-4-1'], 'bloom garden', 'bloom garde', 7))
      .toEqual(['tail-7-4-1']);
    expect(livePrunedIds(['tail-7-4-1'], 'bloom', 'blooms', 7)).toEqual([]);
    expect(livePrunedIds(['tail-7-4-1'], 'bloom', 'bloom ', 7)).toEqual(['tail-7-4-1']);
    expect(livePrunedIds(['tail-7-0--1'], 'bloom', 'blooms', 7)).toEqual(['tail-7-0--1']);
  });

  it('keeps RTL right tail and expires RTL left tail on append', () => {
    expect(livePrunedIds(['tail-7-0-1', 'tail-7-3--1'], 'سلام', 'سلاما', 7))
      .toEqual(['tail-7-0-1']);
  });

  it('remaps cuts through mid-word typo fixes', () => {
    expect(livePrunedIds(['plant-7-6-g', 'runner-7-6', 'tail-7-11-1'], 'bloom garden', 'blooms garden', 7))
      .toEqual(['plant-7-7-g', 'runner-7-7', 'tail-7-12-1']);
    expect(livePrunedIds(['plant-7-6-g'], 'bloom garden', 'bloom xarden', 7)).toEqual([]);
  });

  it('maps RTL tails by generated scene tail ids', () => {
    const scene = generateCosmicScene('سلام', 7);
    const ids = new Set(scene.tails.map((tail) => tail.id));
    const mapped = mapPrunedIdsForLine(
      ['tail-7-3--1', 'tail-7-0-1'], 'سلام', ['سلام'], 0, 7, ids,
    );
    expect(mapped).toEqual(new Set(['tail-7-3--1', 'tail-7-0-1']));
  });

  it('ember hero flames weave front and most flames sit above', () => {
    const scene = generateEmberScene('ember garden blooms', 7);
    const flames = scene.wisps.filter((wisp) => wisp.kind === 'flame');
    expect(flames.filter((wisp) => wisp.above).length)
      .toBeGreaterThan(flames.length / 2);
    expect(scene.wisps.some((wisp) => wisp.above && wisp.layer === 'front')).toBe(true);
  });

  it('cosmic bodies sit closer to glyph band', () => {
    const scene = generateCosmicScene('cosmic garden', 7);
    const anchors = layoutText('cosmic garden');
    for (const system of scene.systems) {
      const anchor = anchors[system.characterIndex];
      expect(Math.abs(system.body.y - anchor.y)).toBeLessThan(230);
    }
  });

  it('chunk loading has local boundary, cancel and fresh recovery', () => {
    const app = read('../App.tsx');
    expect(app).toContain('class ChunkBoundary');
    expect(app).toContain('Poster studio did not load');
    expect(app).toContain('Export did not load');
    expect(app).toContain('__typeverseChunkCancelledAt');
    expect(app).toContain('__typeverseFlushRecovery');
    expect(app).toContain("id !== 'poster-words'");
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v89'");
  });

  it('moon keeps a base transform for stills and exports', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain("transform: `translate(${f(Math.cos(moon.angle)");
    expect(cosmic).toContain('mixHex(tone, paint.contour, 0.15)');
    const ember = read('../components/EmberScene.tsx');
    expect(ember).toContain('mixHex(theme.flower, theme.contour, 0.35)');
  });
});
