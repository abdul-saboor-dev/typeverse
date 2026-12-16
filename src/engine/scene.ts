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
export const X_HEIGHT = BASE_FONT_SIZE * 0.514;
/** Ascender height in local units, used for the tall stage caret. */
export const ASCENDER = BASE_FONT_SIZE * 0.75;

/**
 * Birth and disappearance timing, measured frame by frame against
 * the reference and tuned so each stage is perceptible without
 * becoming a slow choreography. Stems draw and leaves unfold fast
 * enough to look complete by about 250ms. The rose is the slow
 * element: a tiny bud first, still small at 120ms, about 90
 * percent of final size at 300ms, overshoot near 550ms, settled
 * by 1.2s, contours arriving last across 500 to 1300ms. Removal
 * is the same growth run backwards in about 150ms: flower shrinks
 * to a bud, leaves fold, stems retract. No fade, droop or fall.
 * CSS keyframes in styles.css mirror these numbers.
 */
export const BIRTH_TIMING = {
  stemMs: 190,
  leafMs: 220,
  leafStaggerMs: 16,
  roseMs: 1200,
  contourDelayMs: 480,
  contourStaggerMs: 110,
  contourMs: 500,
  unGrowMs: 150,
} as const;

/**
 * The reference type is a condensed Didone: no stock serif is as
 * narrow at the same x-height, so glyphs render slightly
 * condensed and advances are measured from the loaded font at
 * runtime (see glyphs.ts), then scaled by this factor. Font QA at
 * equal x-height: Playfair widths 886/984/1751 for
 * bloom/garden/abdulsaboor against reference 755/880/1540, so a
 * 0.88 condense lands all three near reference with natural
 * spacing. Bodoni Moda measured 1029/1155/2042, needing a 0.75
 * squash that thins stems past the reference, with a taller
 * ascender (264 against 235, Playfair 251). Playfair stays.
 */
export const TEXT_CONDENSE = 0.85;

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

/** One uneven lobe of a rose silhouette. Angles are seeded too, so no
 * two roses share an outline and none reads as a regular disc. */
export interface RoseLobe {
  /** Peak radius, as a fraction of the rose radius. */
  radius: number;
  /** Angular offset from even spacing, in radians. */
  jitter: number;
  /** Valley depth after this lobe, as a fraction of the peak radius. */
  valley: number;
}

/** One broken contour arc inside a rose. Arcs are partial and uneven,
 * never complete concentric rings. */
export interface ContourArc {
  /** Radius as a fraction of the rose radius. */
  r: number;
  start: number;
  sweep: number;
  cx: number;
  cy: number;
  /** Outer arcs wobble like a scallop line near the petal edge. */
  wavy: boolean;
}

