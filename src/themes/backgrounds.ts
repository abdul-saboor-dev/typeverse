export type BackgroundId =
  | 'deep-reef'
  | 'void-nebula'
  | 'rose-noir'
  | 'paper'
  | 'midnight'
  | 'citrus'
  | 'orchid'
  | 'moss'
  | 'tomato'
  | 'butter'
  | 'blush'
  | 'mono';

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
  /** Authored signature reef values where a palette has them.
   * Themed mode derives the same deep water from palette roles
   * for every other palette; Minimal mode renders none of it. */
  reef?: {
    deep: string;
    water: string;
    glowA: string;
    glowB: string;
    sand: string;
    bubble: string;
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
 * Background themes are independent from world themes. A world decides
 * what grows and how it behaves; a background remaps colour roles for
 * readable contrast. Ten palettes keep their sampled reference values.
 * Void Nebula is Cosmic's minimal signature stage:
 * blue-black void, warm starlight, coral planets and blue orbits.
 * Rose noir is Bloom's minimal signature garden and Deep Reef
 * is Ocean's minimal signature water. Each is only the
 * untouched default for its world. Once a background is explicitly
 * chosen, switching world preserves that choice.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  'deep-reef': {
    ...palette('deep-reef', 'Deep Reef', 'Deep teal water, coral and pearl',
      '#04161d', '#f2fbff', '#2dd4bf', '#0e7490', '#ff7a59', '#d94f3d', '#ffe8d6'),
    reef: {
      deep: '#020b10',
      water: '#0a2e3a',
      glowA: '#ff7a59',
      glowB: '#2dd4bf',
      sand: '#173f45',
      bubble: '#c9f4ff',
    },
  },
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
    },
  },
  paper: palette('paper', 'Paper', 'Warm paper, scarlet roses, deep blue vines',
    '#f3eee4', '#111111', '#2a3fa8', '#16266e', '#f43a1e', '#c22410', '#fff3e2'),
  midnight: palette('midnight', 'Midnight', 'Deep navy, coral roses, pale blue vines',
    '#0d1b4c', '#ffffff', '#a9bfff', '#7d97f2', '#ff6a55', '#d63c2a', '#fff0e2'),
  citrus: palette('citrus', 'Citrus', 'Dark green, orange roses, green vines',
    '#0e1a12', '#fff6e8', '#2fbf7f', '#147a4b', '#ff9518', '#d96f00', '#fff0d6'),
  orchid: palette('orchid', 'Orchid', 'Deep orchid, magenta roses, teal vines',
    '#140a1f', '#ffffff', '#3fd2ba', '#1d9484', '#ec55ff', '#b81fd6', '#ffe9ff'),
  moss: palette('moss', 'Moss', 'Moss green, blush roses, bright vines',
    '#133a2a', '#f6f1e7', '#8fdc9a', '#57b368', '#ffa8bc', '#e0708c', '#ffffff'),
  tomato: palette('tomato', 'Tomato', 'Tomato red, cream roses, black vines',
    '#f92c12', '#000000', '#141414', '#2e2e2e', '#fff3df', '#f0d3ac', '#e8260c'),
  butter: palette('butter', 'Butter', 'Butter yellow, red roses, deep green vines',
    '#ffe9a8', '#1a1a1a', '#176b44', '#0b4a2c', '#e8112d', '#b30d22', '#fff6e8'),
  blush: palette('blush', 'Blush', 'Pale blush, crimson roses, blue vines',
    '#fad4d8', '#1a1a1a', '#2d4fa3', '#1e3878', '#d11136', '#9e0c28', '#ffeef2'),
  mono: palette('mono', 'Mono', 'Black stage, white roses, grey vines',
    '#000000', '#ffffff', '#9a9a9a', '#5c5c5c', '#f4f4f4', '#c9c9c9', '#111111'),
};

export const BACKGROUND_ORDER: BackgroundId[] = [
  'deep-reef',
  'void-nebula',
  'rose-noir',
  'paper',
  'midnight',
  'citrus',
  'orchid',
  'moss',
  'tomato',
  'butter',
  'blush',
  'mono',
];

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

function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  return (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
}

