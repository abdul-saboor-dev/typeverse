import { describe, expect, it } from 'vitest';
import {
  BACKGROUNDS,
  BACKGROUND_ORDER,
  isLightColour,
  relativeLuminance,
  themedGarden,
  themedSky,
} from './backgrounds';

function contrast(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('palette contrast', () => {
  it('classifies Dawn and Sage as light pages for dark type', () => {
    for (const id of ['dawn', 'sage'] as const) {
      expect(isLightColour(BACKGROUNDS[id].page)).toBe(true);
      expect(contrast(BACKGROUNDS[id].text, BACKGROUNDS[id].page))
        .toBeGreaterThan(4.5);
    }
  });

  it('keeps type readable on every palette, flat and themed', () => {
    for (const id of BACKGROUND_ORDER) {
      const theme = BACKGROUNDS[id];
      expect(contrast(theme.text, theme.page), `${id} flat`)
        .toBeGreaterThan(4.5);
      // Every themed gradient stop the chrome and type sit on
      // clears AA for small text on light palettes too.
      const garden = themedGarden(theme);
      const sky = themedSky(theme);
      for (const [name, stop] of [
        ['garden deep', garden.deep], ['garden horizon', garden.horizon],
        ['sky deep', sky.deep], ['sky horizon', sky.horizon],
      ] as const) {
        expect(contrast(theme.text, stop), `${id} ${name}`)
          .toBeGreaterThan(4.5);
      }
    }
  });
});