export interface FlowerSpec {
  /** Flower centre, relative to the plant base. */
  x: number;
  y: number;
  /** Rose width. Roses are wider than tall, about 1.25 to 1. */
  diameter: number;
  rotation: number;
  /** Per-head vertical squash, 0.78 to 0.88, about 1.2 to 1. No two heads share
   * the same silhouette proportions. */
  squash: number;
  delay: number;
  layer: 'back' | 'front';
  lobes: RoseLobe[];
  contours: ContourArc[];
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
  /** Secondary branch stems carrying companion heads and extra vine work. */
  branchPaths: string[];
  tendrilPaths: string[];
  /** Small dot at some stem tips. */
  tipDot: Point | null;
  stemWidth: number;
  flower: FlowerSpec | null;
  bud: BudSpec | null;
  /** Small companion roses and plain buds clustered near the main head
   * or on a branch, so head count and sizes vary like the reference. */
  extraHeads: FlowerSpec[];
  leaves: LeafSpec[];
  /** Sampled stem polylines in local scene coordinates (main stem
   * plus branches), for pruning hit-tests. Only a stem crossing
   * snips a plant; flower and leaf edges never do. */
  hitPolylines: Point[][];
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

/** Legacy stem-link shape, kept for scene compatibility. Flower
 * to flower diagonal links were removed: they crossed in X shapes
 * through glyph centres and detached from swaying heads. The one
 * low runner is the connection now, so links is always empty. */
export interface StemLink {
  id: string;
  fromIndex: number;
  toIndex: number;
  /** True when the link bridges one or more spaces. */
  bridgesGap: boolean;
  path: string;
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

/**
 * Ambient falling drop or petal shed by a rose during the idle
 * bloom and wither phases. Position is in local scene coordinates.
 */
export interface AmbientDrop {
  id: string;
  x: number;
  y: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
}

/** Extra rose that grows in at a stem tip during the ambient idle
 * bloom, holds, then shrinks away in place. Absolute local coords. */
export interface AmbientHead {
  id: string;
  flower: FlowerSpec;
  direction: -1 | 1;
}

export interface BloomScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  plants: PlantSystem[];
  runners: RunnerSegment[];
  links: StemLink[];
  tails: RunnerTail[];
  /** Perched butterfly: rose-top perch points it relocates between. */
  butterfly: { perches: Point[]; scale: number } | null;
  ambient: AmbientDrop[];
  ambientHeads: AmbientHead[];
  /** Local-coordinate bounds of the whole garden, used for fitting. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Width of the typed line itself, caret included by the caller. */
  contentWidth: number;
}

const DESCENDERS = new Set('gjpqyQ');
/**
 * Fallback advances, in em, from Playfair Display itself. The app
 * measures the actually loaded font at runtime and passes real
 * widths in; this table only serves tests and the first paint
 * before measurement, so anchors never drift from the glyphs.
 */
const ADVANCES: Record<string, number> = {
  a: 0.498, b: 0.563, c: 0.486, d: 0.581, e: 0.506, f: 0.332,
  g: 0.528, h: 0.588, i: 0.293, j: 0.267, k: 0.55, l: 0.286,
  m: 0.888, n: 0.597, o: 0.548, p: 0.581, q: 0.563, r: 0.445,
  s: 0.447, t: 0.354, u: 0.581, v: 0.489, w: 0.77, x: 0.519,
  y: 0.504, z: 0.476,
  A: 0.63, B: 0.623, C: 0.688, D: 0.723, E: 0.609, F: 0.569,
  G: 0.703, H: 0.757, I: 0.339, J: 0.326, K: 0.655, L: 0.588,
  M: 0.871, N: 0.706, O: 0.741, P: 0.585, Q: 0.741, R: 0.648,
  S: 0.54, T: 0.621, U: 0.682, V: 0.63, W: 0.905, X: 0.634,
  Y: 0.591, Z: 0.594,
  '0': 0.6, '1': 0.37, '2': 0.479, '3': 0.451, '4': 0.494,
  '5': 0.415, '6': 0.517, '7': 0.406, '8': 0.52, '9': 0.509,
  ' ': 0.249, '.': 0.28, ',': 0.28, "'": 0.24, '!': 0.32,
  '?': 0.5, '-': 0.36, '&': 0.72, '@': 0.92, '%': 0.86,
};

export function characterWidthFactor(char: string): number {
  const advance = ADVANCES[char] ?? 0.52;
  // A space keeps a clear gap even though its advance is narrow.
  if (char === ' ') return Math.max(advance * TEXT_CONDENSE, 0.27);
  return advance * TEXT_CONDENSE;
}

/** Measured glyph widths in local units, keyed by character. */
export type GlyphWidths = Readonly<Record<string, number>>;

/**
 * Local layout: glyphs sit on a shared baseline (y = 0) at a fixed font
 * size, starting at x = 0. Widths come from the loaded font when
 * measured, so plant anchors sit on the real glyph edges. Nothing
 * here depends on the total word length, so existing anchors are
 * identical when a character is appended.
 */
export function layoutText(text: string, widths?: GlyphWidths): CharacterAnchor[] {
  const anchors: CharacterAnchor[] = [];
  let cursor = 0;
  [...text].forEach((char, index) => {
    const width = widths?.[char] ?? characterWidthFactor(char) * BASE_FONT_SIZE;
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
  // Small irregular curls, about 45 to 65px once fitted.
  const reach = range(rng, 0.16, 0.24) * X_HEIGHT;
  const centre: Point = {
    x: start.x + side * reach,
    y: start.y + direction * range(rng, 0.02, 0.18) * X_HEIGHT,
  };
  return spiralPath(start, centre, direction, side, rng);
}

/**
 * Stage fit scale. Type is capped by viewport height: the rendered
 * x-height stays near 16.7 percent of the height however short
 * the word is, matching the reference 160px at 959 tall. Playfair Display's x-height is 0.514em; the app passes
 * the measured x-height of the loaded font so the cap holds for
 * fallbacks too. Long lines shrink once the whole garden, tails included,
 * would pass 88 percent of the viewport width.
 */
export const GLYPH_X_HEIGHT = BASE_FONT_SIZE * 0.514;
/** 160px x-height at a 959px tall viewport, the reference size. */
export const TYPE_HEIGHT_FRACTION = 0.167;
/** Baseline at 61.5 percent of viewport height, about 590px at 959. */
export const BASELINE_FRACTION = 0.615;
/** Garden width allowance beyond the typed line for runner tails,
 * curls and the caret. Fitting the text alone let tails and edge
 * heads clip off stage while the type looked oversized. */
export const GARDEN_TAIL_ALLOWANCE = X_HEIGHT * 0.95;

export function gardenWidthFor(contentWidth: number): number {
  return contentWidth > 0 ? contentWidth + GARDEN_TAIL_ALLOWANCE : 0;
}

export function fitScale(
  gardenWidth: number,
  viewportWidth: number,
  viewportHeight: number,
  glyphXHeight: number = GLYPH_X_HEIGHT,
): number {
  // Floor the measured x-height at the design value. A fallback
  // serif with a smaller x-height must never inflate the scale:
  // rendered type stays capped whichever font actually arrives,
  // and a larger measured x-height only ever shrinks it further.
  // Both bounds always apply: height caps the x-height near
  // 160px at 959 tall, width caps the whole garden, tails
  // included, at 88 percent of the viewport.
  const safeXHeight = Math.max(glyphXHeight, GLYPH_X_HEIGHT);
  const heightScale = (viewportHeight * TYPE_HEIGHT_FRACTION) / safeXHeight;
  if (gardenWidth <= 0) return heightScale;
  const widthScale = (viewportWidth * 0.88) / gardenWidth;
  return Math.min(heightScale, widthScale);
}

/** Seeded irregular rose outline: uneven lobe radii, uneven spacing,
 * uneven valley depth. The silhouette is a scalloped blob, not a disc. */
function roseLobes(rng: () => number): RoseLobe[] {
  // Clearly asymmetrical scalloped cloud: one side of the head is
  // fuller than the other, lobe radii and angles vary widely, and
  // valley depth is uneven, so no rose reads mirrored or as a
  // target disc. Still smooth: no sharp points.
  const count = 6 + Math.floor(rng() * 4);
  const fullerAngle = range(rng, 0, Math.PI * 2);
  const fullness = range(rng, 0.05, 0.11);
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const bias = Math.cos(angle - fullerAngle) * fullness;
    return {
      radius: range(rng, 0.86, 1.0) + bias,
      jitter: range(rng, -0.12, 0.12),
      valley: range(rng, 0.83, 0.94),
    };
  });
}

/**
 * Broken contour arcs: a wavy scallop line near the edge, then partial
 * spiral arcs winding in. Coverage is about a third less than full
 * rings, and small heads stay plain like young buds.
 */
function roseContours(rng: () => number, diameter: number): ContourArc[] {
  if (diameter < 0.34 * X_HEIGHT) return [];
  // Partial drawing only, never concentric target rings: one small
  // off-centre spiral, one wavy arc along the lower edge, and on
  // larger heads a short broken edge arc. Thin salmon strokes.
  const cx = range(rng, -0.16, 0.16);
  const cy = range(rng, -0.12, 0.12);
  const arcs: ContourArc[] = [
    {
      r: range(rng, 0.26, 0.34),
      start: range(rng, -180, 180),
      sweep: range(rng, 360, 500),
      cx,
      cy,
      wavy: false,
    },
    {
      r: range(rng, 0.48, 0.56),
      start: range(rng, 15, 120),
      sweep: range(rng, 130, 210),
      cx: cx * 0.5,
      cy: range(rng, 0.02, 0.1),
      wavy: true,
    },
  ];
  if (diameter >= 0.62 * X_HEIGHT) {
    arcs.push({
      r: range(rng, 0.58, 0.66),
      start: range(rng, -200, -40),
      sweep: range(rng, 110, 190),
      cx: -cx * 0.6,
      cy: -cy * 0.6,
      wavy: true,
    });
  }
  return arcs;
}

function makeFlower(
  rng: () => number,
  centre: Point,
  diameter: number,
  layer: 'back' | 'front',
  delay = 0,
): FlowerSpec {
  return {
    x: centre.x,
    y: centre.y,
    diameter,
    rotation: range(rng, -18, 18),
    squash: range(rng, 0.78, 0.88),
    delay,
    layer,
    lobes: roseLobes(rng),
    contours: roseContours(rng, diameter),
  };
}

/**
 * Head diameter with a wide spread: occasional large roses over
 * the letter tops, mostly medium, some small. Roses carry the
 * colour balance, so heads run larger than the previous pass,
 * which undershot the reference red by about a fifth.
 */
function headDiameter(rng: () => number): number {
  // About 70 to 150px wide once fitted at desktop scale. The
  // previous spread ran tall diamond heads well past that.
  const roll = rng();
  if (roll < 0.16) return range(rng, 0.82, 0.95) * X_HEIGHT;
  if (roll < 0.58) return range(rng, 0.62, 0.82) * X_HEIGHT;
  if (roll < 0.86) return range(rng, 0.5, 0.64) * X_HEIGHT;
  return range(rng, 0.44, 0.52) * X_HEIGHT;
}

function generatePlant(anchor: CharacterAnchor, seed: number): PlantSystem {
  const rng = rngFor(['bloom-plant', seed, anchor.index, anchor.char]);

  // Alternate above the x-height and below the baseline along the word so
  // roses frame the type instead of covering it. Descenders mostly grow
  // up, away from their own tails.
  // Spaces never reach here: a space grows nothing. Only the next
  // typed character bridges the gap with its connections.
  let direction: -1 | 1 = (anchor.index + (seed % 2)) % 2 === 0 ? -1 : 1;
  if (rng() < 0.16) direction = direction === -1 ? 1 : -1;
  if (DESCENDERS.has(anchor.char) && direction === 1 && rng() < 0.2) direction = -1;

  const side = rng() < 0.5 ? -1 : 1;
  // Each branch roots exactly on the low runner near its letter
  // edge. One root point, no connector segment, so the branch and
  // runner can never drift apart or read as separate lines.
  const node = runnerPoint(anchor, seed);
  const base: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.42, 0.52),
    y: node.y,
  };

  // Density stays subordinate to the type: about 0.6 to 0.9
  // roses per character once companions are counted, plain buds
  // filling the rest.
  const hasFlower = rng() < 0.76;
  // Varied head sizes with a wide spread, plain buds where there is
  // no rose. Heads cluster over the letter tops, offset from glyph
  // centres; below-baseline roses cross the baseline instead of
  // hanging detached under it. Upward heads run slightly larger,
  // so the colour sits over the type like the reference.
  const flowerDiameter = headDiameter(rng) * (direction === -1 ? 1.03 : 0.9);
  // Legibility first: heads sit over letter tops and edges or
  // crossing the baseline, offset from glyph centres, never over
  // counters or the main stems of the letterforms.
  const inCounter = direction === -1 && rng() < 0.07;
  const headCentre: Point = {
    x: anchor.x + side * anchor.width * range(rng, inCounter ? 0.05 : 0.35, inCounter ? 0.4 : 0.95),
    y: direction === -1
      ? -X_HEIGHT * (inCounter ? range(rng, 0.62, 0.95) : range(rng, 1.12, 1.72))
      : X_HEIGHT * range(rng, 0.42, 0.85),
  };
  // The stem ends at the head's attachment edge, not its centre.
  const headSize = hasFlower ? flowerDiameter : range(rng, 0.26, 0.42) * X_HEIGHT;
  const attach: Point = {
    x: headCentre.x - side * headSize * 0.16,
    y: headCentre.y - direction * headSize * (hasFlower ? 0.3 : 0.16),
  };

  // One gentle cubic branch, mostly vertical with a small bow to
  // one side. Hard opposite bows crossed neighbouring stems in X
  // shapes; a calm curve keeps each plant in its own column.
  const bow = side * range(rng, 0.1, 0.46) * X_HEIGHT;
  const p0: Point = { x: 0, y: 0 };
  const p3: Point = { x: attach.x - base.x, y: attach.y - base.y };
  const p1: Point = { x: p3.x * range(rng, 0.02, 0.24) + bow, y: p3.y * range(rng, 0.22, 0.42) };
  const p2: Point = { x: p3.x * range(rng, 0.68, 0.92) - bow * range(rng, 0.35, 0.95), y: p3.y * range(rng, 0.62, 0.84) };

  const stemPath = cubicPath(p0, p1, p2, p3);
  // No front stem segment. A partial front stretch made the vine
  // vanish behind a glyph then pop back over it. Stems stay behind
  // the type for their whole length, roses overlap the edges.
  const stemFrontPath = rng() < 0.28 ? stemPath : null;
  const hitPolylines: Point[][] = [
    Array.from({ length: 17 }, (_, i) => {
      const point = cubicPoint(p0, p1, p2, p3, i / 16);
      return { x: base.x + point.x, y: base.y + point.y };
    }),
  ];

  // One or two small elegant curls per stem. The space plant always
  // sends its tendril back toward the gap, so the bloom reads as
  // connected growth rather than a detached plant.
  const tendrilPaths: string[] = [];
  const tendrilCount = rng() < 0.28 ? 2 : rng() < 0.86 ? 1 : 0;
  for (let i = 0; i < tendrilCount; i += 1) {
    const tendrilStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.32, 0.82));
    tendrilPaths.push(tendrilPath(tendrilStart, direction, rng() < 0.5 ? -side : side, rng));
  }

  // One upright opposite pair per plant, tips up and out into
  // negative space, behind the type. Below-baseline plants keep
  // leaves pointing up too: flipped leaves hung in blue curtains
  // under the word. They unfold from their attachment with a
  // small stagger, complete within about 250ms.
  const leafCount = rng() < 0.45 ? 3 : 2;
  const leaves: LeafSpec[] = Array.from({ length: leafCount }, (_, i) => {
    const t = range(rng, 0.24, 0.42) + i * range(rng, 0.18, 0.26);
    const point = cubicPoint(p0, p1, p2, p3, Math.min(t, 0.9));
    const leafSide = rng() < 0.5 ? 1 : -1;
    const tilt = leafSide * range(rng, 18, 58);
    return {
      id: `leaf-${anchor.index}-${i}`,
      x: point.x,
      y: point.y,
      length: range(rng, 0.46, 0.68) * X_HEIGHT,
      rotation: tilt,
      delay: i * BIRTH_TIMING.leafStaggerMs,
      layer: rng() < 0.05 ? 'front' : 'back',
      phase: range(rng, 0, Math.PI * 2),
    };
  });

  const flower: FlowerSpec | null = hasFlower
    ? makeFlower(
        rng,
        { x: headCentre.x - base.x, y: headCentre.y - base.y },
        flowerDiameter,
        // Most roses sit in front, overlapping the letter edges.
        rng() < 0.12 ? 'front' : 'back',
      )
    : null;

  const bud: BudSpec | null = hasFlower
    ? null
    : {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        length: headSize,
        rotation: side * range(rng, 8, 30) + (direction === 1 ? 180 : 0),
        delay: 0,
        layer: rng() < 0.1 ? 'front' : 'back',
      };

  // Companion heads: small roses and plain buds clustered against the
  // main head or carried on a branch off the stem. Together with the
  // main head and runner buds this gives roughly 1.3 heads per
  // character at varied sizes, with clusters merging like the
  // reference instead of one badge per letter.
  const extraHeads: FlowerSpec[] = [];
  const branchPaths: string[] = [];
  const companionRoll = rng();
  const companionCount = companionRoll < 0.06 ? 2 : companionRoll < 0.34 ? 1 : 0;
  for (let i = 0; i < companionCount; i += 1) {
    const diameter = range(rng, 0.38, 0.68) * X_HEIGHT;
    const clustered = rng() < 0.62;
    let centre: Point;
    if (clustered) {
      // Clusters spread sideways along the x-height band, heads
      // overlapping glyph tops, not stacked in rows.
      const angle = (rng() < 0.5 ? 0 : Math.PI) + range(rng, -0.75, 0.75);
      const dist = (flowerDiameter + diameter) * range(rng, 0.36, 0.5);
      centre = {
        x: headCentre.x - base.x + Math.cos(angle) * dist,
        y: headCentre.y - base.y + Math.sin(angle) * dist * 0.62,
      };
      // Every clustered head gets its own branch from the main
      // stem, so no rose floats unattached beside the cluster.
      const branchBase = cubicPoint(p0, p1, p2, p3, range(rng, 0.66, 0.9));
      const end = { x: centre.x, y: centre.y - direction * diameter * 0.36 };
      const c1 = { x: branchBase.x + (end.x - branchBase.x) * 0.3, y: branchBase.y + direction * 0.08 * X_HEIGHT };
      const c2 = { x: end.x - (end.x - branchBase.x) * 0.18, y: end.y - direction * diameter * 0.22 };
      branchPaths.push(cubicPath(branchBase, c1, c2, end));
      hitPolylines.push(Array.from({ length: 9 }, (_, j) => {
        const point = cubicPoint(branchBase, c1, c2, end, j / 8);
        return { x: base.x + point.x, y: base.y + point.y };
      }));
    } else {
      const t = range(rng, 0.3, 0.74);
      const branchBase = cubicPoint(p0, p1, p2, p3, t);
      const branchSide = rng() < 0.5 ? -side : side;
      // Companions stay out on branches in negative space, never
      // inside counters: the letter silhouette stays dominant.
      centre = {
        x: branchBase.x + branchSide * range(rng, 0.42, 0.72) * X_HEIGHT,
        y: branchBase.y + direction * range(rng, 0.18, 0.55) * X_HEIGHT,
      };
      const b1 = { x: branchBase.x + branchSide * 0.18 * X_HEIGHT, y: branchBase.y + direction * 0.06 * X_HEIGHT };
      const b2 = { x: centre.x - branchSide * 0.14 * X_HEIGHT, y: centre.y - direction * diameter * 0.3 };
      const b3 = { x: centre.x, y: centre.y - direction * diameter * 0.42 };
      branchPaths.push(cubicPath(branchBase, b1, b2, b3));
      // Branch stems snip like the main stem when crossed.
      hitPolylines.push(Array.from({ length: 9 }, (_, j) => {
        const point = cubicPoint(branchBase, b1, b2, b3, j / 8);
        return { x: base.x + point.x, y: base.y + point.y };
      }));
    }
    // Companion heads bloom a beat after the main rose.
    extraHeads.push(makeFlower(
      rng, centre, diameter, rng() < 0.08 ? 'front' : 'back', range(rng, 50, 130),
    ));
  }

  // No connector segment: the base already sits on the runner.
  const tipDot = null;

  return {
    id: `plant-${seed}-${anchor.index}-${anchor.char}`,
    characterIndex: anchor.index,
    char: anchor.char,
    base,
    direction,
    stemPath,
    stemFrontPath,
    branchPaths,
    tendrilPaths,
    tipDot,
    // About 5px at desktop scale once fitted, like the reference
    // vine work.
    stemWidth: range(rng, 3.4, 3.9),
    flower,
    bud,
    extraHeads,
    leaves,
    hitPolylines,
    phase: range(rng, 0, Math.PI * 2),
    swayDuration: range(rng, 4.6, 5.6),
  };
}

