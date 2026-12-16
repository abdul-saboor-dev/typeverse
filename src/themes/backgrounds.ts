export type BackgroundId =
  | 'ember-night'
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
  /** Authored signature hearth values where a palette has them.
   * Themed mode derives the same fire night from palette roles
   * for every other palette; Minimal mode renders none of it. */
  hearth?: {
    deep: string;
    smoke: string;
    glowA: string;
    glowB: string;
    ash: string;
    spark: string;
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
 * Rose noir is Bloom's minimal signature garden and Ember Night
 * is Ember's minimal signature fire night. Each is only the
 * untouched default for its world. Once a background is explicitly
 * chosen, switching world preserves that choice.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  'ember-night': {
    ...palette('ember-night', 'Ember Night', 'Fire night, amber smoke and warm ivory',
      '#170b06', '#fff4e0', '#ffb056', '#c96a2b', '#ff7a36', '#d94f1e', '#ffe7c4'),
    hearth: {
      deep: '#0d0503',
      smoke: '#2a140b',
      glowA: '#ff7a36',
      glowB: '#ffb056',
      ash: '#3a2115',
      spark: '#ffd9a0',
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
  'ember-night',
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

/** WCAG relative luminance. A plain RGB average classified
 * Tomato red as a dark page, so Themed backgrounds mixed it
 * toward black and black type fell to under 2:1 contrast.
 * Tomato is a light page for black type (over 5:1). */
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
export type ThemedHearth = NonNullable<BackgroundTheme['hearth']>;

/** Bloom's glow, soil horizon and pollen in any palette.
 * Rose noir keeps its authored values; light palettes stay close
 * to their paper colour so type contrast is never traded away. */
export function themedGarden(theme: BackgroundTheme): ThemedGarden {
  if (theme.garden) return theme.garden;
  const light = isLightColour(theme.page);
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.04) : mixHex(theme.page, '#000000', 0.52),
    horizon: light
      ? mixHex(theme.page, theme.leaf, 0.06)
      : mixHex(theme.page, theme.flowerDeep, 0.22),
    roseGlow: theme.flower,
    leafGlow: theme.vine,
    pollen: light ? mixHex(theme.flower, theme.text, 0.12) : (relativeLuminance(theme.contour) > 0.12 ? theme.contour : theme.text),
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

/** Ember's smoke, twin glows and ash floor in any palette.
 * Ember Night keeps its authored values; light palettes stay
 * close to their paper colour so type contrast holds. */
export function themedHearth(theme: BackgroundTheme): ThemedHearth {
  if (theme.hearth) return theme.hearth;
  const light = isLightColour(theme.page);
  return {
    deep: light ? mixHex(theme.page, theme.text, 0.05) : mixHex(theme.page, '#000000', 0.55),
    smoke: light ? mixHex(theme.page, theme.vine, 0.06) : mixHex(theme.page, theme.leaf, 0.24),
    glowA: theme.flower,
    // Light palettes glow warm from the flower role. The vine
    // role is blue on Paper and read as alien smudges under fire.
    glowB: light ? theme.flower : theme.vine,
    ash: light ? mixHex(theme.page, theme.flower, 0.14) : mixHex(theme.page, theme.vine, 0.26),
    spark: light ? mixHex(theme.text, theme.vine, 0.4) : (relativeLuminance(theme.contour) > 0.12 ? theme.contour : theme.text),
  };
}

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value !== null && Object.hasOwn(BACKGROUNDS, value);
}

/** Old share links used noir, forest and paper. Map them onto the
 * nearest current palette so shared gardens keep loading. */
const LEGACY_BACKGROUNDS: Record<string, BackgroundId> = {
  noir: 'rose-noir',
  forest: 'moss',
  paper: 'paper',
  // Neon Rain and Ocean were deleted. Their signature palettes
  // land on Ember Night so old links keep a dark warm stage.
  'neon-alley': 'ember-night',
  'deep-reef': 'ember-night',
};

export function resolveBackgroundId(value: string | null): BackgroundId | null {
  if (isBackgroundId(value)) return value;
  if (value !== null && Object.hasOwn(LEGACY_BACKGROUNDS, value)) return LEGACY_BACKGROUNDS[value];
  return null;
}

export const BLOOM_DEFAULT_BACKGROUND: BackgroundId = 'rose-noir';
export const COSMIC_DEFAULT_BACKGROUND: BackgroundId = 'void-nebula';
export const EMBER_DEFAULT_BACKGROUND: BackgroundId = 'ember-night';

/** Signature defaults apply only before an explicit background
 * choice. After that, world and background stay independent. */
export function backgroundForWorldSwitch(
  current: BackgroundId,
  world: 'bloom' | 'cosmic' | 'ember',
  explicitlyChosen: boolean,
): BackgroundId {
  if (explicitlyChosen) return current;
  if (world === 'cosmic') return COSMIC_DEFAULT_BACKGROUND;
  if (world === 'ember') return EMBER_DEFAULT_BACKGROUND;
  return BLOOM_DEFAULT_BACKGROUND;
}
