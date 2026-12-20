import { evictOldest, range, rngFor } from './rng';
import { graphemeDirection, graphemeLength, graphemeUnits, paragraphDirection, runDirection } from './textUnits';
import { TYPEFACES, type TypefaceId } from './typefaces';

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
 * percent of final size at 240ms, overshoot near 450ms, settled
 * by about 950ms, contours arriving last across 380 to 940ms.
 * Phrase heads stagger left to right, whole phrase blooming
 * inside about 1 to 1.5 seconds. Removal pops: the flower
 * bursts off with drops and falls while leaves fold and stems
 * retract in about half a second. No plain fade.
 * CSS keyframes in styles.css mirror these numbers.
 */
export const BIRTH_TIMING = {
  stemMs: 760,
  leafMs: 520,
  leafStaggerMs: 110,
  roseMs: 1120,
  contourDelayMs: 500,
  contourStaggerMs: 80,
  contourMs: 520,
  unGrowMs: 520,
} as const;

/** Natural advances, no vertical stretch and no sideways squash.
 * The reference video phrase ABDUL SABOOR measures about 1535px
 * wide at about 145px cap height: a width to cap ratio near 10.6,
 * which Playfair only reaches at its natural advance widths.
 * Condensing to 0.85 made caps read tall and stretched. */
export const TEXT_CONDENSE = 1.0;
/** Cap height in local units, about 0.72em for Playfair Display. */
export const CAP_HEIGHT = BASE_FONT_SIZE * 0.72;
/** Runner and tail stem width scale, applied at generation so
 * cached growth is never mutated after the fact. */
const VINE_SCALE = 0.45 + 100 / 182;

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
  /** Visual direction of the run this glyph belongs to. */
  direction: 'ltr' | 'rtl';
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
  /** Per-head vertical squash, 0.69 to 0.8, so heads run 1.25 to 1.45 wider than tall. No two heads share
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
  /** Red cut bud left where a trailing space pauses the vine. */
  cutBud: BudSpec | null;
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
  butterfly: { perches: (Point & { plantId: string })[]; scale: number } | null;
  ambient: AmbientDrop[];
  ambientHeads: AmbientHead[];
  /** Local-coordinate bounds of the whole garden, used for fitting. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Width of the widest typed line itself, caret included by caller. */
  contentWidth: number;
  /** Wrapped line count. Desktop and export frames stay one line;
   * narrow stages wrap instead of condensing glyphs sideways. */
  lineCount: number;
  lineHeight: number;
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
  // A space keeps a clear gap even though its advance is narrow.
  if (char === ' ') return 0.21;
  if (ADVANCES[char] !== undefined) return ADVANCES[char] * TEXT_CONDENSE;
  // A grapheme cluster advances by its base letter. Combining
  // marks add no width of their own, and scripts outside the
  // Playfair table get a calm average until canvas measures them.
  const base = [...char][0] ?? '';
  const advance = ADVANCES[base] ?? (/\p{M}/u.test(base) ? 0.28 : 0.55);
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
/** Wrapped baselines sit about 2.15 cap heights apart, so lines
 * read as one block and decoration interweaves between them.
 * The old 460 was almost three cap heights: a lone second line
 * floated far below the first on Pink's phone. */
export const MOBILE_LINE_HEIGHT = 340;
export const MOBILE_MAX_LINE_WIDTH = 980;
/** Words never break. However long a spaceless word is (up to
 * the 48-char cap) it stays on one line and the whole
 * composition scales down to fit, no squash, no orphan.
 * Phrases wrap only at spaces, balanced by whole words, and
 * a long word inside a phrase gets its own line scaled whole.
 * Pink, v93: "don't collapse mid word bro". */

