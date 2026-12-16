/**
 * Poster motion presets. Each preset is a looping transform over
 * the whole square artwork, at its authored duration. Labels say
 * what the saved file does: the artwork sways, opens, reveals,
 * leans, stretches or drifts as one piece, and the Visitor loop
 * is a gentle sway in the file while the butterfly, comet or fireflies
 * appears in the preview only. The transform maths is pure so
 * preview, video export and frame export all move the same way.
 */
import type { WorldId } from './world';
import { graphemeUnits } from './textUnits';

export type PosterPresetId =
  | 'breathe'
  | 'grow-wither'
  | 'typed'
  | 'gust'
  | 'reach'
  | 'scatter'
  | 'visitor';

export interface PosterPreset {
  id: PosterPresetId;
  label: string;
  durationSeconds: number;
  description: string;
}

export const POSTER_PRESETS: PosterPreset[] = [
  { id: 'breathe', label: 'Breathe', durationSeconds: 3, description: 'Whole artwork sways and swells gently' },
  { id: 'grow-wither', label: 'Open and settle', durationSeconds: 6, description: 'Whole artwork opens, then settles back' },
  { id: 'typed', label: 'Reveal', durationSeconds: 5, description: 'Artwork reveals in reading direction' },
  { id: 'gust', label: 'Gust', durationSeconds: 4, description: 'Whole artwork leans like a gust' },
  { id: 'reach', label: 'Reach', durationSeconds: 6, description: 'Whole artwork stretches upward' },
  { id: 'scatter', label: 'Drift and fade', durationSeconds: 6, description: 'Whole artwork drifts and fades' },
  { id: 'visitor', label: 'Visitor sway', durationSeconds: 7, description: 'Visitor in preview, gentle sway in saved loop' },
];

export function resolvePosterPresetId(value: string | null): PosterPresetId | undefined {
  return POSTER_PRESETS.some((preset) => preset.id === value)
    ? value as PosterPresetId
    : undefined;
}

export interface PosterFrame {
  /** Uniform scale around the poster centre. */
  scale: number;
  scaleY: number;
  rotateDeg: number;
  skewXDeg: number;
  translateX: number;
  translateY: number;
  opacity: number;
  /** Fraction of the word revealed, 1 except for Typed. */
  reveal: number;
  /** Butterfly perch step for Visitor, 0 otherwise. */
  perchStep: number;
}

export const SETTLED_POSTER_FRAME: PosterFrame = {
  scale: 1, scaleY: 1, rotateDeg: 0, skewXDeg: 0,
  translateX: 0, translateY: 0, opacity: 1, reveal: 1, perchStep: 0,
};

const TAU = Math.PI * 2;
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeInOut = (value: number) => value * value * (3 - 2 * value);

/** Frame transform at loop progress 0 to 1. Sway-like presets
 * meet at the seam. Reveal deliberately resets to blank, and
 * Visitor perch steps restart, so those loops are authored
 * restarts rather than seamless motion. */
