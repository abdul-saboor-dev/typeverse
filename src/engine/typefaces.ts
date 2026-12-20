/** Curated typefaces, each rendered in Bloom and Cosmic with
 * growth over the letters before keeping it. Kept: Playfair
 * Display (the Didone default), Fraunces (soft warm serif,
 * gorgeous in both worlds), Cormorant Garamond (delicate
 * luxury serif), Marcellus (classical flared feel, open
 * counters) and Outfit (clean geometric sans, at home among
 * planets and intentional among roses). Dropped from Bloom after
 * rendering: Italiana (hairlines vanish under roses, kept
 * for Cosmic where fine lines read against deep space), Space
 * Grotesk and Sora (flat app sans in Bloom), Unbounded
 * (chunky, counters clog), IBM Plex Mono (typewriter
 * cheapens both worlds) and Caveat (script breaks the
 * trellis alignment and cheapens Cosmic).
 *
 * All faces are self-hosted woff2 under the SIL Open Font
 * License (public/fonts, licence beside each face), latin
 * and latin-ext subsets, loaded lazily on selection with
 * font-display swap. No external runtime requests. */

export type TypefaceId =
  | 'playfair' | 'fraunces' | 'cormorant' | 'marcellus' | 'outfit'
  | 'spectral' | 'libre-caslon';

export interface Typeface {
  id: TypefaceId;
  label: string;
  family: string;
  stack: string;
  weight: number;
  /** Font-size multiplier so each face sits at a similar
   * optical size: Cormorant's x-height is 0.386em against
   * Playfair's 0.514em, so it renders larger to hold the
   * stage. Widths and anchors scale with it. */
  scale: number;
  /** Real OS/2 metrics in em, measured from the shipped
   * files. Fit maths uses these so switching face keeps
   * the same optical size instead of jumping. */
  xHeightEm: number;
  capHeightEm: number;
  latinFile: string;
  extFile: string;
}

export const TYPEFACE_ORDER: TypefaceId[] = [
  'playfair', 'fraunces', 'cormorant', 'marcellus', 'outfit',
  'spectral', 'libre-caslon',
];

/** Each world owns a typeface palette, like its colour
 * palettes. Bloom keeps the garden faces. Cosmic gets
 * strong observatory serifs: Marcellus carved Roman
 * signature, Fraunces soft old style, Cormorant star-atlas
 * serif, Spectral book serif with real presence and Libre
 * Caslon Text. Thin tall faces (Italiana, Raleway, Jost)
 * were removed in v107 for reading weak against planets.
 * Exact case always survives. Cormorant and Marcellus are shared, so
 * an explicit pick of either survives a world switch. */
export const WORLD_TYPEFACES: Record<'bloom' | 'cosmic' | 'autumn', TypefaceId[]> = {
  bloom: ['playfair', 'fraunces', 'cormorant', 'marcellus', 'outfit'],
  cosmic: ['marcellus', 'fraunces', 'cormorant', 'spectral', 'libre-caslon'],
  // Autumn: Fraunces warm old style signature, then the
  // bookish serifs that sit well among leaves. All hosted.
  autumn: ['fraunces', 'playfair', 'cormorant', 'spectral', 'libre-caslon'],
};

export function signatureTypeface(world: 'bloom' | 'cosmic' | 'autumn'): TypefaceId {
  return world === 'cosmic' ? 'marcellus' : world === 'autumn' ? 'fraunces' : 'playfair';
}

/** Mirror of the palette rule: an explicit face survives a
 * world switch only when the other world offers it,
 * otherwise the switch lands on that world signature. An
 * untouched signature simply becomes the new signature. */
export function typefaceForWorldSwitch(
  current: TypefaceId,
  world: 'bloom' | 'cosmic' | 'autumn',
  chosen: boolean,
): TypefaceId {
  if (!chosen) return signatureTypeface(world);
  return WORLD_TYPEFACES[world].includes(current)
    ? current : signatureTypeface(world);
}

