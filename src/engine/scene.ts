import { range, rngFor } from './rng';

export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 900;

/**
 * Bloom is generated in a fixed-size local coordinate system. The whole
 * garden (letters + plants) is fitted to the viewport with one transform,
 * so appending a character never changes the size or identity of the
 * plants that are already growing. Scale and density are locked to the
 * type: one stem system per character, never reshuffled by typing.
 */
export const BASE_FONT_SIZE = 220;
export const X_HEIGHT = BASE_FONT_SIZE * 0.48;
/** Ascender height in local units, used for the tall stage caret. */
export const ASCENDER = BASE_FONT_SIZE * 0.7;

export interface Point {
  x: number;
  y: number;
}

export interface CharacterAnchor {
  char: string;
  index: number;
  /** Centre of the glyph advance, in local scene coordinates. */
  x: number;
  /** Baseline, in local scene coordinates. */
  y: number;
  width: number;
}

export interface LeafSpec {
  id: string;
  /** Attachment point on the stem, relative to the plant base. */
  x: number;
  y: number;
  length: number;
  rotation: number;
  delay: number;
  layer: 'back' | 'front';
  phase: number;
}

export interface FlowerSpec {
  /** Flower centre, relative to the plant base. */
  x: number;
  y: number;
  /** Rose width. Roses are wider than tall, about 1.2 to 1. */
  diameter: number;
  rotation: number;
  delay: number;
  layer: 'back' | 'front';
  /** Deterministic irregular lobe radii, as fractions of the rose radius. */
  lobes: number[];
  /** How many thin contour arcs the rose carries, 2 or 3. */
  contours: number;
}

export interface BudSpec {
  x: number;
  y: number;
  length: number;
  rotation: number;
  delay: number;
  layer: 'back' | 'front';
}

export interface PlantSystem {
  id: string;
  characterIndex: number;
  char: string;
  /** Stem base in local scene coordinates, near a glyph edge. */
  base: Point;
  /** -1 grows above the x-height, +1 grows below the baseline. */
  direction: -1 | 1;
  stemPath: string;
  /** Front-layer portion of the stem, the part that weaves over the glyph. */
  stemFrontPath: string | null;
  tendrilPaths: string[];
  /** Small dot at some stem tips. */
  tipDot: Point | null;
  stemWidth: number;
  flower: FlowerSpec | null;
  bud: BudSpec | null;
  leaves: LeafSpec[];
  /** Sampled stem points in local scene coordinates, for pruning hit-tests. */
  hitPoints: Point[];
  phase: number;
  swayDuration: number;
}

export interface RunnerNode {
  id: string;
  x: number;
  y: number;
  kind: 'leaf' | 'bud';
  length: number;
  rotation: number;
  delay: number;
  phase: number;
}

export interface RunnerSegment {
  id: string;
  fromIndex: number;
  toIndex: number;
  path: string;
  /** Tail rendered in front of the glyphs on some segments, so the
   * runner weaves over and under instead of ruling a line across. */
  frontPath: string | null;
  nodes: RunnerNode[];
  stemWidth: number;
  hitPoints: Point[];
}

/** Runner extension beyond a word edge, ending in a spiral tendril curl. */
export interface RunnerTail {
  id: string;
  path: string;
  stemWidth: number;
  hitPoints: Point[];
}

export interface BloomScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  plants: PlantSystem[];
  runners: RunnerSegment[];
  tails: RunnerTail[];
  butterfly: { path: string; duration: number; delay: number; scale: number } | null;
  /** Local-coordinate bounds of the whole garden, used for fitting. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Width of the typed line itself, caret included by the caller. */
  contentWidth: number;
}

const NARROW = new Set("ilj.,'!|:;()[]{}I");
const WIDE = new Set('mwMW@%&');
const DESCENDERS = new Set('gjpqyQ');
const CAP_WIDTHS: Record<string, number> = {
  A: 0.68, B: 0.64, C: 0.66, D: 0.7, E: 0.58, F: 0.55, G: 0.72,
  H: 0.72, J: 0.5, K: 0.68, L: 0.56, N: 0.74, O: 0.74, P: 0.62,
  Q: 0.76, R: 0.66, S: 0.58, T: 0.62, U: 0.72, V: 0.68, X: 0.66,
  Y: 0.66, Z: 0.62,
};

