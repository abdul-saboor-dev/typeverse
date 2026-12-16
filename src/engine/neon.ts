import { range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Neon Rain v54: the word itself is the sign.
 *
 * The first build hung a tiny outlined icon-sign off every letter
 * and left the type plain white, so the eye got clutter instead
 * of a sign. This rebuild removes the icons entirely. Each letter
 * is a bent glass tube: a coloured glow layer, a saturated tube
 * layer and a hot near-white core, all drawn from the glyph. One
 * tone lights a whole word, the next word takes the second tone,
 * and a single underline tube runs under each word like a real
 * shop sign. Two thin cables hang the sign board, sparse rain
 * falls behind it, and the puddle below catches vertical streaks
 * of the letter colours instead of a muddy mirrored word.
 *
 * A space ends the underline tube with a small end cap; the next
 * word starts a fresh tube in the other tone. Everything is
 * seeded by seed, index and character, so appending a letter
 * never reshuffles letters already lit.
 */

export interface NeonLetter {
  id: string;
  characterIndex: number;
  char: string;
  /** Glyph centre, for tap targeting and spark bursts. */
  centre: Point;
  anchor: Point;
  width: number;
  /** 0 lights the first word, 1 the second, alternating. */
  tone: 0 | 1;
  wordIndex: number;
  /** Tiny seeded tilt so the tube feels hand-bent, not typeset. */
  tilt: number;
  /** Baseline jitter in local units, kept under 3. */
  lift: number;
  /** Only a rare letter buzzes; the rest hold steady. */
  flicker: 'steady' | 'buzz';
  phase: number;
  delay: number;
}

export interface NeonRail {
  id: string;
  /** Underline tube under one word on one line. */
  path: string;
  tone: 0 | 1;
  fromIndex: number;
  toIndex: number;
  /** End-cap spark points at both tube ends. */
  caps: [Point, Point];
  /** True when a trailing space cut this word's tube. */
  cutBySpace: boolean;
}

export interface NeonBoard {
  /** Sign board bounds for one line of text. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Cable anchor points along the board top edge. Only the top
   * board hangs; lower boards would drag cables through the sign
   * above them. */
  cables: Point[];
  /** Tone of the first word on this line, for the board edge. */
  tone: 0 | 1;
}

export interface RainDrop {
  x: number;
  y: number;
  length: number;
  phase: number;
  depth: number;
}

export interface NeonScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  letters: NeonLetter[];
  rails: NeonRail[];
  boards: NeonBoard[];
  rain: RainDrop[];
  /** Puddle ripple rings under the sign. */
  ripples: { x: number; y: number; rx: number; phase: number }[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);

/** Underline tube sits this far under the baseline. */
export const NEON_RAIL_DROP = X_HEIGHT * 0.42;

function generateLetters(anchors: CharacterAnchor[], seed: number): NeonLetter[] {
  const letters: NeonLetter[] = [];
  let wordIndex = -1;
  let inWord = false;
  for (const anchor of anchors) {
    if (!anchor.char.trim()) {
      inWord = false;
      continue;
    }
    if (!inWord) {
      wordIndex += 1;
      inWord = true;
    }
    const rng = rngFor(['neon-letter', seed, anchor.index, anchor.char]);
    letters.push({
      id: `neon-${seed}-${anchor.index}-${anchor.char}`,
      characterIndex: anchor.index,
      char: anchor.char,
      centre: { x: anchor.x, y: anchor.y - X_HEIGHT * 0.52 },
      anchor: { x: anchor.x, y: anchor.y },
      width: anchor.width,
      tone: (wordIndex % 2) as 0 | 1,
      wordIndex,
      tilt: range(rng, -1.1, 1.1),
      lift: range(rng, -2.5, 2.5),
      // Roughly one letter in nine buzzes, never the first.
      flicker: anchor.index > 0 && rng() < 0.11 ? 'buzz' : 'steady',
      phase: range(rng, 0, Math.PI * 2),
      delay: Math.min(anchor.index, 14) * 70,
    });
  }
  return letters;
}

function generateRails(
  anchors: CharacterAnchor[],
  letters: NeonLetter[],
  seed: number,
): NeonRail[] {
  const rails: NeonRail[] = [];
  const byIndex = new Map(letters.map((letter) => [letter.characterIndex, letter]));
  let run: NeonLetter[] = [];
  const flush = (cutBySpace: boolean) => {
    if (run.length === 0) return;
    const first = run[0];
    const last = run[run.length - 1];
    const y = first.anchor.y + NEON_RAIL_DROP;
    const x1 = first.anchor.x - first.width * 0.42;
    const x2 = last.anchor.x + last.width * 0.42;
    // A gentle hand-bent sag, a few units over the whole word.
    const sag = Math.min(10, (x2 - x1) * 0.012);
    rails.push({
      id: `neon-rail-${seed}-${first.characterIndex}`,
      path: `M ${f(x1)} ${f(y)} Q ${f((x1 + x2) / 2)} ${f(y + sag * 2)} ${f(x2)} ${f(y)}`,
      tone: first.tone,
      fromIndex: first.characterIndex,
      toIndex: last.characterIndex,
      caps: [{ x: x1, y }, { x: x2, y }],
      cutBySpace,
    });
    run = [];
  };
  anchors.forEach((anchor, i) => {
    const letter = byIndex.get(anchor.index);
    if (!letter) {
      // A space between words simply ends the tube. Only a
      // trailing space leaves it cut and sparking.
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
  return rails;
}

function generateBoards(anchors: CharacterAnchor[], letters: NeonLetter[]): NeonBoard[] {
  const lines = new Map<number, CharacterAnchor[]>();
  for (const anchor of anchors) {
    if (!anchor.char.trim()) continue;
    const line = lines.get(anchor.y) ?? [];
    line.push(anchor);
    lines.set(anchor.y, line);
  }
  return [...lines.entries()].map(([y, line], lineIndex) => {
    const left = Math.min(...line.map((a) => a.x - a.width / 2));
    const right = Math.max(...line.map((a) => a.x + a.width / 2));
    const padX = X_HEIGHT * 0.62;
    const top = y - X_HEIGHT * 1.72;
    const height = X_HEIGHT * 2.62;
    const x = left - padX;
    const width = (right - left) + padX * 2;
    return {
      x,
      y: top,
      width,
      height,
      cables: lineIndex === 0
        ? [{ x: x + width * 0.14, y: top }, { x: x + width * 0.86, y: top }]
        : [],
      tone: letters.find((letter) => letter.anchor.y === y)?.tone ?? 0,
    };
  });
}

/** Sparse rain behind the sign. The first build drew up to 190
 * scratchy streaks over everything; half that count, shorter and
 * dimmer, reads as weather instead of noise. */
function generateRain(seed: number, contentWidth: number, lineCount: number): RainDrop[] {
  if (contentWidth <= 0) return [];
  const rng = rngFor(['neon-rain', seed]);
  const height = (lineCount - 1) * MOBILE_LINE_HEIGHT;
  const count = Math.min(84, 34 + Math.round(contentWidth / 26));
  return Array.from({ length: count }, () => {
    const depth = range(rng, 0.15, 1);
    return {
      x: range(rng, -X_HEIGHT * 1.6, contentWidth + X_HEIGHT * 1.6),
      y: range(rng, -X_HEIGHT * 3.2, height + X_HEIGHT * 2.2),
      length: 16 + depth * 34,
      phase: range(rng, 0, 1),
      depth,
    };
  });
}

export function generateNeonScene(
  text: string,
  seed: number,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
): NeonScene {
  const anchors = layoutText(text, widths, maxLineWidth);
  const letters = generateLetters(anchors, seed);
  const rails = generateRails(anchors, letters, seed);
  const boards = generateBoards(anchors, letters);
  const lineCount = anchors.length
    ? Math.max(...anchors.map((anchor) => anchor.y)) / MOBILE_LINE_HEIGHT + 1
    : 1;
  const contentWidth = anchors.reduce(
    (widest, anchor) => Math.max(widest, anchor.x + anchor.width / 2), 0,
  );
  const rng = rngFor(['neon-ripples', seed]);
  const ripples = contentWidth > 0
    ? Array.from({ length: Math.min(10, 4 + Math.round(contentWidth / 220)) }, () => ({
      x: range(rng, -20, contentWidth + 20),
      y: (lineCount - 1) * MOBILE_LINE_HEIGHT + X_HEIGHT * range(rng, 1.5, 2.1),
      rx: range(rng, 18, 40),
      phase: range(rng, 0, Math.PI * 2),
    }))
    : [];

  return {
    text,
    seed,
    fontSize: 220,
    anchors,
    letters,
    rails,
    boards,
    rain: generateRain(seed, contentWidth, lineCount),
    ripples,
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function neonGrowthIds(scene: NeonScene): string[] {
  return [
    ...scene.letters.map((letter) => letter.id),
    ...scene.rails.map((rail) => rail.id),
  ];
}

/** Electric slash pull: letters near the drag lean toward it a
 * little and spark, far letters barely move. Gentler than the
 * first build so the word never tears apart. Pure, so the drag
 * feel is testable without a browser. */
export function slashPull(point: Point, slash: Point | null, strength = 1): Point {
  if (!slash) return { x: 0, y: 0 };
  const dx = slash.x - point.x;
  const dy = slash.y - point.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const pull = 64 * Math.exp(-dist / 380) * strength;
  return { x: (dx / dist) * pull, y: (dy / dist) * pull };
}
