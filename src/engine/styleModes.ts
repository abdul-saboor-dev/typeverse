import { resolveBackgroundId, type BackgroundId } from '../themes/backgrounds';
import { parseSlugPath, slugPathForState } from './slugs';

export type StyleMode = 'original' | 'cross-stitch' | 'crayon';

export interface StyleParams {
  /** Stitches per x-height in Cross-stitch. */
  spx: number;
  /** Crayon weight, as a fraction of x-height. */
  crw: number;
}

export const STYLE_ORDER: StyleMode[] = ['original', 'cross-stitch', 'crayon'];

export const STYLE_LABELS: Record<StyleMode, string> = {
  original: 'Original',
  'cross-stitch': 'Cross-stitch',
  crayon: 'Crayon',
};

export const STYLE_GLYPHS: Record<StyleMode, string> = {
  original: 'a',
  'cross-stitch': '×',
  crayon: '✎',
};

export const DEFAULT_STYLE_PARAMS: StyleParams = {
  spx: 20,
  crw: 0.028,
};

export const STYLE_RANGES = {
  spx: { min: 4, max: 36, step: 0.1 },
  crw: { min: 0.014, max: 0.045, step: 0.001 },
} as const;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function clampStyleParams(params: Partial<StyleParams>): StyleParams {
  const merged = { ...DEFAULT_STYLE_PARAMS, ...params };
  return {
    spx: clamp(Number.isFinite(merged.spx) ? merged.spx : DEFAULT_STYLE_PARAMS.spx,
      STYLE_RANGES.spx.min, STYLE_RANGES.spx.max),
    crw: clamp(Number.isFinite(merged.crw) ? merged.crw : DEFAULT_STYLE_PARAMS.crw,
      STYLE_RANGES.crw.min, STYLE_RANGES.crw.max),
  };
}

/** Fit scale fed to paint resolution, bucketed in 4 percent
 * steps. The exact scale moves a little on most keystrokes as
 * the phrase recentres, and a fresh paint object busts every
 * memoised sublayer even though stitch cells and crayon widths
 * barely change. Bucketing keeps paint identity stable while
 * typing; a bucket step shifts widths by at most 4 percent,
 * far below a visible re-grid. */
export function paintScale(scale: number): number {
  const safe = Math.max(0.05, scale);
  return Math.exp(Math.round(Math.log(safe) / Math.log(1.04)) * Math.log(1.04));
}

/** Crayon colour is wax, not flat paint: push palette hues
 * toward full saturation so roses and planets read solid and
 * bright even on soft pleasant stages. */
export function crayonSaturate(hex: string, amount = 0.32): string {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value) || hex.length !== 7) return hex;
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return hex;
  const delta = max - min;
  const saturation = lightness > 0.5
    ? delta / (2 - max - min) : delta / (max + min);
  const hue = max === r
    ? ((g - b) / delta + (g < b ? 6 : 0)) / 6
    : max === g ? ((b - r) / delta + 2) / 6 : ((r - g) / delta + 4) / 6;
  const nextSaturation = Math.min(1, saturation + (1 - saturation) * amount);
  const chroma = (1 - Math.abs(2 * lightness - 1)) * nextSaturation;
  const x = chroma * (1 - Math.abs(((hue * 6) % 2) - 1));
  const m = lightness - chroma / 2;
  const sector = Math.floor(hue * 6) % 6;
  const rgb = [
    [chroma, x, 0], [x, chroma, 0], [0, chroma, x],
    [0, x, chroma], [x, 0, chroma], [chroma, 0, x],
  ][sector];
  return `#${rgb.map((channel) => Math.round((channel + m) * 255)
    .toString(16).padStart(2, '0')).join('')}`;
}

/** Screen-steady crayon stroke width in local scene units.
 * crw is a fraction of the 139-unit reference x-height; the
 * 2.2 factor is what makes default read as wax at stage size
 * instead of a hairline outline (the old 1.1 at crw=min). */
export function crayonWidth(crw: number, fitScale: number): number {
  return crw * (139 / Math.max(0.2, fitScale)) * 2.2;
}

export function isStyleMode(value: string | null): value is StyleMode {
  return value !== null && (STYLE_ORDER as string[]).includes(value);
}

export interface StyleUrlState {
  style: StyleMode;
  params: StyleParams;
  background: BackgroundId | null;
}

function readNumber(params: URLSearchParams, key: keyof StyleParams): number | undefined {
  const raw = params.get(key);
  if (raw === null) return undefined;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : undefined;
}

