export type BackgroundId =
  | 'rose-noir'
  | 'paper'
  | 'blush'
  | 'butter'
  | 'sage'
  | 'moss'
  | 'orchid'
  | 'citrus'
  | 'void-nebula'
  | 'midnight'
  | 'lagoon'
  | 'plum'
  | 'aurora'
  | 'starlight'
  | 'dawn';

/** How a palette is staged. Minimal is the flat palette colour;
 * Themed adds the active world's signature motifs, tinted by the
 * same palette roles. The palette itself never changes. */
export type BackgroundMode = 'minimal' | 'themed';

export const BACKGROUND_MODES: readonly BackgroundMode[] = ['minimal', 'themed'];

export const BACKGROUND_MODE_LABELS: Record<BackgroundMode, string> = {
  minimal: 'Minimal',
  themed: 'Themed',
};

export function resolveBackgroundMode(value: string | null): BackgroundMode | null {
  return value === 'minimal' || value === 'themed' ? value : null;
}

export interface BackgroundTheme {
  id: BackgroundId;
  label: string;
  description: string;
  /** Flat stage colour. Bloom backgrounds are flat palettes, never scenes. */
  page: string;
  text: string;
  muted: string;
  uiBorder: string;
  uiText: string;
  /** Flat artwork hues: flower, its deep shade and contour tint,
   * vine stem and the deeper leaf fill, so roses and leaves carry
   * two tones instead of one flat fill. */
  flower: string;
  flowerDeep: string;
  contour: string;
  vine: string;
  leaf: string;
  /** Two-tone theme dot: flower half and vine half. */
  dotFlower: string;
  dotVine: string;
  /** Authored signature garden values where a palette has them.
   * Themed mode derives the same motif from palette roles for
   * every other palette; Minimal mode renders none of it. */
  garden?: {
    deep: string;
    horizon: string;
    roseGlow: string;
    leafGlow: string;
    pollen: string;
    canopy: string;
    foliageFar: string;
    foliageNear: string;
    sun: string;
    soil: string;
    petal: string;
    ray: string;
  };
  /** Authored signature sky values where a palette has them.
   * Themed mode derives the same motif from palette roles for
   * every other palette; Minimal mode renders none of it. */
  sky?: {
    deep: string;
    horizon: string;
    nebulaA: string;
    nebulaB: string;
    dust: string;
    aurora: string;
    star: string;
  };
}

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Chrome derives from the type colour so credit and hint stay
 * readable on every stage, light or dark. */
function palette(
  id: BackgroundId,
  label: string,
  description: string,
  page: string,
  text: string,
  vine: string,
  leaf: string,
  flower: string,
  flowerDeep: string,
  contour: string,
): BackgroundTheme {
  return {
    id,
    label,
    description,
    page,
    text,
    muted: rgba(text, 0.96),
    uiBorder: rgba(text, 0.68),
    uiText: text,
    flower,
    flowerDeep,
    contour,
    vine,
    leaf,
    dotFlower: flower,
    dotVine: leaf,
  };
}

