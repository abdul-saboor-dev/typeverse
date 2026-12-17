import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  constellationPath, cosmicGrowthIds, generateCosmicScene,
} from './cosmic';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const CURVE = /[CQASTcqast]/;

describe('v88 cosmic has no vines', () => {
  it('constellation spans are straight chart segments, M/L only', () => {
    for (const text of ['Typeverse', 'bloom garden', 'ABDUL SABOOR', 'orbit ']) {
      const scene = generateCosmicScene(text, 7, undefined, 980);
      expect(scene.links.length).toBeGreaterThan(0);
      for (const link of scene.links) {
        const path = constellationPath(link.points);
        expect(path).not.toMatch(CURVE);
        expect(path.startsWith('M ')).toBe(true);
        expect(path.match(/L /g)).toHaveLength(link.points.length - 1);
        // Angular kinks: intermediate nodes stay near the straight
        // body-to-body line instead of bowing into an arc.
        const [from, ...rest] = link.points;
        const to = rest[rest.length - 1];
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        for (const node of rest.slice(0, -1)) {
          const cross = Math.abs(
            (to.x - from.x) * (node.y - from.y)
            - (to.y - from.y) * (node.x - from.x),
          ) / Math.max(1, length);
          expect(cross).toBeLessThan(48);
        }
      }
      for (const tail of scene.tails) {
        expect(tail.path).not.toMatch(CURVE);
      }
    }
  });

  it('renderer draws chart segments, no smooth path helper remains', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).not.toContain('smoothPath');
    expect(cosmic).toContain('constellationPath(link.points)');
    expect(cosmic).toContain('strokeLinejoin="miter"');
  });

  it('space gap still bridges and growth ids still cover links', () => {
    const bridged = generateCosmicScene('bloom garden', 5);
    expect(bridged.links.some((link) => link.bridgesGap)).toBe(true);
    const ids = cosmicGrowthIds(bridged);
    for (const link of bridged.links) expect(ids).toContain(link.id);
    const gap = generateCosmicScene('bloom ', 5);
    expect(gap.tails.some((tail) => tail.gapMoon)).toBe(true);
  });

  it('v85 density over text stays', () => {
    const scene = generateCosmicScene('Typeverse', 7, undefined, 980);
    const moons = scene.systems.reduce((sum, s) => sum + s.moons.length, 0);
    const sparks = scene.systems.reduce((sum, s) => sum + s.sparks.length, 0);
    expect(scene.systems).toHaveLength(9);
    // v104: density moved from pale moons to companion bodies.
    expect(moons).toBeGreaterThanOrEqual(12);
    expect(sparks).toBeGreaterThanOrEqual(27);
  });

  it('bumps the service worker cache to v88', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v104'");
  });
});
