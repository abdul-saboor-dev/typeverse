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
  /** Seeded per-glyph life: tiny baseline shift and tilt, legibility-safe. */
  baselineOffset: number;
  rotation: number;
}

export interface LeafSpec {
  id: string;
  /** Attachment point on the stem, relative to the plant base. */
  x: number;
  y: number;
  length: number;
  width: number;
  rotation: number;
  delay: number;
  layer: 'back' | 'front';
  shade: 0 | 1;
  phase: number;
  flutterDuration: number;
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
  /** Front-layer portion of the stem (the part that weaves over the glyph). */
  stemFrontPath: string | null;
  tendrilPaths: string[];
  stemWidth: number;
  stemOpacity: number;
  flower: FlowerSpec | null;
  bud: BudSpec | null;
  /** Small secondary bud on a short branch, present on some plants. */
  companionStemPath: string | null;
  companionBud: BudSpec | null;
  leaves: LeafSpec[];
  dew: DewSpec[];
  seedPod: SeedPodSpec | null;
  seedPodStemPath: string | null;
  /** Sampled stem points in local scene coordinates, for pruning hit-tests. */
  hitPoints: Point[];
  phase: number;
  swayDuration: number;
}

export interface DewSpec { x: number; y: number; radius: number; delay: number; }

export interface SeedPodSpec {
  x: number; y: number; length: number; rotation: number; delay: number;
}

export interface DistantLeaf {
  id: string; x: number; y: number; length: number; width: number;
  rotation: number; opacity: number; phase: number; flutterDuration: number;
}

export interface RunnerNode {
  id: string;
  x: number;
  y: number;
  kind: 'leaf' | 'bud';
  length: number;
  width: number;
  rotation: number;
  delay: number;
  shade: 0 | 1;
  phase: number;
  flutterDuration: number;
}

export interface RunnerSegment {
  id: string;
  fromIndex: number;
  toIndex: number;
  path: string;
  /** Tail rendered in front of the glyphs so the runner visibly weaves. */
  frontPath: string;
  layer: 'back' | 'front';
  nodes: RunnerNode[];
  stemWidth: number;
  opacity: number;
  hitPoints: Point[];
}

