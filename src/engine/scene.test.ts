import { describe, expect, it } from 'vitest';
import { BASE_FONT_SIZE, X_HEIGHT, generateBloomScene } from './scene';
import { hashString, mulberry32 } from './rng';
import { decodeSharedState, encodeSharedState } from './urlState';

describe('deterministic generation', () => {
  it('produces the same RNG sequence for the same seed', () => {
    const a = mulberry32(hashString('bloom'));
    const b = mulberry32(hashString('bloom'));
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('produces the same Bloom scene for the same text and seed', () => {
    expect(generateBloomScene('bloom', 42)).toEqual(generateBloomScene('bloom', 42));
  });

  it('changes composition when the seed changes', () => {
    const first = generateBloomScene('bloom', 42);
    const second = generateBloomScene('bloom', 43);
    expect(second.plants.map((plant) => plant.stemPath)).not.toEqual(
      first.plants.map((plant) => plant.stemPath),
    );
  });
});

describe('stable per-character plants', () => {
  it('keeps existing plants and anchors identical when a character is appended', () => {
    const before = generateBloomScene('bloom', 42);
    const after = generateBloomScene('blooms', 42);
    expect(after.fontSize).toBe(BASE_FONT_SIZE);
    expect(after.anchors.slice(0, 5)).toEqual(before.anchors);
    expect(after.plants.slice(0, 5)).toEqual(before.plants);
    expect(after.runners.slice(0, 4)).toEqual(before.runners);
  });

  it('keeps existing plants identical when backspacing', () => {
    const before = generateBloomScene('garden', 7);
    const after = generateBloomScene('garde', 7);
    expect(after.plants).toEqual(before.plants.slice(0, 5));
    expect(after.anchors).toEqual(before.anchors.slice(0, 5));
  });

  it('does not change density based on total word length', () => {
    const short = generateBloomScene('bloom', 42);
    const long = generateBloomScene('bloom and then a much longer phrase grows here', 42);
    expect(long.plants.slice(0, 5)).toEqual(short.plants);
  });

  it('locks density and scale to the type size', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    const visible = scene.anchors.filter((anchor) => anchor.char.trim()).length;
    expect(scene.plants).toHaveLength(visible);
    const flowers = scene.plants.filter((plant) => plant.flower).length;
    expect(flowers / visible).toBeGreaterThanOrEqual(0.45);
    expect(flowers / visible).toBeLessThanOrEqual(0.95);
    for (const plant of scene.plants) {
      expect(plant.leaves.length).toBeGreaterThanOrEqual(3);
      expect(plant.leaves.length).toBeLessThanOrEqual(4);
      expect(plant.tendrilPaths.length).toBeGreaterThanOrEqual(1);
      expect(plant.tendrilPaths.length).toBeLessThanOrEqual(2);
      if (plant.flower) {
        expect(plant.flower.diameter).toBeGreaterThanOrEqual(0.6 * X_HEIGHT);
        expect(plant.flower.diameter).toBeLessThanOrEqual(1.02 * X_HEIGHT);
        // Heads embrace the glyph instead of floating far away.
        const headY = plant.base.y + plant.flower.y;
        if (plant.direction === -1) expect(headY).toBeGreaterThanOrEqual(-1.2 * X_HEIGHT);
        else expect(headY).toBeLessThanOrEqual(0.72 * X_HEIGHT);
      }
      for (const leaf of plant.leaves) {
        expect(leaf.length).toBeGreaterThanOrEqual(0.28 * X_HEIGHT);
        expect(leaf.length).toBeLessThanOrEqual(0.7 * X_HEIGHT);
      }
    }
  });

  it('caps total growth for long phrases', () => {
    const scene = generateBloomScene('a very long phrase that keeps growing and growing', 9);
    const parts = scene.plants.reduce(
      (sum, plant) => sum + 1 + plant.leaves.length + (plant.flower || plant.bud ? 1 : 0),
      0,
    );
    expect(parts).toBeLessThanOrEqual(48 * 7);
    expect(scene.fontSize).toBe(BASE_FONT_SIZE);
  });
});

describe('runner vine', () => {
  it('does not connect across spaces', () => {
    const scene = generateBloomScene('two words', 7);
    const space = scene.anchors.find((anchor) => anchor.char === ' ')!;
    expect(scene.runners.some(
      (runner) => runner.fromIndex === space.index || runner.toIndex === space.index,
    )).toBe(false);
    expect(scene.runners).toHaveLength(6);
  });

  it('balances growth above and below the type in a short word', () => {
    for (const seed of [7, 12, 42, 20261216]) {
      const scene = generateBloomScene('bloom', seed);
      const up = scene.plants.filter((plant) => plant.direction === -1).length;
      const down = scene.plants.filter((plant) => plant.direction === 1).length;
      expect(up).toBeGreaterThanOrEqual(2);
      expect(down).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives runner segments organic nodes without overplanting', () => {
    const scene = generateBloomScene('wildflower', 7);
    for (const runner of scene.runners) {
      expect(runner.nodes.length).toBeGreaterThanOrEqual(1);
      expect(runner.nodes.length).toBeLessThanOrEqual(2);
      expect(runner.frontPath).toContain('C');
    }
  });

  it('leaves a clear gap at spaces with no plants', () => {
    const scene = generateBloomScene('a b', 7);
    expect(scene.plants.map((plant) => plant.characterIndex)).toEqual([0, 2]);
    expect(scene.anchors[1].width).toBeCloseTo(0.35 * BASE_FONT_SIZE);
  });
});

describe('shared URL state', () => {
  it('round-trips text, background and seed', () => {
    const url = encodeSharedState(
      { text: 'Hello Bloom', background: 'paper', seed: 123456 },
      'https://example.com/typeverse?old=1#fragment',
    );
    expect(decodeSharedState(new URL(url).search)).toEqual({
      text: 'Hello Bloom',
      background: 'paper',
      seed: 123456,
    });
  });

  it('ignores invalid background values', () => {
    expect(decodeSharedState('?bg=unknown&seed=nope')).toEqual({});
  });
});

describe('design enhancement layers', () => {
  it('keeps glyph life, dew, pods and distant foliage stable when appending', () => {
    const before = generateBloomScene('bloom', 42);
    const after = generateBloomScene('blooms', 42);
    expect(after.anchors.slice(0, 5)).toEqual(before.anchors);
    expect(after.plants.slice(0, 5)).toEqual(before.plants);
    expect(after.distantLeaves.slice(0, before.distantLeaves.length)).toEqual(before.distantLeaves);
    for (const anchor of before.anchors) {
      expect(Math.abs(anchor.baselineOffset)).toBeLessThanOrEqual(3.2);
      expect(Math.abs(anchor.rotation)).toBeLessThanOrEqual(0.85);
    }
  });

  it('caps dew and seed pods so detail never becomes clutter', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    for (const plant of scene.plants) {
      expect(plant.dew.length).toBeLessThanOrEqual(2);
    }
    const pods = scene.plants.filter((plant) => plant.seedPod).length;
    expect(pods / scene.plants.length).toBeLessThanOrEqual(0.45);
    expect(scene.ambientPetals.length).toBeLessThanOrEqual(3);
    expect(scene.butterfly).not.toBeNull();
  });
});
