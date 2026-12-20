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
  | 'italiana' | 'raleway' | 'jost';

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
  'italiana', 'raleway', 'jost',
];

/** Each world owns a typeface palette, like its colour
 * palettes. Bloom keeps the garden faces. Cosmic gets
 * observatory faces: Marcellus carved Roman signature,
 * Cormorant star-atlas serif, Italiana fine monumental
 * caps with true lowercase, Raleway elegant geometry and
 * Jost Futura geometry. No caps-only face, exact case
 * always survives. Cormorant and Marcellus are shared, so
 * an explicit pick of either survives a world switch. */
export const WORLD_TYPEFACES: Record<'bloom' | 'cosmic', TypefaceId[]> = {
  bloom: ['playfair', 'fraunces', 'cormorant', 'marcellus', 'outfit'],
  cosmic: ['marcellus', 'cormorant', 'italiana', 'raleway', 'jost'],
};

export function signatureTypeface(world: 'bloom' | 'cosmic'): TypefaceId {
  return world === 'cosmic' ? 'marcellus' : 'playfair';
}

/** Mirror of the palette rule: an explicit face survives a
 * world switch only when the other world offers it,
 * otherwise the switch lands on that world signature. An
 * untouched signature simply becomes the new signature. */
export function typefaceForWorldSwitch(
  current: TypefaceId,
  world: 'bloom' | 'cosmic',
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
  italiana: {
    id: 'italiana', label: 'Italiana', family: 'Italiana',
    stack: "'Italiana', 'Marcellus', Georgia, serif",
    weight: 400, scale: 1.04, xHeightEm: 0.5, capHeightEm: 0.7,
    latinFile: '/fonts/italiana.woff2', extFile: '/fonts/italiana-ext.woff2',
  },
  raleway: {
    id: 'raleway', label: 'Raleway', family: 'Raleway',
    stack: "'Raleway', 'Avenir Next', 'Segoe UI', sans-serif",
    weight: 400, scale: 1, xHeightEm: 0.519, capHeightEm: 0.71,
    latinFile: '/fonts/raleway.woff2', extFile: '/fonts/raleway-ext.woff2',
  },
  jost: {
    id: 'jost', label: 'Jost', family: 'Jost',
    stack: "'Jost', Futura, 'Avenir Next', sans-serif",
    weight: 400, scale: 1.1, xHeightEm: 0.46, capHeightEm: 0.7,
    latinFile: '/fonts/jost.woff2', extFile: '/fonts/jost-ext.woff2',
  },
};

export const DEFAULT_TYPEFACE: TypefaceId = 'playfair';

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
  italiana: [0.519, 0.52, 0.481, 0.598, 0.499, 0.255, 0.511, 0.556, 0.243, 0.231, 0.437, 0.233, 0.8, 0.526, 0.56, 0.53, 0.521, 0.359, 0.422, 0.334, 0.526, 0.47, 0.79, 0.508, 0.486, 0.468, 0.622, 0.57, 0.617, 0.622, 0.525, 0.503, 0.649, 0.591, 0.318, 0.293, 0.601, 0.48, 0.794, 0.593, 0.72, 0.572, 0.72, 0.601, 0.515, 0.49, 0.629, 0.59, 0.846, 0.551, 0.533, 0.545, 0.646, 0.399, 0.439, 0.375, 0.444, 0.348, 0.5, 0.414, 0.54, 0.5, 0.299, 0.11, 0.092, 0.1, 0.282, 0.431, 0.4, 0.9, 1.07, 0.653],
  raleway: [0.545, 0.617, 0.549, 0.622, 0.587, 0.33, 0.618, 0.583, 0.218, 0.225, 0.53, 0.272, 0.919, 0.583, 0.595, 0.617, 0.617, 0.351, 0.483, 0.335, 0.594, 0.533, 0.813, 0.504, 0.542, 0.492, 0.676, 0.666, 0.686, 0.715, 0.609, 0.589, 0.716, 0.738, 0.248, 0.481, 0.643, 0.583, 0.877, 0.772, 0.751, 0.622, 0.749, 0.653, 0.607, 0.61, 0.755, 0.679, 1.046, 0.632, 0.651, 0.629, 0.612, 0.428, 0.521, 0.534, 0.546, 0.545, 0.603, 0.535, 0.593, 0.586, 0.255, 0.189, 0.225, 0.197, 0.252, 0.476, 0.422, 0.667, 0.837, 0.714],
  jost: [0.481, 0.57, 0.478, 0.57, 0.515, 0.286, 0.57, 0.525, 0.26, 0.25, 0.44, 0.23, 0.78, 0.525, 0.546, 0.57, 0.57, 0.343, 0.403, 0.24, 0.525, 0.44, 0.68, 0.42, 0.44, 0.46, 0.66, 0.558, 0.685, 0.68, 0.55, 0.5, 0.775, 0.715, 0.245, 0.24, 0.565, 0.45, 0.81, 0.775, 0.79, 0.548, 0.79, 0.56, 0.548, 0.465, 0.626, 0.66, 0.99, 0.555, 0.561, 0.545, 0.6, 0.45, 0.569, 0.546, 0.583, 0.564, 0.576, 0.525, 0.546, 0.576, 0.3, 0.3, 0.308, 0.285, 0.3, 0.557, 0.21, 0.675, 0.77, 0.751],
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
