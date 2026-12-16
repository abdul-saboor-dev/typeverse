/**
 * Poster motion presets. Each preset is a looping transform over
 * the square garden artwork: sway, bloom scale, typing reveal,
 * wind lean, stem reach, scatter fade, butterfly visit. The
 * transform maths is pure so preview, video export and frame
 * export all move the same way.
 */
import type { ThemeControls } from './themeControls';
import type { WorldId } from './world';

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
  { id: 'breathe', label: 'Breathe', durationSeconds: 3, description: 'Gentle sway and swell' },
  { id: 'grow-wither', label: 'Grow and wither', durationSeconds: 6, description: 'Blooms open, then settle back' },
  { id: 'typed', label: 'Typed', durationSeconds: 5, description: 'Letters grow one by one' },
  { id: 'gust', label: 'Gust', durationSeconds: 4, description: 'Wind leans through the garden' },
  { id: 'reach', label: 'Reach', durationSeconds: 6, description: 'Stems stretch toward the light' },
  { id: 'scatter', label: 'Scatter', durationSeconds: 6, description: 'Petals drift and fade' },
  { id: 'visitor', label: 'Visitor', durationSeconds: 7, description: 'A butterfly calls on the roses' },
];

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

export interface PosterMotionPace {
  durationSeconds: number;
  amplitude: number;
}

/** Poster loops follow the same motion controls as the stage.
 * Duration is pace, amplitude is how far the loop travels. */
export function posterMotionPace(
  preset: PosterPresetId,
  world: WorldId,
  controls: ThemeControls,
): PosterMotionPace {
  const base = POSTER_PRESETS.find((item) => item.id === preset)?.durationSeconds ?? 3;
  const bloom = controls.bloom;
  const cosmic = controls.cosmic;
  const pace = world === 'cosmic'
    ? {
      breathe: cosmic.drift,
      'grow-wither': cosmic.birthSpeed,
      typed: cosmic.birthSpeed,
      gust: cosmic.drift,
      reach: cosmic.orbitSpeed,
      scatter: cosmic.cometSpeed,
      visitor: cosmic.cometSpeed * cosmic.visitorCall / 100,
    }[preset]
    : {
      breathe: bloom.sway,
      'grow-wither': bloom.growthSpeed,
      typed: bloom.growthSpeed,
      gust: bloom.sway,
      reach: bloom.growthSpeed,
      scatter: bloom.shed * 2,
      visitor: bloom.butterflyFlight * bloom.visitorCall / 100,
    }[preset];
  const amplitude = world === 'cosmic'
    ? {
      breathe: cosmic.drift / 100,
      'grow-wither': cosmic.birthSpeed / 100,
      typed: 1,
      gust: cosmic.drift / 100,
      reach: cosmic.orbitSpeed / 100,
      scatter: cosmic.cometSpeed / 100,
      visitor: cosmic.cometSpeed / 100 * cosmic.visitorCall / 100,
    }[preset]
    : {
      breathe: bloom.sway / 100,
      'grow-wither': bloom.bloomPop / 100,
      typed: 1,
      gust: bloom.sway / 100,
      reach: bloom.growthSpeed / 100,
      scatter: bloom.shed / 50,
      visitor: bloom.butterflyFlight / 100 * bloom.visitorCall / 100,
    }[preset];
  return {
    durationSeconds: Math.round(base * 100 / Math.max(25, pace) * 10) / 10,
    amplitude: Math.max(0, Math.min(2, amplitude)),
  };
}

const TAU = Math.PI * 2;
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeInOut = (value: number) => value * value * (3 - 2 * value);

/** Frame transform at loop progress 0 to 1. Loops cleanly: the
 * frame at 0 matches the frame at 1 for every preset. */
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
  const letters = [...text].filter((char) => char.trim()).length;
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