/**
 * Each world carries its own curated pleasant palette set.
 * Bloom is garden-pleasant: Rose noir signature, warm paper,
 * blush, butter, sage, moss, orchid and softened citrus.
 * Cosmic is space-pleasant: Void Nebula signature, midnight,
 * lagoon teal, plum, orchid, aurora, warm starlight and a soft
 * dawn. Orchid is the one palette both worlds share. Harsh
 * stages (the old tomato red and mono grey) are retired; old
 * links naming them, or a palette from the other world, land
 * on the nearest pleasant palette for the world they open in.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  'void-nebula': {
    ...palette('void-nebula', 'Void Nebula', 'Minimal deep space, coral planets, blue orbits',
      '#030612', '#f7f3ff', '#8fb7ff', '#4968d8', '#ff6b57', '#c93b5f', '#ffe8d6'),
    sky: {
      deep: '#01020a',
      horizon: '#101a3d',
      nebulaA: '#3157c9',
      nebulaB: '#1f8a8c',
      dust: '#d98a5f',
      aurora: '#35d0ba',
      star: '#fff3df',
    },
  },
  'rose-noir': {
    ...palette('rose-noir', 'Rose noir', 'Warm plum glow, red roses, blue vines',
      '#170a0e', '#ffffff', '#5b7bff', '#3350d6', '#ff2a1a', '#c40f04', '#ffc2b4'),
    garden: {
      deep: '#0d0508',
      horizon: '#2b1116',
      roseGlow: '#a51c12',
      leafGlow: '#31479e',
      pollen: '#ffd9c9',
      canopy: '#1d0a10',
      foliageFar: '#241016',
      foliageNear: '#16070c',
      sun: '#ffb59d',
      soil: '#18080d',
      petal: '#ff8a76',
      ray: '#ffd9c9',
    },
  },
  paper: palette('paper', 'Paper', 'Warm paper, scarlet roses, deep blue vines',
    '#f3eee4', '#111111', '#2a3fa8', '#16266e', '#f43a1e', '#c22410', '#fff3e2'),
  midnight: palette('midnight', 'Midnight', 'Deep navy, coral roses, pale blue vines',
    '#0d1b4c', '#ffffff', '#a9bfff', '#7d97f2', '#ff6a55', '#d63c2a', '#fff0e2'),
  citrus: palette('citrus', 'Citrus', 'Soft dark green, apricot roses, green vines',
    '#12241a', '#fff6e8', '#4cc38a', '#1d7a52', '#ffa53d', '#dd7c14', '#fff0d6'),
  orchid: palette('orchid', 'Orchid', 'Deep orchid, orchid roses, teal vines',
    '#170d24', '#ffffff', '#45cdb8', '#1f9484', '#e07be0', '#a83bb8', '#ffe9ff'),
  moss: palette('moss', 'Moss', 'Moss green, blush roses, bright vines',
    '#133a2a', '#f6f1e7', '#8fdc9a', '#57b368', '#ffa8bc', '#e0708c', '#ffffff'),
  butter: palette('butter', 'Butter', 'Butter yellow, red roses, deep green vines',
    '#ffe9a8', '#1a1a1a', '#176b44', '#0b4a2c', '#e8112d', '#b30d22', '#fff6e8'),
  blush: palette('blush', 'Blush', 'Pale blush, crimson roses, blue vines',
    '#fad4d8', '#1a1a1a', '#2d4fa3', '#1e3878', '#d11136', '#9e0c28', '#ffeef2'),
  sage: palette('sage', 'Sage', 'Pale sage, pink roses, deep green vines',
    '#e9eedb', '#22301c', '#4a7a3f', '#2e5a28', '#e2607a', '#b83a52', '#fff6ec'),
  lagoon: palette('lagoon', 'Lagoon', 'Deep teal lagoon, amber planets, mint orbits',
    '#04222b', '#eefaf6', '#57c8b4', '#1f8a7a', '#f5a352', '#d96f2e', '#fffaf0'),
  plum: palette('plum', 'Plum', 'Deep plum, rose planets, lilac orbits',
    '#22102e', '#fdf4ff', '#b48ce8', '#7a4fb5', '#ff8fb3', '#d64f7e', '#ffe9f2'),
  aurora: palette('aurora', 'Aurora', 'Aurora green night, lilac planets, mint orbits',
    '#061a17', '#ecfff7', '#4fe0b0', '#159a72', '#c9a7ff', '#8b5fd6', '#eafff4'),
  starlight: palette('starlight', 'Starlight', 'Warm charcoal, peach planets, gold orbits',
    '#171310', '#fff6e8', '#d9b36c', '#9a7a3f', '#ffa88f', '#cf5f43', '#fff8ec'),
  dawn: palette('dawn', 'Dawn', 'Soft dawn peach, coral planets, violet orbits',
    '#f6e3d3', '#33202b', '#7a6fd0', '#4c4396', '#e85a38', '#c24324', '#fff6ec'),
};

/** Every palette that exists, Bloom set first. The bars show
 * only the active world's set (WORLD_PALETTES below). */
export const BACKGROUND_ORDER: BackgroundId[] = [
  'rose-noir', 'paper', 'blush', 'butter', 'sage', 'moss',
  'orchid', 'citrus',
  'void-nebula', 'midnight', 'lagoon', 'plum', 'aurora',
  'starlight', 'dawn',
];

/** The pleasant set each world offers, signature first. */
export const WORLD_PALETTES: Record<'bloom' | 'cosmic', BackgroundId[]> = {
  bloom: ['rose-noir', 'paper', 'blush', 'butter', 'sage', 'moss', 'orchid', 'citrus'],
  cosmic: ['void-nebula', 'midnight', 'lagoon', 'plum', 'orchid', 'aurora', 'starlight', 'dawn'],
};