function runnerPoint(anchor: CharacterAnchor, seed: number): Point {
  const rng = rngFor(['bloom-runner-point', seed, anchor.index, anchor.char]);
  // The runner threads the lower third of the x-height, near the
  // baseline, with a gentle sine. Routing it through glyph centres
  // made segments vanish behind stems and reappear disconnected.
  const wave = Math.sin(anchor.index * 1.15 + (seed % 11) * 0.7) * 0.19;
  return {
    x: anchor.x + range(rng, -0.12, 0.12) * anchor.width,
    y: (-0.42 + wave + range(rng, -0.04, 0.04)) * X_HEIGHT,
  };
}

function generateRunner(from: CharacterAnchor, to: CharacterAnchor, seed: number): RunnerSegment {
  const rng = rngFor(['bloom-runner', seed, from.index, from.char, to.char]);
  const p0 = runnerPoint(from, seed);
  const p3 = runnerPoint(to, seed);
  const dx = p3.x - p0.x;
  const bow = (from.index % 2 === 0 ? 1 : -1) * range(rng, 0.01, 0.09) * X_HEIGHT;
  const p1: Point = { x: p0.x + dx * 0.34, y: p0.y + (p3.y - p0.y) * 0.3 + bow };
  const p2: Point = { x: p0.x + dx * 0.68, y: p0.y + (p3.y - p0.y) * 0.72 + bow * 0.7 };

  const nodes: RunnerNode[] = [];
  const nodeRoll = rng();
  const nodeCount = nodeRoll < 0.34 ? 1 : 0;
  for (let i = 0; i < nodeCount; i += 1) {
    const point = cubicPoint(p0, p1, p2, p3, range(rng, 0.22, 0.78));
    const kind = rng() < 0.55 ? 'bud' : 'leaf';
    const nodeSide = rng() < 0.5 ? -1 : 1;
    nodes.push({
      id: `runner-node-${from.index}-${i}`,
      x: point.x,
      y: point.y,
      kind,
      length: range(rng, kind === 'bud' ? 0.24 : 0.46, kind === 'bud' ? 0.36 : 0.64) * X_HEIGHT,
      rotation: kind === 'bud' ? nodeSide * range(rng, 8, 24) : nodeSide * range(rng, 26, 48),
      delay: 40 + i * 50,
      phase: range(rng, 0, Math.PI * 2),
    });
  }

  return {
    id: `runner-${seed}-${from.index}`,
    fromIndex: from.index,
    toIndex: to.index,
    path: cubicPath(p0, p1, p2, p3),
    // No front stretch: partial front segments popped over glyphs
    // mid-line. The whole runner stays behind the type, low and
    // continuous, so it reads as one line.
    frontPath: rng() < 0.18 ? cubicPath(p0, p1, p2, p3) : null,
    nodes,
    stemWidth: range(rng, 3.4, 3.8),
    hitPoints: Array.from({ length: 13 }, (_, i) => cubicPoint(p0, p1, p2, p3, i / 12)),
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
  // Small irregular tail curls at differing heights, not large
  // symmetrical circles.
  const reach = beforeGap ? range(rng, 0.3, 0.42) * X_HEIGHT : range(rng, 0.72, 0.98) * X_HEIGHT;
  const curlCentre: Point = {
    x: start.x + side * reach,
    y: start.y + range(rng, -0.38, 0.26) * X_HEIGHT,
  };
  const approach: Point = {
    x: curlCentre.x - side * range(rng, 0.11, 0.17) * X_HEIGHT,
    y: curlCentre.y + range(rng, 0.08, 0.2) * X_HEIGHT,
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
    stemWidth: range(rng, 3.2, 3.6),
    hitPoints: [start, approach, curlCentre],
  };
}

export type AmbientPhase = 'idle' | 'bloom' | 'hold' | 'wither';

/**
 * Idle bloom cycle timing, measured from the reference: after about
 * 45s idle roses scale up over 5 to 6s, hold 25 to 30s, then shrink
 * back over about 6s. Idle wait is randomised so it never feels
 * mechanical. Any interaction resets the wait.
 */
export function ambientTiming(random: () => number = Math.random) {
  return {
    idleMs: 45000 + random() * 15000,
    bloomMs: 5000 + random() * 1000,
    holdMs: 25000 + random() * 5000,
    witherMs: 5500 + random() * 1000,
    perchMs: 14000 + random() * 8000,
  };
}

/**
 * Caret x in local coordinates, about 15px past the last glyph
 * once fitted. A trailing space simply advances the caret across
 * the gap; nothing grows there until the next character.
 */
export function caretXFor(scene: Pick<BloomScene, 'anchors' | 'plants'>): number {
  const last = scene.anchors[scene.anchors.length - 1];
  if (!last) return 0;
  return last.x + last.width / 2 + 10;
}

/** Every growth id in a scene: plants, runner segments, tails. */
export function growthIds(scene: BloomScene): string[] {
  return [
    ...scene.plants.map((plant) => plant.id),
    ...scene.runners.map((runner) => runner.id),
    ...scene.links.map((link) => link.id),
    ...scene.tails.map((tail) => tail.id),
  ];
}

/**
 * Growth present in the previous scene but gone in the next, for
 * the fast un-grow on backspace and enter. Letter and recentring
 * stay instant; only the removed plant lingers about 150ms.
 */
export function removedGrowthIds(previous: BloomScene, next: BloomScene): string[] {
  const present = new Set(growthIds(next));
  return growthIds(previous).filter((id) => !present.has(id));
}

/** A fresh garden seed when a new word starts from an empty stage,
 * so clearing and retyping never feels canned. While a word is on
 * stage the seed never changes, and share links stay deterministic
 * because they arrive with text and seed together. */
export function seedForNewWord(
  currentText: string,
  nextText: string,
  currentSeed: number,
  random: () => number = Math.random,
): number {
  if (currentText.length > 0 || nextText.length === 0) return currentSeed;
  return Math.floor(random() * 0xffffffff) >>> 0;
}

export function generateBloomScene(text: string, seed: number, widths?: GlyphWidths): BloomScene {
  const anchors = layoutText(text, widths);
  // Every character grows a plant except spaces. A space grows
  // nothing: it advances the caret and pauses the runner. Only
  // the next typed character grows, and its runner segment
  // bridges back across the gap to the previous word.
  const letterAnchors = anchors.filter((anchor) => anchor.char.trim());
  const plants = letterAnchors.map((anchor) => generatePlant(anchor, seed));

  const runners: RunnerSegment[] = [];
  // No flower to flower links. The runner is the only connection.
  const links: StemLink[] = [];
  for (let i = 0; i < letterAnchors.length - 1; i += 1) {
    runners.push(generateRunner(letterAnchors[i], letterAnchors[i + 1], seed));
  }

  // One tail past each outer edge, running well beyond the word
  // into a curl. A trailing space pauses the runner in a short
  // curl ahead of the gap; typing the next character replaces it
  // with the bridging runner segment.
  const tails: RunnerTail[] = [];
  if (letterAnchors.length > 0) {
    tails.push(generateTail(letterAnchors[0], seed, -1));
    const lastLetter = letterAnchors[letterAnchors.length - 1];
    const trailingSpace = anchors.length > 0 && !anchors[anchors.length - 1].char.trim();
    tails.push(generateTail(lastLetter, seed, 1, trailingSpace));
  }

  const lastAnchor = anchors[anchors.length - 1];
  const contentWidth = !lastAnchor
    ? 0
    : lastAnchor.char === ' '
      ? caretXFor({ anchors, plants }) + 8
      : lastAnchor.x + lastAnchor.width / 2;

  // Ambient idle life is only the existing roses scaling gently.
  // Extra heads and falling drops appeared and vanished out of
  // nowhere, so they are gone: stems, leaves and heads stay put.
  const headed = plants.filter((plant) => plant.flower);
  const ambientHeads: AmbientHead[] = [];
  const ambient: AmbientDrop[] = [];

  // The butterfly perches on top of a rose, wings upright, and
  // occasionally relocates to another rose. No continuous flutter.
  const butterflyRng = rngFor(['bloom-butterfly', seed]);
  const perches = headed.slice(0, 6).map((plant) => ({
    x: plant.base.x + plant.flower!.x,
    y: plant.base.y + plant.flower!.y - plant.flower!.diameter * 0.42,
  }));
  const butterfly = text.trim().length >= 3 && perches.length > 0
    ? {
        perches,
        // About 20 to 30px once fitted at desktop scale.
        scale: range(butterflyRng, 0.34, 0.44),
      }
    : null;

  return {
    text,
    seed,
    fontSize: BASE_FONT_SIZE,
    anchors,
    plants,
    runners,
    links,
    tails,
    butterfly,
    ambient,
    ambientHeads,
    bounds: {
      minX: -X_HEIGHT * 0.5,
      minY: -X_HEIGHT * 1.95,
      maxX: contentWidth + X_HEIGHT * 0.55,
      maxY: X_HEIGHT * 1.2,
    },
    contentWidth,
  };
}
