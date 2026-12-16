import { range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Ocean: one connected tide weaves through the word.
 *
 * Bloom has a runner vine and Cosmic has constellation spans.
 * Ocean earns the same depth with a current: a seeded tide
 * enters from a curl, threads the glyphs at changing heights,
 * passes behind some letters and in front of others, carries
 * foam nodes, and leaves through a second curl. Hero reef
 * forms grow from tide nodes at letter edges, alternating
 * depth, instead of one small ornament pasted by every letter.
 * A space ends the current cleanly. Only a trailing space
 * leaves foam and bubbles waiting in the calm gap.
 *
 * Everything is seeded by seed, character index and character,
 * so appending a letter never reshuffles letters or reef forms
 * already on stage. The current path itself extends, exactly
 * like Bloom's runner and Cosmic's constellation.
 */

export type OceanReefKind = 'coral' | 'shell' | 'seaweed';
/** Kept for older imports; bubbles are atmosphere now, not a form. */
export type OceanOrnamentKind = OceanReefKind | 'bubbles';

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
  /** 0 far water to 1 near water: bubble parallax and bob depth. */
  depth: number;
  /** Where the connected tide threads this glyph. */
  tideNode: Point;
}

export interface OceanReefForm {
  id: string;
  characterIndex: number;
  kind: OceanReefKind;
  /** Root on, or reaching from, a tide node at a glyph edge. */
  root: Point;
  /** Hero scale in scene units, roughly one x-height. */
  size: number;
  rotation: number;
  /** Seeded asymmetry so no two forms share one silhouette. */
  bend: number;
  depth: number;
  layer: 'back' | 'front';
  above: boolean;
  tone: 0 | 1 | 2;
  delay: number;
  phase: number;
}

export interface OceanCurrentSegment {
  path: string;
  layer: 'back' | 'front';
  fromIndex: number;
  toIndex: number;
}

export interface OceanWave {
  id: string;
  /** Full connected tide through one word on one line. */
  path: string;
  /** Lower translucent tide ribbon under the word. */
  ribbonPath: string;
  /** Fainter echo line under the ribbon. */
  echoPath: string;
  /** Alternating weave segments. Front segments cross letters. */
  segments: OceanCurrentSegment[];
  nodes: Point[];
  foam: { x: number; y: number; r: number; phase: number }[];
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

export interface OceanCaustic {
  x: number;
  y: number;
  rx: number;
  phase: number;
  /** Branching light arcs, not flat light pads. */
  paths: string[];
}

export interface OceanScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  letters: OceanLetter[];
  reef: OceanReefForm[];
  waves: OceanWave[];
  bubbles: OceanBubble[];
  caustics: OceanCaustic[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);

/** Lower tide ribbon sits this far under the baseline. */
export const OCEAN_WAVE_DROP = X_HEIGHT * 0.46;

const REEF_PATTERN: OceanReefKind[] = ['coral', 'shell', 'seaweed'];

function tideNodeFor(anchor: CharacterAnchor, seed: number): Point {
  const rng = rngFor(['ocean-tide-node', seed, anchor.index, anchor.char]);
  // A four-step shelf rhythm: low counter, mid glyph, near
  // baseline, upper counter. The tide visibly threads type
  // instead of underlining it, while glyph centres stay open.
  const shelf = [0.38, 0.72, 0.18, 0.88][anchor.index % 4];
  return {
    x: anchor.x + range(rng, -0.16, 0.16) * anchor.width,
    y: anchor.y - X_HEIGHT * (shelf + range(rng, -0.05, 0.05)),
  };
}

function generateLetters(anchors: CharacterAnchor[], seed: number): OceanLetter[] {
  const letters: OceanLetter[] = [];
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
    const rng = rngFor(['ocean-letter', seed, anchor.index, anchor.char]);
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
      depth: Math.min(1, 0.28 + (anchor.index % 3) * 0.27 + range(rng, 0, 0.16)),
      tideNode: tideNodeFor(anchor, seed),
    });
  }
  return letters;
}

/**
 * Hero reef forms on every second letter. Fewer, larger and
 * rooted at glyph edges, with back forms behind type and front
 * forms overlapping only an edge. That is the Bloom rose and
 * Cosmic planet grammar translated into reef material.
 */