export const TYPEFACES: Record<TypefaceId, Typeface> = {
  playfair: {
    id: 'playfair', label: 'Playfair', family: 'Playfair Display',
    stack: "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif",
    weight: 500, scale: 1, xHeightEm: 0.514, capHeightEm: 0.708,
    latinFile: '/fonts/playfair-500.woff2',
    extFile: '/fonts/playfair-500-ext.woff2',
  },
  fraunces: {
    id: 'fraunces', label: 'Fraunces', family: 'Fraunces',
    stack: "'Fraunces', Georgia, serif",
    weight: 500, scale: 1.04, xHeightEm: 0.482, capHeightEm: 0.7,
    latinFile: '/fonts/fraunces.woff2', extFile: '/fonts/fraunces-ext.woff2',
  },
  cormorant: {
    id: 'cormorant', label: 'Cormorant', family: 'Cormorant Garamond',
    stack: "'Cormorant Garamond', Garamond, Georgia, serif",
    weight: 500, scale: 1.28, xHeightEm: 0.386, capHeightEm: 0.625,
    latinFile: '/fonts/cormorant.woff2', extFile: '/fonts/cormorant-ext.woff2',
  },
  marcellus: {
    id: 'marcellus', label: 'Marcellus', family: 'Marcellus',
    stack: "'Marcellus', 'Trajan Pro', Georgia, serif",
    weight: 400, scale: 1.02, xHeightEm: 0.5, capHeightEm: 0.7,
    latinFile: '/fonts/marcellus.woff2', extFile: '/fonts/marcellus-ext.woff2',
  },
  outfit: {
    id: 'outfit', label: 'Outfit', family: 'Outfit',
    stack: "'Outfit', 'Avenir Next', 'Segoe UI', sans-serif",
    weight: 500, scale: 1.05, xHeightEm: 0.48, capHeightEm: 0.7,
    latinFile: '/fonts/outfit.woff2', extFile: '/fonts/outfit-ext.woff2',
  },
  spectral: {
    id: 'spectral', label: 'Spectral', family: 'Spectral',
    stack: "'Spectral', Georgia, serif",
    weight: 500, scale: 1.12, xHeightEm: 0.451, capHeightEm: 0.66,
    latinFile: '/fonts/spectral.woff2', extFile: '/fonts/spectral-ext.woff2',
  },
  'libre-caslon': {
    id: 'libre-caslon', label: 'Caslon', family: 'Libre Caslon Text',
    stack: "'Libre Caslon Text', 'Caslon', Georgia, serif",
    weight: 400, scale: 0.96, xHeightEm: 0.53, capHeightEm: 0.77,
    latinFile: '/fonts/libre-caslon.woff2', extFile: '/fonts/libre-caslon-ext.woff2',
  },
};

export const DEFAULT_TYPEFACE: TypefaceId = 'playfair';

/** Thin tall Cosmic faces removed in v107. Legacy slugs and
 * f params naming them land on Marcellus with a toast. */
export const RETIRED_TYPEFACES = new Set(['italiana', 'raleway', 'jost']);

export function isTypefaceId(value: string | null): value is TypefaceId {
  return value !== null && (TYPEFACE_ORDER as string[]).includes(value);
}

export function resolveTypefaceId(value: string | null): TypefaceId {
  return isTypefaceId(value) ? value : DEFAULT_TYPEFACE;
}

/** Real advances in em, extracted from each face, for the
 * first paint before canvas can measure the loaded font.
 * Character order: a-z A-Z 0-9 space . , ' ! ? - & @ % */
