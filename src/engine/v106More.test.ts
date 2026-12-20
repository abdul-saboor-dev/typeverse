import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene, SOLAR_BODIES } from './cosmic';
import { isVisitorWord } from './clickMotion';
import { POSTER_MOTION_COPY, posterVisitorPose } from './posterMotion';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const banned = 'com' + 'et';

describe('v106 Cosmic deep and formation', () => {
  it('has no trace of the removed visitor anywhere', () => {
    for (const path of [
      '../App.tsx', '../components/CosmicScene.tsx',
      '../components/Poster.tsx', '../components/BloomScene.tsx',
      './clickMotion.ts', './posterMotion.ts', './authoredMotion.ts',
      './cosmic.ts', './shootingStars.ts', '../styles.css',
      '../../README.md',
    ]) {
      expect(read(path).toLowerCase(), path).not.toContain(banned);
    }
    expect(isVisitorWord('spaceship')).toBe(true);
    expect(isVisitorWord(banned)).toBe(false);
    expect(POSTER_MOTION_COPY.cosmic.visitor.label).toBe('Spaceship visit');
    const pose = posterVisitorPose('cosmic', 0.5);
    expect(pose.presence).toBeGreaterThan(0.9);
    expect(read('../components/Poster.tsx')).toContain('Spaceship flyby in the saved loop');
    expect(read('../components/CosmicScene.tsx')).toContain('data-craft-visitor');
    expect(read('../App.tsx')).toContain('Call spaceship or astronaut visitor');
  });

  it('heroes are bigger with a clear hierarchy', () => {
    expect(SOLAR_BODIES.jupiter.radius).toBeGreaterThan(0.55);
    expect(SOLAR_BODIES.saturn.radius).toBeGreaterThan(SOLAR_BODIES.earth.radius);
    expect(SOLAR_BODIES.earth.radius).toBeGreaterThan(SOLAR_BODIES.mercury.radius);
    expect(SOLAR_BODIES.pluto.radius).toBeLessThan(SOLAR_BODIES.neptune.radius);
    const scene = generateCosmicScene('Typeverse', 7);
    expect(scene.systems[4].bands.length).toBeGreaterThanOrEqual(6);
    expect(scene.systems[0].craters.length).toBeGreaterThanOrEqual(8);
  });

  it('renderer carries deep surface, sky, Sun and craft detail', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    for (const marker of [
      'terminator', 'ember-glow', 'starlight-text',
      'galactic-core', 'milky-band',
      'StationCraft', 'ProbeCraft', 'cosmic-craft-summon',
      'data-broken-star', 'data-sun-glimpse',
    ]) {
      expect(cosmic, marker).toContain(marker);
    }
    // Saturn ring strata front and back, Cassini-style gap line.
    expect(cosmic).toContain('[0.88, 0.76, 0.64]');
    const css = read('../styles.css');
    expect(css).toContain('cosmic-milky-near');
    expect(css).toContain('cosmic-engine-glow');
  });

  it('tap effects are gone entirely', () => {
    const all = read('../components/BloomScene.tsx')
      + read('../components/CosmicScene.tsx')
      + read('../styles.css') + read('../App.tsx');
    for (const gone of [
      'flower-tap-pop', 'cosmic-tap-pulse', 'click-burst',
      'data-tap-ripple', 'tap-ripple', 'plant-lean', 'planet-lean',
      'handleStageTap',
    ]) {
      expect(all, gone).not.toContain(gone);
    }
  });

  it('planet formation has no falling particles', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    const app = read('../App.tsx');
    expect(cosmic).not.toContain('popDrop');
    expect(cosmic).not.toContain('data-stardust');
    expect(app).not.toContain('burstStardust');
    expect(app).toContain('No falling particles');
    expect(cosmic).toContain("'cosmic-form'");
    const css = read('../styles.css');
    expect(css).toContain('@keyframes cosmic-form');
    expect(css).not.toContain('cosmic-pop');
  });

  it('service worker is v106', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v111'");
  });
});
