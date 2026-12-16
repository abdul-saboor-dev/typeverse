export type BackgroundId = 'forest' | 'paper' | 'noir';

export interface BackgroundTheme {
  id: BackgroundId;
  label: string;
  description: string;
  /** CSS page background */
  page: string;
  gradient: [string, string, string];
  text: string;
  muted: string;
  uiSurface: string;
  uiBorder: string;
  uiText: string;
  accent: string;
  /**
   * Artwork is restricted to two hues per background: one flower hue
   * (with a deeper shade of the same family) and one leaf/stem hue.
   */
  flower: string;
  flowerShade: string;
  flowerInner: string;
  leaf: string;
  leafShade: string;
  stem: string;
  /** Soft atmosphere colours, kept inside the theme's own hue family. */
  glow: string;
  vignette: string;
  grain: string;
  mote: string;
  swatch: string;
  /** Environment treatment: each background is a place, not a colour. */
  environment: 'forest-edge' | 'paper-print' | 'noir-stage';
  silhouette: string;
  frame: string;
  dew: string;
}

/**
 * Background themes are deliberately independent from world themes.
 * A world decides what grows and how it behaves; a background decides
 * the environment and remaps colour roles for readable contrast.
 */
export const BACKGROUNDS: Record<BackgroundId, BackgroundTheme> = {
  forest: {
    id: 'forest',
    label: 'Forest',
    description: 'Deep green botanical night',
    page: 'radial-gradient(120% 90% at 50% 42%, #123524 0%, #0b281b 55%, #071c12 100%)',
    gradient: ['#123524', '#0b281b', '#071c12'],
    text: '#f7efdb',
    muted: 'rgba(247, 239, 219, 0.72)',
    uiSurface: 'rgba(8, 30, 20, 0.94)',
    uiBorder: 'rgba(247, 239, 219, 0.22)',
    uiText: '#f7efdb',
    accent: '#e8a13c',
    flower: '#e86a5e',
    flowerShade: '#c94f47',
    flowerInner: '#f3b8a6',
    leaf: '#6fae6a',
    leafShade: '#4c8550',
    stem: '#5d9a5f',
    glow: 'rgba(232, 161, 60, 0.16)',
    vignette: 'rgba(2, 12, 7, 0.42)',
    grain: '#f7efdb',
    mote: '#f3d9a4',
    swatch: 'linear-gradient(135deg, #123524, #071c12)',
    environment: 'forest-edge',
    silhouette: '#04150d',
    frame: 'rgba(247, 239, 219, 0.16)',
    dew: '#cfe8d8',
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    description: 'Warm cream botanical print',
    page: 'radial-gradient(120% 90% at 50% 42%, #faf3e3 0%, #f4ead6 55%, #eee0c6 100%)',
    gradient: ['#faf3e3', '#f4ead6', '#eee0c6'],
    text: '#2c3524',
    muted: 'rgba(44, 53, 36, 0.72)',
    uiSurface: 'rgba(255, 251, 240, 0.96)',
    uiBorder: 'rgba(44, 53, 36, 0.22)',
    uiText: '#2c3524',
    accent: '#b84a39',
    flower: '#c7503f',
    flowerShade: '#a53e30',
    flowerInner: '#e5a58f',
    leaf: '#5d8a5a',
    leafShade: '#42663f',
    stem: '#4f7a4c',
    glow: 'rgba(199, 80, 63, 0.10)',
    vignette: 'rgba(92, 66, 38, 0.20)',
    grain: '#6b5636',
    mote: '#b84a39',
    swatch: 'linear-gradient(135deg, #faf3e3, #eee0c6)',
    environment: 'paper-print',
    silhouette: '#d9c49a',
    frame: 'rgba(92, 66, 38, 0.34)',
    dew: '#7fa3a0',
  },
  noir: {
    id: 'noir',
    label: 'Noir',
    description: 'Black stage, luminous blooms',
    page: 'radial-gradient(120% 90% at 50% 42%, #17171d 0%, #0b0b0f 55%, #050506 100%)',
    gradient: ['#17171d', '#0b0b0f', '#050506'],
    text: '#f6efe3',
    muted: 'rgba(246, 239, 227, 0.7)',
    uiSurface: 'rgba(13, 13, 17, 0.94)',
    uiBorder: 'rgba(246, 239, 227, 0.22)',
    uiText: '#f6efe3',
    accent: '#e8a13c',
    flower: '#e35d7a',
    flowerShade: '#c2435f',
    flowerInner: '#f2b3c1',
    leaf: '#4fae8d',
    leafShade: '#357a63',
    stem: '#43967a',
    glow: 'rgba(227, 93, 122, 0.14)',
    vignette: 'rgba(0, 0, 0, 0.52)',
    grain: '#f6efe3',
    mote: '#f2b3c1',
    swatch: 'linear-gradient(135deg, #1d1d24, #050506)',
    environment: 'noir-stage',
    silhouette: '#000000',
    frame: 'rgba(246, 239, 227, 0.14)',
    dew: '#d8e6ea',
  },
};

export const BACKGROUND_ORDER: BackgroundId[] = ['forest', 'paper', 'noir'];

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value === 'forest' || value === 'paper' || value === 'noir';
}
