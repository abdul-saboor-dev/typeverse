/** Playfair Display 500 is self-hosted (public/fonts, SIL OFL).
 * An exported SVG loaded through an <img> is an isolated document
 * that cannot see page fonts, so exports embed the font as a
 * data-URI @font-face. Without it Android and headless renders
 * fall back to a generic serif whose advances misalign the
 * stems from the letters. */

import { TYPEFACES, type TypefaceId } from './typefaces';

const cached = new Map<string, Promise<string>>();

async function fetchAsDataUri(path: string): Promise<string> {
  // A hung font fetch used to hang the whole export with
  // Cancel doing nothing. Eight seconds, then serif fallback.
  const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
    ? AbortSignal.timeout(8000)
    : undefined;
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`Font fetch failed: ${path}`);
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:font/woff2;base64,${btoa(binary)}`;
}

/** @font-face CSS for Playfair. Latin-ext is fetched only
 * when the exported words contain characters from that subset; Resolves to an empty string when the
 * font files are unreachable, so exports still proceed with the
 * serif fallback instead of failing outright. */
const LATIN_RANGES: [number, number][] = [
  [0x0000, 0x00ff], [0x0131, 0x0131], [0x0152, 0x0153],
  [0x02bb, 0x02bc], [0x02c6, 0x02c6], [0x02da, 0x02da],
  [0x02dc, 0x02dc], [0x0304, 0x0304], [0x0308, 0x0308],
  [0x0329, 0x0329], [0x2000, 0x201f], [0x2021, 0x206f], [0x20ac, 0x20ac],
  [0x2122, 0x2122], [0x2191, 0x2191], [0x2193, 0x2193],
  [0x2212, 0x2212], [0x2215, 0x2215], [0xfeff, 0xfeff],
  [0xfffd, 0xfffd],
];
// Mirrors the ext unicode-range declaration below. One table
// drives both subset detection and coverage, so characters
// like the litre sign and lira sign cannot preview in Playfair
// and export in fallback serif.
const EXT_RANGES: [number, number][] = [
  [0x0100, 0x02ba], [0x02bd, 0x02c5], [0x02c7, 0x02cc],
  [0x02ce, 0x02d7], [0x02dd, 0x02ff], [0x0304, 0x0304],
  [0x0308, 0x0308], [0x0329, 0x0329], [0x1d00, 0x1dbf],
  [0x1e00, 0x1e9f], [0x1ef2, 0x1eff], [0x2020, 0x2020],
  [0x20a0, 0x20ab], [0x20ad, 0x20c4], [0x20b9, 0x20b9],
  [0x2113, 0x2113], [0x2c60, 0x2c7f], [0xa720, 0xa7ff],
];

const inRanges = (code: number, ranges: [number, number][]) => (
  ranges.some(([lo, hi]) => code >= lo && code <= hi)
);

export function needsLatinExt(text: string): boolean {
  return [...text].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return inRanges(code, EXT_RANGES) && !inRanges(code, LATIN_RANGES);
  });
}

/** True when embedded CSS covers every Playfair subset the
 * words need. Latin-only CSS after an ext fetch failure is a
 * partial embed, and the save announcement must say so. */
export function fontEmbedCovers(text: string, css: string): boolean {
  if (!css) return false;
  const hasExt = css.includes('U+0100-02BA');
  return [...text].every((char) => {
    const code = char.codePointAt(0) ?? 0;
    return inRanges(code, LATIN_RANGES) || (hasExt && inRanges(code, EXT_RANGES));
  });
}

export function loadFontEmbedCss(
  text = '',
  signal?: AbortSignal,
  typeface: TypefaceId = 'playfair',
): Promise<string> {
  const face = TYPEFACES[typeface];
  const includeExt = needsLatinExt(text);
  const cacheKey = `${typeface}:${includeExt}`;
  let pending = cached.get(cacheKey);
  if (!pending) {
    let partialExtFailure = false;
    pending = (async () => {
      try {
        // Per-face settling: a latin-ext failure must not
        // discard a latin face that already arrived.
        const [latinResult, extResult] = await Promise.allSettled([
          fetchAsDataUri(face.latinFile),
          includeExt ? fetchAsDataUri(face.extFile) : Promise.resolve(''),
        ]);
        if (latinResult.status !== 'fulfilled') return '';
        partialExtFailure = includeExt
          && (extResult.status !== 'fulfilled' || !extResult.value);
        const faceCss = (uri: string, range: string) =>
          `@font-face{font-family:'${face.family}';font-style:normal;`
          + `font-weight:${face.weight};src:url(${uri}) format('woff2');unicode-range:${range}}`;
        const latinFace = faceCss(latinResult.value, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD');
        return includeExt && extResult.status === 'fulfilled' && extResult.value
          ? latinFace + faceCss(extResult.value, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+20B9,U+2113,U+2C60-2C7F,U+A720-A7FF')
          : latinFace;
      } catch {
        return '';
      }
    })();
    cached.set(cacheKey, pending);
    // A transient failure must not poison the session: evict
    // empty results so the next export retries the fetch.
    void pending.then((css) => {
      // Partial latin-only CSS is usable for this save, but must
      // not poison later ext exports after one transient failure.
      if ((!css || partialExtFailure) && cached.get(cacheKey) === pending) {
        cached.delete(cacheKey);
      }
    });
  }
  if (!signal) return pending;
  // Caller cancellation races the shared fetch without
  // cancelling it for other exports.
  return Promise.race([
    pending,
    new Promise<string>((resolve) => {
      if (signal.aborted) resolve('');
      else signal.addEventListener('abort', () => resolve(''), { once: true });
    }),
  ]);
}

/** Insert the embedded font into a serialised export SVG. */
export function embedFontInSvg(markup: string, fontCss: string): string {
  if (!fontCss) return markup;
  const style = `<style>${fontCss}</style>`;
  const insertAt = markup.indexOf('>') + 1;
  return markup.slice(0, insertAt) + style + markup.slice(insertAt);
}
