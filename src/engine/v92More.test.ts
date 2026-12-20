import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { measureGlyphs } from './glyphs';
import {
  TYPEFACE_ORDER, TYPEFACES, resolveTypefaceId,
  typefaceAdvanceFactor,
} from './typefaces';
import {
  decodeSessionDraft, decodeSharedState, encodeSessionDraft,
  encodeSharedState,
} from './urlState';
import { layoutText } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v92 typefaces', () => {
  it('keeps curated faces per world, Playfair Bloom default', () => {
    expect(TYPEFACE_ORDER).toEqual([
      'playfair', 'fraunces', 'cormorant', 'marcellus', 'outfit',
      'italiana', 'raleway', 'jost',
    ]);
    for (const id of TYPEFACE_ORDER) {
      expect(TYPEFACES[id].latinFile).toMatch(/^\/fonts\/.+\.woff2$/);
      expect(TYPEFACES[id].extFile).toMatch(/^\/fonts\/.+-ext\.woff2$/);
      expect(TYPEFACES[id].scale).toBeGreaterThanOrEqual(1);
    }
    expect(resolveTypefaceId(null)).toBe('playfair');
    expect(resolveTypefaceId('bogus')).toBe('playfair');
    expect(resolveTypefaceId('fraunces')).toBe('fraunces');
  });

  it('real advances per face, append-stable anchors', () => {
    // Extracted from the font files, not Playfair copies.
    expect(typefaceAdvanceFactor('fraunces', 'm')).toBeCloseTo(0.949);
    expect(typefaceAdvanceFactor('cormorant', 'm')).toBeCloseTo(0.768);
    expect(typefaceAdvanceFactor('marcellus', 'M')).toBeCloseTo(1.018);
    expect(typefaceAdvanceFactor('outfit', 'i')).toBeCloseTo(0.234);
    for (const id of TYPEFACE_ORDER) {
      const short = measureGlyphs('bloom', id);
      const longer = measureGlyphs('blooming', id);
      for (const char of 'bloom') {
        expect(longer.widths[char], `${id} ${char}`).toBe(short.widths[char]);
      }
      const anchors = layoutText('bloom', short.widths);
      expect(anchors).toHaveLength(5);
      expect(anchors[4].x).toBeGreaterThan(anchors[0].x);
    }
    // Cormorant renders larger to hold optical size.
    expect(measureGlyphs('m', 'cormorant').widths.m)
      .toBeGreaterThan(0.768 * 220);
  });

  it('share links carry a typeface slug only for non-default faces', () => {
    const fraunces = encodeSharedState(
      { text: 'bloom', background: 'rose-noir', seed: 7, typeface: 'fraunces' },
      'https://example.test/typeverse/',
    );
    expect(new URL(fraunces).pathname).toBe('/bloom/rose-noir/fraunces');
    expect(new URL(fraunces).searchParams.has('f')).toBe(false);
    expect(decodeSharedState(fraunces).typeface).toBe('fraunces');
    const plain = encodeSharedState(
      { text: 'bloom', background: 'rose-noir', seed: 7, typeface: 'playfair' },
      'https://example.test/typeverse/?f=outfit',
    );
    expect(new URL(plain).searchParams.has('f')).toBe(false);
    expect(decodeSharedState('?t=bloom').typeface).toBeUndefined();
    expect(decodeSharedState('?t=bloom&f=bogus').typeface).toBe('playfair');
    const draft = encodeSessionDraft({
      text: 'cosmic', background: 'void-nebula', seed: 3,
      world: 'cosmic', typeface: 'outfit',
    });
    expect(decodeSessionDraft(draft)?.typeface).toBe('outfit');
  });

  it('bar sits above the palette dock, lazy faces, export embeds face', () => {
    const app = read('../App.tsx');
    expect(app.indexOf('className="typeface-bar"'))
      .toBeLessThan(app.indexOf('className="background-controls"'));
    expect(app).toContain('registerTypeface(id)');
    expect(app).toContain("display: 'swap'");
    expect(app).toContain('typeface restored');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('poster-typeface-bar');
    expect(poster).toContain('loadFontEmbedCss(text, signal, typeface)');
    expect(read('../components/ExportPanel.tsx'))
      .toContain('loadFontEmbedCss(text, signal, typeface)');
    const css = read('../styles.css');
    expect(css).toContain('.typeface-bar');
    expect(css).toContain('.app[data-keyboard-open="true"] .typeface-bar { display: none; }');
    // No external font requests anywhere.
    for (const path of ['../../index.html', '../App.tsx', '../styles.css']) {
      expect(read(path), path).not.toContain('fonts.googleapis.com');
      expect(read(path), path).not.toContain('fonts.gstatic.com');
    }
  });

  it('bumps the service worker cache to v92', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v105'");
  });
});
