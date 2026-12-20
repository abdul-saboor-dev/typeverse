import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  generateBloomScene, windSway, WIND_GUST_PERIOD_SECONDS,
  WIND_MAX_DEG, WIND_PERIOD_SECONDS,
} from './scene';
import {
  generateCosmicScene, revolveDirection, revolvePeriod, revolvePoint,
} from './cosmic';
import { posterElementMotion } from './posterMotion';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v103 wind and revolving tuning', () => {
  it('Bloom wind is unmistakable within two seconds and stays elegant', () => {
    expect(WIND_PERIOD_SECONDS).toBeCloseTo(3.6);
    expect(WIND_MAX_DEG).toBeCloseTo(3.4);
    expect(WIND_GUST_PERIOD_SECONDS).toBe(14);
    let maxDeg = 0;
    let maxChange2s = 0;
    for (let t = 0; t < 28; t += 0.1) {
      for (let i = 0; i < 12; i += 1) {
        const sway = windSway(i, 1.3, t);
        maxDeg = Math.max(maxDeg, Math.abs(sway.deg));
        expect(Math.abs(sway.deg)).toBeLessThanOrEqual(WIND_MAX_DEG + 1e-9);
        expect(Math.abs(sway.x)).toBeLessThanOrEqual(5.5 + 1e-9);
        maxChange2s = Math.max(
          maxChange2s,
          Math.abs(windSway(i, 1.3, t + 2).deg - sway.deg),
        );
      }
    }
    // Real amplitude is reached, and a two second glance always
    // catches a clear lean change somewhere along the word.
    expect(maxDeg).toBeGreaterThan(2.9);
    expect(maxChange2s).toBeGreaterThan(4);
    // Travelling wave: neighbours lean differently at one instant.
    const angles = [0, 1, 2, 3, 4, 5].map((i) => windSway(i, 0, 1).deg);
    expect(new Set(angles.map((a) => a.toFixed(2))).size).toBeGreaterThan(4);
    expect(generateBloomScene('Typeverse', 7).plants.length).toBe(9);
  });

  it('Bloom CSS rotates about the base with no base drift', () => {
    const css = read('../styles.css');
    const sway = css.slice(css.indexOf('@keyframes garden-sway'));
    const block = sway.slice(0, sway.indexOf('}\n}'));
    expect(block).not.toContain('translateX');
    expect(block).toContain('var(--sway-deg, 3.4deg)');
    // Reduced motion is upright, low quality calmer not dead.
    expect(css).toContain('.plant-sway,\n  .leaf-wind {\n    animation: none !important;');
    expect(css).toContain('.app[data-quality="low"] .leaf-wind {\n  animation-duration: 6s !important;');
    const bloom = read('../components/BloomScene.tsx');
    expect(bloom).toContain('3.4 * controls.sway / 100');
    expect(bloom).toContain('3.1 + (plant.swayDuration - 3.8) * 0.5');
    expect(bloom).toContain('plant.characterIndex * 0.44');
  });

  it('Cosmic revolving is calm, tall and depth-cued', () => {
    const scene = generateCosmicScene('Typeverse', 7, undefined, 980);
    const periods = scene.systems.map(revolvePeriod);
    expect(Math.min(...periods)).toBeGreaterThanOrEqual(12); // v112 calm majestic pace
    expect(Math.max(...periods)).toBeLessThanOrEqual(42);
    expect(scene.systems.filter((s) => revolveDirection(s) === 1).length).toBeGreaterThan(scene.systems.length / 2);
    for (const system of scene.systems) {
      // Taller ellipse reads as revolving, not sliding.
      expect(system.orbitRy / system.orbitRx).toBeGreaterThanOrEqual(0.8); // v112 varied axis ratios
      const start = revolvePoint(system, 0);
      const two = revolvePoint(system, 2);
      expect(Math.hypot(two.x - start.x, two.y - start.y)).toBeGreaterThan(14); // calm majestic pace since v112
      // Periodic: a full period returns to the start point.
      const full = revolvePoint(system, revolvePeriod(system));
      expect(full.x).toBeCloseTo(start.x, 0);
      expect(full.y).toBeCloseTo(start.y, 0);
      // Depth scale swings clearly over a period.
      const scales = Array.from({ length: 24 }, (_, k) => (
        revolvePoint(system, (revolvePeriod(system) * k) / 24).scale
      ));
      expect(Math.max(...scales) - Math.min(...scales)).toBeGreaterThan(0.2);
    }
  });

  it('Cosmic driver follows arcs, mids and quality rules', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).not.toContain('data-orbit-arc'); // v112 paths hidden
    expect(cosmic).not.toContain('data-constellations');
    expect(cosmic).toContain('prefers-reduced-motion: reduce');
    expect(cosmic).toContain('visibilitychange');
    expect(cosmic).toContain("quality.tier === 'low' && frame % 2 === 1");
    expect(cosmic).not.toContain('gravityPull');
    // Straight chart segments only, no curve commands in links.
    expect(cosmic).not.toContain('data-link-from');
  });

  it('Poster breathe matches the tuned stage amplitudes', () => {
    let bloomRot = 0;
    let cosmicTravel = 0;
    for (let t = 0; t <= 1; t += 0.02) {
      bloomRot = Math.max(bloomRot, Math.abs(posterElementMotion('bloom', 'breathe', t, 2, 9).rotateDeg));
      const m = posterElementMotion('cosmic', 'breathe', t, 2, 9);
      cosmicTravel = Math.max(cosmicTravel, Math.hypot(m.translateX, m.translateY));
    }
    expect(bloomRot).toBeGreaterThan(5);
    expect(cosmicTravel).toBeGreaterThan(19);
    // Loop seam stays periodic.
    expect(posterElementMotion('bloom', 'breathe', 0, 2, 9))
      .toEqual(posterElementMotion('bloom', 'breathe', 1, 2, 9));
    expect(posterElementMotion('cosmic', 'breathe', 0, 2, 9))
      .toEqual(posterElementMotion('cosmic', 'breathe', 1, 2, 9));
  });

  it('bumps the service worker cache to v104', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v118'");
  });
});
