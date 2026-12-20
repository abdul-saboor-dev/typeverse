import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  generateCosmicScene, revolvePeriod, revolvePoint, SOLAR_BODIES,
} from './cosmic';
import { posterElementMotion } from './posterMotion';
import type { PosterPresetId } from './poster';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v110 orbital weave, no grab, always revolving', () => {
  it('grab effect is gone from stage, scene, hints and styles', () => {
    for (const source of [
      read('../App.tsx'), read('../components/CosmicScene.tsx'),
      read('./world.ts'), read('../styles.css'), read('./cosmic.ts'),
      read('./authoredMotion.ts'), read('../../README.md'),
    ]) {
      for (const gone of [
        'gravityWell', 'gravityPull', 'gravitySpring', 'data-gravity-well',
        'cosmic-well-ring', 'bend gravity', 'drag gravity', 'cursor: grab',
      ]) {
        expect(source, gone).not.toContain(gone);
      }
    }
    // Bloom prune drag untouched.
    expect(read('../App.tsx')).toContain('pruneAt');
  });

  it('planets distribute organically around the word, not a line above', () => {
    for (const text of ['Abdul Rasheed Talal', 'orbit', 'Abdul Saboor']) {
      const scene = generateCosmicScene(text, 42);
      const above = scene.systems.filter((s) => s.body.y < -70);
      const below = scene.systems.filter((s) => s.body.y > 10);
      const sides = scene.systems.filter(
        (s) => Math.abs(s.body.x - s.anchor.x) > 28,
      );
      expect(above.length, text).toBeGreaterThanOrEqual(2);
      expect(below.length, text).toBeGreaterThanOrEqual(2);
      expect(sides.length, text).toBeGreaterThanOrEqual(2);
      // Varied heights, never one shelf row.
      const heights = new Set(scene.systems.map((s) => Math.round(s.body.y / 24)));
      expect(heights.size).toBeGreaterThanOrEqual(4);
      // Solar order reads left to right overall.
      const xs = scene.systems.map((s) => s.body.x);
      const inversions = xs.filter((x, i) => i > 0 && x < xs[i - 1] - 90).length;
      expect(inversions).toBe(0);
      // Front and behind weave both present.
      expect(new Set(scene.systems.map((s) => s.layer))).toEqual(
        new Set(['back', 'front']),
      );
      // Every planet rides a large faint ellipse around its glyph.
      expect(scene.systems.every((s) => s.orbitStyle === 'full')).toBe(true);
      expect(scene.systems.every((s) => s.orbitRy > 90)).toBe(true);
    }
    const scene = generateCosmicScene('Abdul Rasheed Talal', 42);
    expect(scene.systems.slice(0, 9).map((s) => s.planet)).toEqual([
      'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn',
      'uranus', 'neptune', 'pluto',
    ]);
    const jupiter = scene.systems[4];
    const mercury = scene.systems[0];
    expect(jupiter.radius).toBeGreaterThan(mercury.radius * 1.6);
    expect(scene.systems[2].moons.length).toBe(1); // Earth moon
    expect(scene.systems[5].kind).toBe('ringed'); // Saturn ring
    // Neighbouring discs kiss at most, never merge into one ball.
    for (let i = 1; i < scene.systems.length; i += 1) {
      const a = scene.systems[i - 1];
      const b = scene.systems[i];
      const dist = Math.hypot(b.body.x - a.body.x, b.body.y - a.body.y);
      expect(dist, `${a.planet}-${b.planet}`)
        .toBeGreaterThan((a.radius + b.radius) * 0.68);
    }
  });

  it('revolving is constant: every planet keeps travelling its orbit', () => {
    const scene = generateCosmicScene('Abdul Rasheed Talal', 7);
    for (const system of scene.systems) {
      const points = [0, 0.7, 1.4, 2.1, 3.5].map(
        (t) => revolvePoint(system, t),
      );
      // Visible travel between samples, never settled.
      for (let i = 1; i < points.length; i += 1) {
        const moved = Math.hypot(
          points[i].x - points[i - 1].x, points[i].y - points[i - 1].y,
        );
        expect(moved, system.planet).toBeGreaterThan(6);
      }
      // A full period returns home, half a period is opposite.
      const home = revolvePoint(system, 0);
      const full = revolvePoint(system, revolvePeriod(system));
      expect(Math.hypot(full.x - home.x, full.y - home.y)).toBeLessThan(0.01);
      const half = revolvePoint(system, revolvePeriod(system) / 2);
      expect(Math.hypot(half.x - home.x, half.y - home.y)).toBeGreaterThan(90);
    }
    // Inner worlds faster than outer worlds.
    expect(SOLAR_BODIES.mercury.period).toBeLessThan(SOLAR_BODIES.earth.period);
    expect(SOLAR_BODIES.earth.period).toBeLessThan(SOLAR_BODIES.jupiter.period);
    expect(SOLAR_BODIES.jupiter.period).toBeLessThan(SOLAR_BODIES.neptune.period);
    expect(SOLAR_BODIES.neptune.period).toBeLessThan(SOLAR_BODIES.pluto.period);
    // Stage driver runs for growing and settled systems alike,
    // and only reduced motion stills it.
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain("data-revolve={mode === 'ungrow' ? undefined : system.id}");
    expect(cosmic).toContain('prefers-reduced-motion: reduce');
    expect(cosmic).toContain('cosmic-moon-orbit');
  });

  it('Poster and Export loops keep planets travelling in every preset', () => {
    const presets: PosterPresetId[] = [
      'breathe', 'grow-wither', 'typed', 'gust', 'reach', 'scatter', 'visitor',
    ];
    for (const preset of presets) {
      let travel = 0;
      let previous = posterElementMotion('cosmic', preset, 0, 3, 9);
      for (let t = 0.05; t <= 1.0001; t += 0.05) {
        const m = posterElementMotion('cosmic', preset, t % 1, 3, 9);
        travel += Math.hypot(
          m.translateX - previous.translateX,
          m.translateY - previous.translateY,
        );
        previous = m;
      }
      expect(travel, preset).toBeGreaterThan(60);
      // Loop seam: progress 0 and 1 agree.
      const a = posterElementMotion('cosmic', preset, 0, 3, 9);
      const b = posterElementMotion('cosmic', preset, 1, 3, 9);
      expect(Math.abs(a.translateX - b.translateX)).toBeLessThan(0.01);
      expect(Math.abs(a.translateY - b.translateY)).toBeLessThan(0.01);
    }
  });

  it('service worker is v110 and no em dashes in touched copy', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v110'");
    for (const source of [read('./cosmic.ts'), read('./world.ts'), read('../../README.md')]) {
      expect(source).not.toContain('\u2014');
      expect(source).not.toContain('\u2013');
    }
  });
});