export function layoutText(
  text: string,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
  baseDirectionOverride?: 'ltr' | 'rtl',
): CharacterAnchor[] {
  const units = graphemeUnits(text);
  const widthOf = (char: string) => widths?.[char]
    ?? characterWidthFactor(char) * BASE_FONT_SIZE;
  interface Segment {
    units: { char: string; offset: number }[];
    direction: 'ltr' | 'rtl';
  }
  interface Token {
    units: string[];
    start: number;
    width: number;
    direction: 'ltr' | 'rtl';
    space: boolean;
    segments: Segment[];
  }
  const tokenFor = (word: string[], start: number): Token => {
    const direction = runDirection(word.join(''));
    // A spaceless mixed word (abc + Arabic, Arabic + abc) is
    // several direction runs, not one. Treating it as one run
    // either reversed the Latin letters or broke Arabic joining
    // into isolated forms. Neutrals inherit the previous strong
    // run, or the next one at the start of the word.
    const strong = word.map((char) => graphemeDirection(char));
    const segments: Segment[] = [];
    word.forEach((char, offset) => {
      const own = strong[offset]
        ?? [...strong.slice(0, offset)].reverse().find(Boolean)
        ?? strong.slice(offset + 1).find(Boolean)
        ?? direction;
      const last = segments[segments.length - 1];
      if (last && last.direction === own) last.units.push({ char, offset });
      else segments.push({ units: [{ char, offset }], direction: own });
    });
    return {
      units: word,
      start,
      width: word.reduce((sum, char) => sum + widthOf(char), 0),
      direction,
      space: word.length === 1 && word[0] === ' ',
      segments,
    };
  };

  // Build logical tokens first: one token per whole word.
  // Wrapping never splits a word, however wide it is; the
  // fit scales the whole composition down instead.
  const tokens: Token[] = [];
  let index = 0;
  while (index < units.length) {
    if (units[index] === ' ') {
      tokens.push(tokenFor([' '], index));
      index += 1;
      continue;
    }
    let end = index;
    while (end < units.length && units[end] !== ' ') end += 1;
    const word = units.slice(index, end);
    tokens.push(tokenFor(word, index));
    index = end;
  }

  // Balanced breaks: greedy wrapping left a lone short word on
  // the last line of long phrases. A tiny dynamic program over
  // at most 48 graphemes chooses breaks with even line widths.
  const lines: Token[][] = [];
  if (!Number.isFinite(maxLineWidth) || tokens.length === 0) {
    if (tokens.length) lines.push(tokens);
  } else {
    const prefix = [0];
    const wordPrefix = [0];
    tokens.forEach((token) => {
      prefix.push(prefix[prefix.length - 1] + token.width);
      wordPrefix.push(wordPrefix[wordPrefix.length - 1] + (token.space ? 0 : 1));
    });
    const bestCost = new Array<number>(tokens.length + 1).fill(Number.POSITIVE_INFINITY);
    const bestNext = new Array<number>(tokens.length + 1).fill(tokens.length);
    bestCost[tokens.length] = 0;
    for (let start = tokens.length - 1; start >= 0; start -= 1) {
      for (let end = start + 1; end <= tokens.length; end += 1) {
        const width = prefix[end] - prefix[start];
        if (width > maxLineWidth && wordPrefix[end] - wordPrefix[start] > 1) break;
        if (end < tokens.length && tokens[end].space) continue;
        const slack = Math.max(0, maxLineWidth - width);
        // A line may exceed the wrap width only when it holds
        // a single word (guarded above): that word sits whole
        // on its own line and the fit scales it down.
        const cost = slack * slack + bestCost[end];
        if (cost < bestCost[start]) {
          bestCost[start] = cost;
          bestNext[start] = end;
        }
      }
    }
    let start = 0;
    while (start < tokens.length) {
      const end = Math.max(start + 1, bestNext[start]);
      lines.push(tokens.slice(start, end));
      start = end;
    }
  }

  const anchors: CharacterAnchor[] = units.map((char, unitIndex) => ({
    char,
    index: unitIndex,
    x: 0,
    y: 0,
    width: widthOf(char),
    direction: 'ltr',
  }));
  const placedLines = lines.filter((line) => line.length > 0);
  // An inner line ends with its separator space token. It is
  // invisible, so it must not consume width or pull the line
  // off centre; the final trailing space keeps caret advance.
  const separatorOf = (line: Token[], lineIndex: number) => (
    lineIndex < placedLines.length - 1
    && line[line.length - 1]?.space ? line[line.length - 1] : null
  );
  const lineWidths = placedLines.map((line, lineIndex) => line.reduce(
    (sum, token) => sum + (token === separatorOf(line, lineIndex) ? 0 : token.width), 0,
  ));
  const widest = Math.max(0, ...lineWidths);
  // Paragraph base direction comes from the first strong letter
  // of the whole text. Per-line direction flipped wrapped mixed
  // lines into the wrong reading order, and Poster/Export pass
  // the whole-text direction so saved lines match the stage.
  const baseDirection = baseDirectionOverride ?? paragraphDirection(text);
  placedLines.forEach((line, lineIndex) => {
    const visualTokens = baseDirection === 'rtl' ? [...line].reverse() : line;
    let cursor = Number.isFinite(maxLineWidth)
      ? (widest - lineWidths[lineIndex]) / 2
      : 0;
    const separator = separatorOf(line, lineIndex);
    for (const token of visualTokens) {
      // Segment order follows the line direction; inside an RTL
      // segment letters run right to left, inside LTR they keep
      // logical order. That is the visual order a reader sees.
      const visualSegments = baseDirection === 'rtl'
        ? [...token.segments].reverse()
        : token.segments;
      for (const segment of visualSegments) {
        const visualUnits = segment.direction === 'rtl'
          ? [...segment.units].reverse()
          : segment.units;
        for (const { char, offset } of visualUnits) {
          const anchor = anchors[token.start + offset];
          anchor.x = cursor + widthOf(char) / 2;
          anchor.y = lineIndex * MOBILE_LINE_HEIGHT;
          anchor.direction = token.space ? baseDirection : segment.direction;
          if (token !== separator) cursor += widthOf(char);
        }
      }
    }
  });
  return anchors;
}

export interface GlyphRun {
  text: string;
  x: number;
  y: number;
  width: number;
  direction: 'ltr' | 'rtl';
  startIndex: number;
  endIndex: number;
}

/** Contiguous RTL letters render as one shaped text run.
 * Separate SVG text elements would break Arabic joining and
 * show isolated letter forms; LTR keeps one element per glyph
 * so caps can squash independently. */
export function glyphRuns(anchors: readonly CharacterAnchor[]): GlyphRun[] {
  const runs: GlyphRun[] = [];
  let index = 0;
  while (index < anchors.length) {
    const first = anchors[index];
    if (first.direction !== 'rtl' || first.char === ' ' || graphemeDirection(first.char) !== 'rtl') {
      runs.push({
        text: first.char, x: first.x, y: first.y, width: first.width,
        direction: first.direction, startIndex: first.index, endIndex: first.index,
      });
      index += 1;
      continue;
    }
    let end = index;
    while (end + 1 < anchors.length
      && graphemeDirection(anchors[end + 1].char) === 'rtl'
      && anchors[end + 1].direction === 'rtl'
      && anchors[end + 1].char !== ' '
      && anchors[end + 1].y === first.y
      && anchors[end + 1].index === anchors[end].index + 1) end += 1;
    const group = anchors.slice(index, end + 1);
    const left = Math.min(...group.map((anchor) => anchor.x - anchor.width / 2));
    const right = Math.max(...group.map((anchor) => anchor.x + anchor.width / 2));
    runs.push({
      text: group.map((anchor) => anchor.char).join(''),
      x: (left + right) / 2,
      y: first.y,
      width: right - left,
      direction: 'rtl',
      startIndex: first.index,
      endIndex: anchors[end].index,
    });
    index = end + 1;
  }
  return runs;
}

/** Long desktop phrases wrap into a calm block instead of
 * condensing into one dense ribbon. Normal phrases keep the
 * exact one-line fit they have always had. */
export function desktopWrapLineWidth(
  text: string,
  naturalWidth: number,
  viewportWidth: number,
): number {
  const length = graphemeLength(text.trim());
  // A single spaceless word never wraps, however long: one
  // line, scaled whole by the fit, so typing past the line
  // width shrinks smoothly instead of jumping to two lines.
  if (viewportWidth < 700 || length <= 24 || naturalWidth <= 0
    || !text.trim().includes(' ')) {
    return Number.POSITIVE_INFINITY;
  }
  const lines = length > 36 ? 3 : 2;
  return Math.max(980, Math.ceil((naturalWidth / lines) * 1.06));
}

/** Longer phone phrases get wider lines: fewer, larger lines
 * read better than many small ones at the same glyph size. */
export function mobileWrapLineWidth(text: string): number {
  const length = graphemeLength(text.trim());
  if (length > 36) return 1380;
  if (length > 24) return 1180;
  return MOBILE_MAX_LINE_WIDTH;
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
function spiralPoints(start: Point, centre: Point, direction: -1 | 1, side: number, rng: () => number, maxTurns = 1.3): Point[] {
  const turns = range(rng, 1.0, maxTurns);
  const startAngle = Math.atan2(start.y - centre.y, start.x - centre.x);
  const sweep = direction * side * turns * Math.PI * 2;
  const radius = Math.hypot(start.x - centre.x, start.y - centre.y);
  const steps = 30;
  const points: Point[] = [start];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const angle = startAngle + sweep * t * t * (3 - 2 * t);
    const r = radius * (1 - 0.8 * t);
    points.push({ x: centre.x + Math.cos(angle) * r, y: centre.y + Math.sin(angle) * r });
  }
  return points;
}

