import type { WorldId } from './world';
import { graphemeLength, graphemeUnits } from './textUnits';

export type ExportFrameId = 'screen' | '1:1' | '4:5' | '9:16' | '16:9';
export type ExportMotionId = 'sway' | 'grow' | 'typed';

export interface ExportFrameSpec {
  id: ExportFrameId;
  label: string;
  width: number;
  height: number;
}

export const EXPORT_FRAMES: ExportFrameSpec[] = [
  { id: 'screen', label: 'Wide', width: 1920, height: 960 },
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
 * 12-character reference durations. Timing is authored: nothing
 * else stretches or shrinks a saved loop. */
export function exportDuration(motion: ExportMotionId, text: string): number {
  const base = EXPORT_MOTIONS.find((item) => item.id === motion)?.baseSeconds ?? 3.4;
  const chars = Math.max(1, graphemeLength(text.trim()));
  const factor = Math.min(1.8, Math.max(0.55, chars / 12));
  return Math.round(base * factor * 10) / 10;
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
    return { sway: 'Orbit drift', grow: 'Open and settle', typed: 'Reveal' }[motion];
  }
  if (world === 'autumn') {
    return { sway: 'Leaf fall', grow: 'Open and settle', typed: 'Reveal' }[motion];
  }
  return { sway: 'Garden sway', grow: 'Open and settle', typed: 'Reveal' }[motion];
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
    case 'sway': {
      const step = Math.sin(t * Math.PI * 4 + 0.7);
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
    }
    case 'grow': {
      // Sequential reveal, hold, then wither back over the
      // last fifth so the loop seam meets blank with blank.
      const reveal = easeInOut(clamp01(t / 0.52))
        * (1 - easeInOut(clamp01((t - 0.8) / 0.2)));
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
      const reveal = easeInOut(clamp01(t / 0.62)) * (1 - easeInOut(clamp01((t - 0.8) / 0.2)));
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
 * Wrap text into garden lines for a frame. The line count is
 * chosen by the scale the frame can actually render, then the
 * lines are balanced around that count. A fixed seven-character
 * column made long square posters shrink into a narrow stack
 * with huge side margins, even though fewer, longer lines would
 * render far larger. Words never break: a long word scales
 * whole inside the frame, and only a word that cannot fit
 * even at the minimum readable scale may split, balanced.
 * At the 48-char cap that threshold is effectively
 * unreachable, which is the point. Graphemes never split.
 */
const graphemes = graphemeUnits;

function wrapWeight(unit: string): number {
  if (unit === ' ') return 0.45;
  // Wide glyphs render near double width. Counting them as
  // one character left CJK phrases small in wide frames.
  if (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/u.test(unit)) return 1.85;
  if (/[iljtfI.,'!|]/.test(unit)) return 0.5;
  if (/[mwMW]/.test(unit)) return 1.35;
  if (/\p{Lu}/u.test(unit)) return 1.18;
  return 1;
}

const wrapCache = new Map<string, string[]>();

export function wrapForFrame(text: string, frame: ExportFrameId): string[] {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (!trimmed) return [''];
  const cacheKey = `${frame}\0${trimmed}`;
  const cached = wrapCache.get(cacheKey);
  if (cached) return [...cached];
  const spec = frameSpec(frame);
  const aspect = spec.width / spec.height;
  // Short phrases keep their authored one-line or two-line
  // poster shape. Only longer text enters the scale search.
  const maxChars = frame === '1:1' ? 7
    : aspect >= 1.6 ? 30 : aspect >= 0.95 ? 13 : aspect >= 0.75 ? 9 : 7;
  const units = graphemes(trimmed);
  // Weights and prefix sums once. The partition search used to
  // slice, join, trim and re-segment every candidate line, which
  // cost over 100ms per Poster keystroke at the 48-char cap.
  const weights = units.map(wrapWeight);
  const prefix = [0];
  for (const weight of weights) prefix.push(prefix[prefix.length - 1] + weight);
  const totalWeight = prefix[units.length];
  const maxWeight = frame === '1:1' ? 8
    : aspect >= 1.6 ? 22 : aspect >= 0.75 ? 10 : 8;
  if (units.length <= maxChars && totalWeight <= maxWeight) return [trimmed];

  // A single spaceless word stays one line scaled whole
  // unless even the minimum readable scale cannot fit it in
  // this frame; only then may it split, balanced, below.
  const MIN_READABLE_SCALE = 0.12;
  const singleWord = !trimmed.includes(' ');
  if (singleWord
    && (spec.width * 0.82) / (totalWeight * 96 + 44) >= MIN_READABLE_SCALE) {
    return [trimmed];
  }
  const maySplitWords = singleWord;

  const minLineChars = aspect >= 1.6 ? 12 : frame === '9:16' ? 6 : 7;
  const maxLines = Math.max(2, Math.ceil(units.length / minLineChars));

  // Segment weight and count with spaces trimmed, arithmetically.
  const segment = (pos: number, end: number) => {
    const start = pos + (units[pos] === ' ' ? 1 : 0);
    const finish = end - (units[end - 1] === ' ' ? 1 : 0);
    if (finish <= start) return null;
    return {
      start,
      finish,
      count: finish - start,
      weight: prefix[finish] - prefix[start],
    };
  };

  const partition = (lineCount: number): { breaks: number[]; cost: number } | null => {
    const target = totalWeight / lineCount;
    const memo = new Map<string, { breaks: number[]; cost: number } | null>();
    const solve = (pos: number, linesLeft: number): { breaks: number[]; cost: number } | null => {
      const key = `${pos}:${linesLeft}`;
      if (memo.has(key)) return memo.get(key) ?? null;
      let best: { breaks: number[]; cost: number } | null = null;
      if (linesLeft === 1) {
        const seg = segment(pos, units.length);
        if (seg) best = { breaks: [], cost: (seg.weight - target) ** 2 };
      } else {
        // Leave at least one grapheme for every remaining line.
        for (let end = pos + 1; end <= units.length - linesLeft + 1; end += 1) {
          // Breaks land on spaces only. The one exception is a
          // single word too wide for the frame at the minimum
          // readable scale, handled by maySplitWords.
          if (!maySplitWords && units[end - 1] !== ' ' && units[end] !== ' ') continue;
          const seg = segment(pos, end);
          if (!seg) continue;
          const rest = solve(end, linesLeft - 1);
          if (!rest) continue;
          const breaksWord = end < units.length
            && units[end - 1] !== ' ' && units[end] !== ' ';
          const cost = (seg.weight - target) ** 2
            + (breaksWord ? 18 : 0)
            + (seg.count < 3 ? 30 : 0)
            + (seg.weight > target * 1.45 ? (seg.weight - target * 1.45) ** 2 * 2 : 0)
            + rest.cost;
          if (!best || cost < best.cost) {
            best = { breaks: [end, ...rest.breaks], cost };
          }
        }
      }
      memo.set(key, best);
      return best;
    };
    return solve(0, lineCount);
  };

  let bestLines: string[] | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let lineCount = 1; lineCount <= maxLines; lineCount += 1) {
    const candidate = partition(lineCount);
    if (!candidate) continue;
    const bounds = [0, ...candidate.breaks, units.length];
    let widest = 0;
    for (let i = 0; i < bounds.length - 1; i += 1) {
      const seg = segment(bounds[i], bounds[i + 1]);
      if (seg) widest = Math.max(widest, seg.weight);
    }
    // Mirror Poster/Export geometry: width scale against the
    // widest line, band scale against the stacked line height.
    const widthScale = (spec.width * 0.82) / (widest * 96 + 44);
    const bandHeight = spec.height
      * (lineCount === 1 ? 0.46 : lineCount === 2 ? 0.34 : Math.min(1 / lineCount, 0.3));
    const bandScale = bandHeight * (lineCount <= 2 ? 0.0051 : 0.0036);
    const raggedness = Math.sqrt(candidate.cost / lineCount);
    const score = Math.min(widthScale, bandScale)
      - raggedness * 0.004
      - (lineCount - 1) * 0.002;
    if (score > bestScore) {
      bestScore = score;
      bestLines = bounds.slice(0, -1).map((pos, i) => {
        const seg = segment(pos, bounds[i + 1]);
        return seg ? units.slice(seg.start, seg.finish).join('') : '';
      }).filter(Boolean);
    }
  }
  const result = bestLines ?? [trimmed];
  if (wrapCache.size >= 64) wrapCache.clear();
  wrapCache.set(cacheKey, result);
  return [...result];
}

export type ExportSaveMode = 'loop' | 'still' | 'vector';

export function exportSaveLabel(
  mode: ExportSaveMode,
  _mp4Supported = true,
  recorderSupported = true,
): string {
  if (mode === 'loop') {
    if (!recorderSupported) return 'Loop video';
    // MP4 is claimed, not promised: the recorder may still land
    // as WebM, and the summary says which names are possible.
    return 'Loop video';
  }
  return mode === 'still' ? 'Still PNG' : 'Vector SVG';
}

export function exportSaveButtonLabel(
  mode: ExportSaveMode,
  _mp4Supported = true,
  recorderSupported = true,
): string {
  if (mode === 'loop') {
    if (!recorderSupported) return 'Save video';
    return 'Save video';
  }
  return mode === 'still' ? 'Save PNG' : 'Save SVG';
}

/**
 * Saved files name their world, words and frame, so a downloads
 * folder full of exports stays readable. The slug is plain
 * readable: accents fold, punctuation becomes hyphens, and the
 * frame colon becomes x because Windows forbids it in names.
 */
export function exportFileStem(
  world: WorldId,
  text: string,
  frame?: ExportFrameId,
): string {
  const slug = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/, '');
  const frameSlug = frame ? `-${frame.replace(':', 'x')}` : '';
  return `typeverse-${world}${slug ? `-${slug}` : ''}${frameSlug}`;
}

/** One-line spec, for example 1080 \u00d7 1350 \u00b7 3.4s \u00b7 30fps target. */
export function exportSpecLine(
  mode: ExportSaveMode,
  frame: ExportFrameId,
  motion: ExportMotionId,
  text: string,
  options: { fps?: number; pngScale?: number } = {},
): string {
  const spec = frameSpec(frame);
  if (mode === 'loop') {
    return `${spec.width} \u00d7 ${spec.height} \u00b7 ${exportDuration(motion, text).toFixed(1)}s \u00b7 ${options.fps ?? EXPORT_FPS}fps target`;
  }
  if (mode === 'still') {
    const scale = options.pngScale ?? PNG_SCALE;
    return `${Math.round(spec.width * scale)} \u00d7 ${Math.round(spec.height * scale)} \u00b7 PNG`;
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
  sceneTailIds?: ReadonlySet<string>,
): Set<string> {
  const line = lines[lineIndex] ?? '';
  const lineSeed = seed + lineIndex * 7919;
  let cursor = 0;
  let offset = 0;
  for (let i = 0; i <= lineIndex; i += 1) {
    // Wrap collapses runs of spaces, so a line may not occur
    // literally in the original. Match with flexible spacing
    // and map by character offset, not by literal search.
    const pattern = lines[i]
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/ +/g, '\\s+');
    const match = new RegExp(pattern).exec(originalText.slice(cursor));
    const found = match ? cursor + match.index : -1;
    offset = found >= 0 ? graphemeLength(originalText.slice(0, found)) : graphemeLength(originalText.slice(0, cursor));
    cursor = found >= 0 ? found + (match?.[0].length ?? lines[i].length)
      : cursor + lines[i].length;
  }
  const lineChars = graphemeUnits(line);
  const mapped = new Set<string>();
  for (const id of prunedIds) {
    const plant = id.match(/^plant-(\d+)-(\d+)-([\s\S]+)$/);
    if (plant) {
      // A stale cut from another seed must not prune this export
      // when the stage scene itself does not carry that id.
      if (Number(plant[1]) !== seed) continue;
      const local = Number(plant[2]) - offset;
      if (local >= 0 && local < lineChars.length && lineChars[local] === plant[3]) {
        mapped.add(`plant-${lineSeed}-${local}-${plant[3]}`);
      }
      continue;
    }
    const runner = id.match(/^runner-(\d+)-(\d+)$/);
    if (runner) {
      if (Number(runner[1]) !== seed) continue;
      const local = Number(runner[2]) - offset;
      // Runner needs a same-line endpoint letter after it,
      // skipping spaces, exactly like the stage scene.
      let endpoint = local + 1;
      while (endpoint < lineChars.length && lineChars[endpoint] === ' ') endpoint += 1;
      if (local >= 0 && lineChars[local] !== ' '
        && endpoint < lineChars.length) mapped.add(`runner-${lineSeed}-${local}`);
      continue;
    }
    const tail = id.match(/^tail-(\d+)-(\d+)-(-?1)$/);
    if (tail) {
      if (Number(tail[1]) !== seed) continue;
      const global = Number(tail[2]);
      const side = tail[3];
      // Every wrapped line carries its own edge tails on stage,
      // so inner line edges map too. The generated line scene
      // is the authority on which visual edge each anchor owns:
      // RTL and mixed lines anchor tails on letters that are
      // neither local first nor local last.
      const local = global - offset;
      const candidate = `tail-${lineSeed}-${local}-${side}`;
      if (sceneTailIds ? sceneTailIds.has(candidate) || sceneTailIds.has(candidate.replace('tail-', 'gap-tail-'))
        : (side === '-1' && local === 0)
          || (side === '1' && local === lineChars.length - 1)) {
        mapped.add(candidate);
      }
    }
  }
  return mapped;
}

/** Export motions reuse the Poster per-element engine, so the
 * growth itself moves in the saved loop, not only the frame. */
export function exportElementPreset(motion: ExportMotionId): 'breathe' | 'grow-wither' | 'typed' {
  return motion === 'sway' ? 'breathe' : motion === 'grow' ? 'grow-wither' : 'typed';
}
