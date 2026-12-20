import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  generateCosmicScene, revolveDirection, revolvePeriod, revolvePoint,
  SOLAR_BODIES,
} from './cosmic';
import { posterElementMotion } from './posterMotion';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v112 invisible asymmetrical orbits, no broken star, world cursors, calm pace', () => {
  it('no orbit path lines anywhere in stage, Poster or Export rendering', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    const css = read('../styles.css');
    for (const gone of [
      'data-orbit-arc', 'orbitStyle', 'orbitArcPath', 'cosmic-orbit-draw',
      'cosmic-orbit-retract', 'orbitPaint',
    ]) {
      expect(cosmic, gone).not.toContain(gone);
      expect(css, gone).not.toContain(gone);
    }
    // Poster and Export rasterise this same scene, so hidden
    // paths stay hidden there too.
    expect(read('../components/Poster.tsx')).not.toContain('data-orbit-arc');
    expect(read('./cosmic.ts')).not.toContain('orbitStyle');
    expect(read('../../README.md')).not.toContain('faint orbit paths');
  });

  it('every orbit is asymmetrical and no two neighbours share a shape', () => {
    for (const text of ['Abdul Saboor', 'Abdul Rasheed Talal', 'orbit']) {
      const scene = generateCosmicScene(text, 42);
      for (let i = 1; i < scene.systems.length; i += 1) {
        const a = scene.systems[i - 1];
        const b = scene.systems[i];
        expect(Math.abs(a.orbitEccentricity - b.orbitEccentricity), text)
          .toBeGreaterThan(0.04);
        expect(Math.abs(a.orbitTilt - b.orbitTilt), text).toBeGreaterThan(8);
        expect(Math.abs(a.orbitRy / a.orbitRx - b.orbitRy / b.orbitRx), text)
          .toBeGreaterThan(0.05);
        expect(Math.abs(a.orbitWobble - b.orbitWobble), text)
          .toBeGreaterThan(0.008);
      }
      // Variance across the word: eccentricity, tilt, ratio, pace.
      const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
      expect(spread(scene.systems.map((s) => s.orbitEccentricity))).toBeGreaterThan(0.25);
      expect(spread(scene.systems.map((s) => s.orbitTilt))).toBeGreaterThan(40);
      expect(spread(scene.systems.map((s) => s.orbitRy / s.orbitRx))).toBeGreaterThan(0.3);
      expect(spread(scene.systems.map((s) => s.orbitPeriodScale))).toBeGreaterThan(0.05);
      // Centre offsets from the glyph vary, never dead centre.
      const offsets = scene.systems.map((s) => s.anchor.y);
      expect(spread(offsets)).toBeGreaterThan(15);
      // Mostly prograde, Venus and Uranus retrograde like reality.
      const retro = scene.systems.filter((s) => revolveDirection(s) === -1)
        .map((s) => s.planet);
      expect(retro.every((p) => p === 'venus' || p === 'uranus')).toBe(true);
      if (text.length > 8) expect(retro).toEqual(['venus', 'uranus']);
    }
  });

  it('revolving path is not symmetrical: opposite sides sit unevenly', () => {
    const scene = generateCosmicScene('Abdul Saboor', 7);
    for (const system of scene.systems) {
      const radii = Array.from({ length: 36 }, (_, k) => {
        const point = revolvePoint(system, (revolvePeriod(system) * k) / 36);
        return Math.hypot(point.x - system.anchor.x, point.y - system.anchor.y);
      });
      // Radius swells and pinches well beyond a plain ellipse
      // with these axis lengths would explain on its own, and
      // half a period is not the mirror of home.
      expect(Math.max(...radii) / Math.min(...radii), system.planet)
        .toBeGreaterThan(1.25);
      const home = revolvePoint(system, 0);
      const half = revolvePoint(system, revolvePeriod(system) / 2);
      const mirrorX = 2 * system.anchor.x - home.x;
      const mirrorY = 2 * system.anchor.y - home.y;
      expect(Math.hypot(half.x - mirrorX, half.y - mirrorY), system.planet)
        .toBeGreaterThan(8);
      // Still periodic and constantly moving.
      const full = revolvePoint(system, revolvePeriod(system));
      expect(Math.hypot(full.x - home.x, full.y - home.y)).toBeLessThan(0.01);
      const later = revolvePoint(system, 1.4);
      expect(Math.hypot(later.x - home.x, later.y - home.y)).toBeGreaterThan(4);
    }
  });

  it('broken stars are deleted from scene, renderer, styles and copy', () => {
    for (const text of ['Abdul Saboor', 'Abdul Rasheed Talal typeverse cosmic orbit']) {
      const scene = generateCosmicScene(text, 42);
      const companions = scene.systems.flatMap((s) => s.companions);
      expect(companions.every((c) => c.kind === 'asteroid')).toBe(true);
    }
    for (const source of [
      read('../components/CosmicScene.tsx'), read('./cosmic.ts'),
      read('../styles.css'), read('../../README.md'),
      read('../components/Poster.tsx'),
    ]) {
      expect(source).not.toContain('broken-star');
      expect(source).not.toContain('broken stars');
      expect(source).not.toContain('ember-glow');
    }
  });

  it('custom cursor per world: Bloom scissors prune, Cosmic gravity star attracts', () => {
    const css = read('../styles.css');
    expect(css).toContain('.stage[data-world="bloom"]');
    expect(css).toContain('.stage[data-world="cosmic"]');
    // Scissors belong to Bloom only: the cosmic cursor block
    // carries a ringed planet, no scissor blades.
    const cosmicBlock = css.slice(css.indexOf('.stage[data-world="cosmic"]'));
    const cosmicCursor = cosmicBlock.slice(0, cosmicBlock.indexOf('}'));
    expect(cosmicCursor).toContain('ellipse');
    expect(cosmicCursor).not.toContain('M10 19.5');
    const bloomBlock = css.slice(css.indexOf('.stage[data-world="bloom"]'));
    expect(bloomBlock.slice(0, bloomBlock.indexOf('}'))).toContain('M10 19.5');
    // Gravity functionality: pointer stamps scene space for
    // mouse and pen only, reduced motion calm, leave clears.
    const app = read('../App.tsx');
    expect(app).toContain("event.pointerType !== 'touch'");
    expect(app).toContain('gravityActive');
    expect(app).toContain('onPointerLeave');
    expect(app).toContain('pruneAt'); // Bloom drag prune untouched
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('gravityOffset');
    expect(cosmic).toContain('data-gravity-star');
    expect(cosmic).toContain("closest<HTMLElement>('.stage')");
  });

  it('revolving is calm and majestic: Mercury about 14s, Pluto about 40s', () => {
    expect(SOLAR_BODIES.mercury.period).toBe(14);
    expect(SOLAR_BODIES.pluto.period).toBe(40);
    const scene = generateCosmicScene('Typeverse!', 7);
    const periods = scene.systems.slice(0, 9).map(revolvePeriod);
    expect(periods).toEqual([...periods].sort((a, b) => a - b));
    expect(periods[0]).toBeGreaterThan(12);
    expect(periods[0]).toBeLessThan(15);
    expect(periods[8]).toBeGreaterThan(36);
    expect(periods[8]).toBeLessThan(42);
    // Moons slower too.
    expect(read('../components/CosmicScene.tsx'))
      .toContain('(11 + i * 5 + (1 - system.depth) * 7)');
    // Poster loops still travel visibly, calmly, and seam clean.
    let travel = 0;
    let previous = posterElementMotion('cosmic', 'breathe', 0, 3, 9);
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const m = posterElementMotion('cosmic', 'breathe', t % 1, 3, 9);
      travel += Math.hypot(m.translateX - previous.translateX,
        m.translateY - previous.translateY);
      previous = m;
    }
    expect(travel).toBeGreaterThan(55);
    expect(travel).toBeLessThan(220);
    const a = posterElementMotion('cosmic', 'breathe', 0, 3, 9);
    const b = posterElementMotion('cosmic', 'breathe', 1, 3, 9);
    expect(Math.abs(a.translateX - b.translateX)).toBeLessThan(0.01);
    expect(Math.abs(a.translateY - b.translateY)).toBeLessThan(0.01);
    // Poster orbit shapes differ by ordinal, never one stamp.
    const shapes = [0, 1, 2, 3, 4].map((ordinal) => {
      const points = [0, 0.25, 0.5, 0.75].map((t) => {
        const m = posterElementMotion('cosmic', 'visitor', t, ordinal, 9);
        return `${m.translateX.toFixed(1)},${m.translateY.toFixed(1)}`;
      });
      return points.join('|');
    });
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('service worker is v112 and no em dashes in touched copy', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v125'");
    for (const source of [
      read('./cosmic.ts'), read('../App.tsx'), read('../../README.md'),
    ]) {
      expect(source).not.toContain('\u2014');
      expect(source).not.toContain('\u2013');
    }
  });
});