export function characterWidthFactor(char: string): number {
  if (char === ' ') return 0.35;
  if (NARROW.has(char)) return char === 'I' ? 0.34 : 0.27;
  if (WIDE.has(char)) return char === 'M' ? 0.92 : char === 'W' ? 0.98 : 0.86;
  if (/[A-Z]/.test(char)) return CAP_WIDTHS[char] ?? 0.66;
  if (/[0-9]/.test(char)) return 0.54;
  return 0.5;
}

/**
 * Local layout: glyphs sit on a shared baseline (y = 0) at a fixed font
 * size, starting at x = 0. Nothing here depends on the total word length,
 * so existing anchors are identical when a character is appended.
 */
export function layoutText(text: string): CharacterAnchor[] {
  const anchors: CharacterAnchor[] = [];
  let cursor = 0;
  [...text].forEach((char, index) => {
    const width = characterWidthFactor(char) * BASE_FONT_SIZE;
    anchors.push({ char, index, x: cursor + width / 2, y: 0, width });
    cursor += width;
  });
  return anchors;
}

function cubicPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function cubicPath(p0: Point, p1: Point, p2: Point, p3: Point): string {
  const f = (n: number) => n.toFixed(1);
  return `M ${f(p0.x)} ${f(p0.y)} C ${f(p1.x)} ${f(p1.y)}, ${f(p2.x)} ${f(p2.y)}, ${f(p3.x)} ${f(p3.y)}`;
}

/** The sub-curve of a cubic from t0 to 1 (de Casteljau), for front weave. */
function cubicTail(p0: Point, p1: Point, p2: Point, p3: Point, t0: number): string {
  const lerp = (a: Point, b: Point): Point => ({
    x: a.x + (b.x - a.x) * t0,
    y: a.y + (b.y - a.y) * t0,
  });
  const a = lerp(p0, p1);
  const b = lerp(p1, p2);
  const c = lerp(p2, p3);
  const d = lerp(a, b);
  const e = lerp(b, c);
  const start = lerp(d, e);
  return cubicPath(start, e, c, p3);
}

/**
 * A tendril leaving a point and curling into a 1 to 1.5 turn spiral.
 * The spiral is sampled as a polyline so the curl stays smooth.
 */