export type ThemedGarden = NonNullable<BackgroundTheme['garden']>;
export type ThemedSky = NonNullable<BackgroundTheme['sky']>;
export type ThemedReef = NonNullable<BackgroundTheme['reef']>;

/** Bloom's glow, soil horizon and pollen in any palette.
 * Rose noir keeps its authored values; light palettes stay close
 * to their paper colour so type contrast is never traded away. */
export function themedGarden(theme: BackgroundTheme): ThemedGarden {
  if (theme.garden) return theme.garden;
  const light = luminance(theme.page) > 150;
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.06) : mixHex(theme.page, '#000000', 0.52),
    horizon: light
      ? mixHex(theme.page, theme.leaf, 0.1)
      : mixHex(theme.page, theme.flowerDeep, 0.22),
    roseGlow: theme.flower,
    leafGlow: theme.vine,
    pollen: light ? mixHex(theme.flower, theme.text, 0.12) : (luminance(theme.contour) > 90 ? theme.contour : theme.text),
  };
}

/** Cosmic's Milky Way, nebula, aurora and stars in any palette.
 * Void Nebula keeps its authored values; every other palette is
 * tinted only from its own flower, vine, leaf and contour roles. */
export function themedSky(theme: BackgroundTheme): ThemedSky {
  if (theme.sky) return theme.sky;
  const light = luminance(theme.page) > 150;
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.1) : mixHex(theme.page, '#000000', 0.58),
    horizon: mixHex(theme.page, theme.vine, light ? 0.12 : 0.22),
    nebulaA: theme.vine,
    nebulaB: theme.leaf,
    dust: theme.flower,
    aurora: theme.leaf,
    star: light ? mixHex(theme.text, theme.vine, 0.38) : (luminance(theme.contour) > 90 ? theme.contour : theme.text),
  };
}

/** Ocean's deep water, twin glows and sandy floor in any
 * palette. Deep Reef keeps its authored values; light palettes
 * stay close to their paper colour so type contrast holds. */
export function themedReef(theme: BackgroundTheme): ThemedReef {
  if (theme.reef) return theme.reef;
  const light = luminance(theme.page) > 150;
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.08) : mixHex(theme.page, '#000000', 0.55),
    water: light ? mixHex(theme.page, theme.vine, 0.1) : mixHex(theme.page, theme.leaf, 0.24),
    glowA: theme.flower,
    glowB: theme.vine,
    sand: light ? mixHex(theme.page, theme.flower, 0.14) : mixHex(theme.page, theme.vine, 0.26),
    bubble: light ? mixHex(theme.text, theme.vine, 0.4) : (luminance(theme.contour) > 90 ? theme.contour : theme.text),
  };
}

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value !== null && value in BACKGROUNDS;
}

/** Old share links used noir, forest and paper. Map them onto the
 * nearest current palette so shared gardens keep loading. */
const LEGACY_BACKGROUNDS: Record<string, BackgroundId> = {
  noir: 'rose-noir',
  forest: 'moss',
  paper: 'paper',
  // Neon Rain was deleted in v55. Its signature palette lands
  // on Deep Reef so old links keep a dark water stage.
  'neon-alley': 'deep-reef',
};

export function resolveBackgroundId(value: string | null): BackgroundId | null {
  if (isBackgroundId(value)) return value;
  if (value !== null && value in LEGACY_BACKGROUNDS) return LEGACY_BACKGROUNDS[value];
  return null;
}

export const BLOOM_DEFAULT_BACKGROUND: BackgroundId = 'rose-noir';
export const COSMIC_DEFAULT_BACKGROUND: BackgroundId = 'void-nebula';
export const OCEAN_DEFAULT_BACKGROUND: BackgroundId = 'deep-reef';

/** Signature defaults apply only before an explicit background
 * choice. After that, world and background stay independent. */
export function backgroundForWorldSwitch(
  current: BackgroundId,
  world: 'bloom' | 'cosmic' | 'ocean',
  explicitlyChosen: boolean,
): BackgroundId {
  if (explicitlyChosen) return current;
  if (world === 'cosmic') return COSMIC_DEFAULT_BACKGROUND;
  if (world === 'ocean') return OCEAN_DEFAULT_BACKGROUND;
  return BLOOM_DEFAULT_BACKGROUND;
}
