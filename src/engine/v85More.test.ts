import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateBloomScene, mobileWrapLineWidth, removedGrowthIds } from './scene';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene, emberGrowthIds } from './ember';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const SEED = 7;
const LONG = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuv';

function bloomCounts(text: string) {
  const scene = generateBloomScene(text, SEED, undefined, mobileWrapLineWidth(text));
  return {
    heads: scene.plants.reduce((n, p) => n + (p.flower ? 1 : 0) + p.extraHeads.length + (p.bud ? 1 : 0), 0),
    leaves: scene.plants.reduce((n, p) => n + p.leaves.length, 0)
      + scene.runners.reduce((n, r) => n + r.nodes.filter((x) => x.kind === 'leaf').length, 0),
    scene,
  };
}
function cosmicCounts(text: string) {
  const scene = generateCosmicScene(text, SEED, undefined, mobileWrapLineWidth(text));
  return {
    bodies: scene.systems.length,
    moons: scene.systems.reduce((n, s) => n + s.moons.length, 0),
    sparks: scene.systems.reduce((n, s) => n + s.sparks.length, 0),
    front: scene.systems.filter((s) => s.layer === 'front').length,
    scene,
  };
}
function emberCounts(text: string) {
  const scene = generateEmberScene(text, SEED, undefined, mobileWrapLineWidth(text));
  return {
    wisps: scene.wisps.length,
    flames: scene.wisps.filter((w) => w.kind === 'flame').length,
    sparks: scene.sparks.length,
    ribbonSparks: scene.ribbons.reduce((n, r) => n + r.sparks.length, 0),
    scene,
  };
}

describe('v85 denser worlds over type', () => {
  it('Bloom carries far more heads and leaves than the v84 baseline', () => {
    // v84 baseline, seed 7, mobile wrap: Typeverse 11 heads,
    // 19 leaves; 48 chars 60 heads, 113 leaves.
    const short = bloomCounts('Typeverse');
    expect(short.heads).toBeGreaterThanOrEqual(15);
    expect(short.leaves).toBeGreaterThanOrEqual(34);
    const phrase = bloomCounts('bloom garden');
    expect(phrase.heads).toBeGreaterThanOrEqual(17);
    const long = bloomCounts(LONG);
    expect(long.heads).toBeGreaterThanOrEqual(70);
    expect(long.heads).toBeLessThanOrEqual(82);
    expect(long.leaves).toBeLessThanOrEqual(190);
  });

  it('Cosmic carries more moons, sparks and front bodies than v84', () => {
    // v84 baseline: Typeverse 10 moons, 16 sparks, 2 front.
    const short = cosmicCounts('Typeverse');
    expect(short.moons).toBeGreaterThanOrEqual(17);
    expect(short.sparks).toBeGreaterThanOrEqual(27);
    expect(short.front).toBeGreaterThanOrEqual(3);
    const long = cosmicCounts(LONG);
    expect(long.moons).toBeLessThanOrEqual(110);
    expect(long.sparks).toBeLessThanOrEqual(150);
  });

  it('Ember carries companion wisps and more sparks than v84', () => {
    // v84 baseline: Typeverse 9 wisps, 7 flames, 18 field
    // sparks, 11 ribbon sparks.
    const short = emberCounts('Typeverse');
    expect(short.wisps).toBe(18);
    expect(short.flames).toBeGreaterThanOrEqual(12);
    expect(short.sparks).toBeGreaterThanOrEqual(24);
    expect(short.ribbonSparks).toBeGreaterThanOrEqual(15);
    const long = emberCounts(LONG);
    expect(long.wisps).toBeLessThanOrEqual(80);
    expect(long.sparks).toBeLessThanOrEqual(120);
  });

  it('appending never reshuffles existing elements in any world', () => {
    const bloomA = bloomCounts('Typevers').scene;
    const bloomB = bloomCounts('Typeverse').scene;
    bloomA.plants.forEach((plant, i) => {
      expect(bloomB.plants[i].id).toBe(plant.id);
      expect([bloomB.plants[i].flower?.x, bloomB.plants[i].flower?.y]).toEqual([plant.flower?.x, plant.flower?.y]);
      expect(bloomB.plants[i].extraHeads.length).toBe(plant.extraHeads.length);
      expect(bloomB.plants[i].leaves.length).toBe(plant.leaves.length);
    });
    const cosmicA = cosmicCounts('Typevers').scene;
    const cosmicB = cosmicCounts('Typeverse').scene;
    cosmicA.systems.forEach((system, i) => {
      expect(cosmicB.systems[i].id).toBe(system.id);
      expect(cosmicB.systems[i].body).toEqual(system.body);
      expect(cosmicB.systems[i].moons.length).toBe(system.moons.length);
      expect(cosmicB.systems[i].sparks.length).toBe(system.sparks.length);
    });
    const emberA = emberCounts('Typevers').scene;
    const emberB = emberCounts('Typeverse').scene;
    emberA.wisps.forEach((wisp) => {
      const match = emberB.wisps.find((w) => w.id === wisp.id);
      expect(match?.root).toEqual(wisp.root);
      expect(match?.size).toBe(wisp.size);
    });
  });

  it('prune grammar covers the denser Bloom and Ember growth', () => {
    const bloom = bloomCounts('Typeverse').scene;
    const shorter = bloomCounts('Typevers').scene;
    const removed = removedGrowthIds(bloom, shorter);
    expect(removed).toContain(bloom.plants[8].id);
    // Extra heads and spray leaves live inside the plant, so
    // one plant id removes the whole cluster.
    expect(bloom.plants[1].extraHeads.length + bloom.plants[1].leaves.length)
      .toBeGreaterThan(4);
    const ember = emberCounts('Typeverse').scene;
    const ids = emberGrowthIds(ember);
    expect(ids.filter((id) => id.endsWith('-b')).length).toBe(9);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('bumps the service worker cache past v85', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v88'");
  });
});