/** Palette and style parameters from a reference-style URL.
 * Unknown or out-of-range values clamp or reset to defaults.
 * Legacy Thread and Ink links land on Original: Thread was
 * removed in v35 and the Pen/Ink style in v41, leaving Original,
 * Cross-stitch and Crayon. Their old parameters are dropped. */
export function parseStyleUrl(search: string): StyleUrlState {
  const params = new URLSearchParams(search);
  const styleRaw = params.get('style');
  const legacyStyle = params.get('s');
  return {
    // An invalid current parameter must not hide a valid legacy
    // one in a hand-edited or partially migrated link.
    style: isStyleMode(styleRaw) ? styleRaw
      : isStyleMode(legacyStyle) ? legacyStyle : 'original',
    params: clampStyleParams({
      spx: readNumber(params, 'spx'),
      crw: readNumber(params, 'crw'),
    }),
    background: resolveBackgroundId(params.get('p')),
  };
}

/** Write palette and style into a URL as slug segments,
 * preserving the world, mode, typeface and Poster segments
 * already there. Slider values stay in the query. */
export function applyStyleUrl(
  baseUrl: string,
  background: BackgroundId | null,
  style: StyleMode,
  params: StyleParams,
): string {
  const url = new URL(baseUrl);
  const clamped = clampStyleParams(params);
  const slug = parseSlugPath(url.pathname);
  const worldParam = url.searchParams.get('w');
  url.pathname = slugPathForState({
    world: slug.world ?? (worldParam === 'cosmic' ? 'cosmic' : 'bloom'),
    // Null means the palette is only a world signature default.
    // Writing it would turn that default into an explicit
    // choice after reload, changing world-switch behaviour.
    background: background ?? undefined,
    backgroundChosen: background !== null,
    backgroundMode: slug.backgroundMode,
    style,
    typeface: slug.typeface,
    mode: slug.poster ? 'poster' : 'type',
    posterPreset: slug.posterPreset,
  });
  // Defaults stay implicit, mirroring share links: a plain
  // visit keeps a clean address bar instead of slider clutter.
  if (clamped.spx === DEFAULT_STYLE_PARAMS.spx) url.searchParams.delete('spx');
  else url.searchParams.set('spx', clamped.spx.toFixed(1));
  if (clamped.crw === DEFAULT_STYLE_PARAMS.crw) url.searchParams.delete('crw');
  else url.searchParams.set('crw', clamped.crw.toFixed(3));
  for (const legacy of ['p', 'bg', 'style', 's', 'tw', 'pw', 'pen', 'w', 'bm', 'f', 'mode', 'motion']) {
    url.searchParams.delete(legacy);
  }
  return url.toString();
}

export function hintForStyle(style: StyleMode): string {
  const verb = {
    original: 'withers',
    'cross-stitch': 'unstitches',
    crayon: 'rubs out',
  }[style];
  return `type a word to grow · tap a rose · drag to prune · backspace ${verb} · enter clears`;
}

export interface StyleSlider {
  key: keyof StyleParams;
  /** Short visible label beside the slider. */
  label: string;
  /** Full accessible name for the range input. */
  ariaLabel: string;
  /** Every slider shows its numeric readout, so intensity
   * changes are visible in the pill as well as on stage. */
  showValue: boolean;
  /** Cross-stitch input is mirrored: moving right lowers spx,
   * so stitches grow chunkier in the direction of travel. */
  reversed: boolean;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}

/** The one slider each non-original style carries. Cross-stitch
 * reads reversed in the reference: fewer stitches per x-height
 * means chunkier crosses, so the slider value is the density. */
export function sliderForStyle(style: StyleMode): StyleSlider | null {
  switch (style) {
    case 'cross-stitch':
      return {
        key: 'spx', label: 'Stitch', ariaLabel: 'Stitches per x-height',
        showValue: true, reversed: true,
        ...STYLE_RANGES.spx, format: (v) => v.toFixed(1),
      };
    case 'crayon':
      return {
        key: 'crw', label: 'Crayon', ariaLabel: 'Crayon weight',
        showValue: true, reversed: false,
        ...STYLE_RANGES.crw, format: (v) => v.toFixed(3),
      };
    default:
      return null;
  }
}

/** Range input position for a parameter value. Reversed sliders
 * mirror around the range, so each ArrowRight press lowers spx
 * by one step toward chunkier X. */
export function sliderInputValue(slider: StyleSlider, value: number): number {
  return slider.reversed ? slider.min + slider.max - value : value;
}

export function sliderParamValue(slider: StyleSlider, inputValue: number): number {
  const value = slider.reversed ? slider.min + slider.max - inputValue : inputValue;
  return Math.round(value * 10000) / 10000;
}
