export type BackgroundId =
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
  /** Flat artwork hues: one flower hue, its contour tint, one vine hue. */
  flower: string;
  contour: string;
  vine: string;
  /** Two-tone theme dot: flower half and vine half. */
  dotFlower: string;
  dotVine: string;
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
  flower: string,
  contour: string,
): BackgroundTheme {
  return {
    id,
    label,
    description,
    page,
    text,
    muted: rgba(text, 0.88),
    uiBorder: rgba(text, 0.45),
    uiText: text,
    flower,
    contour,
    vine,
    dotFlower: flower,
    dotVine: vine,
  };
}

/**
 * Background themes are independent from world themes. A world decides
 * what grows and how it behaves; a background is a flat palette that
 * remaps colour roles for readable contrast. Ten palettes aligned to
 * sampled reference values (stage, type, stem, rose, contour), each
 * checked for type and chrome contrast on its stage. Rose noir is
 * the default: black stage, white type, red roses, blue vines.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  'rose-noir': palette('rose-noir', 'Rose noir', 'Black stage, red roses, blue vines',
    '#000000', '#ffffff', '#3257ff', '#ff1400', '#ffb4a8'),
  paper: palette('paper', 'Paper', 'Warm paper, scarlet roses, deep blue vines',
    '#f3eee4', '#111111', '#1c2b8f', '#ff3b1f', '#fff8ee'),
  midnight: palette('midnight', 'Midnight', 'Deep navy, coral roses, pale blue vines',
    '#0d1b4c', '#ffffff', '#9fb4ff', '#ff5a4e', '#fff3e8'),
  citrus: palette('citrus', 'Citrus', 'Dark green, orange roses, green vines',
    '#0e1a12', '#fff6e8', '#1fa463', '#ff8a00', '#fff3e0'),
  orchid: palette('orchid', 'Orchid', 'Deep orchid, magenta roses, teal vines',
    '#140a1f', '#ffffff', '#2fb8a6', '#e63cff', '#ffffff'),
  moss: palette('moss', 'Moss', 'Moss green, blush roses, bright vines',
    '#133a2a', '#f6f1e7', '#7fd18b', '#ffb7c5', '#ffffff'),
  tomato: palette('tomato', 'Tomato', 'Tomato red, cream roses, black vines',
    '#ff1400', '#000000', '#0b0b0b', '#fff1e0', '#ff1400'),
  butter: palette('butter', 'Butter', 'Butter yellow, red roses, deep green vines',
    '#ffe9a8', '#1a1a1a', '#0f5132', '#e4002b', '#fff8ee'),
  blush: palette('blush', 'Blush', 'Pale blush, crimson roses, blue vines',
    '#fad4d8', '#1a1a1a', '#274690', '#c8102e', '#ffffff'),
  mono: palette('mono', 'Mono', 'Black stage, white roses, grey vines',
    '#000000', '#ffffff', '#6e6e6e', '#f2f2f2', '#000000'),
};

export const BACKGROUND_ORDER: BackgroundId[] = [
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

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value !== null && value in BACKGROUNDS;
}

/** Old share links used noir, forest and paper. Map them onto the
 * nearest current palette so shared gardens keep loading. */
const LEGACY_BACKGROUNDS: Record<string, BackgroundId> = {
  noir: 'rose-noir',
  forest: 'moss',
  paper: 'paper',
};

export function resolveBackgroundId(value: string | null): BackgroundId | null {
  if (isBackgroundId(value)) return value;
  if (value !== null && value in LEGACY_BACKGROUNDS) return LEGACY_BACKGROUNDS[value];
  return null;
}
