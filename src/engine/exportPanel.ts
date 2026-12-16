import type { ThemeControls } from './themeControls';
import type { WorldId } from './world';

export type ExportFrameId = 'screen' | '1:1' | '4:5' | '9:16' | '16:9';
export type ExportMotionId = 'sway' | 'grow' | 'typed';

export interface ExportFrameSpec {
  id: ExportFrameId;
  label: string;
  width: number;
  height: number;
}

export const EXPORT_FRAMES: ExportFrameSpec[] = [
  { id: 'screen', label: 'Screen', width: 1920, height: 960 },
  { id: '1:1', label: '1:1', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5', width: 1080, height: 1350 },
  { id: '9:16', label: '9:16', width: 1080, height: 1920 },
  { id: '16:9', label: '16:9', width: 1920, height: 1080 },
];

export const EXPORT_MOTIONS: { id: ExportMotionId; label: string; baseSeconds: number }[] = [
  { id: 'sway', label: 'Sway', baseSeconds: 3.4 },
  { id: 'grow', label: 'Grow', baseSeconds: 6 },
  { id: 'typed', label: 'Typed', baseSeconds: 5.5 },
];

export const EXPORT_FPS = 30;
/** Still PNG renders at twice the frame spec. */
export const PNG_SCALE = 2;

export function frameSpec(id: ExportFrameId): ExportFrameSpec {
  return EXPORT_FRAMES.find((frame) => frame.id === id) ?? EXPORT_FRAMES[2];
}

/** Loop duration scales with text length around the measured
 * 12-character reference durations. */
export interface ExportMotionPace {
  pacePercent: number;
  amplitude: number;
}

/** Export loops follow stage motion: sway or drift, growth or birth. */
export function exportMotionPace(
  motion: ExportMotionId,
  world: WorldId,
  controls: ThemeControls,
): ExportMotionPace {
  if (motion === 'sway') {
    const pace = world === 'cosmic' ? controls.cosmic.drift : controls.bloom.sway;
    return { pacePercent: pace, amplitude: Math.max(0, Math.min(2, pace / 100)) };
  }
  const pace = world === 'cosmic' ? controls.cosmic.birthSpeed : controls.bloom.growthSpeed;
  const amplitude = motion === 'grow'
    ? (world === 'cosmic' ? controls.cosmic.birthSpeed : controls.bloom.bloomPop) / 100
    : 1;
  return { pacePercent: pace, amplitude: Math.max(0, Math.min(2, amplitude)) };
}

export function exportDuration(motion: ExportMotionId, text: string, pacePercent = 100): number {
  const base = EXPORT_MOTIONS.find((item) => item.id === motion)?.baseSeconds ?? 3.4;
  const chars = Math.max(1, [...text.trim()].length);
  const factor = Math.min(1.8, Math.max(0.55, chars / 12));
  return Math.round(base * factor * 100 / Math.max(25, pacePercent) * 10) / 10;
}

export interface ExportMotionFrame {
  scale: number;
  rotateDeg: number;
  translateX: number;
  translateY: number;
  opacity: number;
  /** Typed reveal fraction, 1 for other motions at settle. */
  reveal: number;
}

const easeInOut = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export function exportMotionLabel(motion: ExportMotionId, world: WorldId): string {
  if (world === 'cosmic') {
    return { sway: 'Orbit drift', grow: 'Birth', typed: 'Orbit typed' }[motion];
  }
  return { sway: 'Garden sway', grow: 'Grow', typed: 'Typed' }[motion];
}

export function exportMotionFrame(
  motion: ExportMotionId,
  progress: number,
  amplitude = 1,
  world: WorldId = 'bloom',
): ExportMotionFrame {
  const t = ((progress % 1) + 1) % 1;
  const wave = Math.sin(t * Math.PI * 2);
  switch (motion) {
    case 'sway':
      return world === 'cosmic' ? {
        scale: 1 + 0.01 * wave * amplitude,
        rotateDeg: 0.34 * amplitude * Math.sin(t * Math.PI * 2),
        translateX: 12 * amplitude * Math.cos(t * Math.PI * 2),
        translateY: 6 * amplitude * Math.sin(t * Math.PI * 2),
        opacity: 1,
        reveal: 1,
      } : {
        scale: 1 + 0.014 * wave * amplitude,
        rotateDeg: 0.55 * amplitude * Math.sin(t * Math.PI * 2 + 0.9),
        translateX: 4 * amplitude * Math.sin(t * Math.PI * 2 + 0.4),
        translateY: 6 * amplitude * Math.sin(t * Math.PI * 2 + 1.7),
        opacity: 1,
        reveal: 1,
      };
    case 'grow': {
      // Sequential reveal left to right across the first half,
      // hold full, then settle back for the loop. Six seconds at
      // twelve characters.
      const reveal = t < 0.52 ? easeInOut(t / 0.52) : 1;
      const bloom = easeInOut(clamp01(t / 0.5)) * (1 - easeInOut(clamp01((t - 0.68) / 0.32)));
      return {
        scale: 1 + (-0.04 + 0.05 * bloom) * amplitude,
        rotateDeg: world === 'cosmic' ? (-1.1 + 1.7 * bloom) * amplitude : 0.35 * bloom * amplitude,
        translateX: world === 'cosmic' ? 8 * bloom * amplitude : 2 * bloom * amplitude,
        translateY: -4 * bloom * amplitude,
        opacity: 1,
        reveal,
      };
    }
    case 'typed': {
      const reveal = t < 0.72 ? easeInOut(t / 0.72) : 1;
      return {
        // Centred and unscaled, so the reveal clip can never push
        // the artwork past any frame edge.
        scale: 1,
        rotateDeg: 0,
        translateX: 0,
        translateY: 0,
        opacity: 1,
        reveal,
      };
    }
  }
}

/**
 * Wrap text into garden lines for a frame. Portrait frames wrap
 * by words first, then by character chunks, so the garden reflows
 * inside the frame instead of shrinking to a ribbon.
 */
export function wrapForFrame(text: string, frame: ExportFrameId): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [''];
  const aspect = frameSpec(frame).width / frameSpec(frame).height;
  // Square frames wrap phrases into two large lines instead of
  // shrinking one ribbon across the middle.
  // Portrait 4:5 wraps phrases into two large lines too: one
  // ribbon across a tall frame left most of it empty.
  const maxChars = frame === '1:1' ? 7
    : aspect >= 1.6 ? 30 : aspect >= 0.95 ? 13 : aspect >= 0.75 ? 9 : 7;
  if ([...trimmed].length <= maxChars) return [trimmed];
  const lines: string[] = [];
  let current = '';
  for (const word of trimmed.split(/\s+/)) {
    if ([...word].length > maxChars) {
      if (current) lines.push(current);
      const chars = [...word];
      for (let i = 0; i < chars.length; i += maxChars) {
        lines.push(chars.slice(i, i + maxChars).join(''));
      }
      current = '';
    } else if (!current) {
      current = word;
    } else if ([...current].length + 1 + [...word].length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export type ExportSaveMode = 'loop' | 'still' | 'vector';

export function exportSaveLabel(mode: ExportSaveMode, mp4Supported = true): string {
  if (mode === 'loop') return mp4Supported ? 'Loop MP4' : 'Loop WebM';
  return mode === 'still' ? 'Still PNG' : 'Vector SVG';
}

export function exportSaveButtonLabel(mode: ExportSaveMode, mp4Supported = true): string {
  if (mode === 'loop') return mp4Supported ? 'Save MP4' : 'Save WebM';
  return mode === 'still' ? 'Save PNG' : 'Save SVG';
}

/** One-line spec, for example 1080 \u00d7 1350 \u00b7 3.4s \u00b7 30fps. */
export function exportSpecLine(
  mode: ExportSaveMode,
  frame: ExportFrameId,
  motion: ExportMotionId,
  text: string,
  pacePercent = 100,
): string {
  const spec = frameSpec(frame);
  if (mode === 'loop') {
    return `${spec.width} \u00d7 ${spec.height} \u00b7 ${exportDuration(motion, text, pacePercent).toFixed(1)}s \u00b7 ${EXPORT_FPS}fps`;
  }
  if (mode === 'still') {
    return `${spec.width * PNG_SCALE} \u00d7 ${spec.height * PNG_SCALE} \u00b7 PNG`;
  }
  return `${spec.width} \u00d7 ${spec.height} \u00b7 SVG`;
}

/**
 * Map pruned growth from the one-line stage scene into a wrapped
 * export or poster line. Export lines use derived seeds, so the
 * stage ids cannot be passed through unchanged once text wraps.
 * A pruned plant stays pruned in the file the user saves.
 */
export function mapPrunedIdsForLine(
  prunedIds: readonly string[],
  originalText: string,
  lines: readonly string[],
  lineIndex: number,
  seed: number,
): Set<string> {
  const line = lines[lineIndex] ?? '';
  const lineSeed = seed + lineIndex * 7919;
  let cursor = 0;
  let offset = 0;
  for (let i = 0; i <= lineIndex; i += 1) {
    const found = originalText.indexOf(lines[i], cursor);
    offset = found >= 0 ? [...originalText.slice(0, found)].length : cursor;
    cursor = found >= 0 ? found + lines[i].length : cursor + lines[i].length;
  }
  const lineChars = [...line];
  const mapped = new Set<string>();
  for (const id of prunedIds) {
    const plant = id.match(/^plant-\d+-(\d+)-([\s\S]+)$/);
    if (plant) {
      const local = Number(plant[1]) - offset;
      if (local >= 0 && local < lineChars.length && lineChars[local] === plant[2]) {
        mapped.add(`plant-${lineSeed}-${local}-${plant[2]}`);
      }
      continue;
    }
    const runner = id.match(/^runner-\d+-(\d+)$/);
    if (runner) {
      const local = Number(runner[1]) - offset;
      if (local >= 0 && local < lineChars.length - 1) mapped.add(`runner-${lineSeed}-${local}`);
      continue;
    }
    const tail = id.match(/^tail-\d+-(\d+)-(-?1)$/);
    if (tail) {
      const global = Number(tail[1]);
      const side = tail[2];
      if (side === '-1' && lineIndex === 0 && global === offset) {
        mapped.add(`tail-${lineSeed}-0--1`);
      }
      if (side === '1' && lineIndex === lines.length - 1
        && global === offset + lineChars.length - 1) {
        mapped.add(`tail-${lineSeed}-${lineChars.length - 1}-1`);
      }
    }
  }
  return mapped;
}