export interface BloomScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  plants: PlantSystem[];
  runners: RunnerSegment[];
  distantLeaves: DistantLeaf[];
  butterfly: { path: string; duration: number; delay: number; scale: number } | null;
  ambientPetals: Array<{ id: string; x: number; y: number; size: number; rotation: number; duration: number; delay: number }>;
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
export function layoutText(text: string, seed = 0): CharacterAnchor[] {
  const anchors: CharacterAnchor[] = [];
  let cursor = 0;
  [...text].forEach((char, index) => {
    const width = characterWidthFactor(char) * BASE_FONT_SIZE;
    const life = rngFor(['bloom-glyph-life', seed, index, char]);
    anchors.push({
      char, index, x: cursor + width / 2, y: 0, width,
      baselineOffset: char.trim() ? range(life, -3.2, 3.2) : 0,
      rotation: char.trim() ? range(life, -0.85, 0.85) : 0,
    });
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
  const reach = range(rng, 0.24, 0.42) * X_HEIGHT;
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
  // A strict alternating rhythm keeps every short word balanced above and
  // below the type. Only descenders occasionally break it, so a word such
  // as "bloom" can never end up with every flower hanging underneath.
  let direction: -1 | 1 = (anchor.index + (seed % 2)) % 2 === 0 ? -1 : 1;
  if (DESCENDERS.has(anchor.char) && direction === 1 && rng() < 0.35) direction = -1;

  const side = rng() < 0.5 ? -1 : 1;
  const base: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.26, 0.46),
    y: (direction === -1 ? -X_HEIGHT * range(rng, 0.16, 0.42) : -X_HEIGHT * range(rng, 0.04, 0.22)) + anchor.baselineOffset,
  };

  const hasFlower = rng() < 0.74;
  const flowerDiameter = range(rng, 0.62, 1.0) * X_HEIGHT;
  // Heads embrace the glyph: overlapping its top/shoulder when growing up,
  // or its baseline edge when growing down, rather than floating away.
  const headCentre: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.14, 0.56),
    y: direction === -1
      ? -X_HEIGHT * range(rng, 0.9, 1.16)
      : X_HEIGHT * range(rng, 0.4, 0.66),
  };
  // The stem ends at the flower's attachment edge, not its centre.
  const attach: Point = {
    x: headCentre.x - side * flowerDiameter * 0.12,
    y: headCentre.y - direction * flowerDiameter * (hasFlower ? 0.42 : 0.3),
  };

  const bow = side * range(rng, 0.12, 0.3) * X_HEIGHT;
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
  const tendrilPaths = [tendrilPath(tendrilStart, direction, -side, rng)];
  if (rng() < 0.58) {
    const secondStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.2, 0.4));
    tendrilPaths.push(tendrilPath(secondStart, direction, side, rng));
  }

  const leafCount = rng() < 0.48 ? 4 : 3;
  const leaves: LeafSpec[] = Array.from({ length: leafCount }, (_, i) => {
    const t = 0.16 + (i / Math.max(1, leafCount - 1)) * 0.7 + range(rng, -0.035, 0.035);
    const point = cubicPoint(p0, p1, p2, p3, Math.min(0.92, Math.max(0.08, t)));
    const leafSide = i % 2 === 0 ? side : -side;
    // One generous leaf, the rest stepping down in size for a planted feel.
    const sizeScale = i === 1 ? range(rng, 0.52, 0.68) : range(rng, 0.3, 0.52);
    return {
      id: `leaf-${anchor.index}-${i}`,
      x: point.x,
      y: point.y,
      length: sizeScale * X_HEIGHT,
      width: range(rng, 0.19, 0.3),
      rotation: leafSide * range(rng, 34, 74) + (direction === 1 ? 180 - leafSide * range(rng, 4, 24) : 0),
      delay: 235 + i * 108 + Math.floor(rng() * 75),
      layer: i === leafCount - 1 && rng() < 0.48 ? 'front' : 'back',
      shade: i % 2 === 0 ? 0 : 1,
      phase: range(rng, 0, Math.PI * 2),
      flutterDuration: range(rng, 3.1, 5.2),
    };
  });

  // A small companion bud on a short branch gives some plants a second
  // focal point without adding another full flower.
  let companionStemPath: string | null = null;
  let companionBud: BudSpec | null = null;
  if (rng() < 0.46) {
    const branchT = range(rng, 0.5, 0.72);
    const branchStart = cubicPoint(p0, p1, p2, p3, branchT);
    const branchSide = -side;
    const budCentre: Point = {
      x: branchStart.x + branchSide * range(rng, 0.3, 0.48) * X_HEIGHT,
      y: branchStart.y + direction * range(rng, 0.18, 0.34) * X_HEIGHT,
    };
    const branchEnd: Point = { x: budCentre.x, y: budCentre.y - direction * 0.08 * X_HEIGHT };
    companionStemPath = cubicPath(
      branchStart,
      { x: branchStart.x + branchSide * 0.14 * X_HEIGHT, y: branchStart.y + direction * 0.04 * X_HEIGHT },
      { x: branchEnd.x - branchSide * 0.12 * X_HEIGHT, y: branchEnd.y - direction * 0.1 * X_HEIGHT },
      branchEnd,
    );
    companionBud = {
      x: budCentre.x,
      y: budCentre.y,
      length: range(rng, 0.24, 0.36) * X_HEIGHT,
      rotation: branchSide * range(rng, 10, 34) + (direction === 1 ? 180 : 0),
      delay: 620 + Math.floor(rng() * 110),
      shade: rng() < 0.45 ? 1 : 0,
      layer: rng() < 0.3 ? 'front' : 'back',
    };
    hitPoints.push({ x: base.x + budCentre.x, y: base.y + budCentre.y });
  }

  const flower: FlowerSpec | null = hasFlower
    ? {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        diameter: flowerDiameter,
        rotation: range(rng, -24, 24),
        delay: 545 + Math.floor(rng() * 105),
        layer: rng() < 0.82 ? 'back' : 'front',
        lobes: Array.from({ length: 8 }, () => range(rng, 0.86, 1.08)),
        shade: rng() < 0.38 ? 1 : 0,
      }
    : null;

  const bud: BudSpec | null = hasFlower
    ? null
    : {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        length: range(rng, 0.34, 0.46) * X_HEIGHT,
        rotation: side * range(rng, 8, 30) + (direction === 1 ? 180 : 0),
        delay: 545 + Math.floor(rng() * 105),
        shade: rng() < 0.38 ? 1 : 0,
        layer: 'back',
      };

  // Dew gathers on a leaf edge or the flower rim on some plants. It is a
  // morning-garden detail, kept tiny so it never competes with the type.
  const dew: DewSpec[] = [];
  if (rng() < 0.52) {
    const host = leaves[Math.floor(rng() * leaves.length)];
    dew.push({
      x: host.x + range(rng, -0.08, 0.08) * X_HEIGHT,
      y: host.y - host.length * range(rng, 0.35, 0.7),
      radius: range(rng, 3.4, 5.6),
      delay: 760 + Math.floor(rng() * 160),
    });
    if (rng() < 0.4) {
      dew.push({
        x: headCentre.x - base.x + range(rng, -0.24, 0.24) * X_HEIGHT,
        y: headCentre.y - base.y + direction * range(rng, 0.18, 0.34) * X_HEIGHT,
        radius: range(rng, 2.8, 4.6),
        delay: 860 + Math.floor(rng() * 160),
      });
    }
  }

  // An occasional seed pod on its own short stalk: the garden going to
  // seed beside the blooms, one per few letters at most.
  let seedPod: SeedPodSpec | null = null;
  let seedPodStemPath: string | null = null;
  if (rng() < 0.2) {
    const podStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.3, 0.5));
    const podSide = rng() < 0.5 ? -1 : 1;
    const podCentre: Point = {
      x: podStart.x + podSide * range(rng, 0.34, 0.5) * X_HEIGHT,
      y: podStart.y + direction * range(rng, 0.1, 0.26) * X_HEIGHT,
    };
    seedPodStemPath = cubicPath(
      podStart,
      { x: podStart.x + podSide * 0.16 * X_HEIGHT, y: podStart.y },
      { x: podCentre.x - podSide * 0.14 * X_HEIGHT, y: podCentre.y - direction * 0.08 * X_HEIGHT },
      { x: podCentre.x, y: podCentre.y - direction * 0.1 * X_HEIGHT },
    );
    seedPod = {
      x: podCentre.x,
      y: podCentre.y,
      length: range(rng, 0.34, 0.46) * X_HEIGHT,
      rotation: podSide * range(rng, 14, 38) + (direction === 1 ? 180 : 0),
      delay: 680 + Math.floor(rng() * 140),
    };
  }

  return {
    id: `plant-${seed}-${anchor.index}-${anchor.char}`,
    characterIndex: anchor.index,
    char: anchor.char,
    base,
    direction,
    stemPath,
    stemFrontPath,
    tendrilPaths,
    stemWidth: range(rng, 3.7, 4.7),
    stemOpacity: range(rng, 0.84, 0.97),
    flower,
    bud,
    companionStemPath,
    companionBud,
    leaves,
    dew,
    seedPod,
    seedPodStemPath,
    hitPoints,
    phase: range(rng, 0, Math.PI * 2),
    swayDuration: range(rng, 3.6, 5),
  };
}

