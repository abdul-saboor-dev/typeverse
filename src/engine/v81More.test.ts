import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { X_HEIGHT } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v81 more', () => {
  it('lifts Cosmic bodies off counters and offsets them from centres', () => {
    const above: number[] = [];
    const offsets: number[] = [];
    for (const seed of [1, 7, 42, 99, 20261216]) {
      const scene = generateCosmicScene('cosmic orbit garden light', seed);
      for (const system of scene.systems) {
        if (system.body.y < 0) {
          above.push(system.body.y / X_HEIGHT);
          // Disc bottom clears the top half of counters.
          expect((system.body.y + system.radius) / X_HEIGHT).toBeLessThan(-0.35);
        }
        offsets.push(Math.abs(system.body.x - system.anchor.x));
      }
      // Append stability: existing bodies never move or resize.
      const before = generateCosmicScene('orbit', seed);
      const after = generateCosmicScene('orbits', seed);
      for (const system of before.systems) {
        const kept = after.systems.find((next) => next.id === system.id);
        expect(kept?.body).toEqual(system.body);
        expect(kept?.radius).toBe(system.radius);
        expect(kept?.layer).toBe(system.layer);
      }
    }
    const median = above.sort((a, b) => a - b)[Math.floor(above.length / 2)];
    expect(median).toBeLessThan(-0.92);
    expect(median).toBeGreaterThan(-1.3);
  });

  it('keeps star bodies rare and the field thinned in place', () => {
    const scene = generateCosmicScene('gravity holds the quiet light', 7);
    const stars = scene.systems.filter((system) => system.kind === 'star');
    expect(stars.length).toBeLessThanOrEqual(3);
    expect(scene.field.length).toBeGreaterThan(30);
    const cosmic = read('./cosmic.ts');
    expect(cosmic).toContain('if (i % 5 === 4) continue;');
  });

  it('un-stamps Ember flames: cap rarely hit, rhythm visible', () => {
    let capped = 0;
    let flames = 0;
    const sizes: number[] = [];
    for (const seed of [1, 7, 42, 99, 20261216]) {
      const scene = generateEmberScene('ember garden kindle quiet fire', seed);
      for (const wisp of scene.wisps) {
        if (wisp.kind !== 'flame') continue;
        flames += 1;
        sizes.push(wisp.size / X_HEIGHT);
        if (wisp.size >= X_HEIGHT * 0.975) capped += 1;
        expect(Math.abs(wisp.root.x)).toBeGreaterThan(0);
      }
      const before = generateEmberScene('ember', seed);
      const after = generateEmberScene('embers', seed);
      for (const wisp of before.wisps) {
        const kept = after.wisps.find((next) => next.id === wisp.id);
        expect(kept?.root).toEqual(wisp.root);
        expect(kept?.size).toBe(wisp.size);
        expect(kept?.layer).toBe(wisp.layer);
      }
    }
    expect(capped / flames).toBeLessThan(0.12);
    const sorted = sizes.sort((a, b) => a - b);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThan(0.92);
    expect(sorted[sorted.length - 1] / sorted[0]).toBeGreaterThan(1.5);
  });

  it('keeps Ember glyphs near the baseline', () => {
    const scene = generateEmberScene('kindle the quiet fire', 7);
    for (const letter of scene.letters) {
      expect(Math.abs(letter.tilt)).toBeLessThanOrEqual(0.45);
      expect(Math.abs(letter.lift)).toBeLessThanOrEqual(1.5);
    }
  });

  it('keeps a failed world chunk local with retry', () => {
    const app = read('../App.tsx');
    expect(app).toContain('<ChunkBoundary resetKey={worldAttempt}');
    expect(app).toContain('did not load. Your words are still here.');
    expect(app).toContain('setWorldAttempt((n) => n + 1)');
    expect(app).toContain('<BloomLazy');
    expect(app).toContain('<CosmicLazy');
    expect(app).toContain('<EmberLazy');
    const css = read('../styles.css');
    expect(css).toContain('.stage-chunk-error');
  });

  it('protects the tab draft from shared arrivals and empty t', () => {
    const app = read('../App.tsx');
    expect(app).toContain('draftGuardRef');
    expect(app).toContain('arrivedShared');
    expect(app).toContain("text: shared.text?.trim() ? shared.text : draft?.text ?? ''");
  });

  it('puts Poster preset in undo and teaches shared arrivals', () => {
    const app = read('../App.tsx');
    expect(app).toContain('posterPreset: PosterPresetId;');
    expect(app).toContain("updateWithHistory({ ...state, posterPreset: next }, 'poster-preset')");
    expect(app).toContain('Poster motion restored');
    expect(app).toContain('const [hasTyped, setHasTyped] = useState(false);');
    expect(app).not.toContain('if (state.text.trim()) setHasTyped(true);');
    expect(read('./typing.ts')).toContain("'poster-preset'");
  });

  it('fits wrapped phrases in short landscape and parks mode focus', () => {
    const app = read('../App.tsx');
    expect(app).toContain('Math.min(190, Math.max(84, viewBox.height * 0.28))');
    expect(app).toContain('Math.max(120, viewBox.height - topReserve - bottomReserve)');
    expect(app).toContain('data-mode-toggle="type"');
    expect(app).toContain('data-mode-toggle="poster"');
    expect(app).toContain('focusModeToggle');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('exporting || inert) return;');
    const worker = read('../../public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v89'");
  });
});
