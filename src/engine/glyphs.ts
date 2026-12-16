import {
  BASE_FONT_SIZE,
  characterWidthFactor,
  GLYPH_X_HEIGHT,
  TEXT_CONDENSE,
  type GlyphWidths,
} from './scene';
import { graphemeUnits } from './textUnits';

/** The display serif stack. Playfair Display is a Didone chosen for
 * its high-contrast hairlines; fallbacks keep the same character. */
export const FONT_STACK = "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif";

export interface GlyphMetrics {
  widths: GlyphWidths;
  /** Measured x-height in local units at BASE_FONT_SIZE. */
  xHeight: number;
}

let context: CanvasRenderingContext2D | null | undefined;
const widthCache = new Map<string, number>();
let cachedXHeight: number | null = null;
/** True only once the Playfair Display face itself has loaded.
 * Canvas measurement before that reads whatever fallback serif the
 * system substitutes, whose wider advances and smaller x-height
 * inflate the fit scale and oversize the whole garden. Until the
 * face arrives, the Playfair advance table and design x-height
 * hold the reference proportions. */
let playfairReady = false;

export function setPlayfairReady(ready: boolean): void {
  if (ready === playfairReady) return;
  playfairReady = ready;
  // Fallback-serif measurements must not survive the real face
  // arriving, whoever flips the flag.
  clearGlyphCache();
}

function measureContext(): CanvasRenderingContext2D | null {
  if (context !== undefined) return context;
  try {
    context = document.createElement('canvas').getContext('2d');
    if (context) context.font = `500 ${BASE_FONT_SIZE}px ${FONT_STACK}`;
  } catch {
    context = null;
  }
  return context;
}

/** Forget measurements taken before the display font finished
 * loading, so anchors move onto the real glyph edges. */
export function clearGlyphCache(): void {
  widthCache.clear();
  cachedXHeight = null;
  context = undefined;
}

/**
 * Real glyph advances from the loaded font, condensed to match the
 * rendered type, plus the measured x-height for the fit cap. This
 * is what keeps plant anchors on glyph edges and short words at
 * the reference size whichever serif actually renders. Falls back
 * to the Playfair advance table when canvas is unavailable.
 */
export function measureGlyphs(text: string): GlyphMetrics {
  const ctx = playfairReady ? measureContext() : null;
  const widths: Record<string, number> = {};
  for (const char of new Set(graphemeUnits(text))) {
    let width = widthCache.get(char);
    if (width === undefined) {
      if (ctx) {
        const advance = ctx.measureText(char).width;
        width = char === ' '
          ? 0.21 * BASE_FONT_SIZE
          : advance * TEXT_CONDENSE;
      } else {
        width = characterWidthFactor(char) * BASE_FONT_SIZE;
      }
      widthCache.set(char, width);
    }
    widths[char] = width;
  }
  if (cachedXHeight === null) {
    const ascent = ctx?.measureText('x').actualBoundingBoxAscent;
    // Floor at the design x-height: a fallback serif measuring
    // smaller must never inflate the fit scale past the cap.
    cachedXHeight = Math.max(ascent && ascent > 0 ? ascent : 0, GLYPH_X_HEIGHT);
  }
  return { widths, xHeight: cachedXHeight };
}