export function posterFrame(
  preset: PosterPresetId,
  progress: number,
  amplitude = 1,
  world: WorldId = 'bloom',
): PosterFrame {
  const t = ((progress % 1) + 1) % 1;
  const wave = Math.sin(t * TAU);
  const base: PosterFrame = {
    scale: 1, scaleY: 1, rotateDeg: 0, skewXDeg: 0,
    translateX: 0, translateY: 0, opacity: 1, reveal: 1, perchStep: 0,
  };
  if (world === 'ember') {
    // Ember poster motion rises like smoke: vertical drift leads,
    // horizontal sway follows, with a soft flicker step.
    const step = Math.sin(t * TAU * 2 + 0.7);
    switch (preset) {
      case 'breathe':
        return { ...base, scale: 1 + 0.01 * wave * amplitude, translateX: (7 * wave + 2 * step) * amplitude, translateY: 4 * amplitude * Math.sin(t * TAU + 0.8) };
      case 'grow-wither': {
        const kindle = easeInOut(clamp01(t / 0.45)) * (1 - easeInOut(clamp01((t - 0.62) / 0.38)));
        return { ...base, scale: 1 + (-0.045 + 0.085 * kindle) * amplitude, translateX: 2 * step * amplitude, opacity: 1 + (-0.22 + 0.22 * kindle) * amplitude };
      }
      case 'typed': {
        const reveal = t < 0.7 ? easeInOut(t / 0.7) : 1;
        return { ...base, reveal, translateX: 2 * step * amplitude };
      }
      case 'gust': {
        const gust = Math.max(0, Math.sin(t * TAU)) ** 2;
        return { ...base, skewXDeg: -3.4 * gust * amplitude, translateX: (14 * gust + 2 * step) * amplitude, translateY: 5 * gust * amplitude };
      }
      case 'reach': {
        const reach = easeInOut(clamp01(t / 0.55)) * (1 - easeInOut(clamp01((t - 0.7) / 0.3)));
        return { ...base, scaleY: 1 + 0.05 * reach * amplitude, translateY: -10 * reach * amplitude, translateX: 2 * step * amplitude };
      }
      case 'scatter': {
        const scatter = easeInOut(clamp01((t - 0.35) / 0.4)) * (1 - easeInOut(clamp01((t - 0.85) / 0.15)));
        return { ...base, scale: 1 + 0.04 * scatter * amplitude, translateX: (16 * scatter + 4 * step) * amplitude, translateY: 14 * scatter * amplitude, opacity: 1 - 0.4 * scatter * amplitude };
      }
      case 'visitor':
        return { ...base, scale: 1 + 0.008 * wave * amplitude, translateX: (9 * wave + 2 * step) * amplitude, perchStep: Math.floor(t * 3) };
    }
  }
  if (world === 'cosmic') {
    // Cosmic poster motion travels on an ellipse: horizontal
    // drift leads, vertical drift follows a quarter cycle later.
    const orbitX = Math.cos(t * TAU);
    const orbitY = Math.sin(t * TAU);
    switch (preset) {
      case 'breathe':
        return { ...base, scale: 1 + 0.012 * wave * amplitude, rotateDeg: 0.32 * amplitude * orbitY, translateX: 11 * amplitude * orbitX, translateY: 6 * amplitude * orbitY };
      case 'grow-wither': {
        const birth = easeInOut(clamp01(t / 0.45)) * (1 - easeInOut(clamp01((t - 0.62) / 0.38)));
        return { ...base, scale: 1 + (-0.055 + 0.105 * birth) * amplitude, rotateDeg: (-1.4 + 2.2 * birth) * amplitude, translateX: 7 * birth * amplitude, translateY: -8 * birth * amplitude, opacity: 1 + (-0.16 + 0.16 * birth) * amplitude };
      }
      case 'typed': {
        const reveal = t < 0.7 ? easeInOut(t / 0.7) : 1;
        return { ...base, reveal, scale: 1 + 0.006 * wave * amplitude, translateX: 5 * amplitude * orbitX, translateY: 3 * amplitude * orbitY };
      }
      case 'gust': {
        const wind = Math.max(0, Math.sin(t * TAU)) ** 2;
        return { ...base, skewXDeg: -2.2 * wind * amplitude, rotateDeg: 0.8 * wind * amplitude, translateX: 18 * wind * amplitude, translateY: -4 * wind * amplitude };
      }
      case 'reach': {
        const reach = easeInOut(clamp01(t / 0.55)) * (1 - easeInOut(clamp01((t - 0.7) / 0.3)));
        return { ...base, scale: 1 + 0.045 * reach * amplitude, scaleY: 1 - 0.018 * reach * amplitude, rotateDeg: -0.9 * reach * amplitude, translateX: 12 * reach * amplitude, translateY: -10 * reach * amplitude };
      }
      case 'scatter': {
        const scatter = easeInOut(clamp01((t - 0.35) / 0.4)) * (1 - easeInOut(clamp01((t - 0.85) / 0.15)));
        return { ...base, scale: 1 + 0.035 * scatter * amplitude, rotateDeg: -2.4 * scatter * amplitude, translateX: 22 * scatter * amplitude, translateY: 12 * scatter * amplitude, opacity: 1 - 0.38 * scatter * amplitude };
      }
      case 'visitor':
        return { ...base, scale: 1 + 0.009 * wave * amplitude, rotateDeg: 0.28 * amplitude * orbitY, translateX: 14 * amplitude * orbitX, translateY: 5 * amplitude * orbitY, perchStep: Math.floor(t * 3) };
    }
  }
  switch (preset) {
    case 'breathe':
      return { ...base, scale: 1 + 0.018 * wave * amplitude, rotateDeg: 0.5 * amplitude * Math.sin(t * TAU + 1.1), translateX: 4 * amplitude * Math.sin(t * TAU + 0.4), translateY: 3 * amplitude * wave };
    case 'grow-wither': {
      const bloom = easeInOut(clamp01(t / 0.45)) * (1 - easeInOut(clamp01((t - 0.62) / 0.38)));
      return { ...base, scale: 1 + (-0.06 + 0.1 * bloom) * amplitude, opacity: 1 + (-0.18 + 0.18 * bloom) * amplitude };
    }
    case 'typed': {
      // Reveal across the first 70 percent, hold, then reset.
      const reveal = t < 0.7 ? easeInOut(t / 0.7) : 1;
      return { ...base, reveal, scale: 1 + 0.008 * wave * amplitude };
    }
    case 'gust': {
      const gust = Math.max(0, Math.sin(t * TAU)) ** 2;
      return { ...base, skewXDeg: -4.5 * gust * amplitude, rotateDeg: 1.4 * gust * amplitude, translateX: 9 * gust * amplitude, translateY: -6 * gust * amplitude };
    }
    case 'reach': {
      const reach = easeInOut(clamp01(t / 0.55)) * (1 - easeInOut(clamp01((t - 0.7) / 0.3)));
      return { ...base, scaleY: 1 + 0.07 * reach * amplitude, translateY: -14 * reach * amplitude, scale: 1 + 0.015 * reach * amplitude };
    }
    case 'scatter': {
      const scatter = easeInOut(clamp01((t - 0.35) / 0.4)) * (1 - easeInOut(clamp01((t - 0.85) / 0.15)));
      return {
        ...base,
        scale: 1 + 0.05 * scatter * amplitude,
        rotateDeg: 1.8 * scatter * amplitude,
        translateY: 18 * scatter * amplitude,
        opacity: 1 - 0.45 * scatter * amplitude,
      };
    }
    case 'visitor':
      return {
        ...base,
        scale: 1 + 0.012 * wave * amplitude,
        rotateDeg: 0.35 * amplitude * Math.sin(t * TAU + 0.6),
        perchStep: Math.floor(t * 3),
      };
  }
}

