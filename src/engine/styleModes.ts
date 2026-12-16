import { resolveBackgroundId, type BackgroundId } from '../themes/backgrounds';

export type StyleMode = 'original' | 'cross-stitch' | 'thread' | 'ink' | 'crayon';

export interface StyleParams {
  /** Stitches per x-height in Cross-stitch. */
  spx: number;
  /** Crayon weight, as a fraction of x-height. */
  crw: number;
  /** Thread weight, as a fraction of x-height. */
  tw: number;
  /** Pen weight in Ink, as a fraction of x-height. URL key is pw. */
  pw: number;
}

export const STYLE_ORDER: StyleMode[] = ['original', 'cross-stitch', 'thread', 'ink', 'crayon'];

export const STYLE_LABELS: Record<StyleMode, string> = {
  original: 'Original',
  'cross-stitch': 'Cross-stitch',
  thread: 'Thread',
  ink: 'Ink',
  crayon: 'Crayon',
};

export const STYLE_GLYPHS: Record<StyleMode, string> = {
  original: 'a',
  'cross-stitch': '×',
  thread: '┄',
  ink: '✒',
  crayon: '✎',
};

export const DEFAULT_STYLE_PARAMS: StyleParams = {
  spx: 20,
  crw: 0.018,
  tw: 0.022,
  pw: 0.011,
};

export const STYLE_RANGES = {
  spx: { min: 4, max: 36, step: 0.1 },
  crw: { min: 0.018, max: 0.04, step: 0.001 },
  tw: { min: 0.009, max: 0.022, step: 0.0005 },
  pw: { min: 0.007, max: 0.018, step: 0.0005 },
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
    tw: clamp(Number.isFinite(merged.tw) ? merged.tw : DEFAULT_STYLE_PARAMS.tw,
      STYLE_RANGES.tw.min, STYLE_RANGES.tw.max),
    pw: clamp(Number.isFinite(merged.pw) ? merged.pw : DEFAULT_STYLE_PARAMS.pw,
      STYLE_RANGES.pw.min, STYLE_RANGES.pw.max),
  };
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
 * Unknown or out-of-range values clamp or reset to defaults. */
export function parseStyleUrl(search: string): StyleUrlState {
  const params = new URLSearchParams(search);
  const styleRaw = params.get('style') ?? params.get('s');
  return {
    style: isStyleMode(styleRaw) ? styleRaw : 'original',
    params: clampStyleParams({
      spx: readNumber(params, 'spx'),
      crw: readNumber(params, 'crw'),
      tw: readNumber(params, 'tw'),
      // pw is the current key. Older links used pen, so read that
      // as a fallback and let applyStyleUrl rewrite it as pw.
      pw: readNumber(params, 'pw') ?? readNumber(params, 'pen' as keyof StyleParams),
    }),
    background: resolveBackgroundId(params.get('p')),
  };
}

/** Write palette and style parameters into a URL, preserving every
 * other parameter already there. */
export function applyStyleUrl(
  baseUrl: string,
  background: BackgroundId,
  style: StyleMode,
  params: StyleParams,
): string {
  const url = new URL(baseUrl);
  const clamped = clampStyleParams(params);
  url.searchParams.set('p', background);
  url.searchParams.set('style', style);
  url.searchParams.set('spx', clamped.spx.toFixed(1));
  url.searchParams.set('crw', clamped.crw.toFixed(3));
  url.searchParams.set('tw', clamped.tw.toFixed(4));
  url.searchParams.set('pw', clamped.pw.toFixed(4));
  url.searchParams.delete('pen');
  url.searchParams.delete('bg');
  return url.toString();
}

export function hintForStyle(style: StyleMode): string {
  const verb = {
    original: 'withers',
    'cross-stitch': 'unstitches',
    thread: 'unstitches',
    ink: 'erases',
    crayon: 'rubs out',
  }[style];
  return `type to grow      space cuts      backspace ${verb}      enter clears`;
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
  /** Cross-stitch thumb sits left at spx 20 and moves right as
   * stitches grow chunkier, so ArrowRight lowers spx. */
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
    case 'thread':
      return {
        key: 'tw', label: 'Thread', ariaLabel: 'Thread weight',
        showValue: true, reversed: false,
        ...STYLE_RANGES.tw, format: (v) => v.toFixed(4),
      };
    case 'ink':
      return {
        key: 'pw', label: 'Pen', ariaLabel: 'Pen weight',
        showValue: true, reversed: false,
        ...STYLE_RANGES.pw, format: (v) => v.toFixed(4),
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
 * mirror around the range, so spx 20 rests at the left stop and
 * each ArrowRight press lowers spx by one step toward chunkier X. */
export function sliderInputValue(slider: StyleSlider, value: number): number {
  return slider.reversed ? slider.min + slider.max - value : value;
}

export function sliderParamValue(slider: StyleSlider, inputValue: number): number {
  const value = slider.reversed ? slider.min + slider.max - inputValue : inputValue;
  return Math.round(value * 10000) / 10000;
}
