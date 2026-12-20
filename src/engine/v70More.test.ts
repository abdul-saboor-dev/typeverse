import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { X_HEIGHT } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v70 more', () => {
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
    expect(css).toContain('.stage[data-world="cosmic"] { cursor: grab; }');
  });

  it('serves the offline shell without hanging on a flaky network', () => {
    const worker = read('../../public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v105'");
    expect(worker).toContain('setTimeout(() => resolve(null), 2800)');
    expect(worker).not.toContain('cache.addAll(CORE)');
  });
});
