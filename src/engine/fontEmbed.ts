/** Playfair Display 500 is self-hosted (public/fonts, SIL OFL).
 * An exported SVG loaded through an <img> is an isolated document
 * that cannot see page fonts, so exports embed the font as a
 * data-URI @font-face. Without it Android and headless renders
 * fall back to a generic serif whose advances misalign the
 * stems from the letters. */

let cached: Promise<string> | null = null;

async function fetchAsDataUri(path: string): Promise<string> {
  const response = await fetch(path);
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

/** @font-face CSS for the latin and latin-ext Playfair subsets,
 * fetched once and cached. Resolves to an empty string when the
 * font files are unreachable, so exports still proceed with the
 * serif fallback instead of failing outright. */
export function loadFontEmbedCss(): Promise<string> {
  if (!cached) {
    cached = (async () => {
      try {
        const [latin, latinExt] = await Promise.all([
          fetchAsDataUri('fonts/playfair-500.woff2'),
          fetchAsDataUri('fonts/playfair-500-ext.woff2'),
        ]);
        const face = (uri: string, range: string) =>
          `@font-face{font-family:'Playfair Display';font-style:normal;`
          + `font-weight:500;src:url(${uri}) format('woff2');unicode-range:${range}}`;
        return face(latin, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD')
          + face(latinExt, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF');
      } catch {
        return '';
      }
    })();
  }
  return cached;
}

/** Insert the embedded font into a serialised export SVG. */
export function embedFontInSvg(markup: string, fontCss: string): string {
  if (!fontCss) return markup;
  const style = `<style>${fontCss}</style>`;
  const insertAt = markup.indexOf('>') + 1;
  return markup.slice(0, insertAt) + style + markup.slice(insertAt);
}