function pointsPath(points: Point[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
}

function tendrilGeometry(start: Point, direction: -1 | 1, side: number, rng: () => number): { path: string; points: Point[] } {
  // Small irregular curls, about 45 to 65px once fitted.
  const reach = range(rng, 0.16, 0.24) * X_HEIGHT;
  const centre: Point = {
    x: start.x + side * reach,
    y: start.y + direction * range(rng, 0.02, 0.18) * X_HEIGHT,
  };
  const points = spiralPoints(start, centre, direction, side, rng);
  return { path: pointsPath(points), points };
}

/**
 * Stage fit scale. Type is capped by viewport height: the rendered
 * x-height stays near 13 percent of the height however short
 * the word is, about 125px at 959 tall, proportional to the
 * reference video cap height near 145px. Playfair Display's x-height is 0.514em; the app passes
 * the measured x-height of the loaded font so the cap holds for
 * fallbacks too. Long lines shrink once the whole garden, tails included,
 * would pass 88 percent of the viewport width.
 */
export const GLYPH_X_HEIGHT = BASE_FONT_SIZE * 0.514;
/** About 125px x-height at a 959px tall viewport, proportional
 * to the reference video cap height of about 145px. */
export const TYPE_HEIGHT_FRACTION = 0.13;
/** Baseline at 60.2 percent of viewport height, about 577px at 959,
 * so ascender tops land near y 365 at that height. */
export const BASELINE_FRACTION = 0.592;
/** Garden width allowance beyond the typed line for runner tails,
 * curls and the caret. Fitting the text alone let tails and edge
 * heads clip off stage while the type looked oversized. */
export const GARDEN_TAIL_ALLOWANCE = X_HEIGHT * 1.55;

export function gardenWidthFor(contentWidth: number): number {
  return contentWidth > 0 ? contentWidth + GARDEN_TAIL_ALLOWANCE : 0;
}

export interface TypeFit {
  scale: number;
  /** Horizontal glyph condense actually rendered. Long phrases
   * condense toward a tall narrow Didone instead of shrinking
   * the x-height, matching the reference width to height ratio. */
  condense: number;
  /** Uppercase vertical squash in mixed case, so caps sit near
   * 170px while lowercase x-height sits near 150px at 959 tall.
   * Playfair cap to x ratio is 1.4, the reference ratio is near
   * 1.13, so caps alone cannot share the lowercase scale. */
  capSquash: number;
}

/**
 * Rendered type fit, in real viewport pixels. Targets measured
 * from the Midnight reference at 1920x959: cap height about
 * 150px, lowercase x-height about 150px, ascender about 215px,
 * phrase width about 1520 to 1535px, baseline 57.5 percent.
 * Scale is set by case class, never by phrase width alone:
 * width-only fitting made short caps oversize and long
 * lowercase undersize. Width overflow is absorbed by condense,
 * quantised so recentring does not jitter per keystroke.
 */
export function typeFit(
  text: string,
  naturalWidth: number,
  viewportWidth: number,
  viewportHeight: number,
  typeface: TypefaceId = 'playfair',
  world: 'bloom' | 'cosmic' = 'bloom',
): TypeFit {
  // Per-face optical metrics: the fit targets the same
  // rendered x-height and cap height whichever face is
  // selected, so switching typeface changes the voice,
  // not the size of the composition.
  const face = TYPEFACES[typeface];
  const faceXHeight = face.xHeightEm * face.scale * BASE_FONT_SIZE;
  const faceCapHeight = face.capHeightEm * face.scale * BASE_FONT_SIZE;
  const upperCount = (text.match(/\p{Lu}/gu) ?? []).length;
  const lowerCount = (text.match(/\p{Ll}/gu) ?? []).length;
  // Trace scale: about 17 percent larger than the previous fit.
  // A 12-character phrase fills about 85 percent of the width with
  // cap and x-height near 163px at 959 tall.
  // Narrow stages cap type by width as well as height: a tall
  // phone otherwise gets desktop-height letters squeezed into a
  // ribbon with roses wider than the word.
  const target = viewportWidth < 700
    ? Math.min((viewportHeight * 150) / 959, viewportWidth * 0.22)
    : (viewportHeight * 150) / 959;
  // Case mix is continuous, never a binary flip: one lowercase
  // letter in a caps word moves the fit by roughly one letter's
  // share, so existing type and plants keep their size and only
  // recentre. All-caps and all-lowercase keep their targets.
  const letterCount = upperCount + lowerCount;
  const effectiveHeight = letterCount > 0
    ? (upperCount * faceCapHeight + lowerCount * faceXHeight) / letterCount
    : faceCapHeight;
  const baseScale = target / effectiveHeight;
  let scale = baseScale;
  let condense = TEXT_CONDENSE;
  if (naturalWidth > 0) {
    // Narrow stages budget for runner tails too, so curls
    // stay on screen instead of cropping at the edges.
    const maxWidth = viewportWidth * (viewportWidth < 700 ? 0.86 : 0.797);
    if (naturalWidth * scale < maxWidth) {
      // Short words grow toward filling the stage instead of
      // sitting small at the phrase cap. The cap keeps a single
      // character from becoming a poster on its own.
      scale = Math.min((viewportWidth * (viewportWidth < 700 ? 0.86 : 0.797)) / naturalWidth, baseScale);
    } else if (!text.trim().includes(' ')) {
      // One spaceless word stays one line. A gentle condense
      // floor of 0.94 absorbs the first overflow so wider
      // typefaces keep their optical height instead of
      // shrinking whole; scale absorbs the rest, so each
      // typed letter shrinks the line a little more instead
      // of collapsing it mid word. Never a visible squash.
      const ratio = maxWidth / (naturalWidth * scale);
      condense = Math.max(0.94, Math.min(1, Math.floor(ratio * 100) / 100));
      scale *= ratio / condense;
    } else {
      const raw = TEXT_CONDENSE * (maxWidth / (naturalWidth * scale));
      if (raw < TEXT_CONDENSE) {
        // Cosmic faces never stretch tall and narrow: the
        // old 0.62 desktop floor turned Jost into a ribbon
        // on long phrases. Scale absorbs overflow instead.
        const floor = viewportWidth < 700 ? 1 : world === 'cosmic' ? 0.9 : 0.62;
        // Quantised to hundredths: resize drags and keyboard
        // animation otherwise regenerate the whole scene for a
        // sub-pixel condense change every frame.
        condense = Math.max(floor, Math.floor(raw * 100) / 100);
        if (raw < floor) scale *= raw / floor;
      }
    }
  }
  const renderedCap = faceCapHeight * scale;
  const mixedCapTarget = (viewportHeight * 170) / 959;
  // Squash also eases in with the case mix: it only engages once
  // the rendered cap passes the mixed target, which one lowercase
  // letter in a caps word never reaches.
  const capSquash = Math.min(1, mixedCapTarget / renderedCap);
  return { scale, condense, capSquash };
}

/** Glyph widths rescaled from the natural condense to the fitted
 * condense, so anchors, plants and glyph centres stay aligned. */
export function condenseWidths(
  widths: GlyphWidths,
  condense: number,
): Record<string, number> {
  const factor = condense / TEXT_CONDENSE;
  return Object.fromEntries(
    Object.entries(widths).map(([char, width]) => [char, width * factor]),
  );
}

/** Phone garden fit: the whole garden, tails and edge roses
 * included, stays inside 94 percent of the width with safe
 * margins, and the wrapped block centres between the chrome
 * and the hint instead of sinking toward the bottom. The
 * style slider gets its own chrome row on phones, so its
 * height joins the top reserve instead of hiding the world
 * toggle or overlapping the garden. */
export function mobileGardenFit(
  contentWidth: number,
  lineCount: number,
  lineHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  baseScale: number,
  topReserveExtra = 0,
  bottomReserveExtra = 0,
): { scale: number; baseline: number } {
  const short = viewportHeight < 500;
  const topReserve = (short ? 88 : 108) + topReserveExtra;
  const bottomReserve = (short ? 78 : 114) + bottomReserveExtra;
  const available = Math.max(180, viewportHeight - topReserve - bottomReserve);
  const topExtent = 285;
  const bottomExtent = (lineCount - 1) * lineHeight + 220;
  const extentHeight = topExtent + bottomExtent;
  const widthScale = contentWidth > 0
    ? (viewportWidth * 0.94) / (contentWidth + 110)
    : baseScale;
  const scale = Math.min(baseScale, widthScale, available / extentHeight);
  const baseline = topReserve
    + Math.max(0, (available - extentHeight * scale) / 2)
    + topExtent * scale;
  return { scale, baseline };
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
  // 125px at 959 tall, width caps the whole garden, tails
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
  const count = 6 + Math.floor(rng() * 2); // 6 to 7 lobes, inside the 5 to 7 shallow-scallop range
  const fullerAngle = range(rng, 0, Math.PI * 2);
  const fullness = range(rng, 0.05, 0.11);
  const lobes = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const bias = Math.cos(angle - fullerAngle) * fullness;
    return {
      radius: range(rng, 0.9, 1.03) + bias,
      jitter: range(rng, -0.13, 0.13),
      valley: range(rng, 0.9, 0.97),
    };
  });
  // Guarantee visible asymmetry on every head.
  const radii = lobes.map((lobe) => lobe.radius);
  const spread = Math.max(...radii) - Math.min(...radii);
  if (spread < 0.1) {
    const mean = radii.reduce((sum, r) => sum + r, 0) / radii.length;
    const factor = spread > 0.001 ? 0.1 / spread : 1;
    for (const lobe of lobes) lobe.radius = mean + (lobe.radius - mean) * factor;
  }
  return lobes;
}

