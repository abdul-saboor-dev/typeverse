import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLOOM_MOTION, COSMIC_MOTION } from './authoredMotion';
import { exportDuration, exportMotionLabel } from './exportPanel';
import { POSTER_PRESETS } from './poster';
import { decodeSharedState, encodeSharedState } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('Tune removed, authored motion kept', () => {
  it('has no Tune panel, presets, sliders or Alt+T in the app', () => {
    const app = read('../App.tsx');
    const poster = read('../components/Poster.tsx');
    const readme = read('../../README.md');
    for (const source of [app, poster, readme]) {
      expect(source).not.toContain('ThemePanel');
      expect(source).not.toContain('themeControls');
      expect(source).not.toContain('Alt+T');
      expect(source).not.toContain('Still garden');
      expect(source).not.toContain('Playful garden');
      expect(source).not.toContain('Eventful system');
      expect(source).not.toContain('Growth speed');
      expect(source).not.toContain('Orbit speed');
    }
    expect(app).not.toContain('> tune');
    expect(app).toContain('Call butterfly visitor');
    expect(app).toContain('Call comet visitor');
    expect(app).toContain('aria-keyshortcuts="Alt+V"');
    expect(poster).toContain('Call butterfly visitor');
    expect(poster).toContain('Call comet visitor');
  });

  it('keeps authored animation pace as internal constants', () => {
    expect(BLOOM_MOTION).toMatchObject({
      growthSpeed: 100, bloomPop: 100, sway: 100, butterflyFlight: 100,
      shed: 50, ambient: 50, tapBloom: 100, visitorCall: 100,
    });
    expect(Object.values(COSMIC_MOTION).every((value) => value === 100)).toBe(true);
  });

  it('restores authored Poster durations with honest labels', () => {
    expect(POSTER_PRESETS.map((preset) => preset.durationSeconds))
      .toEqual([3, 6, 5, 4, 6, 6, 7]);
    expect(POSTER_PRESETS.map((preset) => preset.label)).toEqual([
      'Breathe', 'Open and settle', 'Reveal', 'Gust', 'Reach',
      'Drift and fade', 'Visitor sway',
    ]);
    const descriptions = POSTER_PRESETS.map((preset) => preset.description).join(' ');
    expect(descriptions).toContain('Whole artwork');
    expect(descriptions).toContain('Visitor in preview');
    expect(descriptions).toContain('saved loop');
  });

  it('restores authored Export durations with honest labels', () => {
    const twelve = 'abcdefghijkl';
    expect(exportDuration('sway', twelve)).toBeCloseTo(3.4, 5);
    expect(exportDuration('grow', twelve)).toBeCloseTo(6, 5);
    expect(exportDuration('typed', twelve)).toBeCloseTo(5.5, 5);
    expect(exportMotionLabel('grow', 'bloom')).toBe('Open and settle');
    expect(exportMotionLabel('typed', 'cosmic')).toBe('Reveal');
  });

  it('strips legacy motion parameters from rewritten links', () => {
    const base = 'https://example.test/typeverse/?bmo=145-150&cmo=200&bc=1&cc=2&t=bloom';
    const shared = encodeSharedState({
      text: 'bloom', seed: 7, background: 'rose-noir',
      backgroundMode: 'themed', prunedIds: [], world: 'bloom',
    }, base);
    const params = new URL(shared).searchParams;
    for (const key of ['bmo', 'cmo', 'bc', 'cc']) expect(params.has(key)).toBe(false);
    const decoded = decodeSharedState('?t=bloom&bmo=145&cmo=200&bc=1&cc=2');
    expect(decoded).not.toHaveProperty('themeControls');
    expect(decoded.text).toBe('bloom');
  });

  it('labels the Poster PNG as the settled still', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('Settled PNG');
    expect(poster).toContain('PNG saves the settled artwork, with no motion');
    expect(poster).toContain('Whole artwork drifts and swells gently');
  });
});
