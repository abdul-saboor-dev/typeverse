import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  QUALITY_PROFILES, frameStats, initialQualityTier, stillPngScale,
  qualityDowngradeDecision, qualityUpgradeDecision, type QualityTier,
} from './quality';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../styles.css');
const v118 = css.slice(css.indexOf('v118 Android boss'));
const app = read('../App.tsx');

describe('v118 android and low end', () => {
  it('low end signals start low, recovery never beats the ceiling', () => {
    expect(initialQualityTier({
      coarsePointer: true, deviceMemory: 3, hardwareConcurrency: 8,
    })).toBe('low');
    expect(QUALITY_PROFILES.low.maxGhosts).toBe(2);
    expect(QUALITY_PROFILES.low.canvasDprCap).toBe(1.25);
    expect(QUALITY_PROFILES.low.filters).toBe(false);
    expect(QUALITY_PROFILES.low.prefetch).toBe(false);
    expect(stillPngScale(800, 800, QUALITY_PROFILES.low)).toBe(1.25);
  });

  it('fps harness: downgrade fast, upgrade only on a headroom streak', () => {
    const good = Array(60).fill(16.7);
    const bad = Array(60).fill(60);
    expect(frameStats(good).fps).toBeGreaterThan(59);
    expect(frameStats(bad).p75Ms).toBe(60);
    expect(qualityDowngradeDecision('high', bad, 0).tier).toBe('low');
    let state: { tier: QualityTier; goodWindows: number } = { tier: 'low', goodWindows: 0 };
    for (let i = 0; i < 3; i += 1) {
      state = qualityUpgradeDecision(state.tier, 'high', good, state.goodWindows);
      expect(state.tier).toBe('low');
    }
    state = qualityUpgradeDecision(state.tier, 'high', good, state.goodWindows);
    expect(state.tier).toBe('balanced');
    // A mediocre window resets the streak; ceiling holds.
    expect(qualityUpgradeDecision('balanced', 'balanced', good, 3))
      .toEqual({ tier: 'balanced', goodWindows: 0 });
    expect(qualityUpgradeDecision('balanced', 'high', Array(60).fill(30), 3))
      .toEqual({ tier: 'balanced', goodWindows: 0 });
  });

  it('android chrome: 44px coarse targets, keyboard yields, sheets', () => {
    expect(v118).toContain('@media (pointer: coarse)');
    expect(v118).toContain('min-height: 44px');
    expect(v118).toContain('.app[data-keyboard-open="true"] .project-credit { display: none; }');
    expect(v118).toContain('overflow-x: clip');
    expect(v118).toContain('overscroll-behavior: contain');
    expect(v118).toContain('env(safe-area-inset-left)');
    expect(v118).toContain('@media (min-width: 400px) and (max-width: 760px)');
    expect(css.indexOf('v118 Android boss'))
      .toBeGreaterThan(css.indexOf('v117 palette icons'));
  });

  it('install prompt lives in More, ghosts clean up when hidden', () => {
    expect(app).toContain('beforeinstallprompt');
    expect(app).toContain('Install app');
    expect(app).toContain('qualityRef.current.maxGhosts - 1');
    expect(app).toContain('setGhosts([])');
    const manifest = JSON.parse(read('../../public/manifest.webmanifest'));
    expect(manifest.display).toBe('standalone');
    expect(manifest.launch_handler.client_mode).toBe('focus-existing');
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v122'");
  });
});
