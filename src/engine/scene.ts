import { range, rngFor } from './rng';

export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 900;

/**
 * Bloom is generated in a fixed-size local coordinate system. The whole
 * garden (letters + plants) is fitted to the viewport with one transform,
 * so appending a character never changes the size or identity of the
 * plants that are already growing.
 */
export const BASE_FONT_SIZE = 220;
export const X_HEIGHT = BASE_FONT_SIZE * 0.48;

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
}

export interface FlowerSpec {
  /** Flower centre, relative to the plant base. */
  x: number;
  y: number;
  diameter: number;
  rotation: number;
  delay: number;
  layer: 'back' | 'front';
  /** Deterministic irregular lobe radii, as fractions of the flower radius. */
  lobes: number[];
  /** 0 = primary flower hue, 1 = alternate shade of the same hue family. */
  shade: 0 | 1;
}

export interface BudSpec {
  x: number;
  y: number;
  length: number;
  rotation: number;
  delay: number;
  shade: 0 | 1;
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
  /** Front-layer portion of the stem (the part that weaves over the glyph). */
  stemFrontPath: string | null;
  tendrilPath: string;
  flower: FlowerSpec | null;
  bud: BudSpec | null;
  leaves: LeafSpec[];
  /** Sampled stem points in local scene coordinates, for pruning hit-tests. */
  hitPoints: Point[];
  phase: number;
  swayDuration: number;
}

export interface RunnerSegment {
  id: string;
  fromIndex: number;
  toIndex: number;
  path: string;
  layer: 'back' | 'front';
  hitPoints: Point[];
}

export interface BloomScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  plants: PlantSystem[];
  runners: RunnerSegment[];
  /** Local-coordinate bounds of the whole garden, used for fitting. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const NARROW = new Set("iljI.,'!|:;()[]{}");
const WIDE = new Set('mwMW@%&');
const ASCENDERS = new Set('bdfhkltBDFHKLT0123456789');
const DESCENDERS = new Set('gjpqyQ');

export function characterWidthFactor(char: string): number {
  if (char === ' ') return 0.35;
  if (NARROW.has(char)) return 0.29;
  if (WIDE.has(char)) return 0.88;
  if (/[A-Z]/.test(char)) return 0.68;
  if (/[0-9]/.test(char)) return 0.56;
  return 0.53;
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

/** The sub-curve of a cubic from t0 to 1 (de Casteljau), for front stem weave. */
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
 * A tendril leaving the stem and curling into a 1–1.5 turn spiral.
 * Points are relative to the plant base.
 */
