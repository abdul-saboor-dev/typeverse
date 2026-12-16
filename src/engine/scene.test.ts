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
    // One plant per character, spaces included: a space grows a flower.
    expect(scene.plants).toHaveLength(scene.anchors.length);
    const flowers = scene.plants.filter((plant) => plant.flower).length;
    expect(flowers / visible).toBeGreaterThanOrEqual(0.7);
    expect(flowers / visible).toBeLessThanOrEqual(1);
    const frontFlowers = scene.plants.filter((plant) => plant.flower?.layer === 'front').length;
    expect(frontFlowers / Math.max(1, flowers)).toBeGreaterThan(0.5);
    for (const plant of scene.plants) {
      expect(plant.leaves.length).toBeGreaterThanOrEqual(3);
      expect(plant.leaves.length).toBeLessThanOrEqual(4);
      expect(plant.tendrilPaths.length).toBeLessThanOrEqual(1);
      if (plant.flower) {
        expect(plant.flower.diameter).toBeGreaterThanOrEqual(0.85 * X_HEIGHT);
        expect(plant.flower.diameter).toBeLessThanOrEqual(1.52 * X_HEIGHT);
        expect(plant.flower.lobes.length).toBeGreaterThanOrEqual(7);
        expect(plant.flower.lobes.length).toBeLessThanOrEqual(9);
        for (const lobe of plant.flower.lobes) {
          expect(lobe).toBeGreaterThanOrEqual(0.95);
          expect(lobe).toBeLessThanOrEqual(1.05);
        }
        expect(plant.flower.contours).toBe(3);
        // Heads sit far above the ascenders or well below the baseline,
        // carried there by tall stems.
        const headY = plant.base.y + plant.flower.y;
        if (plant.direction === -1) {
          expect(headY).toBeLessThanOrEqual(-1.25 * X_HEIGHT);
          expect(headY).toBeGreaterThanOrEqual(-1.75 * X_HEIGHT);
        } else {
          expect(headY).toBeGreaterThanOrEqual(0.7 * X_HEIGHT);
          expect(headY).toBeLessThanOrEqual(1.16 * X_HEIGHT);
        }
      }
      for (const leaf of plant.leaves) {
        expect(leaf.length).toBeGreaterThanOrEqual(0.55 * X_HEIGHT);
        expect(leaf.length).toBeLessThanOrEqual(0.9 * X_HEIGHT);
      }
    }
  });

  it('caps total growth for long phrases', () => {
    const scene = generateBloomScene('a very long phrase that keeps growing and growing', 9);
    const parts = scene.plants.reduce(
      (sum, plant) => sum + 1 + plant.leaves.length + (plant.flower || plant.bud ? 1 : 0),
      0,
    );
    expect(parts).toBeLessThanOrEqual(48 * 8);
    expect(scene.fontSize).toBe(BASE_FONT_SIZE);
  });
});

