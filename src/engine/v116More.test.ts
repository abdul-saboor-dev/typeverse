import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSlugPath, slugPathForState } from './slugs';
import { decodeSharedState } from './urlState';
import { WORLD_ORDER, guardWorldId, resolveWorldId } from './world';

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

describe('v116 Autumn removed completely', () => {
  it('back to Bloom and Cosmic only', () => {
    expect(WORLD_ORDER).toEqual(['bloom', 'cosmic']);
    expect(existsSync(new URL('../components/AutumnScene.tsx', import.meta.url))).toBe(false);
    expect(existsSync(new URL('./autumn.ts', import.meta.url))).toBe(false);
    const app = read('../App.tsx');
    expect(app).not.toContain('AutumnScene');
    expect(app.toLowerCase()).not.toContain('squirrel');
    expect(read('../../public/sitemap.xml')).not.toContain('autumn');
    expect(read('../../public/manifest.webmanifest')).not.toContain('autumn');
    expect(read('../../index.html').toLowerCase()).not.toContain('autumn');
    expect(read('../../README.md').toLowerCase()).not.toContain('autumn');
  });

  it('legacy Autumn links land in Bloom with the retired note', () => {
    expect(parseSlugPath('/autumn')).toMatchObject({
      world: 'bloom', retiredWorld: true, retiredTo: 'bloom',
    });
    expect(decodeSharedState('/autumn?t=hi&seed=1')).toMatchObject({
      world: 'bloom', retiredWorld: true, retiredTo: 'bloom', text: 'hi',
    });
    expect(decodeSharedState('/autumn/maple-dusk/poster?t=hi')).toMatchObject({
      world: 'bloom', retiredWorld: true, retiredTo: 'bloom', mode: 'poster',
    });
    expect(decodeSharedState('?w=autumn&t=hi')).toMatchObject({
      world: 'bloom', retiredWorld: true, retiredTo: 'bloom',
    });
    expect(resolveWorldId('autumn')).toBe('bloom');
    expect(guardWorldId('autumn')).toBe('bloom');
    // Older retired worlds keep landing in Cosmic.
    expect(decodeSharedState('/ember?t=hi')).toMatchObject({
      world: 'cosmic', retiredTo: 'cosmic',
    });
    // The rewrite keeps /autumn from 404ing on Vercel.
    expect(read('../../vercel.json')).toContain('autumn');
    // New links never emit the retired world.
    expect(slugPathForState({ world: 'bloom' })).toBe('/');
    expect(slugPathForState({ world: 'cosmic' })).toBe('/cosmic');
  });

  it('service worker is v116', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v129'");
  });
});
