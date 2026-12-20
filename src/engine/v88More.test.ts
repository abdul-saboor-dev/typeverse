import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  cosmicGrowthIds, generateCosmicScene,
} from './cosmic';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const CURVE = /[CQASTcqast]/;

describe('v88 cosmic has no vines', () => {
  it('no connecting lines, gap spans are straight M/L only', () => {
    for (const text of ['Typeverse', 'bloom garden', 'ABDUL SABOOR', 'orbit ']) {
      const scene = generateCosmicScene(text, 7, undefined, 980);
      expect('links' in scene).toBe(false);
      for (const tail of scene.tails) {
        expect(tail.path).not.toMatch(CURVE);
        expect(tail.path.startsWith('M ')).toBe(true);
      }
    }
  });

  it('renderer draws chart segments, no smooth path helper remains', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).not.toContain('smoothPath');
    expect(cosmic).not.toContain('data-constellations');
  });

  it('space gap still bridges and growth ids cover systems', () => {
    const bridged = generateCosmicScene('bloom garden', 5);
    expect('links' in bridged).toBe(false);
    const ids = cosmicGrowthIds(bridged);
    expect(ids.length).toBeGreaterThan(0);
    const gap = generateCosmicScene('bloom ', 5);
    expect(gap.tails.some((tail) => tail.gapMoon)).toBe(true);
  });

  it('v105 sparse hierarchy stays', () => {
    const scene = generateCosmicScene('Typeverse', 7, undefined, 980);
    const moons = scene.systems.reduce((sum, s) => sum + s.moons.length, 0);
    expect(scene.systems).toHaveLength(9);
    expect(moons).toBe(4); // v107: real moons only, no grey ball clutter
  });

  it('bumps the service worker cache to v88', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v122'");
  });
});