function runnerPoint(anchor: CharacterAnchor, seed: number): Point {
  const rng = rngFor(['bloom-runner-point', seed, anchor.index, anchor.char]);
  // Each glyph has one stable runner height. Neighbouring heights differ
  // gently, so joined segments read as one organic wave rather than a
  // zigzag graph line.
  const wave = Math.sin((anchor.index + (seed % 7)) * 1.35) * 0.11;
  return {
    x: anchor.x + range(rng, -0.16, 0.16) * anchor.width,
    y: (-0.14 + wave + range(rng, -0.04, 0.04)) * X_HEIGHT,
  };
}

function generateRunner(from: CharacterAnchor, to: CharacterAnchor, seed: number): RunnerSegment {
  const rng = rngFor(['bloom-runner', seed, from.index, from.char, to.char]);
  const p0 = runnerPoint(from, seed);
  const p3 = runnerPoint(to, seed);
  const dx = p3.x - p0.x;
  const bow = (from.index % 2 === 0 ? 1 : -1) * range(rng, 0.045, 0.1) * X_HEIGHT;
  const p1: Point = { x: p0.x + dx * 0.34, y: p0.y + (p3.y - p0.y) * 0.3 + bow };
  const p2: Point = { x: p0.x + dx * 0.68, y: p0.y + (p3.y - p0.y) * 0.72 + bow * 0.7 };

  const nodes: RunnerNode[] = [];
  const nodeCount = rng() < 0.42 ? 2 : 1;
  for (let i = 0; i < nodeCount; i += 1) {
    const t = nodeCount === 1 ? range(rng, 0.38, 0.62) : 0.3 + i * 0.4 + range(rng, -0.05, 0.05);
    const point = cubicPoint(p0, p1, p2, p3, t);
    const kind = rng() < 0.24 ? 'bud' : 'leaf';
    const nodeSide = rng() < 0.5 ? -1 : 1;
    nodes.push({
      id: `runner-node-${from.index}-${i}`,
      x: point.x,
      y: point.y,
      kind,
      length: range(rng, kind === 'bud' ? 0.2 : 0.3, kind === 'bud' ? 0.3 : 0.48) * X_HEIGHT,
      width: range(rng, 0.2, 0.29),
      rotation: kind === 'bud'
        ? nodeSide * range(rng, 8, 30)
        : nodeSide * range(rng, 42, 78),
      delay: 300 + i * 150 + Math.floor(rng() * 80),
      shade: rng() < 0.45 ? 1 : 0,
      phase: range(rng, 0, Math.PI * 2),
      flutterDuration: range(rng, 3.2, 5.4),
    });
  }

  return {
    id: `runner-${seed}-${from.index}`,
    fromIndex: from.index,
    toIndex: to.index,
    path: cubicPath(p0, p1, p2, p3),
    frontPath: cubicTail(p0, p1, p2, p3, range(rng, 0.42, 0.58)),
    layer: from.index % 2 === 0 ? 'front' : 'back',
    nodes,
    stemWidth: range(rng, 2.8, 3.6),
    opacity: range(rng, 0.7, 0.88),
    hitPoints: Array.from({ length: 9 }, (_, i) => cubicPoint(p0, p1, p2, p3, i / 8)),
  };
}

