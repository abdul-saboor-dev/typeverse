import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hintForStyle, sliderForStyle } from './styleModes';
import { hintForWorldStyle, shortHintForWorld } from './world';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v109 layout, no tap effect, neutral slider', () => {
  it('tap has no artwork effect in either world', () => {
    const all = [
      read('../App.tsx'), read('../components/BloomScene.tsx'),
      read('../components/CosmicScene.tsx'), read('../styles.css'),
      read('./clickMotion.ts'), read('./authoredMotion.ts'),
    ].join('\n');
    for (const gone of [
      'tap-ripple', 'TapRipple', 'handleStageTap', 'addTapRipple',
      'data-tap-ripple', 'bloom-plant-lean', 'cosmic-planet-lean',
      'nearestBloomTap', 'nearestCosmicTap', 'visitorSummonReady',
      'tapBloom', 'tapRipple',
    ]) {
      expect(all, gone).not.toContain(gone);
    }
    const app = read('../App.tsx');
    // Tap only focuses typing; visitor button and Alt+V stay.
    expect(app).toContain('A tap only focuses the hidden input');
    expect(app).toContain('Call butterfly visitor');
    expect(app).toContain('Call spaceship or astronaut visitor');
    expect(app).toContain('aria-keyshortcuts="Alt+V"');
    // Drags remain drags.
    expect(app).toContain('pruneAt');
    expect(app).not.toContain('gravityWell'); // v110 grab removed
  });

  it('no explicit crayon in chrome, Poster, help or dock', () => {
    for (const source of [read('../App.tsx'), read('../components/Poster.tsx')]) {
      expect(source).not.toContain('Crayon');
      expect(source).not.toContain('style-indicator');
      expect(source).not.toContain('STYLE_LABELS');
    }
    expect(sliderForStyle('crayon')).toMatchObject({
      label: 'Weight', ariaLabel: 'Texture weight',
    });
    expect(read('../App.tsx')).toContain('Your words kept their look');
    expect(read('../../index.html').toLowerCase()).not.toContain('crayon');
    expect(read('../../README.md').toLowerCase()).not.toContain('crayon');
    for (const hint of [
      hintForStyle('crayon'), hintForWorldStyle('bloom', 'crayon'),
      hintForWorldStyle('cosmic', 'crayon'),
      shortHintForWorld('bloom', true), shortHintForWorld('cosmic', true),
    ]) {
      expect(hint).not.toContain('tap a rose');
      expect(hint).not.toContain('tap a planet');
    }
  });

  it('slider lives in the unified dock with 44px rows', () => {
    const app = read('../App.tsx');
    const dock = app.indexOf('chrome-bottom-right dock');
    const slider = app.indexOf('dock-slider-row');
    expect(dock).toBeGreaterThan(-1);
    expect(slider).toBeGreaterThan(dock);
    expect(app).not.toContain('className="style-row"');
    expect(app).not.toContain('className="slider-row"');
    const css = read('../styles.css');
    expect(css).toContain('v109 layout: one aligned chrome system');
    expect(css).toContain('.dock .style-slider input[type="range"]');
    expect(css).toContain('grid-template-areas:\n      "mode export"\n      "palette palette"');
    expect(css).toContain('[data-keyboard-open="true"] .dock-slider-row');
    expect(css).toContain('@media (max-width: 380px)');
    expect(css).toContain('@media (orientation: landscape) and (max-height: 500px)');
    expect(css).not.toContain('style-indicator');
  });

  it('service worker is v109', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v125'");
  });
});
