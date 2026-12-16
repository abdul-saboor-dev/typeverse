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

/**
 * Background themes are independent from world themes. A world decides
 * what grows and how it behaves; a background is a flat palette that
 * remaps colour roles for readable contrast. Ten palettes, original
 * values, each checked for type and chrome contrast on its stage.
 * Rose noir is the default: black stage, white type, red roses,
 * blue vines.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  'rose-noir': {
    id: 'rose-noir',
    label: 'Rose noir',
    description: 'Black stage, red roses, blue vines',
    page: '#000000',
    text: '#ffffff',
    muted: 'rgba(255, 255, 255, 0.74)',
    uiBorder: 'rgba(255, 255, 255, 0.4)',
    uiText: '#ffffff',
    flower: '#ff1400',
    contour: '#ffb4a8',
    vine: '#3257ff',
    dotFlower: '#ff1400',
    dotVine: '#3257ff',
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    description: 'Warm paper, red roses, blue vines',
    page: '#f6efe3',
    text: '#141414',
    muted: 'rgba(20, 20, 20, 0.74)',
    uiBorder: 'rgba(20, 20, 20, 0.42)',
    uiText: '#141414',
    flower: '#d91504',
    contour: '#ffc9b8',
    vine: '#2456d6',
    dotFlower: '#d91504',
    dotVine: '#2456d6',
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep navy, coral roses, teal vines',
    page: '#07142e',
    text: '#f4f7ff',
    muted: 'rgba(244, 247, 255, 0.76)',
    uiBorder: 'rgba(244, 247, 255, 0.42)',
    uiText: '#f4f7ff',
    flower: '#ff4d6d',
    contour: '#ffd1dc',
    vine: '#2ec4a6',
    dotFlower: '#ff4d6d',
    dotVine: '#2ec4a6',
  },
  citrus: {
    id: 'citrus',
    label: 'Citrus',
    description: 'Bright citrus, scarlet roses, green vines',
    page: '#f5e663',
    text: '#241a04',
    muted: 'rgba(36, 26, 4, 0.76)',
    uiBorder: 'rgba(36, 26, 4, 0.44)',
    uiText: '#241a04',
    flower: '#d90429',
    contour: '#ffb3c1',
    vine: '#1b6e3c',
    dotFlower: '#d90429',
    dotVine: '#1b6e3c',
  },
  orchid: {
    id: 'orchid',
    label: 'Orchid',
    description: 'Deep orchid, pink roses, mint vines',
    page: '#2a0a3a',
    text: '#fff5fb',
    muted: 'rgba(255, 245, 251, 0.76)',
    uiBorder: 'rgba(255, 245, 251, 0.42)',
    uiText: '#fff5fb',
    flower: '#ff7ab6',
    contour: '#ffe0ef',
    vine: '#5ee0b8',
    dotFlower: '#ff7ab6',
    dotVine: '#5ee0b8',
  },
  moss: {
    id: 'moss',
    label: 'Moss',
    description: 'Deep moss green, coral roses, bright vines',
    page: '#0a2a1c',
    text: '#ffffff',
    muted: 'rgba(255, 255, 255, 0.76)',
    uiBorder: 'rgba(255, 255, 255, 0.4)',
    uiText: '#ffffff',
    flower: '#ff5a3c',
    contour: '#ffc9b8',
    vine: '#57cc7a',
    dotFlower: '#ff5a3c',
    dotVine: '#57cc7a',
  },
  tomato: {
    id: 'tomato',
    label: 'Tomato',
    description: 'Tomato red, cream roses, deep green vines',
    page: '#b42318',
    text: '#ffffff',
    muted: 'rgba(255, 255, 255, 0.82)',
    uiBorder: 'rgba(255, 255, 255, 0.48)',
    uiText: '#ffffff',
    flower: '#ffe8a3',
    contour: '#b42318',
    vine: '#041f16',
    dotFlower: '#ffe8a3',
    dotVine: '#041f16',
  },
  butter: {
    id: 'butter',
    label: 'Butter',
    description: 'Soft butter, magenta roses, green vines',
    page: '#f9e7b8',
    text: '#2b1d05',
    muted: 'rgba(43, 29, 5, 0.76)',
    uiBorder: 'rgba(43, 29, 5, 0.44)',
    uiText: '#2b1d05',
    flower: '#c2185b',
    contour: '#f8bbd0',
    vine: '#2f6b3a',
    dotFlower: '#c2185b',
    dotVine: '#2f6b3a',
  },
  blush: {
    id: 'blush',
    label: 'Blush',
    description: 'Pale blush, crimson roses, green vines',
    page: '#fbe4e6',
    text: '#35131c',
    muted: 'rgba(53, 19, 28, 0.76)',
    uiBorder: 'rgba(53, 19, 28, 0.44)',
    uiText: '#35131c',
    flower: '#d90429',
    contour: '#ffc2cc',
    vine: '#1f6f4a',
    dotFlower: '#d90429',
    dotVine: '#1f6f4a',
  },
  mono: {
    id: 'mono',
    label: 'Mono',
    description: 'Near black, white roses, grey vines',
    page: '#111111',
    text: '#ffffff',
    muted: 'rgba(255, 255, 255, 0.76)',
    uiBorder: 'rgba(255, 255, 255, 0.42)',
    uiText: '#ffffff',
    flower: '#f5f5f5',
    contour: '#8a8a8a',
    vine: '#9a9a9a',
    dotFlower: '#f5f5f5',
    dotVine: '#9a9a9a',
  },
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
