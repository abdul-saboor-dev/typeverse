import { describe, expect, it } from 'vitest';
import { BASE_FONT_SIZE, X_HEIGHT, generateBloomScene } from './scene';
import { hashString, mulberry32 } from './rng';
import { decodeSharedState, encodeSharedState, sanitiseText } from './urlState';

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
    expect(flowers / visible).toBeGreaterThanOrEqual(0.55);
    expect(flowers / visible).toBeLessThanOrEqual(0.95);
    for (const plant of scene.plants) {
      expect(plant.leaves.length).toBeGreaterThanOrEqual(2);
      expect(plant.leaves.length).toBeLessThanOrEqual(3);
      expect(plant.tendrilPaths.length).toBeGreaterThanOrEqual(1);
      expect(plant.tendrilPaths.length).toBeLessThanOrEqual(2);
      if (plant.flower) {
        expect(plant.flower.diameter).toBeGreaterThanOrEqual(0.65 * X_HEIGHT);
        expect(plant.flower.diameter).toBeLessThanOrEqual(1.3 * X_HEIGHT);
        expect(plant.flower.lobes.length).toBeGreaterThanOrEqual(5);
        expect(plant.flower.lobes.length).toBeLessThanOrEqual(7);
        expect(plant.flower.contours).toBeGreaterThanOrEqual(2);
        expect(plant.flower.contours).toBeLessThanOrEqual(3);
        // Heads embrace the glyph instead of floating far away.
        const headY = plant.base.y + plant.flower.y;
        if (plant.direction === -1) expect(headY).toBeGreaterThanOrEqual(-1.3 * X_HEIGHT);
        else expect(headY).toBeLessThanOrEqual(0.76 * X_HEIGHT);
      }
      for (const leaf of plant.leaves) {
        expect(leaf.length).toBeGreaterThanOrEqual(0.4 * X_HEIGHT);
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
      expect(runner.nodes.length).toBeLessThanOrEqual(1);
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
      { text: 'hello bloom', background: 'paper', seed: 123456 },
      'https://example.com/typeverse?old=1#fragment',
    );
    expect(decodeSharedState(new URL(url).search)).toEqual({
      text: 'hello bloom',
      background: 'paper',
      seed: 123456,
    });
  });

  it('lowercases typed and shared text so state matches the stage', () => {
    expect(sanitiseText('Hello BLOOM')).toBe('hello bloom');
    expect(decodeSharedState('?t=Hello%20Bloom').text).toBe('hello bloom');
  });

  it('ignores invalid background values', () => {
    expect(decodeSharedState('?bg=unknown&seed=nope')).toEqual({});
  });
});

describe('reference presentation', () => {
  it('keeps anchors and plants stable with no per-glyph offsets', () => {
    const before = generateBloomScene('bloom', 42);
    const after = generateBloomScene('blooms', 42);
    expect(after.anchors.slice(0, 5)).toEqual(before.anchors);
    expect(after.plants.slice(0, 5)).toEqual(before.plants);
    for (const anchor of before.anchors) expect(anchor.y).toBe(0);
  });

  it('extends runner tails past both word edges and cuts them at spaces', () => {
    const scene = generateBloomScene('two words', 7);
    expect(scene.tails).toHaveLength(4);
    for (const tail of scene.tails) expect(tail.path).toContain('L');
    expect(generateBloomScene('bloom', 7).tails).toHaveLength(2);
    expect(generateBloomScene('', 7).tails).toHaveLength(0);
  });

  it('keeps buds plain and small, sway near 3.5 seconds', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    for (const plant of scene.plants) {
      if (plant.bud) {
        expect(plant.bud.length).toBeGreaterThanOrEqual(0.2 * X_HEIGHT);
        expect(plant.bud.length).toBeLessThanOrEqual(0.45 * X_HEIGHT);
      }
      expect(plant.swayDuration).toBeGreaterThanOrEqual(3.3);
      expect(plant.swayDuration).toBeLessThanOrEqual(3.9);
      expect(plant.stemWidth).toBeGreaterThanOrEqual(3.4);
      expect(plant.stemWidth).toBeLessThanOrEqual(4.4);
    }
    expect(scene.butterfly).not.toBeNull();
    expect(scene.butterfly!.scale).toBeLessThanOrEqual(0.55);
  });
});
