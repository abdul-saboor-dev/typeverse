import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SOLAR_SEQUENCE, generateCosmicScene, revolvePeriod,
} from './cosmic';
import {
  TYPEFACES, WORLD_TYPEFACES, signatureTypeface,
  typefaceForWorldSwitch,
} from './typefaces';
import { slugPathForState } from './slugs';
import { decodeSharedState, encodeSharedState } from './urlState';
import { BACKGROUNDS, WORLD_PALETTES, relativeLuminance } from '../themes/backgrounds';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const contrast = (a: string, b: string) => {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('v105 Cosmic solar system', () => {
  it('grows planets in order, Pluto after Neptune, spaces grow nothing', () => {
    const scene = generateCosmicScene('Typeverse solar', 7);
    expect(scene.systems.map((s) => s.planet)).toEqual([
      'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn',
      'uranus', 'neptune', 'pluto', 'ceres', 'titan', 'europa',
      'ganymede', 'callisto',
    ]);
    expect(SOLAR_SEQUENCE.indexOf('pluto'))
      .toBe(SOLAR_SEQUENCE.indexOf('neptune') + 1);
    const pluto = scene.systems[8];
    expect(pluto.orbitTilt).toBeLessThan(-36); // steepest tilt in the system
    expect(pluto.radius).toBeLessThan(scene.systems[7].radius);
  });

  it('append-stable identities and hierarchy, heroes lead', () => {
    const before = generateCosmicScene('Typevers', 7);
    const after = generateCosmicScene('Typeverse', 7);
    expect(after.systems.slice(0, -1).map((s) => s.planet))
      .toEqual(before.systems.map((s) => s.planet));
    const byPlanet = new Map(after.systems.map((s) => [s.planet, s]));
    expect(byPlanet.get('jupiter')!.radius)
      .toBeGreaterThan(byPlanet.get('earth')!.radius);
    expect(byPlanet.get('earth')!.radius)
      .toBeGreaterThan(byPlanet.get('mercury')!.radius);
    expect(after.systems.filter((s) => s.hero).map((s) => s.planet))
      .toEqual(['earth', 'jupiter', 'saturn', 'neptune']);
    // Sparse companions: asteroids and moons, no broken stars since v112.
    const companions = after.systems.flatMap((s) => s.companions);
    expect(companions.length).toBeLessThan(after.systems.length);
    expect(companions.every((c) => c.kind === 'asteroid')).toBe(true);
    expect(companions.every((c) => c.radius < after.systems[4].radius)).toBe(true);
    // Rings only where rings belong.
    expect(after.systems.filter((s) => s.kind === 'ringed')
      .map((s) => s.planet)).toEqual(['saturn', 'uranus']);
  });

  it('inner worlds revolve faster than outer worlds', () => {
    const scene = generateCosmicScene('Typeverse!', 7);
    const periods = scene.systems.map(revolvePeriod);
    expect(periods.slice(0, 9)).toEqual([...periods.slice(0, 9)].sort((a, b) => a - b));
    expect(periods[0]).toBeLessThan(15); // Mercury about 14s since v112
    expect(periods[8]).toBeGreaterThan(36); // Pluto about 40s
  });

  it('renderer carries real features, Sun glimpse, Milky Way, craft', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    for (const marker of [
      'data-planet={system.planet}', 'Tombaugh Regio',
      'data-sun-glimpse="true"',
      'data-spacecraft="true"',
      'data-asteroid="true"', 'milky-band',
    ]) expect(cosmic).toContain(marker);
    // No lines tying planets across the type in main artwork.
    expect(cosmic).not.toContain('data-link-from-x');
    const css = read('../styles.css');
    expect(css).toContain('.cosmic-spacecraft-station');
    expect(css).toContain('.cosmic-craft-summon');
    // Spacecraft stage-only, Poster and Export never enable them.
    expect(read('../components/Poster.tsx')).not.toContain('Spacecraft');
    expect(read('../components/ExportPanel.tsx')).not.toContain('Spacecraft');
  });

  it('every Cosmic palette keeps readable type', () => {
    for (const id of WORLD_PALETTES.cosmic) {
      const theme = BACKGROUNDS[id];
      expect(contrast(theme.text, theme.page), id).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('v105 font palettes per world', () => {
  it('Bloom unchanged, Cosmic owns a distinct palette', () => {
    expect(WORLD_TYPEFACES.bloom).toEqual([
      'playfair', 'fraunces', 'cormorant', 'marcellus', 'outfit',
    ]);
    expect(WORLD_TYPEFACES.cosmic).toEqual([
      'marcellus', 'fraunces', 'cormorant', 'spectral', 'libre-caslon',
    ]);
    expect(signatureTypeface('bloom')).toBe('playfair');
    expect(signatureTypeface('cosmic')).toBe('marcellus');
    for (const id of WORLD_TYPEFACES.cosmic) {
      expect(existsSync(new URL(`../../public${TYPEFACES[id].latinFile}`, import.meta.url))).toBe(true);
      expect(existsSync(new URL(`../../public${TYPEFACES[id].extFile}`, import.meta.url))).toBe(true);
    }
  });

  it('signature switching mirrors the palette rule', () => {
    // Untouched signature becomes the other signature.
    expect(typefaceForWorldSwitch('playfair', 'cosmic', false)).toBe('marcellus');
    expect(typefaceForWorldSwitch('marcellus', 'bloom', false)).toBe('playfair');
    // Explicit shared face survives both ways.
    expect(typefaceForWorldSwitch('cormorant', 'cosmic', true)).toBe('cormorant');
    expect(typefaceForWorldSwitch('marcellus', 'bloom', true)).toBe('marcellus');
    // Explicit unshared face lands on signature.
    expect(typefaceForWorldSwitch('outfit', 'cosmic', true)).toBe('marcellus');
    expect(typefaceForWorldSwitch('spectral', 'bloom', true)).toBe('playfair');
  });

  it('slugs omit implicit signature, keep explicit faces', () => {
    expect(slugPathForState({ world: 'cosmic', typeface: 'marcellus' }))
      .toBe('/cosmic');
    expect(slugPathForState({
      world: 'cosmic', typeface: 'marcellus', typefaceChosen: true,
    })).toBe('/cosmic/marcellus');
    expect(slugPathForState({ world: 'cosmic', typeface: 'spectral' }))
      .toBe('/cosmic/spectral');
    const url = encodeSharedState({
      text: 'orbit', seed: 4, world: 'cosmic',
      background: 'void-nebula', typeface: 'libre-caslon', typefaceChosen: true,
    }, 'https://example.test/');
    expect(new URL(url).pathname).toBe('/cosmic/void-nebula/libre-caslon');
    expect(decodeSharedState(url)).toMatchObject({
      world: 'cosmic', typeface: 'libre-caslon', typefaceChosen: true,
    });
    // Retired thin faces land on Marcellus with a flag for the toast.
    expect(decodeSharedState('?w=cosmic&f=jost&t=orbit')).toMatchObject({ typeface: 'marcellus', retiredTypeface: true });
    expect(decodeSharedState('/cosmic/italiana?t=orbit')).toMatchObject({ typeface: 'marcellus', retiredTypeface: true });
  });

  it('bars show the current world palette in app and Poster', () => {
    const app = read('../App.tsx');
    expect(app).toContain('WORLD_TYPEFACES[state.world].map');
    expect(read('../components/Poster.tsx'))
      .toContain('WORLD_TYPEFACES[world].map');
  });

  it('bumps the service worker cache to v105', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v121'");
  });
});