function spiralPath(start: Point, centre: Point, direction: -1 | 1, side: number, rng: () => number, maxTurns = 1.3): string {
  const turns = range(rng, 1.0, maxTurns);
  const startAngle = Math.atan2(start.y - centre.y, start.x - centre.x);
  const sweep = direction * side * turns * Math.PI * 2;
  const radius = Math.hypot(start.x - centre.x, start.y - centre.y);
  const steps = 30;
  let path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)}`;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const angle = startAngle + sweep * t * t * (3 - 2 * t);
    const r = radius * (1 - 0.8 * t);
    path += ` L ${(centre.x + Math.cos(angle) * r).toFixed(1)} ${(centre.y + Math.sin(angle) * r).toFixed(1)}`;
  }
  return path;
}

function tendrilPath(start: Point, direction: -1 | 1, side: number, rng: () => number): string {
  const reach = range(rng, 0.2, 0.34) * X_HEIGHT;
  const centre: Point = {
    x: start.x + side * reach,
    y: start.y + direction * range(rng, 0.02, 0.18) * X_HEIGHT,
  };
  return spiralPath(start, centre, direction, side, rng);
}

function generatePlant(anchor: CharacterAnchor, seed: number): PlantSystem {
  const rng = rngFor(['bloom-plant', seed, anchor.index, anchor.char]);

  // Alternate above the x-height and below the baseline along the word so
  // roses frame the type instead of covering it. Descenders mostly grow
  // up, away from their own tails.
  let direction: -1 | 1 = (anchor.index + (seed % 2)) % 2 === 0 ? -1 : 1;
  if (DESCENDERS.has(anchor.char) && direction === 1 && rng() < 0.4) direction = -1;

  let side = rng() < 0.5 ? -1 : 1;
  // A space flower grows after the gap, never leaning back into it.
  if (anchor.char === ' ') side = 1;
  // Stems root near the baseline or lower x-height and travel a long
  // way, so heads sit far above the ascenders or well below the line.
  const base: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.18, 0.42),
    y: direction === -1 ? -X_HEIGHT * range(rng, 0.04, 0.3) : -X_HEIGHT * range(rng, 0.3, 0.62),
  };

  // A space grows a flower with no letter: always a rose, never a bud.
  const hasFlower = rng() < 0.86 || anchor.char === ' ';
  // Large round roses, mixed sizes, plain buds where there is no rose.
  const sizeRoll = rng();
  const flowerDiameter = (sizeRoll < 0.55 ? range(rng, 1.12, 1.5) : range(rng, 0.85, 1.12)) * X_HEIGHT;
  const headCentre: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.05, 0.62),
    y: direction === -1
      ? -X_HEIGHT * range(rng, 1.28, 1.72)
      : X_HEIGHT * range(rng, 0.72, 1.14),
  };
  // The stem ends at the head's attachment edge, not its centre.
  const attach: Point = {
    x: headCentre.x - side * flowerDiameter * 0.1,
    y: headCentre.y - direction * flowerDiameter * (hasFlower ? 0.34 : 0.22),
  };

  // One long smooth S-curve stem: control points bow to opposite
  // sides, never straight or angular.
  const bow = side * range(rng, 0.3, 0.55) * X_HEIGHT;
  const p0: Point = { x: 0, y: 0 };
  const p3: Point = { x: attach.x - base.x, y: attach.y - base.y };
  const p1: Point = { x: bow, y: p3.y * 0.3 };
  const p2: Point = { x: p3.x - bow * 0.85, y: p3.y * 0.72 };

  const stemPath = cubicPath(p0, p1, p2, p3);
  const stemFrontPath = rng() < 0.55 ? cubicTail(p0, p1, p2, p3, range(rng, 0.42, 0.62)) : null;
  const hitPoints = Array.from({ length: 9 }, (_, i) => {
    const point = cubicPoint(p0, p1, p2, p3, i / 8);
    return { x: base.x + point.x, y: base.y + point.y };
  });

  // At most one small elegant curl per stem, and not on every stem.
  const tendrilPaths: string[] = [];
  if (rng() < 0.55) {
    const tendrilStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.45, 0.68));
    tendrilPaths.push(tendrilPath(tendrilStart, direction, -side, rng));
  }

  // Three or four large leaves in pairs along the tall stem. In the
  // reference they are present at full size in the first frame, so
  // they carry no intro delay or stagger.
  const leafCount = rng() < 0.5 ? 4 : 3;
  const leaves: LeafSpec[] = Array.from({ length: leafCount }, (_, i) => {
    const t = 0.16 + (i / Math.max(1, leafCount - 1)) * 0.68 + range(rng, -0.03, 0.03);
    const point = cubicPoint(p0, p1, p2, p3, Math.min(0.92, Math.max(0.08, t)));
    const leafSide = i % 2 === 0 ? side : -side;
    return {
      id: `leaf-${anchor.index}-${i}`,
      x: point.x,
      y: point.y,
      length: range(rng, 0.55, 0.9) * X_HEIGHT,
      rotation: leafSide * range(rng, 30, 68) + (direction === 1 ? 180 - leafSide * range(rng, 4, 22) : 0),
      delay: 0,
      layer: rng() < 0.4 ? 'front' : 'back',
      phase: range(rng, 0, Math.PI * 2),
    };
  });

  const lobeCount = 7 + Math.floor(rng() * 3);
  const flower: FlowerSpec | null = hasFlower
    ? {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        diameter: flowerDiameter,
        rotation: range(rng, -20, 20),
        // The rose pop starts on the keystroke itself, from a bud dot.
        delay: 0,
        // Most roses sit in front, overlapping the letter edges.
        layer: rng() < 0.72 ? 'front' : 'back',
        lobes: Array.from({ length: lobeCount }, () => range(rng, 0.95, 1.05)),
        contours: 3,
      }
    : null;

  const bud: BudSpec | null = hasFlower
    ? null
    : {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        length: range(rng, 0.34, 0.56) * X_HEIGHT,
        rotation: side * range(rng, 8, 30) + (direction === 1 ? 180 : 0),
        delay: 0,
        layer: rng() < 0.6 ? 'front' : 'back',
      };

  const tipDot = rng() < 0.3
    ? (() => {
        const point = cubicPoint(p0, p1, p2, p3, range(rng, 0.55, 0.8));
        return { x: point.x + side * range(rng, 0.12, 0.2) * X_HEIGHT, y: point.y + direction * range(rng, 0.02, 0.1) * X_HEIGHT };
      })()
    : null;

  return {
    id: `plant-${seed}-${anchor.index}-${anchor.char}`,
    characterIndex: anchor.index,
    char: anchor.char,
    base,
    direction,
    stemPath,
    stemFrontPath,
    tendrilPaths,
    tipDot,
    stemWidth: range(rng, 3.6, 4.6),
    flower,
    bud,
    leaves,
    hitPoints,
    phase: range(rng, 0, Math.PI * 2),
    swayDuration: range(rng, 3.3, 3.9),
  };
}

function runnerPoint(anchor: CharacterAnchor, seed: number): Point {
  const rng = rngFor(['bloom-runner-point', seed, anchor.index, anchor.char]);
  // The runner threads the word near the x-height midline. Each glyph has
  // one stable height, so joined segments read as one continuous vine.
  const wave = Math.sin((anchor.index + (seed % 7)) * 2.05) * 0.2;
  return {
    // A space system starts after the gap, at its right edge, so the
    // runner into the next word never crosses the empty gap.
    x: anchor.char === ' '
      ? anchor.x + anchor.width / 2
      : anchor.x + range(rng, -0.16, 0.16) * anchor.width,
    y: (-0.44 + wave + range(rng, -0.06, 0.06)) * X_HEIGHT,
  };
}

function generateRunner(from: CharacterAnchor, to: CharacterAnchor, seed: number): RunnerSegment {
  const rng = rngFor(['bloom-runner', seed, from.index, from.char, to.char]);
  const p0 = runnerPoint(from, seed);
  const p3 = runnerPoint(to, seed);
  const dx = p3.x - p0.x;
  const bow = (from.index % 2 === 0 ? 1 : -1) * range(rng, 0.16, 0.26) * X_HEIGHT;
  const p1: Point = { x: p0.x + dx * 0.34, y: p0.y + (p3.y - p0.y) * 0.3 + bow };
  const p2: Point = { x: p0.x + dx * 0.68, y: p0.y + (p3.y - p0.y) * 0.72 + bow * 0.7 };

  const nodes: RunnerNode[] = [];
  if (rng() < 0.34) {
    const point = cubicPoint(p0, p1, p2, p3, range(rng, 0.36, 0.64));
    const kind = rng() < 0.22 ? 'bud' : 'leaf';
    const nodeSide = rng() < 0.5 ? -1 : 1;
    nodes.push({
      id: `runner-node-${from.index}`,
      x: point.x,
      y: point.y,
      kind,
      length: range(rng, kind === 'bud' ? 0.26 : 0.42, kind === 'bud' ? 0.4 : 0.62) * X_HEIGHT,
      rotation: kind === 'bud' ? nodeSide * range(rng, 8, 30) : nodeSide * range(rng, 44, 80),
      delay: 0,
      phase: range(rng, 0, Math.PI * 2),
    });
  }

  return {
    id: `runner-${seed}-${from.index}`,
    fromIndex: from.index,
    toIndex: to.index,
    path: cubicPath(p0, p1, p2, p3),
    frontPath: rng() < 0.5 ? cubicTail(p0, p1, p2, p3, range(rng, 0.4, 0.6)) : null,
    nodes,
    stemWidth: range(rng, 3.2, 4),
    hitPoints: Array.from({ length: 9 }, (_, i) => cubicPoint(p0, p1, p2, p3, i / 8)),
  };
}

/**
 * The runner does not stop at the word edges. It runs on past the first
 * and last letters and ends in a spiral curl, like a vine still growing.
 */
function generateTail(anchor: CharacterAnchor, seed: number, side: -1 | 1, beforeGap = false): RunnerTail {
  const rng = rngFor(['bloom-tail', seed, anchor.index, anchor.char, side]);
  const start = runnerPoint(anchor, seed);
  // Before a space the runner is cut and curls up short of the gap,
  // instead of trailing across it.
  const reach = beforeGap ? range(rng, 0.5, 0.62) * X_HEIGHT : range(rng, 1.0, 1.45) * X_HEIGHT;
  const curlCentre: Point = {
    x: start.x + side * reach,
    y: start.y + range(rng, -0.22, 0.1) * X_HEIGHT,
  };
  const approach: Point = {
    x: curlCentre.x - side * range(rng, 0.3, 0.42) * X_HEIGHT,
    y: curlCentre.y + range(rng, 0.12, 0.3) * X_HEIGHT,
  };
  const runPath = cubicPath(
    start,
    { x: start.x + side * reach * 0.36, y: start.y - range(rng, 0.04, 0.16) * X_HEIGHT },
    { x: approach.x - side * reach * 0.3, y: approach.y + range(rng, 0.02, 0.12) * X_HEIGHT },
    approach,
  );
  const curl = spiralPath(approach, curlCentre, 1, side, rng, 1.2);
  return {
    id: `tail-${seed}-${anchor.index}-${side}`,
    path: `${runPath} ${curl.slice(curl.indexOf('L'))}`,
    stemWidth: range(rng, 2.8, 3.5),
    hitPoints: [start, approach, curlCentre],
  };
}

export function generateBloomScene(text: string, seed: number): BloomScene {
  const anchors = layoutText(text);
  // Every character grows a plant, spaces included. A space plant is
  // anchored just after the gap: the gap itself stays empty, and a
  // fresh stem and rose start where the next word will continue.
  const plants = anchors.map((anchor) => (anchor.char === ' '
    ? generatePlant(
      { ...anchor, x: anchor.x + anchor.width * 0.62, width: BASE_FONT_SIZE * 0.5 },
      seed,
    )
    : generatePlant(anchor, seed)));

  const runners: RunnerSegment[] = [];
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const from = anchors[i];
    const to = anchors[i + 1];
    // Space cuts the runner coming into it. The space system then
    // runs on into the next word, which continues from it.
    if (!to.char.trim()) continue;
    runners.push(generateRunner(from, to, seed));
  }

  // One tail past each outer word edge. Before a space the runner
  // ends in a short curl ahead of the gap. After a space there is no
  // left tail, because the space system is already growing there.
  const tails: RunnerTail[] = [];
  anchors.forEach((anchor, i) => {
    if (!anchor.char.trim()) return;
    const prev = anchors[i - 1];
    const next = anchors[i + 1];
    if (!prev) tails.push(generateTail(anchor, seed, -1));
    if (!next) tails.push(generateTail(anchor, seed, 1));
    else if (!next.char.trim()) tails.push(generateTail(anchor, seed, 1, true));
  });

  const contentWidth = anchors.length
    ? anchors[anchors.length - 1].x + anchors[anchors.length - 1].width / 2
    : 0;

  const butterflyRng = rngFor(['bloom-butterfly', seed]);
  const butterfly = text.trim().length >= 3
    ? {
        path: `M ${(-X_HEIGHT).toFixed(1)} ${(-X_HEIGHT * 1.45).toFixed(1)} C ${(contentWidth * 0.25).toFixed(1)} ${(-X_HEIGHT * 1.95).toFixed(1)}, ${(contentWidth * 0.55).toFixed(1)} ${(-X_HEIGHT * 0.95).toFixed(1)}, ${(contentWidth * 0.78).toFixed(1)} ${(-X_HEIGHT * 1.5).toFixed(1)} C ${(contentWidth * 0.95).toFixed(1)} ${(-X_HEIGHT * 1.85).toFixed(1)}, ${(contentWidth + X_HEIGHT * 0.6).toFixed(1)} ${(-X_HEIGHT * 1.3).toFixed(1)}, ${(contentWidth + X_HEIGHT * 1.4).toFixed(1)} ${(-X_HEIGHT * 1.65).toFixed(1)}`,
        duration: range(butterflyRng, 26, 34),
        delay: range(butterflyRng, 5, 11),
        scale: range(butterflyRng, 0.42, 0.55),
      }
    : null;

  return {
    text,
    seed,
    fontSize: BASE_FONT_SIZE,
    anchors,
    plants,
    runners,
    tails,
    butterfly,
    bounds: {
      minX: -X_HEIGHT * 1.35,
      minY: -X_HEIGHT * 2.35,
      maxX: contentWidth + X_HEIGHT * 1.6,
      maxY: X_HEIGHT * 1.75,
    },
    contentWidth,
  };
}
