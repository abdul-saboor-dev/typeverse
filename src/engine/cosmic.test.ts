import { describe, expect, it } from 'vitest';
import {
  cosmicGrowthIds, generateCosmicScene, gravityPull,
} from './cosmic';
import { hintForWorldStyle } from './world';
import { decodeSharedState, encodeSharedState } from './urlState';

describe('Cosmic scene', () => {
  it('grows one seeded system per letter and no system for a space', () => {
    const scene = generateCosmicScene('ABDUL SABOOR', 42);
    expect(scene.systems).toHaveLength(11);
    expect(scene.systems.map((system) => system.char).join('')).toBe('ABDULSABOOR');
    expect(scene.field.length).toBeGreaterThan(30);
  });

  it('is deterministic for the same word and seed', () => {
    const a = generateCosmicScene('orbit', 7);
    const b = generateCosmicScene('orbit', 7);
    expect(cosmicGrowthIds(a)).toEqual(cosmicGrowthIds(b));
    expect(a.systems.map((system) => system.body)).toEqual(b.systems.map((system) => system.body));
  });

  it('keeps existing systems identical when a lowercase letter joins caps', () => {
    const before = generateCosmicScene('ABDULSABOO', 99);
    const after = generateCosmicScene('ABDULSABOOr', 99);
    expect(after.systems.slice(0, -1).map((system) => system.body))
      .toEqual(before.systems.map((system) => system.body));
    expect(after.systems.slice(0, -1).map((system) => system.id))
      .toEqual(before.systems.map((system) => system.id));
  });

  it('space leaves an orbital gap and the next letter bridges it', () => {
    const gap = generateCosmicScene('bloom ', 5);
    expect(gap.systems).toHaveLength(5);
    expect(gap.tails.some((tail) => tail.gapMoon)).toBe(true);
    const bridged = generateCosmicScene('bloom g', 5);
    expect(bridged.systems).toHaveLength(6);
    expect(bridged.links).toHaveLength(0); // v107: no connecting lines
    expect(bridged.tails.some((tail) => tail.gapMoon)).toBe(false);
  });

  it('grows real planets in solar order in a phrase', () => {
    const scene = generateCosmicScene('ABDUL SABOOR', 3);
    expect(scene.systems.map((system) => system.planet)).toEqual([
      'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn',
      'uranus', 'neptune', 'pluto', 'ceres', 'titan',
    ]);
    expect(scene.systems.filter((s) => s.kind === 'ringed')
      .map((s) => s.planet)).toEqual(['saturn', 'uranus']);
  });

  it('wraps on narrow stages without cross-line constellation links', () => {
    const scene = generateCosmicScene('ABDUL SABOOR', 11, undefined, 980);
    expect(scene.lineCount).toBeGreaterThan(1);
    for (const link of scene.links) {
      const from = scene.anchors[link.fromIndex];
      const to = scene.anchors[link.toIndex];
      expect(from.y).toBe(to.y);
    }
  });

  it('gravity pull leans near bodies hardest and fades with distance', () => {
    const well = { x: 500, y: -100 };
    const near = gravityPull({ x: 430, y: -100 }, well);
    const far = gravityPull({ x: -400, y: -100 }, well);
    expect(near.x).toBeGreaterThan(10);
    expect(Math.abs(far.x)).toBeLessThan(Math.abs(near.x));
    expect(gravityPull({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });
  });
});

describe('Cosmic world state', () => {
  it('round-trips through share links and defaults to Bloom', () => {
    const url = encodeSharedState(
      { text: 'orbit', background: 'midnight', seed: 12, world: 'cosmic' },
      'https://example.test/typeverse/',
    );
    expect(new URL(url).pathname).toBe('/cosmic/midnight');
    expect(decodeSharedState(url).world).toBe('cosmic');
    const bloom = encodeSharedState(
      { text: 'bloom', background: 'midnight', seed: 12, world: 'bloom' },
      'https://example.test/typeverse/?w=cosmic',
    );
    expect(bloom).not.toContain('w=');
    expect(new URL(bloom).pathname).toBe('/bloom/midnight');
    expect(decodeSharedState('?w=neon').world).toBe('cosmic');
  });

  it('names Cosmic verbs and keeps Bloom wording exact', () => {
    expect(hintForWorldStyle('cosmic', 'original')).toContain('tap a planet');
    expect(hintForWorldStyle('cosmic', 'original')).toContain('drag bends gravity');
    expect(hintForWorldStyle('cosmic', 'crayon')).toContain('backspace rubs out');
    expect(hintForWorldStyle('bloom', 'original'))
      .toBe('type a word to grow · tap a rose · drag to prune · backspace withers · enter clears');
  });
});

describe('Cosmic v39 depth and variety', () => {
  it('varies body tones, depths and orbit treatments in one phrase', () => {
    const scene = generateCosmicScene('ABDUL SABOOR', 42);
    expect(new Set(scene.systems.map((system) => system.tone)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(scene.systems.map((system) => system.orbitStyle)).size).toBeGreaterThanOrEqual(2);
    expect(Math.max(...scene.systems.map((system) => system.depth))
      - Math.min(...scene.systems.map((system) => system.depth))).toBeGreaterThan(0.35);
    expect(scene.field.length).toBeGreaterThan(45);
    expect(scene.field.every((star) => star.depth >= 0.15 && star.depth <= 1)).toBe(true);
  });

  it('gravity reaches farther and pulls harder than v38', () => {
    const pull = gravityPull({ x: 0, y: 0 }, { x: 260, y: 0 });
    expect(pull.x).toBeGreaterThan(70);
  });
});

describe('Cosmic v45 composition', () => {
  it('keeps bodies smaller, shelfed clear of glyph centres and moons sparse', () => {
    const scene = generateCosmicScene('ABDUL SABOOR', 42);
    expect(Math.max(...scene.systems.map((system) => system.radius))).toBeLessThan(72);
    expect(scene.systems.every((system) => Math.abs(system.body.y) > 32)).toBe(true);
    expect(scene.systems.every((system) => system.moons.length <= 3)).toBe(true);
    expect(scene.systems.filter((system) => system.body.y > 0).length).toBeGreaterThanOrEqual(2); // v107 parade
  });
});
