import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { evictOldest } from './rng';
import { X_HEIGHT } from './scene';
import { altShortcutKey } from './typing';
import { prunePointInBounds } from './viewport';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v78 more', () => {
  it('roots an Ember wisp at every letter, companions smaller', () => {
    const scene = generateEmberScene('ember garden orbit', 7);
    expect(scene.wisps).toHaveLength(scene.letters.length);
    const kinds = new Set(scene.wisps.map((wisp) => wisp.kind));
    expect(kinds).toEqual(new Set(['flame', 'coal', 'twig']));
    const heroes = scene.wisps.filter((_, index) => index % 2 === 0);
    const companions = scene.wisps.filter((_, index) => index % 2 === 1);
    const mean = (list: typeof heroes) =>
      list.reduce((sum, wisp) => sum + wisp.size, 0) / list.length;
    expect(mean(heroes)).toBeGreaterThan(mean(companions));
    // Append stability: existing wisps keep identity and size.
    const grown = generateEmberScene('ember garden orbits', 7);
    for (let index = 0; index < scene.wisps.length; index += 1) {
      expect(grown.wisps[index].id).toBe(scene.wisps[index].id);
      expect(grown.wisps[index].size).toBeCloseTo(scene.wisps[index].size, 5);
    }
    // Below-baseline flames root at the ember bed, not hanging.
    for (const wisp of scene.wisps.filter((form) => !form.above && form.kind === 'flame')) {
      expect(wisp.root.y).toBeGreaterThan(X_HEIGHT * 0.4);
    }
  });

  it('grows Cosmic bodies into the type band with a calmer field', () => {
    const scene = generateCosmicScene('cosmic orbit garden', 7);
    const radii = scene.systems.map((system) => system.radius);
    expect(Math.max(...radii)).toBeGreaterThan(X_HEIGHT * 0.4);
    expect(Math.max(...radii)).toBeLessThanOrEqual(X_HEIGHT * 0.521);
    expect(scene.systems.some((system) => system.layer === 'front')).toBe(true);
    expect(scene.field.length).toBeLessThan(160);
  });

  it('prunes in scene space, not viewport pixels', () => {
    const bounds = { minX: -200, maxX: 900, minY: -320, maxY: 240 };
    // Runner height on a phone: scene x past the pixel width.
    expect(prunePointInBounds({ x: 600, y: -80 }, bounds, 60)).toBe(true);
    expect(prunePointInBounds({ x: 1200, y: -80 }, bounds, 60)).toBe(false);
    expect(prunePointInBounds({ x: 100, y: -500 }, bounds, 60)).toBe(false);
    const app = read('../App.tsx');
    expect(app).toContain('prunePointInBounds(point, boundsRef.current');
  });

  it('keeps Alt shortcuts on the printed keycap, never dead keys', () => {
    expect(altShortcutKey('m', 'Semicolon')).toBe('m');
    expect(altShortcutKey('Dead', 'KeyE')).toBe('');
    expect(altShortcutKey('∫', 'KeyB')).toBe('b');
  });

  it('lets Poster words receive dropped text and names file drops', () => {
    const app = read('../App.tsx');
    expect(app).toContain("closest('textarea, input, [contenteditable=\"true\"]')");
    expect(app).toContain('Files do not plant here');
    expect(app).toContain('window.history.replaceState(window.history.state, \'\', preShareUrl)');
    expect(app).toContain("announce('Nothing to undo yet')");
    expect(app).toContain("announce('Nothing to redo yet')");
  });

  it('pauses Poster preview and export source while exporting', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('previewPaused || Boolean(exporting)');
    expect(poster).toContain('poster-export-source');
    const css = read('../styles.css');
    expect(css).toContain('.poster-export-source[data-preview-paused] *');
  });

  it('evicts cache oldest slice instead of clearing all', () => {
    const cache = new Map(Array.from({ length: 600 }, (_, index) => [index, index]));
    evictOldest(cache, 600);
    expect(cache.size).toBe(500);
    expect(cache.has(0)).toBe(false);
    expect(cache.has(599)).toBe(true);
    evictOldest(cache, 600);
    expect(cache.size).toBe(500);
  });

  it('ships the v78 offline cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v78'");
  });
});
