import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { thinParticles } from './quality';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v87 density survives low quality', () => {
  it('thinning keeps at least one per small array', () => {
    expect(thinParticles([1, 2], 0.34)).toEqual([1]);
    expect(thinParticles([1], 0.34)).toEqual([1]);
    expect(thinParticles([], 0.34)).toEqual([]);
    expect(thinParticles([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0.34))
      .toEqual([2, 5, 8]);
  });

  it('Cosmic systems draw no orbit path at all since v112', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).not.toContain('data-orbit-arc');
    expect(cosmic).not.toContain('orbitStyle');
  });

  it('panel resists font scaling and clamps card meta', () => {
    const css = read('../styles.css');
    expect(css).toContain('text-size-adjust: 100%');
    expect(css).toContain('-webkit-line-clamp: 2');
  });

  it('bumps the service worker cache to v87', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v113'");
  });
});
