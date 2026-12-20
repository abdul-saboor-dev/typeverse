import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { windSway, WIND_MAX_DEG, generateBloomScene } from './scene';
import {
  generateCosmicScene, revolveDirection, revolvePeriod, revolvePoint,
} from './cosmic';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v89 constant wind and revolving', () => {
  it('Bloom wind is a travelling wave, subtle and phase apart', () => {
    let maxDeg = 0;
    for (let t = 0; t < 12; t += 0.2) {
      for (let i = 0; i < 12; i += 1) {
        const sway = windSway(i, 1.3, t);
        maxDeg = Math.max(maxDeg, Math.abs(sway.deg));
        expect(Math.abs(sway.x)).toBeLessThanOrEqual(5.5);
      }
    }
    expect(maxDeg).toBeGreaterThan(2.4);
    expect(maxDeg).toBeLessThanOrEqual(WIND_MAX_DEG);
    // Neighbours are not in unison: the gust travels.
    const angles = [0, 1, 2, 3, 4].map((i) => windSway(i, 0, 1).deg);
    expect(new Set(angles.map((a) => a.toFixed(2))).size).toBeGreaterThan(3);
    // It actually moves over time.
    expect(windSway(2, 0, 0).deg).not.toBeCloseTo(windSway(2, 0, 1.1).deg, 1);
    const bloom = read('../components/BloomScene.tsx');
    expect(bloom).toContain('plant.characterIndex * 0.355');
    expect(bloom).toContain('leaf-wind');
    const css = read('../styles.css');
    expect(css).toContain('@keyframes garden-sway');
    expect(css).toContain('@keyframes leaf-wind');
    expect(generateBloomScene('bloom', 7).plants.length).toBeGreaterThan(0);
  });

  it('Cosmic bodies revolve their full orbit at varied pace', () => {
    const scene = generateCosmicScene('Typeverse', 7, undefined, 980);
    const periods = scene.systems.map(revolvePeriod);
    expect(Math.min(...periods)).toBeGreaterThanOrEqual(12); // v112 calm majestic pace
    expect(Math.max(...periods)).toBeLessThanOrEqual(42);
    expect(new Set(periods.map((p) => p.toFixed(1))).size).toBeGreaterThan(3);
    expect(scene.systems.filter((s) => revolveDirection(s) === 1).length).toBeGreaterThan(scene.systems.length / 2);
    for (const system of scene.systems) {
      const start = revolvePoint(system, 0);
      expect(start.x).toBeCloseTo(system.body.x, 0);
      expect(start.y).toBeCloseTo(system.body.y, 0);
      const quarter = revolvePoint(system, revolvePeriod(system) / 4);
      const half = revolvePoint(system, revolvePeriod(system) / 2);
      // Clearly moved along the orbit, opposite side at half period.
      expect(Math.hypot(quarter.x - start.x, quarter.y - start.y)).toBeGreaterThan(20);
      expect(Math.hypot(half.x - start.x, half.y - start.y)).toBeGreaterThan(30);
      const full = revolvePoint(system, revolvePeriod(system));
      expect(full.x).toBeCloseTo(start.x, 0);
      expect(full.y).toBeCloseTo(start.y, 0);
      expect(quarter.scale).toBeGreaterThan(0.85);
      expect(quarter.scale).toBeLessThan(1.15);
    }
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('data-revolve');
    expect(cosmic).toContain('prefers-reduced-motion: reduce');
    expect(cosmic).toContain('visibilitychange');
    expect(cosmic).toContain('requestAnimationFrame');
    expect(cosmic).not.toContain('data-link-from'); // v107 lines removed
  });

  it('bumps the service worker cache to v89', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v123'");
  });
});