function tendrilPath(start: Point, direction: -1 | 1, side: number, rng: () => number): string {
  const reach = range(rng, 0.2, 0.33) * X_HEIGHT;
  const curlCentre: Point = {
    x: start.x + side * reach,
    y: start.y + direction * range(rng, 0.02, 0.16) * X_HEIGHT,
  };
  const turns = range(rng, 1.05, 1.5);
  const startAngle = Math.atan2(start.y - curlCentre.y, start.x - curlCentre.x);
  const sweep = direction * side * turns * Math.PI * 2;
  const radius = Math.hypot(start.x - curlCentre.x, start.y - curlCentre.y);
  const steps = 26;
  let path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)}`;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    // Ease into the curl so the tendril leaves the stem smoothly.
    const angle = startAngle + sweep * t * t * (3 - 2 * t);
    const r = radius * (1 - 0.78 * t);
    const x = curlCentre.x + Math.cos(angle) * r;
    const y = curlCentre.y + Math.sin(angle) * r;
    path += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return path;
}

function generatePlant(anchor: CharacterAnchor, seed: number): PlantSystem {
  const rng = rngFor(['bloom-plant', seed, anchor.index, anchor.char]);

  // Alternate above the x-height / below the baseline along the word.
  // Descenders mostly grow up and ascenders get more below-baseline growth
  // so flowers sit beside tall glyphs instead of covering them.
  let direction: -1 | 1 = (anchor.index + (seed % 2)) % 2 === 0 ? -1 : 1;
  if (DESCENDERS.has(anchor.char) && rng() < 0.8) direction = -1;
  if (ASCENDERS.has(anchor.char) && direction === -1 && rng() < 0.15) direction = 1;

  const side = rng() < 0.5 ? -1 : 1;
  const base: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.18, 0.38),
    y: direction === -1 ? -X_HEIGHT * range(rng, 0.08, 0.3) : -X_HEIGHT * range(rng, 0.02, 0.16),
  };

  const hasFlower = rng() < 0.72;
  const flowerDiameter = range(rng, 0.55, 0.95) * X_HEIGHT;
  const headCentre: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.05, 0.5),
    y: direction === -1
      ? -X_HEIGHT * range(rng, 1.08, 1.38)
      : X_HEIGHT * range(rng, 0.68, 0.98),
  };
  // The stem ends at the flower's attachment edge, not its centre.
  const attach: Point = {
    x: headCentre.x - side * flowerDiameter * 0.12,
    y: headCentre.y - direction * flowerDiameter * (hasFlower ? 0.42 : 0.3),
  };

  const bow = side * range(rng, 0.08, 0.24) * X_HEIGHT;
  const p0: Point = { x: 0, y: 0 };
  const p3: Point = { x: attach.x - base.x, y: attach.y - base.y };
  const p1: Point = { x: bow * 0.4, y: p3.y * 0.34 };
  const p2: Point = { x: p3.x - bow * 0.55, y: p3.y * 0.72 };

  const stemPath = cubicPath(p0, p1, p2, p3);
  const stemFrontPath = rng() < 0.55 ? cubicTail(p0, p1, p2, p3, range(rng, 0.45, 0.65)) : null;
  const hitPoints = Array.from({ length: 8 }, (_, i) => {
    const point = cubicPoint(p0, p1, p2, p3, i / 8);
    return { x: base.x + point.x, y: base.y + point.y };
  });

  const tendrilStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.42, 0.62));
  const tendril = tendrilPath(tendrilStart, direction, -side, rng);

  const leafCount = rng() < 0.45 ? 3 : 2;
  const leaves: LeafSpec[] = Array.from({ length: leafCount }, (_, i) => {
    const t = 0.3 + (i / Math.max(1, leafCount - 1)) * 0.52 + range(rng, -0.04, 0.04);
    const point = cubicPoint(p0, p1, p2, p3, Math.min(0.9, t));
    const leafSide = i % 2 === 0 ? side : -side;
    return {
      id: `leaf-${anchor.index}-${i}`,
      x: point.x,
      y: point.y,
      length: range(rng, 0.35, 0.6) * X_HEIGHT,
      // Leaves point outward and slightly toward the flower head.
      rotation: leafSide * range(rng, 38, 72) + (direction === 1 ? 180 - leafSide * range(rng, 6, 26) : 0),
      delay: 150 + i * 130 + Math.floor(rng() * 70),
      layer: i === leafCount - 1 && rng() < 0.35 ? 'front' : 'back',
    };
  });

  const flower: FlowerSpec | null = hasFlower
    ? {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        diameter: flowerDiameter,
        rotation: range(rng, -24, 24),
        delay: 300 + Math.floor(rng() * 90),
        layer: rng() < 0.85 ? 'back' : 'front',
        lobes: Array.from({ length: 8 }, () => range(rng, 0.86, 1.08)),
        shade: rng() < 0.38 ? 1 : 0,
      }
    : null;

  const bud: BudSpec | null = hasFlower
    ? null
    : {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        length: range(rng, 0.3, 0.4) * X_HEIGHT,
        rotation: side * range(rng, 8, 30) + (direction === 1 ? 180 : 0),
        delay: 300 + Math.floor(rng() * 90),
        shade: rng() < 0.38 ? 1 : 0,
      };

  return {
    id: `plant-${seed}-${anchor.index}-${anchor.char}`,
    characterIndex: anchor.index,
    char: anchor.char,
    base,
    direction,
    stemPath,
    stemFrontPath,
    tendrilPath: tendril,
    flower,
    bud,
    leaves,
    hitPoints,
    phase: range(rng, 0, Math.PI * 2),
    swayDuration: range(rng, 3.6, 5),
  };
}

function generateRunner(from: CharacterAnchor, to: CharacterAnchor, seed: number): RunnerSegment {
  const rng = rngFor(['bloom-runner', seed, from.index, from.char, to.char]);
  // The runner weaves across the glyphs, alternating height and layer so it
  // passes behind one letter and in front of the next.
  const high = from.index % 2 === 0;
  const y0 = high ? -X_HEIGHT * range(rng, 0.16, 0.28) : X_HEIGHT * range(rng, -0.02, 0.05);
  const y1 = high ? X_HEIGHT * range(rng, -0.02, 0.05) : -X_HEIGHT * range(rng, 0.16, 0.28);
  const p0: Point = { x: from.x, y: y0 };
  const p3: Point = { x: to.x, y: y1 };
  const midX = (from.x + to.x) / 2;
  const p1: Point = { x: midX - (to.x - from.x) * 0.18, y: y0 + (high ? 1 : -1) * X_HEIGHT * 0.1 };
  const p2: Point = { x: midX + (to.x - from.x) * 0.18, y: y1 - (high ? 1 : -1) * X_HEIGHT * 0.1 };
  return {
    id: `runner-${seed}-${from.index}`,
    fromIndex: from.index,
    toIndex: to.index,
    path: cubicPath(p0, p1, p2, p3),
    layer: from.index % 2 === 0 ? 'front' : 'back',
    hitPoints: Array.from({ length: 7 }, (_, i) => cubicPoint(p0, p1, p2, p3, i / 6)),
  };
}

export function generateBloomScene(text: string, seed: number): BloomScene {
  const anchors = layoutText(text);
  const plants = anchors
    .filter((anchor) => anchor.char.trim().length > 0)
    .map((anchor) => generatePlant(anchor, seed));

  const runners: RunnerSegment[] = [];
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const from = anchors[i];
    const to = anchors[i + 1];
    // Spaces cut the runner: no segment touches or crosses a gap.
    if (!from.char.trim() || !to.char.trim()) continue;
    runners.push(generateRunner(from, to, seed));
  }

  const contentWidth = anchors.length
    ? anchors[anchors.length - 1].x + anchors[anchors.length - 1].width / 2
    : BASE_FONT_SIZE;
  return {
    text,
    seed,
    fontSize: BASE_FONT_SIZE,
    anchors,
    plants,
    runners,
    bounds: {
      minX: -X_HEIGHT * 0.7,
      minY: -X_HEIGHT * 1.95,
      maxX: contentWidth + X_HEIGHT * 0.7,
      maxY: X_HEIGHT * 1.45,
    },
  };
}
