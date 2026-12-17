import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { paintScale } from './styleModes';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v75 more', () => {
  it('buckets paint scale so typing keeps paint identity', () => {
    // Nearby scales from phrase recentring share one bucket.
    expect(paintScale(0.51)).toBe(paintScale(0.52));
    expect(paintScale(0.49)).toBe(paintScale(0.5));
    // A real resize still moves buckets, within 4 percent.
    const bucket = paintScale(0.62);
    expect(Math.abs(bucket / 0.62 - 1)).toBeLessThan(0.021);
    expect(paintScale(0.62)).not.toBe(paintScale(0.5));
    // Degenerate scales stay safe.
    expect(paintScale(0)).toBeGreaterThan(0);
    expect(paintScale(-2)).toBeGreaterThan(0);
    for (const scene of ['../components/BloomScene.tsx',
      '../components/CosmicScene.tsx', '../components/EmberScene.tsx']) {
      expect(read(scene)).toContain('paintScale(fit.scale)');
    }
  });

  it('varies Ember wisp sizes instead of repeating one stamp', () => {
    const scene = generateEmberScene('ember garden kindle fire', 7);
    const sizes = scene.wisps.map((wisp) => wisp.size);
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(1.8);
    // Half of coal and twig weave in front; the rest stay behind.
    for (const wisp of scene.wisps) {
      if (wisp.kind !== 'flame') expect(['front','back']).toContain(wisp.layer);
    }
    // Appending never reshuffles earlier wisps.
    const before = generateEmberScene('ember garden', 7);
    const after = generateEmberScene('ember gardens', 7);
    expect(after.wisps.slice(0, before.wisps.length)).toEqual(before.wisps);
  });

  it('keeps the Ember smoke shelf swing gentle', () => {
    const scene = generateEmberScene('ember garden kindle', 7);
    for (const ribbon of scene.ribbons) {
      const ys = ribbon.nodes.map((node) => node.y);
      // Nodes weave around the x-height band, never zigzagging
      // the full glyph height letter to letter.
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(120);
    }
    const emberScene = read('../components/EmberScene.tsx');
    expect(emberScene).toContain('strokeWidth={paint.compact ? 32 : 38}');
  });

  it('varies Cosmic body sizes with a clear hierarchy', () => {
    const scene = generateCosmicScene('cosmic orbit gravity light', 7);
    const radii = scene.systems.map((system) => system.radius);
    expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(1.7);
    expect(Math.max(...radii)).toBeLessThan(64);
    // Bodies kiss the glyph band instead of hanging far away.
    for (const system of scene.systems) {
      expect(Math.abs(system.body.y)).toBeLessThan(280);
    }
    const before = generateCosmicScene('cosmic orbit', 7);
    const after = generateCosmicScene('cosmic orbits', 7);
    expect(after.systems.slice(0, before.systems.length).map((s) => s.radius))
      .toEqual(before.systems.map((s) => s.radius));
  });

  it('keeps backspace tails, birth drops and undo bursts honest', () => {
    const app = read('../App.tsx');
    // Exposed live tail stays still while the ghost retracts.
    expect(app).toContain('exposedTailIds(nextText, seed)');
    expect(app).toContain('comet-tail-${seed}-${index}-1');
    // Birth timers survive appends and refits, capped registry.
    expect(app).toContain('birthTimersRef.current.size >= 12');
    expect(app).toContain('spawn(fitRef.current)');
    // Poster word edits break look bursts like stage typing.
    expect(app.match(/lookBurstRef\.current = null;/g)?.length)
      .toBeGreaterThanOrEqual(6);
    // Settled preview does not claim exactness under full quality.
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('saved PNG carries full-quality detail');
  });

  it('bumps the service worker cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v87'");
  });
});