/**
 * Broken contour arcs: a wavy scallop line near the edge, then partial
 * spiral arcs winding in. Coverage is about a third less than full
 * rings, and small heads stay plain like young buds.
 */
function roseContours(rng: () => number, diameter: number): ContourArc[] {
  if (diameter < 0.3 * X_HEIGHT) return [];
  // Two partial, offset arcs only: a broken outer scallop and one
  // short inner spiral. Full concentric rings read as a target
  // disc, so sweeps stay well under a full turn and centres drift.
  const cx = range(rng, -0.18, 0.18);
  const cy = range(rng, -0.16, 0.16);
  const arcs: ContourArc[] = [
    {
      r: range(rng, 0.16, 0.24),
      start: range(rng, -180, 180),
      sweep: range(rng, 155, 235),
      cx,
      cy,
      wavy: false,
    },
    {
      r: range(rng, 0.52, 0.66),
      start: range(rng, -180, 180),
      sweep: range(rng, 115, 185),
      cx: cx * 0.6,
      cy: cy * 0.6 + range(rng, -0.04, 0.06),
      wavy: true,
    },
  ];
  if (diameter > 0.85 * X_HEIGHT && rng() < 0.55) {
    arcs.push({
      r: range(rng, 0.34, 0.44),
      start: range(rng, -180, 180),
      sweep: range(rng, 90, 155),
      cx: cx * 0.8,
      cy: cy * 0.8,
      wavy: false,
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
    rotation: range(rng, -24, 24),
    // Flat head, 1.25 to 1.45 wider than tall.
    squash: range(rng, 0.69, 0.8),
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
  // One size language for every case: a lowercase letter joining
  // a caps word grows the same rose structure, not a smaller one.
  const roll = rng();
  if (roll < 0.25) return range(rng, 0.94, 1.1) * X_HEIGHT;
  if (roll < 0.7) return range(rng, 0.82, 0.98) * X_HEIGHT;
  return range(rng, 0.68, 0.84) * X_HEIGHT;
}

function generatePlant(
  anchor: CharacterAnchor,
  seed: number,
): PlantSystem {
  const rng = rngFor(['bloom-plant', seed, anchor.index, anchor.char]);

  // Alternate above the x-height and below the baseline along the word so
  // roses frame the type instead of covering it. Descenders mostly grow
  // up, away from their own tails.
  // Spaces never reach here: a space grows nothing. Only the next
  // typed character bridges the gap with its connections.
  // The reference garden lives on the cap line: most heads cluster
  // above and overlapping the tops, only two or three drop below
  // the baseline across a phrase. No alternating row rhythm.
  const belowSlot = anchor.index % 4 === 3;
  let direction: -1 | 1 = belowSlot ? 1 : -1;
  if (DESCENDERS.has(anchor.char) && direction === 1 && rng() < 0.5) direction = -1;

  const side = rng() < 0.5 ? -1 : 1;
  // Each branch roots exactly on the low runner near its letter
  // edge. One root point, no connector segment, so the branch and
  // runner can never drift apart or read as separate lines.
  const node = runnerPoint(anchor, seed);
  // The branch roots exactly on the runner node, the same point
  // the neighbouring runner segments end at, so the vine is one
  // continuous connected structure with no detached root.
  const base: Point = { x: node.x, y: node.y };

  // Density trellises the type at a sustained rate: the
  // companion pattern below is periodic by index, never an
  // early-letters-only bonus, so letter 40 is planted as
  // thickly as letter 4 and appending reshuffles nothing.
  const isUpper = /\p{Lu}/u.test(anchor.char);
  // Every letter carries a mature rose. Probability gating left
  // whole halves of a phrase empty on unlucky seeds.
  const hasFlower = true;
  // Varied head sizes with a wide spread, plain buds where there is
  // no rose. Heads cluster over the letter tops, offset from glyph
  // centres; below-baseline roses cross the baseline instead of
  // hanging detached under it. Upward heads run slightly larger,
  // so the colour sits over the type like the reference.
  const flowerDiameter = headDiameter(rng) * (direction === -1 ? 1.0 : 0.92)
    * (anchor.char === 'X' ? 0.62 : 1);
  // Legibility first: heads sit over letter tops and edges or
  // crossing the baseline, offset from glyph centres, never over
  // counters or the main stems of the letterforms.
  const headCentre: Point = {
    // v99: heads live on the silhouette, not inside it. The
    // centre sits out over a letter edge or the inter-letter
    // gap and up on the cap line (or hanging below the
    // baseline), so the rose breaks the glyph outline and
    // reads as a plant layer over the type. Centred lower,
    // heads were embedded in counters and half hidden.
    x: anchor.x + side * anchor.width * range(rng, 0.42, 0.86),
    y: anchor.y + (direction === -1
      ? -X_HEIGHT * range(rng, 1.18, 1.52)
      : X_HEIGHT * range(rng, 0.55, 0.85)),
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
  const bow = side * range(rng, 0.05, 0.17) * X_HEIGHT;
  const p0: Point = { x: 0, y: 0 };
  const p3: Point = { x: attach.x - base.x, y: attach.y - base.y };
  const p1: Point = { x: p3.x * range(rng, 0.08, 0.3) + bow, y: p3.y * range(rng, 0.24, 0.42) };
  const p2: Point = { x: p3.x * range(rng, 0.62, 0.9) - bow * range(rng, 0.08, 0.28), y: p3.y * range(rng, 0.62, 0.84) };

  const stemPath = cubicPath(p0, p1, p2, p3);
  // No front stem segment. A partial front stretch made the vine
  // vanish behind a glyph then pop back over it. Stems stay behind
  // the type for their whole length, roses overlap the edges.
  // Some stems weave in front of their glyph, the rest behind.
  // Either way the stem is drawn once, never duplicated.
  const stemFrontPath = rng() < 0.26 ? stemPath : null;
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
  const dropsBelow = direction === -1 && rng() < 0.34;
  const tendrilCount = dropsBelow ? 0 : rng() < 0.3 ? 1 : 0;
  for (let i = 0; i < tendrilCount; i += 1) {
    const tendrilStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.72, 0.92));
    const tendril = tendrilGeometry(tendrilStart, direction, rng() < 0.5 ? -side : side, rng);
    tendrilPaths.push(tendril.path);
    hitPolylines.push(tendril.points.map((point) => ({ x: base.x + point.x, y: base.y + point.y })));
  }
  // Most upward plants also send one tendril below the baseline,
  // so vine work frames the word from underneath as well.
  if (dropsBelow) {
    const dropStart = cubicPoint(p0, p1, p2, p3, range(rng, 0.08, 0.3));
    const dropEnd: Point = {
      x: dropStart.x + side * range(rng, 0.24, 0.48) * X_HEIGHT,
      y: anchor.y - base.y + range(rng, 0.34, 0.72) * X_HEIGHT,
    };
    const dropC1 = { x: dropStart.x + side * 0.1 * X_HEIGHT, y: dropStart.y + 0.22 * X_HEIGHT };
    const dropC2 = { x: dropEnd.x - side * 0.16 * X_HEIGHT, y: dropEnd.y - 0.18 * X_HEIGHT };
    tendrilPaths.push(cubicPath(dropStart, dropC1, dropC2, dropEnd));
    hitPolylines.push(Array.from({ length: 13 }, (_, i) => {
      const point = cubicPoint(dropStart, dropC1, dropC2, dropEnd, i / 12);
      return { x: base.x + point.x, y: base.y + point.y };
    }));
    const dropTendril = tendrilGeometry(dropEnd, 1, side, rng);
    tendrilPaths.push(dropTendril.path);
    hitPolylines.push(dropTendril.points.map((point) => ({ x: base.x + point.x, y: base.y + point.y })));
  }

  // One upright opposite pair per plant, tips up and out into
  // negative space, behind the type. Below-baseline plants keep
  // leaves pointing up too: flipped leaves hung in blue curtains
  // under the word. They unfold from their attachment with a
  // small stagger, complete within about 250ms.
  const leafPairs = 1;
  const leaves: LeafSpec[] = [];
  for (let pair = 0; pair < leafPairs; pair += 1) {
    const t = 0.38 + pair * 0.24 + range(rng, -0.08, 0.08);
    const point = cubicPoint(p0, p1, p2, p3, Math.min(0.9, t));
    const sides = [-1, 1] as const;
    for (const leafSide of sides) {
      const hanging = false;
      leaves.push({
        id: `leaf-${anchor.index}-${pair}-${leafSide}`,
        x: point.x,
        y: point.y,
        // Reference-length blades, so leaves read as mass in the
        // negative space around glyph tops, not accents.
        length: range(rng, 0.42, 0.6) * X_HEIGHT,
        rotation: hanging
          ? range(rng, 150, 195)
          : leafSide * range(rng, 26, 52) + range(rng, -7, 7),
        delay: (pair * 2 + (leafSide > 0 ? 1 : 0)) * BIRTH_TIMING.leafStaggerMs,
        layer: rng() < 0.3 ? 'front' : 'back',
        phase: range(rng, 0, Math.PI * 2),
      });
    }
  }
  // Second spray pair on three letters in four, all the way
  // to character 48, from its own seeded stream so existing
  // geometry never reshuffles. Periodic by index: the old
  // early-letters-only spray left long phrases bare at the
  // tail, which is exactly what Pink flagged.
  if (anchor.index % 4 !== 3) {
    const spray = rngFor(['bloom-spray', seed, anchor.index, anchor.char]);
    const point = cubicPoint(p0, p1, p2, p3, range(spray, 0.58, 0.82));
    for (const leafSide of [-1, 1] as const) {
      leaves.push({
        id: `leaf-${anchor.index}-1-${leafSide}`,
        x: point.x,
        y: point.y,
        length: range(spray, 0.42, 0.54) * X_HEIGHT,
        rotation: leafSide * range(spray, 30, 56) + range(spray, -7, 7),
        delay: (2 + (leafSide > 0 ? 1 : 0)) * BIRTH_TIMING.leafStaggerMs,
        layer: spray() < 0.28 ? 'front' : 'back',
        phase: range(spray, 0, Math.PI * 2),
      });
    }
  }

  // Phrase bloom stagger: heads open left to right across about
  // 1 to 1.5 seconds total, contours arriving last.
  const bloomDelay = Math.min(anchor.index, 14) * 80;
  const flower: FlowerSpec | null = hasFlower
    ? makeFlower(
        rng,
        { x: headCentre.x - base.x, y: headCentre.y - base.y },
        flowerDiameter,
        rng() < 0.56 ? 'front' : 'back',
        bloomDelay,
      )
    : null;

  const bud: BudSpec | null = hasFlower
    ? null
    : {
        x: headCentre.x - base.x,
        y: headCentre.y - base.y,
        length: headSize,
        rotation: side * range(rng, 8, 30) + (direction === 1 ? 180 : 0),
        delay: bloomDelay,
        layer: rng() < 0.5 ? 'front' : 'back',
      };

  // Companion heads: small roses and plain buds clustered against the
  // main head or carried on a branch off the stem. Together with the
  // main head and runner buds this gives roughly 1.6 heads per
  // character on short words at varied sizes, with clusters merging
  // like the reference instead of one badge per letter.
  const extraHeads: FlowerSpec[] = [];
  const branchPaths: string[] = [];
  // Deterministic companion pattern by index, so head count and
  // distribution hold on every seed and appending never changes
  // an earlier plant. Sustained periodic rate at every length:
  // roughly 1.9 heads per letter from the first word to
  // character 48, clusters included. No early-only bonus.
  const baseCompanions = anchor.char === 'X'
    ? 1
    : isUpper
      ? (anchor.index % 4 !== 3 ? 1 : 0)
      : (anchor.index % 3 !== 2 ? 1 : 0);
  const companionCount = baseCompanions
    + (anchor.index % 5 === 2 ? 1 : 0);
  for (let i = 0; i < companionCount; i += 1) {
    const diameter = (anchor.char === 'X' ? range(rng, 0.38, 0.5) : range(rng, 0.38, 0.62))
      * X_HEIGHT;
    const clustered = rng() < 0.78;
    let centre: Point;
    if (clustered) {
      // Clusters spread sideways along the x-height band, heads
      // overlapping glyph tops, not stacked in rows.
      const angle = (rng() < 0.5 ? 0 : Math.PI) + range(rng, -0.75, 0.75);
      const dist = (flowerDiameter + diameter) * range(rng, 0.5, 0.66);
      centre = {
        x: headCentre.x - base.x + Math.cos(angle) * dist,
        // Pushed a little further past the silhouette than the
        // main head, so clusters spill over tops and gaps
        // instead of nesting inside the glyph.
        y: headCentre.y - base.y + Math.sin(angle) * dist * 0.45
          + direction * range(rng, 0, 0.14) * X_HEIGHT,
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
        x: branchBase.x + branchSide * range(rng, 0.55, 0.9) * X_HEIGHT,
        y: branchBase.y + direction * range(rng, 0.3, 0.75) * X_HEIGHT,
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
      rng, centre, diameter, rng() < 0.52 ? 'front' : 'back', bloomDelay + range(rng, 40, 90),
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
    stemWidth: range(rng, 3.6, 4.2) * (0.45 + 100 / 182),
    flower,
    bud,
    extraHeads,
    leaves,
    hitPolylines,
    phase: range(rng, 0, Math.PI * 2),
    swayDuration: range(rng, 3.8, 5.6),
  };
}

function runnerPoint(anchor: CharacterAnchor, seed: number): Point {
  const rng = rngFor(['bloom-runner-point', seed, anchor.index, anchor.char]);
  // Connection nodes wander between the cap line and the baseline.
  // There is no straight runner ruling through the counters: each
  // segment arcs in a long S between neighbouring nodes, weaving
  // behind and in front of glyphs, so the network reads as stems.
  const wave = Math.sin(anchor.index * 1.35 + (seed % 11) * 0.7) * 0.26;
  return {
    x: anchor.x + range(rng, -0.22, 0.22) * anchor.width,
    // Nodes wander from near the cap line down toward the
    // baseline, so the vine weaves over tops and through gaps
    // where it can be seen, instead of hiding behind glyph
    // bodies at mid-height.
    y: anchor.y + (-0.92 + wave + range(rng, -0.1, 0.1)) * X_HEIGHT,
  };
}

function generateRunner(from: CharacterAnchor, to: CharacterAnchor, seed: number, bridgesGap = to.index - from.index > 1): RunnerSegment {
  const rng = rngFor(['bloom-runner', seed, from.index, from.char, to.char]);
  const p0 = runnerPoint(from, seed);
  const p3 = runnerPoint(to, seed);
  const dx = p3.x - p0.x;
  // Long S arc: the segment bows well above or below the straight
  // line between nodes, looping past counters and over cap tops,
  // then curls back to the next plant. Successive segments bow to
  // opposite sides, so no horizontal line ever forms.
  const bowSide = from.index % 2 === 0 ? -1 : 1;
  const mid: Point = {
    x: p0.x + dx * range(rng, 0.42, 0.58),
    y: (p0.y + p3.y) / 2 + bowSide * range(rng, 0.07, 0.22) * X_HEIGHT,
  };
  const c1: Point = { x: p0.x + dx * 0.18, y: p0.y + (mid.y - p0.y) * range(rng, 0.1, 0.4) };
  const c2: Point = { x: mid.x - dx * 0.16, y: mid.y - bowSide * range(rng, 0.02, 0.18) * X_HEIGHT };
  const c3: Point = { x: mid.x + dx * 0.16, y: mid.y + bowSide * range(rng, 0.02, 0.18) * X_HEIGHT };
  const c4: Point = { x: p3.x - dx * 0.18, y: p3.y + (mid.y - p3.y) * range(rng, 0.1, 0.4) };
  const firstHalf = cubicPath(p0, c1, c2, mid);
  const f = (n: number) => n.toFixed(1);
  const secondHalf = `C ${f(c3.x)} ${f(c3.y)}, ${f(c4.x)} ${f(c4.y)}, ${f(p3.x)} ${f(p3.y)}`;
  const path = `${firstHalf} ${secondHalf}`;

  // Leaf spray nodes only. Buds strung along the connection read
  // as beads on a string; plain buds stay rare at stem tips.
  const nodes: RunnerNode[] = [];
  if (rng() < 0.8) {
    const point = cubicPoint(p0, c1, c2, mid, range(rng, 0.3, 0.9));
    const nodeSide = rng() < 0.5 ? -1 : 1;
    nodes.push({
      id: `runner-node-${from.index}-0`,
      x: point.x,
      y: point.y,
      kind: 'leaf',
      length: range(rng, 0.36, 0.52) * X_HEIGHT,
      rotation: nodeSide * range(rng, 16, 50),
      delay: 650,
      phase: range(rng, 0, Math.PI * 2),
    });
    // A second smaller leaf opposite the first turns the node
    // into a spray, like the reference vine work between letters.
    if (rng() < 0.7) {
      nodes.push({
        id: `runner-node-${from.index}-1`,
        x: point.x,
        y: point.y,
        kind: 'leaf',
        length: range(rng, 0.3, 0.44) * X_HEIGHT,
        rotation: -nodeSide * range(rng, 20, 54),
        delay: 720,
        phase: range(rng, 0, Math.PI * 2),
      });
    }
  }

  if (bridgesGap) {
    // The cut at a space leaves a small red bud on the tendril
    // bridging the gap, rather than an empty break.
    nodes.push({
      id: `runner-space-bud-${from.index}`,
      x: mid.x,
      y: mid.y,
      kind: 'bud',
      length: range(rng, 0.3, 0.4) * X_HEIGHT,
      rotation: range(rng, -24, 24),
      delay: 900,
      phase: range(rng, 0, Math.PI * 2),
    });
  }
  return {
    id: `runner-${seed}-${from.index}`,
    fromIndex: from.index,
    toIndex: to.index,
    path,
    // Whole segments weave in front or behind, drawn once.
    // A duplicated front half doubled the line and tangled it.
    frontPath: rng() < 0.34 ? path : null,
    nodes,
    stemWidth: range(rng, 3.0, 3.5) * VINE_SCALE,
    hitPoints: [
      ...Array.from({ length: 9 }, (_, i) => cubicPoint(p0, c1, c2, mid, i / 8)),
      ...Array.from({ length: 8 }, (_, i) => cubicPoint(mid, c3, c4, p3, (i + 1) / 8)),
    ],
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
  const reach = beforeGap ? range(rng, 0.34, 0.46) * X_HEIGHT : range(rng, 0.78, 1.05) * X_HEIGHT;
  const curlCentre: Point = {
    x: start.x + side * reach,
    y: start.y + range(rng, -0.38, 0.26) * X_HEIGHT,
  };
  const approach: Point = {
    x: curlCentre.x - side * range(rng, 0.11, 0.17) * X_HEIGHT,
    y: curlCentre.y + range(rng, 0.08, 0.2) * X_HEIGHT,
  };
  const runC1 = { x: start.x + side * reach * 0.36, y: start.y - range(rng, 0.04, 0.16) * X_HEIGHT };
  const runC2 = { x: approach.x - side * reach * 0.3, y: approach.y + range(rng, 0.02, 0.12) * X_HEIGHT };
  const runPath = cubicPath(start, runC1, runC2, approach);
  const curlPoints = spiralPoints(approach, curlCentre, 1, side, rng, 1.2);
  const curl = pointsPath(curlPoints);
  return {
    id: `tail-${seed}-${anchor.index}-${side}`,
    path: `${runPath} ${curl.slice(curl.indexOf('L'))}`,
    stemWidth: range(rng, 2.6, 3.1) * VINE_SCALE,
    hitPoints: [
      ...Array.from({ length: 13 }, (_, i) => cubicPoint(start, runC1, runC2, approach, i / 12)),
      ...curlPoints.slice(1),
    ],
    cutBud: beforeGap ? {
      x: approach.x,
      y: approach.y,
      length: range(rng, 0.32, 0.42) * X_HEIGHT,
      rotation: range(rng, -28, 28),
      delay: 900,
      layer: 'front',
    } : null,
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
  return last.direction === 'rtl'
    ? last.x - last.width / 2 - 10
    : last.x + last.width / 2 + 10;
}

export function caretYFor(scene: Pick<BloomScene, 'anchors'>): number {
  return scene.anchors[scene.anchors.length - 1]?.y ?? 0;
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

/** Per-plant cache. Typing appends one letter, but the whole
 * garden used to regenerate every plant on each keystroke:
 * about 1.2ms at 48 characters on a fast machine, several
 * times that on a low-end phone. A plant depends only on its
 * seed and anchor geometry, so an unchanged anchor reuses the
 * exact same plant object. Bounded: a full cache clears. */
const plantCache = new Map<string, PlantSystem>();

function cachedPlant(anchor: CharacterAnchor, seed: number): PlantSystem {
  const key = [seed, anchor.index, anchor.char,
    anchor.x.toFixed(2), anchor.y, anchor.width.toFixed(2),
    anchor.direction].join('|');
  const hit = plantCache.get(key);
  if (hit) return hit;
  evictOldest(plantCache, 600);
  const plant = generatePlant(anchor, seed);
  plantCache.set(key, plant);
  return plant;
}

const runnerCache = new Map<string, RunnerSegment>();
const tailCache = new Map<string, RunnerTail>();

function anchorKey(anchor: CharacterAnchor): string {
  return [anchor.index, anchor.char, anchor.x.toFixed(2), anchor.y,
    anchor.width.toFixed(2), anchor.direction].join('|');
}

function cachedRunner(from: CharacterAnchor, to: CharacterAnchor, seed: number, bridgesGap: boolean): RunnerSegment {
  const key = `${seed}|${anchorKey(from)}|${anchorKey(to)}|${bridgesGap}`;
  let hit = runnerCache.get(key);
  if (!hit) {
    evictOldest(runnerCache, 600);
    hit = generateRunner(from, to, seed, bridgesGap);
    runnerCache.set(key, hit);
  }
  return hit;
}

function cachedTail(anchor: CharacterAnchor, seed: number, side: -1 | 1, beforeGap = false): RunnerTail {
  const key = `${seed}|${anchorKey(anchor)}|${side}|${beforeGap}`;
  let hit = tailCache.get(key);
  if (!hit) {
    evictOldest(tailCache, 600);
    hit = generateTail(anchor, seed, side, beforeGap);
    tailCache.set(key, hit);
  }
  return hit;
}

export function generateBloomScene(
  text: string,
  seed: number,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
  baseDirection?: 'ltr' | 'rtl',
): BloomScene {
  const anchors = layoutText(text, widths, maxLineWidth, baseDirection);
  // Every character grows a plant except spaces. A space grows
  // nothing: it advances the caret and pauses the runner. Only
  // the next typed character grows, and its runner segment
  // bridges back across the gap to the previous word.
  const letterAnchors = anchors.filter((anchor) => anchor.char.trim());
  const plants = letterAnchors.map((anchor) => cachedPlant(anchor, seed));

  const runners: RunnerSegment[] = [];
  // No flower to flower links. The runner is the only connection.
  const links: StemLink[] = [];
  // Connect visual neighbours per line. Logical neighbours at a
  // direction boundary sit at opposite ends of a segment, so a
  // logical runner slashed across intervening glyphs. Pure LTR
  // and RTL lines keep identical pairs, so accepted Bloom art
  // is unchanged; only mixed boundaries reconnect at the seam.
  const linesY = [...new Set(letterAnchors.map((anchor) => anchor.y))];
  for (const y of linesY) {
    const visual = letterAnchors.filter((anchor) => anchor.y === y)
      .sort((a, b) => a.x - b.x);
    for (let i = 0; i < visual.length - 1; i += 1) {
      const [from, to] = visual[i].index < visual[i + 1].index
        ? [visual[i], visual[i + 1]] : [visual[i + 1], visual[i]];
      const bridgesGap = anchors.some((anchor) => anchor.char === ' '
        && anchor.index > from.index && anchor.index < to.index);
      runners.push(cachedRunner(from, to, seed, bridgesGap));
    }
  }

  // One tail past each outer edge, running well beyond the word
  // into a curl. A trailing space pauses the runner in a short
  // curl ahead of the gap; typing the next character replaces it
  // with the bridging runner segment.
  const tails: RunnerTail[] = [];
  if (letterAnchors.length > 0) {
    const lines = [...new Set(letterAnchors.map((anchor) => anchor.y))];
    lines.forEach((y, lineIndex) => {
      const lineLetters = letterAnchors.filter((anchor) => anchor.y === y);
      const visual = [...lineLetters].sort((a, b) => a.x - b.x);
      const trailingSpace = lineIndex === lines.length - 1
        && anchors.length > 0 && !anchors[anchors.length - 1].char.trim();
      const trailingRtl = trailingSpace
        && anchors[anchors.length - 1].direction === 'rtl';
      tails.push(cachedTail(visual[0], seed, -1, trailingRtl));
      tails.push(cachedTail(
        visual[visual.length - 1], seed, 1, trailingSpace && !trailingRtl,
      ));
    });
  }

  const lastAnchor = anchors[anchors.length - 1];
  const lineCount = anchors.length
    ? Math.max(...anchors.map((anchor) => anchor.y)) / MOBILE_LINE_HEIGHT + 1
    : 1;
  const widestLine = anchors.reduce((widest, anchor) => Math.max(widest, anchor.x + anchor.width / 2), 0);
  const contentWidth = !lastAnchor
    ? 0
    : lastAnchor.char === ' '
      ? Math.max(widestLine, caretXFor({ anchors, plants }) + 8)
      : widestLine;

  // Ambient idle life is only the existing roses scaling gently.
  // Extra heads and falling drops appeared and vanished out of
  // nowhere, so they are gone: stems, leaves and heads stay put.
  const headed = plants.filter((plant) => plant.flower);
  const ambientHeads: AmbientHead[] = [];
  const ambient: AmbientDrop[] = [];

  // The butterfly perches on top of a rose, wings upright, and
  // occasionally relocates to another rose. No continuous flutter.
  const butterflyRng = rngFor(['bloom-butterfly', seed]);
  // Sample evenly across the whole phrase, lower lines too,
  // and carry the plant id so pruned roses lose their perch.
  const perchPlants = headed.length <= 10 ? headed
    : Array.from({ length: 10 }, (_, i) => headed[Math.round(i * (headed.length - 1) / 9)]);
  const perches = perchPlants.map((plant) => ({
    plantId: plant.id,
    x: plant.base.x + plant.flower!.x,
    y: plant.base.y + plant.flower!.y - plant.flower!.diameter * 0.6,
  }));
  const butterfly = graphemeLength(text.trim()) >= 3 && perches.length > 0
    ? {
        perches,
        // Small accent once fitted at desktop scale.
        scale: range(butterflyRng, 0.72, 0.84),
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
      minY: -X_HEIGHT * 2.6,
      maxX: contentWidth + X_HEIGHT * 0.55,
      maxY: (lineCount - 1) * MOBILE_LINE_HEIGHT + X_HEIGHT * 1.5,
    },
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

/** Constant gentle wind through the garden. A travelling wave
 * along the word: each plant leans about its stem base, phase
 * offset by character index so the gust visibly passes letter
 * to letter instead of every flower nodding in unison. Period
 * 3.6s and amplitude capped at 3.4 degrees, so a head roughly
 * 120 local units from its base travels about 14 units peak to
 * peak: unmistakable within two seconds, still a breeze and
 * never jitter. A soft gust envelope crosses the word every
 * 14 seconds, and a small second harmonic keeps the lean from
 * feeling metronomic. The CSS garden-sway keyframes mirror
 * this maths as pure rotation about the base, so stems stay
 * connected to the runner; reduced motion stills it and low
 * quality slows it in the stylesheet. */
export const WIND_PERIOD_SECONDS = 3.6;
export const WIND_MAX_DEG = 3.4;
export const WIND_GUST_PERIOD_SECONDS = 14;
export function windSway(characterIndex: number, phase: number, tSeconds: number): { deg: number; x: number } {
  const arg = (tSeconds / WIND_PERIOD_SECONDS) * Math.PI * 2
    - characterIndex * 0.62 + phase * 0.18;
  const wave = Math.sin(arg);
  const flutter = Math.sin(arg * 2 + phase);
  const gust = 0.86 + 0.14 * Math.sin(
    (tSeconds / WIND_GUST_PERIOD_SECONDS) * Math.PI * 2 - characterIndex * 0.3,
  );
  const lean = 0.86 * wave + 0.14 * flutter;
  return { deg: lean * WIND_MAX_DEG * gust, x: wave * 5.5 * gust };
}