const ADVANCE_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,'!?-&@%";
const ADVANCES: Partial<Record<TypefaceId, number[]>> = {
  fraunces: [0.554,0.604,0.518,0.617,0.529,0.384,0.57,0.631,0.311,0.311,0.609,0.314,0.949,0.631,0.592,0.619,0.604,0.468,0.48,0.379,0.621,0.558,0.827,0.543,0.565,0.485,0.728,0.695,0.702,0.792,0.655,0.607,0.763,0.843,0.396,0.494,0.778,0.625,0.915,0.778,0.797,0.683,0.797,0.735,0.601,0.689,0.75,0.713,1.05,0.731,0.689,0.642,0.663,0.461,0.608,0.553,0.614,0.578,0.607,0.518,0.601,0.611,0.223,0.259,0.269,0.169,0.317,0.514,0.417,0.971,0.906,0.764],
  cormorant: [0.42,0.512,0.415,0.512,0.411,0.305,0.447,0.502,0.27,0.259,0.491,0.261,0.768,0.52,0.482,0.511,0.492,0.369,0.338,0.338,0.497,0.436,0.675,0.439,0.432,0.405,0.706,0.57,0.684,0.696,0.542,0.513,0.719,0.761,0.335,0.327,0.652,0.537,0.842,0.73,0.766,0.546,0.766,0.681,0.499,0.637,0.7,0.664,0.925,0.65,0.612,0.598,0.477,0.332,0.402,0.391,0.453,0.409,0.465,0.429,0.489,0.465,0.234,0.2,0.222,0.143,0.252,0.332,0.323,0.703,0.722,0.574],
  marcellus: [0.517,0.584,0.505,0.604,0.542,0.32,0.584,0.568,0.241,0.237,0.486,0.241,0.884,0.568,0.601,0.584,0.584,0.392,0.354,0.384,0.568,0.476,0.751,0.523,0.501,0.466,0.678,0.561,0.677,0.714,0.49,0.466,0.742,0.727,0.265,0.249,0.646,0.46,1.018,0.739,0.806,0.512,0.806,0.591,0.455,0.597,0.71,0.658,1.014,0.698,0.621,0.642,0.806,0.295,0.532,0.504,0.573,0.466,0.558,0.489,0.538,0.554,0.3,0.205,0.205,0.178,0.245,0.399,0.41,0.769,0.983,0.869],
  outfit: [0.58,0.58,0.487,0.58,0.534,0.403,0.575,0.551,0.234,0.242,0.511,0.232,0.861,0.551,0.563,0.58,0.58,0.425,0.43,0.378,0.517,0.51,0.754,0.509,0.518,0.451,0.702,0.622,0.683,0.74,0.59,0.566,0.772,0.712,0.267,0.494,0.672,0.55,0.842,0.717,0.794,0.604,0.82,0.628,0.556,0.619,0.69,0.696,0.982,0.698,0.672,0.589,0.655,0.355,0.541,0.54,0.599,0.545,0.562,0.522,0.548,0.562,0.2,0.29,0.276,0.242,0.262,0.506,0.461,0.669,0.737,0.658],
  spectral: [0.495,0.565,0.48,0.565,0.487,0.349,0.545,0.59,0.318,0.318,0.569,0.301,0.87,0.59,0.542,0.572,0.563,0.404,0.433,0.362,0.568,0.479,0.747,0.509,0.479,0.487,0.756,0.669,0.722,0.781,0.659,0.618,0.765,0.816,0.395,0.4,0.732,0.636,0.968,0.803,0.803,0.649,0.803,0.677,0.541,0.68,0.816,0.746,0.995,0.749,0.727,0.659,0.514,0.514,0.514,0.514,0.514,0.514,0.514,0.514,0.514,0.514,0.25,0.254,0.254,0.25,0.254,0.479,0.374,0.712,0.812,0.76],
  'libre-caslon': [0.525,0.602,0.535,0.607,0.56,0.351,0.514,0.619,0.3,0.28,0.591,0.289,0.907,0.611,0.616,0.615,0.602,0.415,0.435,0.35,0.598,0.566,0.849,0.579,0.572,0.513,0.744,0.699,0.774,0.81,0.692,0.65,0.808,0.857,0.374,0.362,0.783,0.656,1.012,0.828,0.836,0.663,0.836,0.733,0.599,0.754,0.774,0.721,1.09,0.787,0.709,0.676,0.64,0.42,0.579,0.554,0.582,0.547,0.59,0.493,0.595,0.591,0.272,0.262,0.263,0.218,0.301,0.411,0.465,0.812,0.875,0.807],
};

export function typefaceAdvanceFactor(
  id: TypefaceId,
  char: string,
): number | null {
  const table = ADVANCES[id];
  if (!table) return null;
  const index = ADVANCE_CHARS.indexOf(char);
  return index >= 0 ? table[index] : null;
}
