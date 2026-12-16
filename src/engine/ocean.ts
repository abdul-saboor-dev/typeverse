import { range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Ocean: the word floats on one tide line.
 *
 * Neon was deleted because glow tubes fought the elegance of
 * Bloom and Cosmic. Ocean keeps the same simple grammar with
 * calmer material: pearl serif letters, one gentle wave under
 * each word, sparse coral, shells and seaweed at the letter
 * edges, and bubbles rising behind. Nothing competes with the
 * word. A space leaves a calm gap in the tide; the next word
 * starts its own wave. Everything is seeded by seed, index and
 * character, so appending a letter never reshuffles the reef.
 */

export type OceanOrnamentKind = 'coral' | 'shell' | 'seaweed' | 'bubbles';

export interface OceanLetter {
  id: string;
  characterIndex: number;
  char: string;
  centre: Point;
  anchor: Point;
  width: number;
  wordIndex: number;
  /** Tiny seeded tilt and lift, like letters bobbing on water. */
  tilt: number;
  lift: number;
  phase: number;
  delay: number;
  ornament: OceanOrnamentKind;
  /** Ornament anchor relative to the letter anchor. */
  ornamentAt: Point;
  ornamentSize: number;
  /** True when the ornament sits above the letter, false below. */
  ornamentAbove: boolean;
}

export interface OceanWave {
  id: string;
  /** One tide line under one word on one line. */
  path: string;
  /** Fainter echo line under the main wave. */
  echoPath: string;
  fromIndex: number;
  toIndex: number;
  /** True when a trailing space left this word in a calm gap. */
  calmGap: boolean;
  gapAt: Point | null;
}

export interface OceanBubble {
  x: number;
  y: number;
  radius: number;
  phase: number;
  depth: number;
}

export interface OceanScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  letters: OceanLetter[];
  waves: OceanWave[];
  bubbles: OceanBubble[];
  /** Soft caustic light pools behind the word. */
  caustics: { x: number; y: number; rx: number; phase: number }[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);

/** Tide line sits this far under the baseline. */
export const OCEAN_WAVE_DROP = X_HEIGHT * 0.46;

const ORNAMENT_PATTERN: OceanOrnamentKind[] = [
  'coral', 'bubbles', 'shell', 'seaweed', 'bubbles', 'coral', 'shell', 'bubbles',
];

function generateLetters(anchors: CharacterAnchor[], seed: number): OceanLetter[] {
  const letters: OceanLetter[] = [];
  let wordIndex = -1;
  let inWord = false;
  let letterCount = 0;
  for (const anchor of anchors) {
    if (!anchor.char.trim()) {
      inWord = false;
      continue;
    }
    if (!inWord) {
      wordIndex += 1;
      inWord = true;
    }
    const rng = rngFor(['ocean-letter', seed, anchor.index, anchor.char]);
    const ornament = ORNAMENT_PATTERN[(letterCount + (seed % 3)) % ORNAMENT_PATTERN.length];
    const above = letterCount % 2 === 0;
    letters.push({
      id: `ocean-${seed}-${anchor.index}-${anchor.char}`,
      characterIndex: anchor.index,
      char: anchor.char,
      centre: { x: anchor.x, y: anchor.y - X_HEIGHT * 0.52 },
      anchor: { x: anchor.x, y: anchor.y },
      width: anchor.width,
      wordIndex,
      tilt: range(rng, -0.9, 0.9),
      lift: range(rng, -3, 3),
      phase: range(rng, 0, Math.PI * 2),
      delay: Math.min(anchor.index, 14) * 70,
      ornament,
      ornamentAt: {
        x: anchor.x + range(rng, -0.34, 0.34) * anchor.width,
        y: above
          ? anchor.y - X_HEIGHT * range(rng, 1.18, 1.42)
          : anchor.y + X_HEIGHT * range(rng, 0.78, 0.98),
      },
      ornamentSize: range(rng, 34, 50),
      ornamentAbove: above,
    });
    letterCount += 1;
  }
  return letters;
}

function wavePath(x1: number, x2: number, y: number, phase: number): string {
  const width = Math.max(40, x2 - x1);
  const segments = Math.max(2, Math.round(width / 150));
  const step = width / segments;
  const amp = Math.min(11, 5 + width * 0.008);
  let path = `M ${f(x1)} ${f(y)}`;
  for (let i = 0; i < segments; i += 1) {
    const sx = x1 + step * i;
    const direction = (i + Math.round(phase)) % 2 === 0 ? -1 : 1;
    path += ` C ${f(sx + step * 0.3)} ${f(y + direction * amp)},`
      + ` ${f(sx + step * 0.7)} ${f(y + direction * amp)},`
      + ` ${f(sx + step)} ${f(y)}`;
  }
  return path;
}

function generateWaves(
  anchors: CharacterAnchor[],
  letters: OceanLetter[],
  seed: number,
): OceanWave[] {
  const waves: OceanWave[] = [];
  const byIndex = new Map(letters.map((letter) => [letter.characterIndex, letter]));
  let run: OceanLetter[] = [];
  const flush = (calmGap: boolean) => {
    if (run.length === 0) return;
    const first = run[0];
    const last = run[run.length - 1];
    const y = first.anchor.y + OCEAN_WAVE_DROP;
    const x1 = first.anchor.x - first.width * 0.46;
    const x2 = last.anchor.x + last.width * 0.46;
    const rng = rngFor(['ocean-wave', seed, first.characterIndex]);
    const phase = range(rng, 0, 2);
    waves.push({
      id: `ocean-wave-${seed}-${first.characterIndex}`,
      path: wavePath(x1, x2, y, phase),
      echoPath: wavePath(x1 + 14, x2 - 14, y + X_HEIGHT * 0.22, phase + 1),
      fromIndex: first.characterIndex,
      toIndex: last.characterIndex,
      calmGap,
      gapAt: calmGap ? { x: x2 + X_HEIGHT * 0.34, y: y - X_HEIGHT * 0.18 } : null,
    });
    run = [];
  };
  anchors.forEach((anchor, i) => {
    const letter = byIndex.get(anchor.index);
    if (!letter) {
      // A space between words is a calm gap. Only a trailing
      // space leaves bubbles waiting where the next word lands.
      const moreLetters = anchors.slice(i + 1).some((a) => a.char.trim());
      flush(!moreLetters);
      return;
    }
    if (run.length > 0 && run[run.length - 1].anchor.y !== letter.anchor.y) {
      flush(false);
    }
    run.push(letter);
  });
  flush(false);
  return waves;
}

/** Sparse rising bubbles behind the word. Capped low so the
 * stage stays calm and low-end phones stay smooth. */
function generateBubbles(seed: number, contentWidth: number, lineCount: number): OceanBubble[] {
  if (contentWidth <= 0) return [];
  const rng = rngFor(['ocean-bubbles', seed]);
  const height = (lineCount - 1) * MOBILE_LINE_HEIGHT;
  const count = Math.min(42, 18 + Math.round(contentWidth / 52));
  return Array.from({ length: count }, () => {
    const depth = range(rng, 0.15, 1);
    return {
      x: range(rng, -X_HEIGHT * 1.4, contentWidth + X_HEIGHT * 1.4),
      y: range(rng, -X_HEIGHT * 2.6, height + X_HEIGHT * 1.8),
      radius: 3 + depth * 10,
      phase: range(rng, 0, 1),
      depth,
    };
  });
}

export function generateOceanScene(
  text: string,
  seed: number,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
): OceanScene {
  const anchors = layoutText(text, widths, maxLineWidth);
  const letters = generateLetters(anchors, seed);
  const waves = generateWaves(anchors, letters, seed);
  const lineCount = anchors.length
    ? Math.max(...anchors.map((anchor) => anchor.y)) / MOBILE_LINE_HEIGHT + 1
    : 1;
  const contentWidth = anchors.reduce(
    (widest, anchor) => Math.max(widest, anchor.x + anchor.width / 2), 0,
  );
  const rng = rngFor(['ocean-caustics', seed]);
  const caustics = contentWidth > 0
    ? Array.from({ length: Math.min(7, 3 + Math.round(contentWidth / 340)) }, () => ({
      x: range(rng, -40, contentWidth + 40),
      y: (lineCount - 1) * MOBILE_LINE_HEIGHT + X_HEIGHT * range(rng, 0.9, 1.7),
      rx: range(rng, 70, 150),
      phase: range(rng, 0, Math.PI * 2),
    }))
    : [];

  return {
    text,
    seed,
    fontSize: 220,
    anchors,
    letters,
    waves,
    bubbles: generateBubbles(seed, contentWidth, lineCount),
    caustics,
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function oceanGrowthIds(scene: OceanScene): string[] {
  return [
    ...scene.letters.map((letter) => letter.id),
    ...scene.waves.map((wave) => wave.id),
  ];
}

/** Drag current pull: letters near the drag drift with it a
 * little, far letters barely move, and release springs back.
 * Pure, so the drag feel is testable without a browser. */
export function currentPull(point: Point, current: Point | null, strength = 1): Point {
  if (!current) return { x: 0, y: 0 };
  const dx = current.x - point.x;
  const dy = current.y - point.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const pull = 52 * Math.exp(-dist / 420) * strength;
  return { x: (dx / dist) * pull, y: (dy / dist) * pull };
}