function generateReef(letters: OceanLetter[], seed: number): OceanReefForm[] {
  const forms: OceanReefForm[] = [];
  for (const letter of letters) {
    if (letter.characterIndex % 2 !== 0 && letters.length > 1) continue;
    const slot = Math.floor(letter.characterIndex / 2);
    const rng = rngFor(['ocean-reef', seed, letter.characterIndex, letter.char]);
    const kind = REEF_PATTERN[(slot + (seed % 3)) % REEF_PATTERN.length];
    const above = slot % 2 === 0;
    const side = slot % 4 < 2 ? -1 : 1;
    const depth = Math.min(1, 0.34 + (slot % 3) * 0.24 + range(rng, 0, 0.14));
    const hero = slot % 4 === 0;
    forms.push({
      id: `ocean-reef-${seed}-${letter.characterIndex}`,
      characterIndex: letter.characterIndex,
      kind,
      root: {
        x: letter.anchor.x + side * letter.width * range(rng, 0.34, 0.52),
        // Below forms still grow upward from a lower reef shelf.
        // Flipping them made coral read as roots and seaweed as
        // icicles in the first v56 render.
        y: letter.anchor.y + (above
          ? -X_HEIGHT * range(rng, 0.72, 0.92)
          : X_HEIGHT * range(rng, 1.16, 1.34)),
      },
      size: X_HEIGHT * range(rng, 0.8, 1.04) * (hero ? 1.13 : 1) * (0.88 + depth * 0.18) * (slot % 3 === 1 ? 0.92 : 1),
      rotation: side * range(rng, 3, 13) + range(rng, -4, 4),
      bend: range(rng, -1, 1),
      depth,
      layer: slot % 3 === 1 ? 'front' : 'back',
      above,
      tone: (slot % 3) as 0 | 1 | 2,
      delay: Math.min(letter.characterIndex, 14) * 70 + 180,
      phase: range(rng, 0, Math.PI * 2),
    });
  }
  return forms;
}

function smoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${f(points[0].x)} ${f(points[0].y)}`;
  let path = `M ${f(points[0].x)} ${f(points[0].y)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    path += ` C ${f(c1.x)} ${f(c1.y)}, ${f(c2.x)} ${f(c2.y)}, ${f(p2.x)} ${f(p2.y)}`;
  }
  return path;
}

function segmentPath(points: Point[], index: number): string {
  const p0 = points[Math.max(0, index - 1)];
  const p1 = points[index];
  const p2 = points[index + 1];
  const p3 = points[Math.min(points.length - 1, index + 2)];
  const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
  const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
  return `M ${f(p1.x)} ${f(p1.y)} C ${f(c1.x)} ${f(c1.y)}, ${f(c2.x)} ${f(c2.y)}, ${f(p2.x)} ${f(p2.y)}`;
}

