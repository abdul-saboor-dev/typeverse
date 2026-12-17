import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { X_HEIGHT } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v70 more', () => {
  it('keeps Ember smoke at glyph edges and coals small', () => {
    const scene = generateEmberScene('ember garden', 7);
    for (const letter of scene.letters) {
      const shelf = (letter.anchor.y - letter.smokeNode.y) / X_HEIGHT;
      expect(shelf >= 0.36 && shelf <= 1.06).toBe(true);
      expect(Math.abs(letter.smokeNode.x - letter.anchor.x)).toBeGreaterThan(letter.width * 0.28);
    }
    for (const wisp of scene.wisps.filter((form) => form.kind === 'coal')) {
      // Full-size since v75: shrunk coals vanished under type.
      expect(wisp.size).toBeLessThan(X_HEIGHT * 0.9);
    }
    const source = read('../components/EmberScene.tsx');
    expect(source).not.toContain('ribbon.echoPath');
    expect(source).toContain('paint.lightStage ? 0.2 : 0.34');
  });

  it('caps Cosmic bodies clear of the type', () => {
    const scene = generateCosmicScene('cosmic orbit', 7);
    for (const system of scene.systems) {
      expect(system.radius).toBeLessThan(X_HEIGHT * 0.56);
      expect(system.ringScale).toBeLessThanOrEqual(2.0);
    }
  });

  it('shows a dim caret for trailing space and open keyboard', () => {
    const app = read('../App.tsx');
    expect(app).toContain("state.text.endsWith(' ') || viewport.keyboardOpen");
    expect(app).toContain('showCaret={showStageCaret}');
  });

  it('flushes Poster slider before every export and tiers zip memory', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster.match(/await flushPendingStyle\(\)/g)).toHaveLength(3);
    expect(poster).toContain("deviceQuality.tier === 'low' ? 48_000_000");
    expect(poster).toContain('Video recording is not supported in this browser');
    expect(poster).toContain('The saved loop still moves');
  });

  it('keeps share focusable and cancels drags for pinch', () => {
    const app = read('../App.tsx');
    expect(app).not.toContain('disabled={shareBusy}');
    expect(app).toContain('A second finger means pinch');
    const css = read('../styles.css');
    expect(css).toContain('-webkit-touch-callout: none');
    expect(css).not.toContain('font-size: 0.55rem');
    expect(css).toContain('0% { opacity: 1; transform: translateY(6px)');
  });

  it('serves the offline shell without hanging on a flaky network', () => {
    const worker = read('../../public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v89'");
    expect(worker).toContain('setTimeout(() => resolve(null), 2800)');
    expect(worker).not.toContain('cache.addAll(CORE)');
  });
});
