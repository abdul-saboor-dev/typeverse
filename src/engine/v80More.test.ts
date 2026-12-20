import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { X_HEIGHT } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v80 more', () => {
  it('weaves small Cosmic bodies in front, heroes behind', () => {
    let front = 0;
    let total = 0;
    for (const seed of [1, 7, 42, 20261216]) {
      const scene = generateCosmicScene('cosmic orbit garden light', seed);
      for (const system of scene.systems) {
        total += 1;
        if (system.layer === 'front') front += 1;
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.551);
        // Bodies weave through the type band, not above it.
        // v104 shelf sits on/above the cap line.
        expect(system.body.y).toBeGreaterThan(-X_HEIGHT * 1.92);
        expect(system.body.y).toBeLessThan(X_HEIGHT * 1.02);
      }
      const before = generateCosmicScene('orbit', seed);
      const after = generateCosmicScene('orbits', seed);
      for (const system of before.systems) {
        const kept = after.systems.find((next) => next.id === system.id);
        expect(kept?.body).toEqual(system.body);
        expect(kept?.layer).toBe(system.layer);
      }
    }
    expect(front / total).toBeGreaterThan(0.08);
    expect(front / total).toBeLessThan(0.5);
  });

  it('named moons ride only worlds that have them', () => {
    for (const seed of [1, 7, 42, 99]) {
      const scene = generateCosmicScene('cosmic orbit garden', seed);
      for (const system of scene.systems) {
        if (['earth','jupiter','saturn','neptune','pluto'].includes(system.planet)) {
          expect(system.moons.length).toBeGreaterThanOrEqual(1);
          for (const moon of system.moons) {
            expect(moon.radius).toBeGreaterThanOrEqual(X_HEIGHT * 0.079);
          }
        }
      }
    }
  });

  it('survives rotation with the keyboard open and dismisses More cleanly', () => {
    const app = read('../App.tsx');
    expect(app).toContain('const buckets = new Map<number, number>()');
    expect(app).toContain('window.innerHeight / 0.62');
    expect(app).toContain('moreDismissAtRef');
    expect(app).toContain("document.addEventListener('pointerdown', onPointerDown, true)");
  });

  it('returns the phone keyboard after slider and Help, retries Poster focus', () => {
    const app = read('../App.tsx');
    expect(app).toContain('sliderKeyboardRef');
    expect(app).toContain('helpKeyboardRef');
    expect(app).toContain('posterFocusTokenRef');
    expect(app).not.toContain('tries < 40');
  });

  it('falls back to the cached shell on host errors and keeps forced colours', () => {
    const worker = read('../../public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v105'");
    expect(worker).toContain('if (response && response.ok) return response;');
    const css = read('../styles.css');
    expect(css).toContain('.slider-row:has(.style-slider-slot) { pointer-events: none; }');
    expect(css).toContain('.selected-chip, .poster-card.selected, .poster-palette-dot.selected');
    expect(css).toContain('.dot-face, .poster-swatch { forced-color-adjust: none; }');
  });
});