function ribbonPath(points: Point[], drop: number): string {
  const lower = points.map((point) => ({ x: point.x, y: point.y + drop }));
  const upper = smoothPath(points);
  const lowerReverse = smoothPath([...lower].reverse()).replace(/^M/, 'L');
  return `${upper} ${lowerReverse} Z`;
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
    const baseline = first.anchor.y;
    const rng = rngFor(['ocean-current', seed, first.characterIndex]);
    const start: Point = {
      x: first.anchor.x - first.width * 0.78,
      y: baseline - X_HEIGHT * range(rng, 0.12, 0.34),
    };
    const curlIn: Point = {
      x: first.anchor.x - first.width * 0.58,
      y: baseline - X_HEIGHT * range(rng, 0.48, 0.72),
    };
    const end: Point = {
      x: last.anchor.x + last.width * 0.82,
      y: baseline - X_HEIGHT * range(rng, 0.1, 0.3),
    };
    const curlOut: Point = {
      x: last.anchor.x + last.width * 0.62,
      y: baseline - X_HEIGHT * range(rng, 0.44, 0.68),
    };
    const nodes = [start, curlIn, ...run.map((letter) => letter.tideNode), curlOut, end];
    const segments: OceanCurrentSegment[] = [];
    for (let i = 0; i < nodes.length - 1; i += 1) {
      // Whole segments alternate layer. A front segment crosses
      // the next glyph edge; the following segment slips behind.
      segments.push({
        path: segmentPath(nodes, i),
        layer: i % 2 === 1 ? 'front' : 'back',
        fromIndex: run[Math.max(0, Math.min(run.length - 1, i - 1))].characterIndex,
        toIndex: run[Math.max(0, Math.min(run.length - 1, i))].characterIndex,
      });
    }
    const ribbonTop = run.map((letter, i) => ({
      x: letter.anchor.x,
      y: baseline + OCEAN_WAVE_DROP + Math.sin(i * 1.7 + seed) * 5,
    }));
    const ribbonPoints = [
      { x: start.x + 18, y: baseline + OCEAN_WAVE_DROP + 4 },
      ...ribbonTop,
      { x: end.x - 18, y: baseline + OCEAN_WAVE_DROP + 2 },
    ];
    const foam = nodes.slice(1, -1).map((node, i) => ({
      x: node.x + range(rng, -7, 7),
      y: node.y + range(rng, -6, 6),
      r: range(rng, 2.6, 5.6) * (i % 3 === 0 ? 1.25 : 1),
      phase: range(rng, 0, Math.PI * 2),
    }));
    waves.push({
      id: `ocean-wave-${seed}-${first.characterIndex}`,
      path: smoothPath(nodes),
      ribbonPath: ribbonPath(ribbonPoints, X_HEIGHT * 0.16),
      echoPath: wavePath(
        start.x + 24,
        end.x - 24,
        baseline + OCEAN_WAVE_DROP + X_HEIGHT * 0.34,
        range(rng, 0, 2),
      ),
      segments,
      nodes,
      foam,
      fromIndex: first.characterIndex,
      toIndex: last.characterIndex,
      calmGap,
      gapAt: calmGap ? { x: end.x + X_HEIGHT * 0.3, y: baseline - X_HEIGHT * 0.2 } : null,
    });
    run = [];
  };
  anchors.forEach((anchor, i) => {
    const letter = byIndex.get(anchor.index);
    if (!letter) {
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

/** Layered bubbles: far pinpoints, mid pearls, near foreground.
 * Capped so low-end phones stay smooth. */
function generateBubbles(seed: number, contentWidth: number, lineCount: number): OceanBubble[] {
  if (contentWidth <= 0) return [];
  const rng = rngFor(['ocean-bubbles', seed]);
  const height = (lineCount - 1) * MOBILE_LINE_HEIGHT;
  const count = Math.min(54, 24 + Math.round(contentWidth / 46));
  return Array.from({ length: count }, () => {
    const depth = range(rng, 0.08, 1);
    return {
      x: range(rng, -X_HEIGHT * 1.7, contentWidth + X_HEIGHT * 1.7),
      y: range(rng, -X_HEIGHT * 2.8, height + X_HEIGHT * 2),
      radius: 2 + depth * depth * 15,
      phase: range(rng, 0, 1),
      depth,
    };
  }).sort((a, b) => a.depth - b.depth);
}

function generateCaustics(
  seed: number,
  contentWidth: number,
  lineCount: number,
): OceanCaustic[] {
  if (contentWidth <= 0) return [];
  const rng = rngFor(['ocean-caustics', seed]);
  const count = Math.min(7, 3 + Math.round(contentWidth / 320));
  return Array.from({ length: count }, () => {
    const x = range(rng, -40, contentWidth + 40);
    const y = (lineCount - 1) * MOBILE_LINE_HEIGHT + X_HEIGHT * range(rng, 0.92, 1.72);
    const rx = range(rng, 76, 168);
    const paths = Array.from({ length: 2 }, (_, i) => {
      const yy = y + (i - 0.5) * rx * 0.13;
      const bend = range(rng, -0.12, 0.12) * rx;
      return `M ${f(x - rx)} ${f(yy)} C ${f(x - rx * 0.45)} ${f(yy - rx * 0.16 + bend)},`
        + ` ${f(x + rx * 0.18)} ${f(yy + rx * 0.15 - bend)}, ${f(x + rx)} ${f(yy - rx * 0.05)}`;
    });
    return { x, y, rx, phase: range(rng, 0, Math.PI * 2), paths };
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
  const reef = generateReef(letters, seed);
  const waves = generateWaves(anchors, letters, seed);
  const lineCount = anchors.length
    ? Math.max(...anchors.map((anchor) => anchor.y)) / MOBILE_LINE_HEIGHT + 1
    : 1;
  const contentWidth = anchors.reduce(
    (widest, anchor) => Math.max(widest, anchor.x + anchor.width / 2), 0,
  );

  return {
    text,
    seed,
    fontSize: 220,
    anchors,
    letters,
    reef,
    waves,
    bubbles: generateBubbles(seed, contentWidth, lineCount),
    caustics: generateCaustics(seed, contentWidth, lineCount),
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function oceanGrowthIds(scene: OceanScene): string[] {
  return [
    ...scene.letters.map((letter) => letter.id),
    ...scene.reef.map((form) => form.id),
    ...scene.waves.map((wave) => wave.id),
  ];
}

/** Drag current pull: near letters drift with the water, reef
 * forms lean less, far letters barely move, release springs. */
export function currentPull(point: Point, current: Point | null, strength = 1): Point {
  if (!current) return { x: 0, y: 0 };
  const dx = current.x - point.x;
  const dy = current.y - point.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const pull = 58 * Math.exp(-dist / 430) * strength;
  return { x: (dx / dist) * pull, y: (dy / dist) * pull };
}
