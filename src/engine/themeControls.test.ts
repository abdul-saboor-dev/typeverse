import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateBloomScene } from './scene';
import {
  DEFAULT_THEME_CONTROLS, applyThemeControlsUrl, clampThemeControls,
  parseThemeControls,
} from './themeControls';
import { decodeSharedState, encodeSharedState } from './urlState';

const heads = (scene: ReturnType<typeof generateBloomScene>) => scene.plants.reduce(
  (sum, plant) => sum + (plant.flower ? 1 : 0) + plant.extraHeads.length,
  0,
);
const leaves = (scene: ReturnType<typeof generateBloomScene>) => scene.plants.reduce(
  (sum, plant) => sum + plant.leaves.length,
  0,
);

describe('theme controls', () => {
  it('clamps invalid values and keeps defaults unmarked in URLs', () => {
    const clamped = clampThemeControls({
      bloom: { density: 999, bloomSize: 1, butterfly: false },
      cosmic: { stars: -20, gravity: 999 },
    } as never);
    expect(clamped.bloom.density).toBe(160);
    expect(clamped.bloom.bloomSize).toBe(55);
    expect(clamped.bloom.butterfly).toBe(false);
    expect(clamped.cosmic.stars).toBe(0);
    expect(clamped.cosmic.gravity).toBe(200);

    const plain = applyThemeControlsUrl('https://example.test/typeverse/?p=paper', DEFAULT_THEME_CONTROLS);
    expect(plain).not.toContain('bc=');
    expect(plain).not.toContain('cc=');

    const custom = {
      bloom: { ...DEFAULT_THEME_CONTROLS.bloom, density: 140, butterfly: false, shed: 0 },
      cosmic: { ...DEFAULT_THEME_CONTROLS.cosmic, planetSize: 125, stars: 160, comet: 0 },
    };
    const url = applyThemeControlsUrl('https://example.test/typeverse/', custom);
    expect(parseThemeControls(new URL(url).search)).toEqual(custom);
    expect(parseThemeControls('?bc=nope&cc=1.2')).toEqual(DEFAULT_THEME_CONTROLS);
  });

  it('round-trips through share links', () => {
    const themeControls = {
      bloom: { ...DEFAULT_THEME_CONTROLS.bloom, leaves: 145, prune: 160 },
      cosmic: { ...DEFAULT_THEME_CONTROLS.cosmic, orbit: 135, nebula: 40 },
    };
    const url = encodeSharedState({
      text: 'ABDUL SABOOR', background: 'midnight', seed: 42,
      world: 'cosmic', themeControls,
    }, 'https://example.test/typeverse/');
    expect(decodeSharedState(new URL(url).search).themeControls).toEqual(themeControls);
  });

  it('Bloom controls change density, size, leaves, vine and butterfly', () => {
    const base = generateBloomScene('ABDUL SABOOR', 42);
    const sparse = generateBloomScene('ABDUL SABOOR', 42, undefined, Number.POSITIVE_INFINITY, {
      ...DEFAULT_THEME_CONTROLS.bloom, density: 0, leaves: 0, butterfly: false,
    });
    const lush = generateBloomScene('ABDUL SABOOR', 42, undefined, Number.POSITIVE_INFINITY, {
      ...DEFAULT_THEME_CONTROLS.bloom,
      density: 160, bloomSize: 150, leaves: 160, vine: 160,
    });
    expect(heads(sparse)).toBeLessThan(heads(base));
    expect(heads(lush)).toBeGreaterThan(heads(base));
    expect(leaves(sparse)).toBe(0);
    expect(leaves(lush)).toBeGreaterThan(leaves(base));
    expect(sparse.butterfly).toBeNull();
    expect(lush.plants[0].flower!.diameter).toBeGreaterThan(base.plants[0].flower!.diameter);
    expect(lush.plants[0].stemWidth).toBeGreaterThan(base.plants[0].stemWidth);
    expect(lush.runners[0].stemWidth).toBeGreaterThan(base.runners[0].stemWidth);
  });

  it('Cosmic controls change planet size, orbit reach and stars', () => {
    const base = generateCosmicScene('ABDUL SABOOR', 42);
    const grand = generateCosmicScene('ABDUL SABOOR', 42, undefined, Number.POSITIVE_INFINITY, {
      ...DEFAULT_THEME_CONTROLS.cosmic,
      planetSize: 150, orbit: 160, stars: 180,
    });
    const quiet = generateCosmicScene('ABDUL SABOOR', 42, undefined, Number.POSITIVE_INFINITY, {
      ...DEFAULT_THEME_CONTROLS.cosmic, stars: 0,
    });
    expect(grand.systems[0].radius).toBeGreaterThan(base.systems[0].radius);
    expect(grand.systems[0].orbitRx).toBeGreaterThan(base.systems[0].orbitRx);
    expect(grand.field.length).toBeGreaterThan(base.field.length);
    expect(quiet.field).toHaveLength(0);
    expect(grand.systems.map((system) => system.id)).toEqual(
      base.systems.map((system) => system.id),
    );
  });
});
