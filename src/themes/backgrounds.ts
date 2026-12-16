export type BackgroundId = 'noir' | 'forest' | 'paper';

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
  /** Dark centre vein drawn on leaves. */
  vein: string;
  /** Two-tone theme dot: flower half and vine half. */
  dotFlower: string;
  dotVine: string;
}

/**
 * Background themes are independent from world themes. A world decides
 * what grows and how it behaves; a background is a flat palette that
 * remaps colour roles for readable contrast. Rose noir is the default
 * reference presentation: black stage, white type, red roses, blue vines.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  noir: {
    id: 'noir',
    label: 'Rose noir',
    description: 'Black stage, red roses, blue vines',
    page: '#000000',
    text: '#ffffff',
    muted: 'rgba(255, 255, 255, 0.72)',
    uiBorder: 'rgba(255, 255, 255, 0.38)',
    uiText: '#ffffff',
    flower: '#ff1400',
    contour: '#ffb4a8',
    vine: '#3257ff',
    vein: '#101d6b',
    dotFlower: '#ff1400',
    dotVine: '#3257ff',
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    description: 'Flat deep green, coral roses, green vines',
    page: '#0a2a1c',
    text: '#ffffff',
    muted: 'rgba(255, 255, 255, 0.74)',
    uiBorder: 'rgba(255, 255, 255, 0.38)',
    uiText: '#ffffff',
    flower: '#ff5a3c',
    contour: '#ffc9b8',
    vine: '#2fbf71',
    vein: '#0d4d2a',
    dotFlower: '#ff5a3c',
    dotVine: '#2fbf71',
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    description: 'Flat warm paper, red roses, blue vines',
    page: '#f6efe3',
    text: '#141414',
    muted: 'rgba(20, 20, 20, 0.72)',
    uiBorder: 'rgba(20, 20, 20, 0.38)',
    uiText: '#141414',
    flower: '#e01a08',
    contour: '#ffb4a8',
    vine: '#2456d6',
    vein: '#12275e',
    dotFlower: '#e01a08',
    dotVine: '#2456d6',
  },
};

export const BACKGROUND_ORDER: BackgroundId[] = ['noir', 'forest', 'paper'];

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value === 'noir' || value === 'forest' || value === 'paper';
}
