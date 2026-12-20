import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STYLE_PARAMS, STYLE_RANGES, clampStyleParams,
  crayonSaturate, crayonWidth, sliderForStyle,
} from './styleModes';
import { QUALITY_PROFILES } from './quality';
import { decodeSessionDraft, decodeSharedState } from './urlState';
import {
  BACKGROUNDS, WORLD_PALETTES, backgroundForWorldSwitch,
  isPaletteForWorld, relativeLuminance, resolvePaletteForWorld,
} from '../themes/backgrounds';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function contrast(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('v91 crayon and pleasant palettes', () => {
  it('crayon default sits mid-slider and reads as wax at stage size', () => {
    expect(DEFAULT_STYLE_PARAMS.crw).toBeGreaterThan(STYLE_RANGES.crw.min);
    expect(DEFAULT_STYLE_PARAMS.crw).toBeLessThan(STYLE_RANGES.crw.max);
    const slider = sliderForStyle('crayon')!;
    expect(slider.min).toBe(STYLE_RANGES.crw.min);
    expect(slider.max).toBe(STYLE_RANGES.crw.max);
    // Screen-steady: local width grows as fit shrinks, so the
    // on-screen stroke is the same on phone and desktop.
    const desktop = crayonWidth(DEFAULT_STYLE_PARAMS.crw, 1);
    const phone = crayonWidth(DEFAULT_STYLE_PARAMS.crw, 0.35);
    expect(desktop).toBeGreaterThan(7);
    expect(phone * 0.35).toBeCloseTo(desktop, 5);
    expect(crayonWidth(STYLE_RANGES.crw.min, 1)).toBeGreaterThan(3.5);
    expect(crayonWidth(STYLE_RANGES.crw.max, 1))
      .toBeGreaterThan(desktop * 1.4);
    // Old links keep their intent: 0.018 light, 0.040 heavy.
    expect(clampStyleParams({ crw: 0.018 }).crw).toBe(0.018);
    expect(clampStyleParams({ crw: 0.04 }).crw).toBe(0.04);
  });

  it('crayon saturates colour and keeps grain on every tier', () => {
    const saturated = crayonSaturate('#8fdc9a');
    expect(saturated).not.toBe('#8fdc9a');
    expect(crayonSaturate('#ffffff')).toBe('#ffffff');
    expect(QUALITY_PROFILES.high.crayonWarp).toBe(true);
    expect(QUALITY_PROFILES.balanced.crayonWarp).toBe(true);
    expect(QUALITY_PROFILES.low.crayonWarp).toBe(false);
    for (const path of ['../components/BloomScene.tsx', '../components/CosmicScene.tsx']) {
      const scene = read(path);
      // Grain pattern erodes letters and elements even where
      // the displacement filter is off.
      expect(scene, path).toContain('crayon-grain');
      expect(scene, path).toContain('crayonSaturate');
      expect(scene, path).toContain('crayonWidth(params.crw, fitScale)');
    }
  });

  it('each world offers eight pleasant palettes, signature first', () => {
    expect(WORLD_PALETTES.bloom).toEqual([
      'rose-noir', 'paper', 'blush', 'butter', 'sage', 'moss', 'orchid', 'citrus',
    ]);
    expect(WORLD_PALETTES.cosmic).toEqual([
      'void-nebula', 'midnight', 'lagoon', 'plum', 'orchid', 'aurora', 'starlight', 'dawn',
    ]);
    const shared = WORLD_PALETTES.bloom
      .filter((id) => WORLD_PALETTES.cosmic.includes(id));
    expect(shared).toEqual(['orchid']);
    for (const world of ['bloom', 'cosmic'] as const) {
      for (const id of WORLD_PALETTES[world]) {
        const theme = BACKGROUNDS[id];
        expect(contrast(theme.text, theme.page), `${world} ${id}`)
          .toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.uiText, theme.page), `${world} ${id} ui`)
          .toBeGreaterThanOrEqual(4.5);
        // Dots show page, flower and vine colours.
        expect(theme.dotFlower).toBe(theme.flower);
        expect(theme.dotVine).toBe(theme.leaf);
      }
    }
    expect(isPaletteForWorld('tomato' as never, 'bloom')).toBe(false);
  });

  it('world switch keeps only shared explicit palettes', () => {
    expect(backgroundForWorldSwitch('orchid', 'cosmic', true)).toBe('orchid');
    expect(backgroundForWorldSwitch('orchid', 'bloom', true)).toBe('orchid');
    expect(backgroundForWorldSwitch('paper', 'cosmic', true)).toBe('void-nebula');
    expect(backgroundForWorldSwitch('lagoon', 'bloom', true)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('sage', 'bloom', true)).toBe('sage');
    expect(backgroundForWorldSwitch('dawn', 'cosmic', true)).toBe('dawn');
  });

  it('retired and other-world palette links land nearest, with words kept', () => {
    const tomato = decodeSharedState('?t=hello+world&seed=42&p=tomato');
    expect(tomato.background).toBe('blush');
    expect(tomato.paletteMigrated).toBe(true);
    expect(tomato.text).toBe('hello world');
    expect(tomato.seed).toBe(42);
    expect(decodeSharedState('?t=hi&w=cosmic&p=mono').background)
      .toBe('void-nebula');
    expect(decodeSharedState('?t=hi&p=midnight').background).toBe('rose-noir');
    expect(decodeSharedState('?t=hi&w=cosmic&p=paper').background).toBe('dawn');
    expect(decodeSharedState('?t=hi&p=sage').paletteMigrated).toBeUndefined();
    expect(decodeSharedState('?t=hi&w=cosmic&p=lagoon').background).toBe('lagoon');
    expect(resolvePaletteForWorld('toString', 'bloom')).toBeNull();
    const draft = decodeSessionDraft('?t=hello&w=cosmic&p=tomato&seed=7');
    expect(draft?.background).toBe('dawn');
    expect(draft?.text).toBe('hello');
    const app = read('../App.tsx');
    expect(app).toContain('That palette retired. Your words opened in');
    expect(app).toContain('WORLD_PALETTES[state.world]');
    expect(read('../components/Poster.tsx')).toContain('WORLD_PALETTES[world]');
  });

  it('bumps the service worker cache to v91', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v107'");
  });
});