describe('runner vine', () => {
  it('cuts the runner into a space and continues from the space system', () => {
    const scene = generateBloomScene('two words', 7);
    const space = scene.anchors.find((anchor) => anchor.char === ' ')!;
    // Nothing runs into the space; the space system runs into the
    // next word, which continues from it.
    expect(scene.runners.some((runner) => runner.toIndex === space.index)).toBe(false);
    expect(scene.runners.some((runner) => runner.fromIndex === space.index)).toBe(true);
    expect(scene.runners).toHaveLength(7);
  });

  it('grows a rose after the gap when a space is typed', () => {
    const scene = generateBloomScene('a ', 7);
    const space = scene.anchors[1];
    const spacePlant = scene.plants.find((plant) => plant.characterIndex === space.index)!;
    expect(spacePlant).toBeDefined();
    expect(spacePlant.flower).not.toBeNull();
    // Stem and head start after the gap, never inside it.
    const gapEnd = space.x + space.width / 2;
    expect(spacePlant.base.x).toBeGreaterThan(gapEnd - space.width * 0.2);
    expect(spacePlant.base.x + spacePlant.flower!.x).toBeGreaterThan(gapEnd);
    // Backspacing over the space removes its plant with it.
    const after = generateBloomScene('a', 7);
    expect(after.plants).toHaveLength(1);
    expect(after.plants[0]).toEqual(scene.plants[0]);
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
      if (runner.frontPath) expect(runner.frontPath).toContain('C');
    }
    // The runner weaves: only some segments cross in front of glyphs.
    const front = scene.runners.filter((runner) => runner.frontPath).length;
    expect(front).toBeLessThan(scene.runners.length);
  });

  it('keeps the space gap empty and grows the space flower after it', () => {
    const scene = generateBloomScene('a b', 7);
    expect(scene.plants.map((plant) => plant.characterIndex)).toEqual([0, 1, 2]);
    expect(scene.anchors[1].width).toBeCloseTo(0.35 * BASE_FONT_SIZE);
    const spacePlant = scene.plants[1];
    expect(spacePlant.flower).not.toBeNull();
    const gapEnd = scene.anchors[1].x + scene.anchors[1].width / 2;
    expect(spacePlant.base.x + spacePlant.flower!.x).toBeGreaterThan(gapEnd);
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

  it('preserves caps and mixed case in typed and shared text', () => {
    expect(sanitiseText('Hello BLOOM')).toBe('Hello BLOOM');
    expect(sanitiseText('TYPEVERSE')).toBe('TYPEVERSE');
    expect(decodeSharedState('?t=Hello%20Bloom').text).toBe('Hello Bloom');
    const url = encodeSharedState(
      { text: 'Abdul Saboor', background: 'noir', seed: 5 },
      'https://example.com/typeverse',
    );
    expect(decodeSharedState(new URL(url).search).text).toBe('Abdul Saboor');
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

  it('extends runner tails past outer edges and curls short before a space', () => {
    const scene = generateBloomScene('two words', 7);
    // Left edge, short curl before the gap, right edge. No left tail
    // after the space: the space system grows there instead.
    expect(scene.tails).toHaveLength(3);
    for (const tail of scene.tails) expect(tail.path).toContain('L');
    expect(generateBloomScene('bloom', 7).tails).toHaveLength(2);
    expect(generateBloomScene('', 7).tails).toHaveLength(0);
  });

  it('keeps buds plain and small, sway near 3.5 seconds', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    for (const plant of scene.plants) {
      if (plant.bud) {
        expect(plant.bud.length).toBeGreaterThanOrEqual(0.34 * X_HEIGHT);
        expect(plant.bud.length).toBeLessThanOrEqual(0.56 * X_HEIGHT);
      }
      expect(plant.swayDuration).toBeGreaterThanOrEqual(3.3);
      expect(plant.swayDuration).toBeLessThanOrEqual(3.9);
      expect(plant.stemWidth).toBeGreaterThanOrEqual(3.6);
      expect(plant.stemWidth).toBeLessThanOrEqual(4.6);
    }
    expect(scene.butterfly).not.toBeNull();
    expect(scene.butterfly!.scale).toBeLessThanOrEqual(0.55);
  });

  it('has no intro delays: only the rose pop is slow', () => {
    // Reference timing: letter, stems, leaves and runner are final in
    // the first frame, so nothing in the scene carries a delay. The
    // rose pop and contour lag live in CSS keyframes.
    const scene = generateBloomScene('bloom garden', 7);
    for (const plant of scene.plants) {
      if (plant.flower) expect(plant.flower.delay).toBe(0);
      if (plant.bud) expect(plant.bud.delay).toBe(0);
      for (const leaf of plant.leaves) expect(leaf.delay).toBe(0);
    }
    for (const runner of scene.runners) {
      for (const node of runner.nodes) expect(node.delay).toBe(0);
    }
  });
});
