import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { typeFit } from './scene';
import { WORLD_TYPEFACES } from './typefaces';
import { decodeSharedState } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v107 Cosmic fix from screenshot rejection', () => {
  it('solar order reads left to right, woven above and below (v110)', () => {
    const scene = generateCosmicScene('Abdul Rasheed Talal', 7);
    const xs = scene.systems.map((s) => s.body.x);
    // Sequence x order never reverses against its neighbour.
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1] - 30);
    }
    expect(scene.systems.slice(0, 9).some((s) => s.body.y < -70)).toBe(true);
    expect(scene.systems.slice(0, 9).some((s) => s.body.y > 10)).toBe(true);
    expect(scene.systems.slice(9, 18).some((s) => s.body.y < -70)).toBe(true);
    expect(scene.systems.slice(9, 18).some((s) => s.body.y > 10)).toBe(true);
    // Sparse companions, no grey moon-ball clutter.
    const companions = scene.systems.flatMap((s) => s.companions);
    expect(companions.length).toBeLessThanOrEqual(4);
    expect(companions.every((c) => c.kind !== 'moon')).toBe(true);
    expect(scene.systems.reduce((n, s) => n + s.moons.length, 0)).toBe(4);
    // No connecting lines anywhere.
    expect('links' in scene).toBe(false);
  });

  it('renderer: small Sun glimpse, no halo, no lines, no broken star', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('Math.min(h * 0.15, w * 0.13)');
    expect(cosmic).not.toContain('cosmic-corona-ray');
    expect(cosmic).not.toContain('data-constellations');
    expect(cosmic).not.toContain('data-link-from');
    expect(cosmic).not.toContain('-atmosphere)`}');
    expect(cosmic).not.toContain('data-broken-star'); // v112 deleted
    expect(cosmic).not.toContain('#ff8a2a');
    const css = read('../styles.css');
    expect(css).toContain('cosmic-craft-cross 118s');
  });

  it('Cosmic font palette is strong serifs, Bloom unchanged', () => {
    expect(WORLD_TYPEFACES.cosmic).toEqual([
      'marcellus', 'fraunces', 'cormorant', 'spectral', 'libre-caslon',
    ]);
    expect(WORLD_TYPEFACES.bloom).toEqual([
      'playfair', 'fraunces', 'cormorant', 'marcellus', 'outfit',
    ]);
    for (const retired of ['italiana', 'raleway', 'jost']) {
      expect(decodeSharedState(`/cosmic/${retired}?t=orbit`))
        .toMatchObject({ typeface: 'marcellus', retiredTypeface: true });
    }
    expect(read('../App.tsx')).toContain('That typeface retired');
  });

  it('Cosmic long phrases never stretch tall and narrow', () => {
    for (const face of WORLD_TYPEFACES.cosmic) {
      const fit = typeFit('Abdul Rasheed Talal', 2600, 1280, 720, face, 'cosmic');
      expect(fit.condense, face).toBeGreaterThanOrEqual(0.9);
    }
    const phone = typeFit('Abdul Rasheed Talal', 2600, 390, 844, 'spectral', 'cosmic');
    expect(phone.condense).toBe(1);
  });

  it('service worker is v107', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v123'");
  });
});
