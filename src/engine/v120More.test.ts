import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene, straightSpanPath } from './cosmic';
import { windSway, WIND_PERIOD_SECONDS } from './scene';
import { preloaderFrame, INTRO_TIMING } from './preloader';
import {
  BACKGROUNDS, WORLD_PALETTES, artworkSeparation, relativeLuminance,
  themedGarden, themedSky,
} from '../themes/backgrounds';

const ratio = (a: string, b: string) => {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v120 autonomous best pass', () => {
  it('dead constellation and spark code is gone', () => {
    const scene = generateCosmicScene('bloom garden', 7);
    expect('links' in scene).toBe(false);
    expect(scene.systems.every((system) => !('sparks' in system))).toBe(true);
    const cosmic = read('./cosmic.ts');
    expect(cosmic).not.toContain('ConstellationLink');
    expect(cosmic).not.toContain('generateLink');
    expect(straightSpanPath([{ x: 0, y: 0 }, { x: 3, y: 4 }])).toBe('M 0.0 0.0 L 3.0 4.0');
    expect(read('../App.tsx')).not.toContain('constellation-');
  });

  it('wind wave keeps one shared period so neighbours never drift apart', () => {
    expect(WIND_PERIOD_SECONDS).toBe(3.6);
    // Same phase relationship one full period later, any letter.
    for (const index of [0, 3, 9]) {
      const a = windSway(index, 1.2, 2.5);
      const b = windSway(index, 1.2, 2.5 + WIND_PERIOD_SECONDS);
      expect(Math.abs(a.deg - b.deg)).toBeLessThan(0.45); // gust envelope aside
    }
    const bloom = read('../components/BloomScene.tsx');
    expect(bloom).toContain('animationDuration: `${3.6 * 100 / rs.controls.sway}s`');
    expect(bloom).not.toContain('plant.swayDuration - 3.8');
  });

  it('astronaut ambient epoch survives summons and effect restarts', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('astronautEpochRef');
    expect(cosmic).toContain('astronautEpochRef.current += performance.now() - pausedAt');
  });

  it('Cosmic Enter collapses through the ghost layer, no instant vanish', () => {
    const app = read('../App.tsx');
    expect(app).toContain('addCosmicGhost(cosmicScene, cosmicGrowthIds(cosmicScene), fit)');
  });

  it('prune samples under chrome or dock never snip', () => {
    const app = read('../App.tsx');
    expect(app).toContain('document.elementFromPoint(clientX, clientY)');
    expect(app).toContain("over?.closest('.chrome-top, .dock, .more-menu, .hint-full, .hint-compact')");
  });

  it('undo, redo and Poster history keep the pending Weight value', () => {
    const app = read('../App.tsx');
    const uses = app.match(/currentSnapshot\(\)/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(4);
    expect(app).toContain('setFuture((current) => [...current.slice(-49), currentSnapshot()])');
    expect(app).toContain('setHistory((current) => [...current.slice(-49), currentSnapshot()])');
  });

  it('canonical follows the slug route for sitemap pages', () => {
    const app = read('../App.tsx');
    expect(app).toContain('link[rel="canonical"]');
    expect(app).toContain('meta[property="og:url"]');
    const sitemap = read('../../public/sitemap.xml');
    expect(sitemap).toContain('https://typeverse-hazel.vercel.app/cosmic');
  });

  it('chrome pops once at the full word and never flickers through backspace', () => {
    // Frame logic: hidden while typing, visible from hold onward,
    // monotonic, never toggling back off during backspacing.
    let seenVisible = false;
    let transitions = 0;
    for (let t = 0; t <= 4200; t += 20) {
      const frame = preloaderFrame(t, INTRO_TIMING);
      if (frame.chromeVisible && !seenVisible) { seenVisible = true; transitions += 1; }
      if (seenVisible) expect(frame.chromeVisible).toBe(true);
      if (frame.phase === 'typing') expect(frame.chromeVisible).toBe(false);
      if (frame.phase === 'hold') expect(frame.letters).toBe(9);
    }
    expect(transitions).toBe(1);
    // App latch: interval and cancel route through popChromeOnce,
    // never raw setChromePop(true) re-adding the animation class.
    const app = read('../App.tsx');
    expect(app).toContain('chromePoppedRef');
    expect(app).toContain('if (chromePoppedRef.current) return;');
    expect(app).not.toContain('setChromePop(true);\n        if');
    expect(app.match(/popChromeOnce\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(app).not.toMatch(/frame\.chromeVisible\) setChromePop/);
    expect(app).not.toMatch(/current\.chromeVisible\) setChromePop/);
    // Pop is opacity/translate only, no scale layout shift.
    const css = read('../styles.css');
    const pop = css.slice(css.indexOf('@keyframes chrome-pop'), css.indexOf('@keyframes chrome-pop') + 220);
    expect(pop).not.toContain('scale(');
  });

  it('artwork rim separates from every themed background, type stays AA', () => {
    for (const world of ['bloom', 'cosmic'] as const) {
      for (const id of WORLD_PALETTES[world]) {
        const theme = BACKGROUNDS[id];
        const sep = artworkSeparation(theme);
        expect(ratio(sep.rim, theme.page)).toBeGreaterThanOrEqual(2.4);
        const stops = world === 'bloom'
          ? [themedGarden(theme).deep, themedGarden(theme).horizon, themedGarden(theme).canopy]
          : [themedSky(theme).deep, themedSky(theme).horizon];
        for (const stop of stops) {
          expect(ratio(theme.text, stop)).toBeGreaterThanOrEqual(3);
        }
        expect(sep.shadowOpacity).toBeGreaterThan(0.3);
      }
    }
    const bloom = read('../components/BloomScene.tsx');
    expect(bloom).toContain('data-artwork-shadow');
    expect(bloom).toContain('stroke={rs.rim}');
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('data-planet-edge');
    expect(cosmic).toContain('paint.lightStage ? 0.48 : 0.74');
  });

  it('gap moon breathes, reduced motion stills it, service worker is v120', () => {
    const css = read('../styles.css');
    expect(css).toContain('.cosmic-gap-moon');
    expect(css).toContain('@keyframes cosmic-gap-moon');
    expect(read('../../public/sw.js')).toContain('typeverse-v125');
  });
});
