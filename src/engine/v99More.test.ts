import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateBloomScene, mobileWrapLineWidth, X_HEIGHT } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function counts(text: string, seed = 7) {
  const scene = generateBloomScene(text, seed, undefined, mobileWrapLineWidth(text));
  const heads = scene.plants.reduce(
    (n, p) => n + (p.flower ? 1 : 0) + p.extraHeads.length + (p.bud ? 1 : 0), 0,
  );
  const leaves = scene.plants.reduce((n, p) => n + p.leaves.length, 0)
    + scene.runners.reduce((n, r) => n + r.nodes.filter((x) => x.kind === 'leaf').length, 0);
  const all = scene.plants.flatMap((p) => [p.flower, ...p.extraHeads].filter(Boolean));
  return { scene, heads, leaves, letters: scene.plants.length, all };
}

describe('v99 flowers: sustained density, silhouette placement', () => {
  it('holds density to character 48 with no bare tail', () => {
    const long = counts('abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuv');
    expect(long.heads / long.letters).toBeGreaterThanOrEqual(1.7);
    expect(long.leaves / long.letters).toBeGreaterThanOrEqual(4.2);
    // Last third planted as thickly as the first third.
    const third = Math.floor(long.letters / 3);
    const perThird = [0, 1, 2].map((i) => long.scene.plants
      .slice(i * third, (i + 1) * third)
      .reduce((n, p) => n + (p.flower ? 1 : 0) + p.extraHeads.length, 0) / third);
    expect(Math.min(...perThird)).toBeGreaterThanOrEqual(1.5);
    expect(Math.max(...perThird) - Math.min(...perThird)).toBeLessThanOrEqual(0.7);
  });

  it("plants Pink's phrase thickly", () => {
    const pink = counts('ABDUL RASHEED TALAL', 2766495091);
    expect(pink.heads).toBeGreaterThanOrEqual(33);
    expect(pink.heads / pink.letters).toBeGreaterThanOrEqual(1.9);
    expect(pink.leaves / pink.letters).toBeGreaterThanOrEqual(4.4);
  });

  it('main heads break the silhouette instead of embedding in glyphs', () => {
    const { scene } = counts('ABDUL RASHEED TALAL', 2766495091);
    for (const plant of scene.plants) {
      const anchor = scene.anchors[plant.characterIndex];
      const headX = plant.base.x + plant.flower!.x;
      const headY = plant.base.y + plant.flower!.y - anchor.y;
      // Out over an edge or gap, never centred on the glyph.
      expect(Math.abs(headX - anchor.x)).toBeGreaterThanOrEqual(0.4 * anchor.width);
      if (plant.direction === -1) {
        // Centre on or above the cap line, overlapping the top.
        expect(headY).toBeLessThanOrEqual(-1.15 * X_HEIGHT);
        expect(headY).toBeGreaterThanOrEqual(-1.6 * X_HEIGHT);
      } else {
        expect(headY).toBeGreaterThanOrEqual(0.5 * X_HEIGHT);
      }
    }
  });

  it('front layer carries most heads so the garden reads over type', () => {
    const pink = counts('ABDUL RASHEED TALAL', 2766495091);
    const front = pink.all.filter((h) => h!.layer === 'front').length;
    expect(front / pink.all.length).toBeGreaterThanOrEqual(0.5);
    const long = counts('abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuv');
    const longFront = long.all.filter((h) => h!.layer === 'front').length;
    expect(longFront / long.all.length).toBeGreaterThanOrEqual(0.5);
  });

  it('appending never reshuffles existing plants', () => {
    const a = generateBloomScene('ABDUL RASHEED', 2766495091);
    const b = generateBloomScene('ABDUL RASHEED TALAL', 2766495091);
    expect(b.plants.slice(0, a.plants.length)).toEqual(a.plants);
  });

  it('bumps the service worker cache to v99', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v109'");
  });
});
