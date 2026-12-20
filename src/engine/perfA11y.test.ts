import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { QUALITY_PROFILES, initialQualityTier } from './quality';
import { typeFit } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../App.tsx');
const styles = read('../styles.css');
const worker = read('../../public/sw.js');
const index = read('../../index.html');

describe('performance and accessibility v62', () => {
  it('caps high quality painting at 60fps instead of display rate', () => {
    expect(QUALITY_PROFILES.high.frameIntervalMs).toBe(16);
    expect(initialQualityTier({ slowConnection: true })).toBe('balanced');
  });

  it('quantises condense so resize does not regenerate per frame', () => {
    for (const width of [900, 1000, 1100, 1234, 1500]) {
      const fit = typeFit('ABDUL SABOOR GROWS', 2400, width, 800);
      expect(Math.round(fit.condense * 100) / 100).toBeCloseTo(fit.condense, 10);
    }
  });

  it('precaches built assets for a first-visit offline reopen', () => {
    expect(worker).toContain("const CACHE = 'typeverse-v123'");
    expect(worker).toContain('precacheBuildAssets');
    expect(worker).toContain('response.ok');
    // Previous cache kept for open tabs after a deploy.
    expect(worker).toContain('version - 1');
  });

  it('pauses stage work behind Export and Help', () => {
    expect(app).toContain('documentPaused || exportOpen || helpOpen');
    expect(app).toContain("mode !== 'type' || exportOpen || helpOpen) return;");
  });

  it('keeps Poster controls readable on light palettes', () => {
    const panel = styles.slice(styles.indexOf('.poster-panel {'));
    expect(panel.slice(0, 500)).toContain('--ui-text: #f2f2f2');
    expect(styles).not.toContain('.export-error { color: #ffd7d7');
  });

  it('keyboard journey: Alt by code, slider keys, prune shortcut', () => {
    expect(app).toContain('altShortcutKey(event.key, event.code)');
    expect(app).toContain("'PageUp', 'PageDown', 'Enter'");
    expect(app).toContain('focusStage(false, true)');
    expect(app).toContain('pruneOneStem');
    expect(app).toContain('Prune one Bloom stem');
    expect(app).toContain("active.matches(':focus-visible')");
  });

  it('first paint is palette colour only, no boot text', () => {
    expect(index).not.toContain('boot-fallback');
    expect(index).toContain("style.textContent = 'body{background:' + bg + '}'");
  });
});
