import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { X_HEIGHT } from './scene';
import { BACKGROUNDS } from '../themes/backgrounds';
import { EmberScene } from '../components/EmberScene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

describe('v80 more', () => {
  it('weaves about 40% of Cosmic bodies in front across shelves', () => {
    let front = 0;
    let total = 0;
    for (const seed of [1, 7, 42, 20261216]) {
      const scene = generateCosmicScene('cosmic orbit garden light', seed);
      for (const system of scene.systems) {
        total += 1;
        if (system.layer === 'front') front += 1;
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.551);
        // Bodies weave through the type band, not above it.
        expect(system.body.y).toBeGreaterThan(-X_HEIGHT * 1.35);
        expect(system.body.y).toBeLessThan(X_HEIGHT * 0.95);
      }
      const before = generateCosmicScene('orbit', seed);
      const after = generateCosmicScene('orbits', seed);
      for (const system of before.systems) {
        const kept = after.systems.find((next) => next.id === system.id);
        expect(kept?.body).toEqual(system.body);
        expect(kept?.layer).toBe(system.layer);
      }
    }
    expect(front / total).toBeGreaterThan(0.3);
    expect(front / total).toBeLessThan(0.5);
  });

  it('guarantees companion moons on planets and ringed bodies', () => {
    for (const seed of [1, 7, 42, 99]) {
      const scene = generateCosmicScene('cosmic orbit garden', seed);
      for (const system of scene.systems) {
        if (system.kind === 'planet' || system.kind === 'ringed') {
          expect(system.moons.length).toBeGreaterThanOrEqual(1);
          for (const moon of system.moons) {
            expect(moon.radius).toBeGreaterThanOrEqual(X_HEIGHT * 0.099);
          }
        }
      }
    }
  });

  it('weaves Ember flames in front and roots them at glyph edges', () => {
    let front = 0;
    let above = 0;
    for (const seed of [1, 7, 42, 20261216]) {
      const scene = generateEmberScene('ember garden blooms', seed);
      for (const wisp of scene.wisps) {
        if (wisp.above) {
          above += 1;
          if (wisp.layer === 'front') front += 1;
        }
      }
      // Twig is rare now: at most one in a long phrase.
      expect(scene.wisps.filter((wisp) => wisp.kind === 'twig').length)
        .toBeLessThanOrEqual(1);
    }
    expect(front / above).toBeGreaterThan(0.3);
    expect(front / above).toBeLessThan(0.55);
  });

  it('burns Tomato flames orange-red instead of cream decals', () => {
    const tomato = renderToStaticMarkup(createElement(EmberScene, {
      scene: generateEmberScene('ember garden', 7),
      theme: BACKGROUNDS.tomato,
      stillIds: new Set<string>(), ghosts: [], displayText: 'ember garden',
      viewBox: { x: 0, y: 0, width: 1280, height: 720 },
      fit, exportFit: fit, caretStill: true, hideCaret: true,
    }));
    // mixHex(contour #e8260c, flower #fff3df, 0.22)
    expect(tomato).toContain('fill="#ed533a"');
    expect(tomato).toContain('stroke-width="4.4"');
  });

  it('keeps Ember birth delay relative to the birth start', () => {
    const ember = read('../components/EmberScene.tsx');
    expect(ember).toContain('form.characterIndex - birthStartIndex');
    expect(ember).toContain('birthStartIndex={birthStartIndex}');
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
    expect(worker).toContain("const CACHE = 'typeverse-v80'");
    expect(worker).toContain('if (response && response.ok) return response;');
    const css = read('../styles.css');
    expect(css).toContain('.slider-row:has(.style-slider-slot) { pointer-events: none; }');
    expect(css).toContain('.selected-chip, .poster-card.selected, .poster-palette-dot.selected');
    expect(css).toContain('.dot-face, .poster-swatch { forced-color-adjust: none; }');
  });
});