/** Letters shown at a reveal fraction. Spaces reveal with the
 * letter after them so the bridge connection appears whole. */
export function revealedText(text: string, reveal: number): string {
  if (reveal >= 1) return text;
  const letters = graphemeUnits(text).filter((char) => char.trim()).length;
  if (letters === 0) return text;
  const shown = Math.max(0, Math.ceil(reveal * letters));
  let count = 0;
  let out = '';
  for (const char of text) {
    if (count >= shown) break;
    out += char;
    if (char.trim()) count += 1;
  }
  return out;
}

/** CRC-32 for the stored zip writer below. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
  /** Precomputed during capture so packing never CRCs the
   * whole frame set in one blocking call. */
  crc?: number;
}

/**
 * Minimal stored (uncompressed) zip writer for PNG frame export.
 * PNG frames barely compress further, so stored entries keep the
 * writer tiny and dependency free.
 */
export function zipStore(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (value: number) => new Uint8Array([value & 0xff, (value >> 8) & 0xff]);
  const u32 = (value: number) => new Uint8Array([
    value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff,
  ]);
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    // Compute from the bytes being written. Trusting a caller
    // supplied CRC could archive a checksum for other data.
    const crc = crc32(entry.data);
    const local = [
      u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(entry.data.length), u32(entry.data.length),
      u16(name.length), u16(0), name, entry.data,
    ];
    for (const chunk of local) {
      chunks.push(chunk);
      offset += chunk.length;
    }
    central.push(
      u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(entry.data.length), u32(entry.data.length),
      u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0),
      u32(offset - entry.data.length - name.length - 30), name,
    );
  }
  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = [
    u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(centralSize), u32(offset), u16(0),
  ];
  return new Blob([...chunks, ...central, ...end] as BlobPart[], { type: 'application/zip' });
}
