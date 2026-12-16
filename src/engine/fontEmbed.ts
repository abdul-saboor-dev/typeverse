/** Playfair Display 500 is self-hosted (public/fonts, SIL OFL).
 * An exported SVG loaded through an <img> is an isolated document
 * that cannot see page fonts, so exports embed the font as a
 * data-URI @font-face. Without it Android and headless renders
 * fall back to a generic serif whose advances misalign the
 * stems from the letters. */

const cached = new Map<boolean, Promise<string>>();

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
export function needsLatinExt(text: string): boolean {
  // Dagger and rupee live only in the ext cmap, despite sitting
  // outside the obvious latin-ext blocks. U+0329 is ext-only too.
  return /[\u0100-\u024F\u0300-\u036F\u1E00-\u1EFF\u2020\u20B9\u2C60-\u2C7F\uA720-\uA7FF]/.test(text);
}

/** True when embedded CSS covers every Playfair subset the
 * words need. Latin-only CSS after an ext fetch failure is a
 * partial embed, and the save announcement must say so. */
export function fontEmbedCovers(text: string, css: string): boolean {
  if (!css) return false;
  // Arabic, Hebrew, CJK and most combining marks are outside
  // both Playfair subsets. Claiming a full embed for them
  // would promise glyphs the file does not carry.
  const outsideSubsets = [...text].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code > 0x024f
      && !(code >= 0x1e00 && code <= 0x1eff)
      && !(code >= 0x20a0 && code <= 0x20c4)
      && !(code >= 0x2c60 && code <= 0x2c7f)
      && !(code >= 0xa720 && code <= 0xa7ff)
      && code !== 0x0304 && code !== 0x0308 && code !== 0x0329
      && code !== 0x2020 && code !== 0x2113;
  });
  if (outsideSubsets) return false;
  return !needsLatinExt(text) || css.includes('U+0100-02BA');
}

export function loadFontEmbedCss(text = '', signal?: AbortSignal): Promise<string> {
  const includeExt = needsLatinExt(text);
  let pending = cached.get(includeExt);
  if (!pending) {
    let partialExtFailure = false;
    pending = (async () => {
      try {
        // Per-face settling: a latin-ext failure must not
        // discard a latin face that already arrived.
        const [latinResult, extResult] = await Promise.allSettled([
          fetchAsDataUri('fonts/playfair-500.woff2'),
          includeExt ? fetchAsDataUri('fonts/playfair-500-ext.woff2') : Promise.resolve(''),
        ]);
        if (latinResult.status !== 'fulfilled') return '';
        partialExtFailure = includeExt
          && (extResult.status !== 'fulfilled' || !extResult.value);
        const face = (uri: string, range: string) =>
          `@font-face{font-family:'Playfair Display';font-style:normal;`
          + `font-weight:500;src:url(${uri}) format('woff2');unicode-range:${range}}`;
        const latinFace = face(latinResult.value, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD');
        return includeExt && extResult.status === 'fulfilled' && extResult.value
          ? latinFace + face(extResult.value, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF')
          : latinFace;
      } catch {
        return '';
      }
    })();
    cached.set(includeExt, pending);
    // A transient failure must not poison the session: evict
    // empty results so the next export retries the fetch.
    void pending.then((css) => {
      // Partial latin-only CSS is usable for this save, but must
      // not poison later ext exports after one transient failure.
      if ((!css || partialExtFailure) && cached.get(includeExt) === pending) {
        cached.delete(includeExt);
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
