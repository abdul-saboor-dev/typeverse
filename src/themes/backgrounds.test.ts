import { describe, expect, it } from 'vitest';
import {
  BACKGROUNDS,
  BACKGROUND_ORDER,
  isLightColour,
  relativeLuminance,
  themedGarden,
  themedHearth,
  themedSky,
} from './backgrounds';

function contrast(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('palette contrast', () => {
  it('classifies Tomato as a light page for black type', () => {
    expect(isLightColour(BACKGROUNDS.tomato.page)).toBe(true);
    expect(contrast(BACKGROUNDS.tomato.text, BACKGROUNDS.tomato.page))
      .toBeGreaterThan(4.5);
  });

  it('keeps type readable on every palette, flat and themed', () => {
    for (const id of BACKGROUND_ORDER) {
      const theme = BACKGROUNDS[id];
      expect(contrast(theme.text, theme.page), `${id} flat`)
        .toBeGreaterThan(4.5);
      // Themed deep is the darkest backdrop the type sits on.
      expect(contrast(theme.text, themedGarden(theme).deep), `${id} garden`)
        .toBeGreaterThan(3.5);
      expect(contrast(theme.text, themedSky(theme).deep), `${id} sky`)
        .toBeGreaterThan(3.5);
      expect(contrast(theme.text, themedHearth(theme).deep), `${id} hearth`)
        .toBeGreaterThan(3.5);
    }
  });
});
