import {
  BASE_FONT_SIZE,
  characterWidthFactor,
  GLYPH_X_HEIGHT,
  TEXT_CONDENSE,
  type GlyphWidths,
} from './scene';
import { graphemeUnits } from './textUnits';
import {
  TYPEFACES, typefaceAdvanceFactor,
  type TypefaceId,
} from './typefaces';

/** The default display serif stack. Playfair Display is a
 * Didone chosen for its high-contrast hairlines; fallbacks
 * keep the same character. Other typefaces carry their own
 * stacks in typefaces.ts. */
export const FONT_STACK = TYPEFACES.playfair.stack;

export interface GlyphMetrics {
  widths: GlyphWidths;
  /** Measured x-height in local units at the rendered size. */
  xHeight: number;
}

let context: CanvasRenderingContext2D | null | undefined;
const widthCache = new Map<string, number>();
const xHeightCache = new Map<TypefaceId, number>();
/** Faces whose real files have loaded. Canvas measurement
 * before that reads whatever fallback the system substitutes,
 * whose advances misalign plants from letters. Until a face
 * arrives, its extracted advance table holds proportions. */
const readyFaces = new Set<TypefaceId>();

export function setTypefaceReady(id: TypefaceId, ready: boolean): void {
  if (ready === readyFaces.has(id)) return;
  if (ready) readyFaces.add(id);
  else readyFaces.delete(id);
  // Fallback measurements must not survive the real face
  // arriving, whoever flips the flag.
  clearGlyphCache();
}

export function setPlayfairReady(ready: boolean): void {
  setTypefaceReady('playfair', ready);
}

function measureContext(id: TypefaceId): CanvasRenderingContext2D | null {
  if (context === undefined) {
    try {
      context = document.createElement('canvas').getContext('2d');
    } catch {
      context = null;
    }
  }
  if (context) {
    const face = TYPEFACES[id];
    context.font = `${face.weight} ${BASE_FONT_SIZE * face.scale}px ${face.stack}`;
  }
  return context;
}

/** Forget measurements taken before a display font finished
 * loading, so anchors move onto the real glyph edges. */
export function clearGlyphCache(): void {
  widthCache.clear();
  xHeightCache.clear();
  context = undefined;
}

/**
 * Real glyph advances from the loaded typeface, plus the
 * measured x-height for the fit cap. This is what keeps
 * plant anchors on glyph edges and short words at the
 * reference size whichever face renders. Falls back to the
 * face's extracted advance table when canvas is unavailable
 * or the face has not loaded yet. Append-stable: a width
 * depends only on the character and the typeface.
 */
export function measureGlyphs(
  text: string,
  typeface: TypefaceId = 'playfair',
): GlyphMetrics {
  const face = TYPEFACES[typeface];
  const ctx = readyFaces.has(typeface) ? measureContext(typeface) : null;
  const widths: Record<string, number> = {};
  for (const char of new Set(graphemeUnits(text))) {
    const key = `${typeface}\0${char}`;
    let width = widthCache.get(key);
    if (width === undefined) {
      if (ctx) {
        const advance = ctx.measureText(char).width;
        width = char === ' '
          ? 0.21 * BASE_FONT_SIZE * face.scale
          : advance * TEXT_CONDENSE;
      } else if (char === ' ') {
        width = 0.21 * BASE_FONT_SIZE * face.scale;
      } else {
        const factor = typefaceAdvanceFactor(typeface, char)
          ?? characterWidthFactor(char);
        width = factor * BASE_FONT_SIZE * face.scale;
      }
      widthCache.set(key, width);
    }
    widths[char] = width;
  }
  let xHeight = xHeightCache.get(typeface);
  if (xHeight === undefined) {
    const ascent = ctx?.measureText('x').actualBoundingBoxAscent;
    // Floor at the design x-height for the face's optical
    // scale: a fallback measuring smaller must never inflate
    // the fit scale past the cap.
    xHeight = Math.max(
      ascent && ascent > 0 ? ascent : 0,
      GLYPH_X_HEIGHT * face.scale * 0.82,
    );
    xHeightCache.set(typeface, xHeight);
  }
  return { widths, xHeight };
}
