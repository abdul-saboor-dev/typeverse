import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { posterVisitorPose } from './posterMotion';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v111 slim layout, ship exit, astronaut visitor', () => {
  it('desktop dock is one slim centred bar, phones three 44px rows', () => {
    const css = read('../styles.css');
    const v111 = css.slice(css.indexOf('v111 layout refactor'));
    expect(v111).toContain('grid-template-areas: "type themed dots weight export"');
    expect(v111).toContain('width: min(880px, calc(100vw - 32px))');
    expect(v111).toContain('margin-inline: auto');
    expect(v111).toContain('min-height: 38px');
    expect(v111).toContain('"type type"');
    expect(v111).toContain('"mode dots"');
    expect(v111).toContain('"weight export"');
    expect(v111).toContain('min-height: 44px');
    // The old tall 560px three-row dock is overridden, not the
    // last word: v111 comes after it in the cascade.
    expect(css.indexOf('v111 layout refactor'))
      .toBeGreaterThan(css.lastIndexOf('width: min(560px'));
    const app = read('../App.tsx');
    expect(app).toContain('useState(56)');
  });

  it('spaceship crosses opaque and exits fully out the far edge', () => {
    const css = read('../styles.css');
    for (const name of ['cosmic-craft-summon', 'cosmic-craft-cross', 'cosmic-craft-return']) {
      const block = css.slice(css.indexOf(`@keyframes ${name}`), css.indexOf(`@keyframes ${name}`) + 420);
      expect(block, name).toContain('opacity: 1');
      // Any opacity 0 comes only after the fully out position.
      const fade = block.indexOf('opacity: 0');
      if (fade > -1) expect(block.slice(0, fade)).toMatch(/1(14|34)vw/);
    }
    expect(css).toContain('translateX(134vw)');
    expect(css).toContain('translateX(114vw)');
    expect(css).toContain('translateX(-114vw)');
    // Removal timer outlasts the 9s crossing animation.
    const app = read('../App.tsx');
    expect(app).toContain('motionDuration(9300');
    expect(app).not.toContain('motionDuration(4700');
    expect(css).toContain('cosmic-craft-summon 9s');
    // Smaller craft, path below the top chrome.
    const scene = read('../components/CosmicScene.tsx');
    expect(scene).toContain('scale(0.95)');
    expect(scene).toContain('scale(1.1)');
    expect(scene).not.toContain('scale(1.95)');
    expect(scene).not.toContain('scale(1.55)');
    expect(scene).toContain('h * 0.3');
  });

  it('astronaut visitor wanders with gravity and exits the edge', () => {
    const scene = read('../components/CosmicScene.tsx');
    for (const part of [
      'AstronautCraft', 'data-astronaut="true"', '#d99a2b',
      'cosmic-tether-sway', 'cosmic-limb-sway',
      "astronaut ? 'astronaut' : 'station'",
      'cosmic-spacecraft-astronaut', 'cosmic-astronaut-summon',
    ]) expect(scene, part).toContain(part);
    const css = read('../styles.css');
    const wander = css.slice(css.indexOf('@keyframes cosmic-astronaut-wander'),
      css.indexOf('@keyframes cosmic-astronaut-wander') + 800);
    // Bobbing pull toward and away, slow tumble, full exit.
    expect(wander).toContain('translateY(42px)');
    expect(wander).toContain('translateY(-24px)');
    expect(wander).toContain('rotate(-9deg)');
    expect(wander).toContain('translateX(-116vw)');
    const summon = css.slice(css.indexOf('@keyframes cosmic-astronaut-summon'),
      css.indexOf('@keyframes cosmic-astronaut-summon') + 430);
    expect(summon).toContain('translateX(134vw)');
    expect(summon).not.toContain('opacity: 0');
    const app = read('../App.tsx');
    expect(app).toContain('Astronaut visitor called');
    expect(app).toContain('nextCraftKey % 2 === 1');
  });

  it('poster visitor is opaque and fully out at both frame edges', () => {
    const start = posterVisitorPose('cosmic', 0);
    const mid = posterVisitorPose('cosmic', 0.5);
    const end = posterVisitorPose('cosmic', 0.999);
    expect(start.x).toBeLessThan(-0.15);
    expect(end.x).toBeGreaterThan(1.15);
    expect(start.presence).toBe(1);
    expect(mid.presence).toBe(1);
    expect(end.presence).toBe(1);
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('Astronaut visitor in the saved loop');
    expect(poster).toContain('Math.abs(seed) % 2');
  });

  it('service worker is v111', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v112'");
  });
});
