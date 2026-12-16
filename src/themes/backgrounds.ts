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
  flowers: string[];
  flowerCentres: string[];
  leaves: string[];
  vine: string;
  pollen: string;
  shadow: string;
  swatch: string;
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
    page: 'radial-gradient(120% 90% at 50% 38%, #17452f 0%, #0d2b1f 48%, #06170f 100%)',
    gradient: ['#17452f', '#0d2b1f', '#06170f'],
    text: '#fff6df',
    muted: 'rgba(255, 246, 223, 0.72)',
    uiSurface: 'rgba(7, 28, 19, 0.72)',
    uiBorder: 'rgba(255, 246, 223, 0.22)',
    uiText: '#fff6df',
    accent: '#f2c14e',
    flowers: ['#ef6f6c', '#f49ac1', '#f2c14e', '#ff9e6d', '#e8b4d8'],
    flowerCentres: ['#fff3c4', '#7c2d3e', '#fff8e1'],
    leaves: ['#7fb069', '#4c956c', '#a7c957', '#2d6a4f'],
    vine: '#8fbf7f',
    pollen: 'rgba(255, 224, 138, 0.85)',
    shadow: 'rgba(0, 0, 0, 0.35)',
    swatch: 'linear-gradient(135deg, #17452f, #071a12)',
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    description: 'Warm cream botanical print',
    page: 'radial-gradient(120% 90% at 50% 38%, #fff8e8 0%, #f6ecd9 52%, #eadfc6 100%)',
    gradient: ['#fff8e8', '#f6ecd9', '#eadfc6'],
    text: '#26331f',
    muted: 'rgba(38, 51, 31, 0.72)',
    uiSurface: 'rgba(255, 251, 240, 0.82)',
    uiBorder: 'rgba(38, 51, 31, 0.22)',
    uiText: '#26331f',
    accent: '#b84a39',
    flowers: ['#d95d5d', '#e88ca0', '#e0a526', '#dd7e4f', '#b56576'],
    flowerCentres: ['#fff3c4', '#5c2e2e', '#fff8e1'],
    leaves: ['#5a9367', '#386641', '#8ab17d', '#6a994e'],
    vine: '#527a4a',
    pollen: 'rgba(184, 74, 57, 0.55)',
    shadow: 'rgba(92, 64, 28, 0.22)',
    swatch: 'linear-gradient(135deg, #fff8e8, #eadfc6)',
  },
  noir: {
    id: 'noir',
    label: 'Noir',
    description: 'Black stage, luminous blooms',
    page: 'radial-gradient(120% 90% at 50% 38%, #1c1c22 0%, #0a0a0d 52%, #030304 100%)',
    gradient: ['#1c1c22', '#0a0a0d', '#030304'],
    text: '#fffaf0',
    muted: 'rgba(255, 250, 240, 0.7)',
    uiSurface: 'rgba(12, 12, 16, 0.76)',
    uiBorder: 'rgba(255, 250, 240, 0.22)',
    uiText: '#fffaf0',
    accent: '#ffd166',
    flowers: ['#ef476f', '#ff8fab', '#ffd166', '#f4845f', '#c77dff'],
    flowerCentres: ['#fff3c4', '#3d0c2e', '#ffffff'],
    leaves: ['#2ec4b6', '#40916c', '#74c69d', '#1b7f79'],
    vine: '#52b788',
    pollen: 'rgba(255, 209, 102, 0.9)',
    shadow: 'rgba(0, 0, 0, 0.55)',
    swatch: 'linear-gradient(135deg, #26262e, #030304)',
  },
};

export const BACKGROUND_ORDER: BackgroundId[] = ['forest', 'paper', 'noir'];

export function isBackgroundId(value: string | null): value is BackgroundId {
  return value === 'forest' || value === 'paper' || value === 'noir';
}