export function generateBloomScene(text: string, seed: number): BloomScene {
  const anchors = layoutText(text, seed);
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

  const contentWidthForDistant = anchors.length
    ? anchors[anchors.length - 1].x + anchors[anchors.length - 1].width / 2
    : BASE_FONT_SIZE;
  // Distant foliage slots repeat on a fixed rhythm seeded by slot, so
  // appending letters adds slots at the end and never moves existing ones.
  const distantLeaves: DistantLeaf[] = [];
  const slotCount = Math.max(4, Math.ceil((contentWidthForDistant + X_HEIGHT * 2) / (X_HEIGHT * 1.15)));
  for (let slot = 0; slot < slotCount; slot += 1) {
    const rng = rngFor(['bloom-distant', seed, slot]);
    if (rng() < 0.22) continue;
    const above = slot % 2 === 0;
    distantLeaves.push({
      id: `distant-${slot}`,
      x: -X_HEIGHT * 0.9 + slot * X_HEIGHT * 1.15 + range(rng, -0.3, 0.3) * X_HEIGHT,
      y: above ? -X_HEIGHT * range(rng, 1.25, 1.62) : X_HEIGHT * range(rng, 0.78, 1.08),
      length: range(rng, 0.68, 1.05) * X_HEIGHT,
      width: range(rng, 0.24, 0.34),
      rotation: (above ? range(rng, 118, 168) : range(rng, -38, 38)) * (rng() < 0.5 ? 1 : -1),
      opacity: range(rng, 0.07, 0.14),
      phase: range(rng, 0, Math.PI * 2),
      flutterDuration: range(rng, 5.5, 8.5),
    });
  }

  const butterflyRng = rngFor(['bloom-butterfly', seed]);
  const butterfly = text.trim().length >= 3
    ? {
        path: `M ${(-X_HEIGHT).toFixed(1)} ${(-X_HEIGHT * 1.5).toFixed(1)} C ${(contentWidthForDistant * 0.25).toFixed(1)} ${(-X_HEIGHT * 2.05).toFixed(1)}, ${(contentWidthForDistant * 0.55).toFixed(1)} ${(-X_HEIGHT * 0.95).toFixed(1)}, ${(contentWidthForDistant * 0.78).toFixed(1)} ${(-X_HEIGHT * 1.55).toFixed(1)} C ${(contentWidthForDistant * 0.95).toFixed(1)} ${(-X_HEIGHT * 1.95).toFixed(1)}, ${(contentWidthForDistant + X_HEIGHT * 0.6).toFixed(1)} ${(-X_HEIGHT * 1.35).toFixed(1)}, ${(contentWidthForDistant + X_HEIGHT * 1.4).toFixed(1)} ${(-X_HEIGHT * 1.7).toFixed(1)}`,
        duration: range(butterflyRng, 24, 32),
        delay: range(butterflyRng, 4, 10),
        scale: range(butterflyRng, 0.8, 1.05),
      }
    : null;

  const ambientPetals = text.trim().length >= 2
    ? Array.from({ length: 3 }, (_, i) => {
        const rng = rngFor(['bloom-ambient-petal', seed, i]);
        return {
          id: `ambient-petal-${i}`,
          x: range(rng, 0.08, 0.92) * Math.max(contentWidthForDistant, BASE_FONT_SIZE),
          y: -X_HEIGHT * range(rng, 1.2, 1.6),
          size: range(rng, 13, 20),
          rotation: range(rng, -50, 50),
          duration: range(rng, 15, 23),
          delay: range(rng, 0, 14),
        };
      })
    : [];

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
    distantLeaves,
    butterfly,
    ambientPetals,
    bounds: {
      minX: -X_HEIGHT * 0.85,
      minY: -X_HEIGHT * 1.78,
      maxX: contentWidth + X_HEIGHT * 0.85,
      maxY: X_HEIGHT * 1.28,
    },
  };
}