export function isPaletteForWorld(
  id: BackgroundId,
  world: 'bloom' | 'cosmic',
): boolean {
  return WORLD_PALETTES[world].includes(id);
}

function mixHex(a: string, b: string, amount: number): string {
  const parse = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  };
  const left = parse(a);
  const right = parse(b);
  return `#${left.map((channel, index) => Math.round(
    channel + (right[index] - channel) * amount,
  ).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG relative luminance. A plain RGB average classified
 * a saturated red page as dark, so Themed backgrounds mixed
 * it toward black and black type fell under 2:1 contrast. */
export function relativeLuminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return 0;
  const channel = (raw: number) => {
    const srgb = raw / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((value >> 16) & 255)
    + 0.7152 * channel((value >> 8) & 255)
    + 0.0722 * channel(value & 255);
}

export function isLightColour(hex: string): boolean {
  return relativeLuminance(hex) > 0.18;
}

export type ThemedGarden = NonNullable<BackgroundTheme['garden']>;
export type ThemedSky = NonNullable<BackgroundTheme['sky']>;

/** Bloom's glow, soil horizon and pollen in any palette.
 * Rose noir keeps its authored values; light palettes stay close
 * to their paper colour so type contrast is never traded away. */
export function themedGarden(theme: BackgroundTheme): ThemedGarden {
  if (theme.garden) return theme.garden;
  const light = isLightColour(theme.page);
  const horizon = light
    ? mixHex(theme.page, theme.leaf, 0.06)
    : mixHex(theme.page, theme.leaf, 0.2);
  const pollen = light
    ? mixHex(theme.flower, theme.text, 0.12)
    : (relativeLuminance(theme.contour) > 0.12 ? theme.contour : theme.text);
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.04) : mixHex(theme.page, '#000000', 0.52),
    horizon,
    roseGlow: theme.flower,
    leafGlow: theme.vine,
    pollen,
    canopy: mixHex(theme.page, theme.leaf, light ? 0.1 : 0.26),
    foliageFar: mixHex(theme.page, theme.leaf, light ? 0.15 : 0.34),
    foliageNear: mixHex(theme.page, theme.leaf, light ? 0.22 : 0.46),
    sun: mixHex(theme.contour, theme.flower, light ? 0.22 : 0.34),
    soil: light ? mixHex(theme.page, theme.leaf, 0.13) : mixHex(horizon, '#000000', 0.38),
    petal: mixHex(theme.flower, theme.contour, light ? 0.08 : 0.24),
    ray: light ? mixHex(theme.page, theme.contour, 0.55) : pollen,
  };
}

/** Cosmic's Milky Way, nebula, aurora and stars in any palette.
 * Void Nebula keeps its authored values; every other palette is
 * tinted only from its own flower, vine, leaf and contour roles. */
export function themedSky(theme: BackgroundTheme): ThemedSky {
  if (theme.sky) return theme.sky;
  const light = isLightColour(theme.page);
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.06) : mixHex(theme.page, '#000000', 0.58),
    horizon: mixHex(theme.page, theme.vine, light ? 0.07 : 0.22),
    nebulaA: theme.vine,
    nebulaB: theme.leaf,
    dust: theme.flower,
    aurora: theme.leaf,
    star: light ? mixHex(theme.text, theme.vine, 0.38) : (relativeLuminance(theme.contour) > 0.12 ? theme.contour : theme.text),
  };
}

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value !== null && Object.hasOwn(BACKGROUNDS, value);
}

/** Old share links used noir, forest and paper. Retired harsh
 * stages and retired worlds' signatures map onto a pleasant
 * palette; world-aware nearest mapping happens below. */
const LEGACY_BACKGROUNDS: Record<string, BackgroundId> = {
  noir: 'rose-noir',
  forest: 'moss',
  paper: 'paper',
  tomato: 'blush',
  mono: 'paper',
  // Retired worlds' signature palettes land on Void Nebula,
  // matching where their words now open.
  'ember-night': 'void-nebula',
  'neon-alley': 'void-nebula',
  'deep-reef': 'void-nebula',
  // Autumn palettes retired with their world land nearest.
  'maple-dusk': 'rose-noir',
  amber: 'butter',
  cider: 'butter',
  chestnut: 'rose-noir',
  ochre: 'butter',
  russet: 'blush',
  harvest: 'sage',
  fog: 'paper',
};

export function resolveBackgroundId(value: string | null): BackgroundId | null {
  if (isBackgroundId(value)) return value;
  if (value !== null && Object.hasOwn(LEGACY_BACKGROUNDS, value)) return LEGACY_BACKGROUNDS[value];
  return null;
}

/** Nearest pleasant palette when a link names a palette the
 * opening world does not offer: light stages stay light, dark
 * stages stay in the same hue family where one exists. */
const NEAREST_PALETTE: Record<'bloom' | 'cosmic', Partial<Record<string, BackgroundId>>> = {
  bloom: {
    'void-nebula': 'rose-noir',
    midnight: 'rose-noir',
    lagoon: 'moss',
    plum: 'orchid',
    aurora: 'moss',
    starlight: 'rose-noir',
    dawn: 'blush',
    tomato: 'blush',
    mono: 'paper',
  },
  cosmic: {
    'rose-noir': 'plum',
    paper: 'dawn',
    blush: 'dawn',
    butter: 'dawn',
    sage: 'aurora',
    moss: 'aurora',
    citrus: 'lagoon',
    tomato: 'dawn',
    mono: 'void-nebula',
  },
};

export interface PaletteResolution {
  id: BackgroundId;
  /** True when the named palette was retired or belongs to the
   * other world, so the app can say the palette moved. */
  migrated: boolean;
}

/** Resolve a link's palette for the world it opens in. A
 * palette in that world's set is kept exactly; anything else
 * lands on the nearest pleasant palette for that world. */
export function resolvePaletteForWorld(
  value: string | null,
  world: 'bloom' | 'cosmic',
): PaletteResolution | null {
  if (value === null) return null;
  const resolved = resolveBackgroundId(value);
  if (resolved && isPaletteForWorld(resolved, world)) {
    return { id: resolved, migrated: resolved !== value };
  }
  const nearest = (Object.hasOwn(NEAREST_PALETTE[world], value)
    ? NEAREST_PALETTE[world][value] : undefined)
    ?? (resolved && Object.hasOwn(NEAREST_PALETTE[world], resolved)
      ? NEAREST_PALETTE[world][resolved] : undefined);
  if (nearest) return { id: nearest, migrated: true };
  if (resolved) {
    return {
      id: world === 'cosmic' ? 'void-nebula' : 'rose-noir',
      migrated: true,
    };
  }
  return null;
}

export const BLOOM_DEFAULT_BACKGROUND: BackgroundId = 'rose-noir';
export const COSMIC_DEFAULT_BACKGROUND: BackgroundId = 'void-nebula';

export function signatureBackground(world: 'bloom' | 'cosmic'): BackgroundId {
  return world === 'cosmic' ? COSMIC_DEFAULT_BACKGROUND : BLOOM_DEFAULT_BACKGROUND;
}

/** An explicit palette survives a world switch only when the
 * other world offers it too (Orchid). Otherwise the switch
 * lands on that world's signature, so the bar always shows
 * the active palette and every stage stays pleasant. */
export function backgroundForWorldSwitch(
  current: BackgroundId,
  world: 'bloom' | 'cosmic',
  explicitlyChosen: boolean,
): BackgroundId {
  if (explicitlyChosen && isPaletteForWorld(current, world)) return current;
  return signatureBackground(world);
}

/** Separation between artwork and themed background. Dark
 * stages get a pale rim and deep shadow; light stages get a
 * deep rim so roses, leaves and planets pop instead of
 * washing into the garden or sky. Type contrast is untouched. */
export function artworkSeparation(theme: BackgroundTheme): {
  rim: string;
  shadow: string;
  shadowOpacity: number;
} {
  const light = isLightColour(theme.page);
  return light
    ? {
      rim: mixHex(theme.flowerDeep, theme.text, 0.45),
      shadow: mixHex(theme.leaf, '#000000', 0.35),
      shadowOpacity: 0.34,
    }
    : {
      rim: mixHex(theme.contour, '#ffffff', 0.35),
      shadow: '#000000',
      shadowOpacity: 0.52,
    };
}
