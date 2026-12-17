import { evictOldest, range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Ember: one connected smoke ribbon weaves through the word.
 *
 * Bloom has a runner vine and Cosmic has constellation spans.
 * Ember earns the same depth with smoke: a seeded ribbon
 * enters from a curl, threads the glyphs at changing heights,
 * passes behind some letters and in front of others, carries
 * spark nodes, and leaves through a second curl. Hero flame
 * wisps grow from smoke nodes at letter edges, alternating
 * depth, instead of one small ornament pasted by every letter.
 * A space ends the smoke cleanly. Only a trailing space
 * leaves sparks waiting in the calm gap.
 *
 * Everything is seeded by seed, character index and character,
 * so appending a letter never reshuffles letters or wisps
 * already on stage. The ribbon itself extends, exactly
 * like Bloom's runner and Cosmic's constellation.
 */

export type EmberWispKind = 'flame' | 'coal' | 'twig';


export interface EmberLetter {
  id: string;
  characterIndex: number;
  char: string;
  centre: Point;
  anchor: Point;
  width: number;
  direction: 'ltr' | 'rtl';
  wordIndex: number;
  /** Tiny seeded tilt and lift, like heat shimmer over coals. */
  tilt: number;
  lift: number;
  phase: number;
  delay: number;
  /** 0 far smoke to 1 near smoke: spark parallax and sway depth. */
  depth: number;
  /** Where the connected smoke threads this glyph. */
  smokeNode: Point;
}

export interface EmberWisp {
  id: string;
  characterIndex: number;
  kind: EmberWispKind;
  /** Root on, or reaching from, a smoke node at a glyph edge. */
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

export interface EmberSmokeSegment {
  path: string;
  layer: 'back' | 'front';
  fromIndex: number;
  toIndex: number;
}

export interface EmberRibbon {
  id: string;
  /** Full connected smoke ribbon through one word on one line. */
  path: string;
  /** Lower translucent ember-bed ribbon under the word. */
  bedPath: string;
  /** Alternating weave segments. Front segments cross letters. */
  segments: EmberSmokeSegment[];
  nodes: Point[];
  sparks: { x: number; y: number; r: number; phase: number }[];
  fromIndex: number;
  toIndex: number;
  /** True when a trailing space left this word in a calm gap. */
  calmGap: boolean;
  gapAt: Point | null;
  gapSide: 1 | -1;
}

export interface EmberSpark {
  x: number;
  y: number;
  radius: number;
  phase: number;
  depth: number;
}

export interface EmberGlowPool {
  x: number;
  y: number;
  rx: number;
  phase: number;
  /** Branching heat arcs, not flat light pads. */
  paths: string[];
}

export interface EmberScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  letters: EmberLetter[];
  wisps: EmberWisp[];
  ribbons: EmberRibbon[];
  sparks: EmberSpark[];
  glowPools: EmberGlowPool[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);

/** Ember bed sits this far under the baseline. */
export const EMBER_BED_DROP = X_HEIGHT * 0.46;

function smokeNodeFor(anchor: CharacterAnchor, seed: number): Point {
  const rng = rngFor(['ember-smoke-node', seed, anchor.index, anchor.char]);
  // Nodes sit at glyph edges, just above x-height or near the
  // baseline. The ribbon weaves around counters instead of
  // striking through them like a rule across the word.
  // Gentle shelf swing: the old 0.92/0.28/1.0/0.18 alternation
  // zigzagged every letter and the ribbon read as a pipe.
  const shelf = [0.95, 0.6, 1.02, 0.56][anchor.index % 4];
  const side = anchor.index % 2 === 0 ? -1 : 1;
  return {
    x: anchor.x + side * anchor.width * range(rng, 0.38, 0.55),
    y: anchor.y - X_HEIGHT * (shelf + range(rng, -0.04, 0.04)),
  };
}

const letterCache = new Map<string, EmberLetter>();
const wispCache = new Map<string, EmberWisp>();
const ribbonCache = new Map<string, EmberRibbon>();

function generateLetters(anchors: CharacterAnchor[], seed: number): EmberLetter[] {
  const letters: EmberLetter[] = [];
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
    const cacheKey = [seed, anchor.index, anchor.char, anchor.x.toFixed(2),
      anchor.y, anchor.width.toFixed(2), anchor.direction, wordIndex].join('|');
    const cached = letterCache.get(cacheKey);
    if (cached) {
      letters.push(cached);
      continue;
    }
    const rng = rngFor(['ember-letter', seed, anchor.index, anchor.char]);
    const letter: EmberLetter = {
      id: `ember-${seed}-${anchor.index}-${anchor.char}`,
      characterIndex: anchor.index,
      char: anchor.char,
      centre: { x: anchor.x, y: anchor.y - X_HEIGHT * 0.52 },
      anchor: { x: anchor.x, y: anchor.y },
      width: anchor.width,
      direction: anchor.direction,
      wordIndex,
      tilt: range(rng, -0.45, 0.45),
      lift: range(rng, -1.5, 1.5),
      phase: range(rng, 0, Math.PI * 2),
      delay: Math.min(anchor.index, 14) * 70,
      depth: Math.min(1, 0.28 + (anchor.index % 3) * 0.27 + range(rng, 0, 0.16)),
      smokeNode: smokeNodeFor(anchor, seed),
    };
    evictOldest(letterCache, 600);
    letterCache.set(cacheKey, letter);
    letters.push(letter);
  }
  return letters;
}

/**
 * A form on every letter, like Bloom roses: even ordinals
 * carry the hero size, odd ordinals a smaller companion
 * flame. Every-second-letter density read sparse beside
 * Bloom however large each flame grew.
 */
function generateWisps(letters: EmberLetter[], seed: number): EmberWisp[] {
  const forms: EmberWisp[] = [];
  // Parity follows the letter ordinal, not the absolute index:
  // absolute parity made a wisp vanish when a second letter
  // joined after a space.
  letters.forEach((letter, ordinal) => {
    const cacheKey = [seed, ordinal, letter.id, letter.anchor.x.toFixed(2),
      letter.anchor.y, letter.width.toFixed(2)].join('|');
    const cached = wispCache.get(cacheKey);
    if (cached) {
      forms.push(cached);
      pushCompanionWisp(forms, letter, ordinal, seed, cacheKey, cached);
      return;
    }
    const slot = ordinal;
    const rng = rngFor(['ember-wisp', seed, letter.characterIndex, letter.char]);
    rng();
    // Deterministic kind cycle, like Cosmic: a seeded roll gave
    // some phrases six identical flames and no coal or twig at
    // all. Every nine slots carry seven flames, one coal, one
    // twig, and appending never changes an earlier slot.
    const kind: EmberWispKind = slot % 9 === 5 ? 'coal'
      : slot % 18 === 8 ? 'twig' : 'flame';
    const above = kind === 'flame' && slot % 4 !== 3;
    // Seeded per letter, like Bloom: paired sides rooted flames
    // in the gaps and outside both word ends, leaving middles bare.
    const side = rng() < 0.5 ? -1 : 1;
    const depth = Math.min(1, 0.34 + (slot % 3) * 0.24 + range(rng, 0, 0.14));
    const hero = slot % 4 === 0;
    const companion = ordinal % 2 === 1;
    // Authored size rhythm, like Bloom rose sizes: a narrow
    // seeded range made every flame the same stamp at the same
    // height. Neighbouring slots now differ by up to 1.8x.
    const rhythm = [1.12, 0.78, 0.92, 1.0, 0.82, 1.04][slot % 6];
    const form: EmberWisp = {
      id: `ember-wisp-${seed}-${letter.characterIndex}`,
      characterIndex: letter.characterIndex,
      kind,
      root: {
        x: letter.anchor.x + side * letter.width * range(rng, 0.68, 0.88),
        // Below forms still rise upward from a lower ember shelf,
        // like flames licking up past the baseline.
        y: letter.anchor.y + (above
          ? -X_HEIGHT * range(rng, 0.3, 0.52)
          : kind === 'twig'
            ? X_HEIGHT * range(rng, 0.34, 0.48)
            : kind === 'coal'
              ? X_HEIGHT * range(rng, 0.34, 0.48)
              : X_HEIGHT * range(rng, 0.44, 0.56)),
      },
      // Below-baseline flames stay small and rooted at the ember
      // bed. Full-size ones read as hanging droplets on light stages.
      // Coal and twig carry full size: shrunk, they read as tiny
      // black props under the baseline instead of hearth detail.
      // Cap and base pulled down so the rhythm survives: a third
      // of flames used to hit the cap and read as identical stamps.
      size: Math.min(X_HEIGHT * 0.92, X_HEIGHT * range(rng, 0.68, 0.88) * rhythm * (hero ? 1.04 : 1) * (companion ? 0.9 : 1) * (0.88 + depth * 0.18) * (kind === 'coal' ? 0.82 : kind === 'twig' ? 0.9 : above ? 1.0 : 0.8)),
      rotation: side * range(rng, 2, kind === 'flame' ? 17 : 11) + range(rng, -5, 5),
      bend: range(rng, -1, 1),
      depth,
      // About 30% of above flames weave in front, near Bloom's
      // rose share. More front ink plus front smoke covered
      // counters; heroes still cross the type.
      layer: (kind !== 'flame' && slot % 2 === 0) || (above && slot % 3 === 0) || (!above && slot % 4 === 3) ? 'front' : 'back',
      above,
      tone: (slot % 3) as 0 | 1 | 2,
      delay: Math.min(letter.characterIndex, 14) * 70 + 180,
      phase: range(rng, 0, Math.PI * 2),
    };
    evictOldest(wispCache, 600);
    wispCache.set(cacheKey, form);
    forms.push(form);
    pushCompanionWisp(forms, letter, ordinal, seed, cacheKey, form);
  });
  return forms;
}

/**
 * Companion wisp per letter, tapering by ordinal so short words
 * burn densest and a 48-character phrase stays readable. It
 * roots on the opposite shelf from the main wisp, so every
 * letter carries fire above and below the baseline. Its own
 * seeded stream and cache entry keep the main wisp untouched
 * when appending.
 */
function pushCompanionWisp(
  forms: EmberWisp[],
  letter: EmberLetter,
  ordinal: number,
  seed: number,
  cacheKey: string,
  main: EmberWisp,
): void {
  const wanted = ordinal < 14
    || (ordinal < 28 && ordinal % 2 === 0)
    || ordinal % 4 === 0;
  if (!wanted) return;
  const extraKey = `${cacheKey}|extra`;
  const cached = wispCache.get(extraKey);
  if (cached) {
    forms.push(cached);
    return;
  }
  const rng = rngFor(['ember-wisp-extra', seed, letter.characterIndex, letter.char]);
  const kind: EmberWispKind = ordinal % 7 === 3 ? 'coal'
    : ordinal % 11 === 5 ? 'twig' : 'flame';
  const above = kind === 'flame' && !main.above;
  const side = main.root.x >= letter.anchor.x ? -1 : 1;
  const depth = Math.min(1, 0.3 + (ordinal % 3) * 0.22 + range(rng, 0, 0.14));
  const form: EmberWisp = {
    id: `ember-wisp-${seed}-${letter.characterIndex}-b`,
    characterIndex: letter.characterIndex,
    kind,
    root: {
      x: letter.anchor.x + side * letter.width * range(rng, 0.55, 0.85),
      y: letter.anchor.y + (above
        ? -X_HEIGHT * range(rng, 0.26, 0.46)
        : kind === 'flame'
          ? X_HEIGHT * range(rng, 0.4, 0.54)
          : X_HEIGHT * range(rng, 0.32, 0.46)),
    },
    size: X_HEIGHT * range(rng, 0.46, 0.66) * (kind === 'coal' ? 0.85 : kind === 'twig' ? 0.9 : above ? 1 : 0.85),
    rotation: side * range(rng, 2, kind === 'flame' ? 15 : 10) + range(rng, -5, 5),
    bend: range(rng, -1, 1),
    depth,
    layer: ordinal % 3 === 1 ? 'front' : 'back',
    above,
    tone: ((ordinal + 1) % 3) as 0 | 1 | 2,
    delay: Math.min(letter.characterIndex, 14) * 70 + 260,
    phase: range(rng, 0, Math.PI * 2),
  };
  evictOldest(wispCache, 600);
  wispCache.set(extraKey, form);
  forms.push(form);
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

function bedPath(points: Point[], drop: number): string {
  const lower = points.map((point) => ({ x: point.x, y: point.y + drop }));
  const upper = smoothPath(points);
  const lowerReverse = smoothPath([...lower].reverse()).replace(/^M/, 'L');
  return `${upper} ${lowerReverse} Z`;
}

function generateRibbons(
  anchors: CharacterAnchor[],
  letters: EmberLetter[],
  seed: number,
): EmberRibbon[] {
  const ribbons: EmberRibbon[] = [];
  const byIndex = new Map(letters.map((letter) => [letter.characterIndex, letter]));
  let run: EmberLetter[] = [];
  const flush = (calmGap: boolean) => {
    if (run.length === 0) return;
    const cacheKey = [seed, calmGap,
      ...run.map((letter) => `${letter.id}:${letter.anchor.x.toFixed(2)}:${letter.anchor.y}:${letter.width.toFixed(2)}`),
    ].join('|');
    const cached = ribbonCache.get(cacheKey);
    if (cached) {
      ribbons.push(cached);
      run = [];
      return;
    }
    // Nodes follow visual order. Logical order at a direction
    // boundary sent the ribbon back across intervening glyphs.
    const visualRun = [...run].sort((a, b) => a.anchor.x - b.anchor.x);
    const first = visualRun[0];
    const last = visualRun[visualRun.length - 1];
    const logicalFirst = run.reduce((a, b) => (a.characterIndex < b.characterIndex ? a : b));
    const logicalLast = run.reduce((a, b) => (a.characterIndex > b.characterIndex ? a : b));
    const baseline = first.anchor.y;
    const rng = rngFor(['ember-smoke', seed, logicalFirst.characterIndex]);
    const startSide = -1;
    const endSide = 1;
    const start: Point = {
      x: first.anchor.x + startSide * first.width * 0.78,
      y: baseline - X_HEIGHT * range(rng, 0.12, 0.34),
    };
    const curlIn: Point = {
      x: first.anchor.x + startSide * first.width * 0.58,
      y: baseline - X_HEIGHT * range(rng, 0.48, 0.72),
    };
    const end: Point = {
      x: last.anchor.x + endSide * last.width * 0.82,
      y: baseline - X_HEIGHT * range(rng, 0.1, 0.3),
    };
    const curlOut: Point = {
      x: last.anchor.x + endSide * last.width * 0.62,
      y: baseline - X_HEIGHT * range(rng, 0.44, 0.68),
    };
    const nodes = [start, curlIn, ...visualRun.map((letter) => letter.smokeNode), curlOut, end];
    const segments: EmberSmokeSegment[] = [];
    for (let i = 0; i < nodes.length - 1; i += 1) {
      // Whole segments alternate layer. A front segment crosses
      // the next glyph edge; the following segment slips behind.
      segments.push({
        path: segmentPath(nodes, i),
        layer: i % 2 === 1 ? 'front' : 'back',
        fromIndex: visualRun[Math.max(0, Math.min(visualRun.length - 1, i - 1))].characterIndex,
        toIndex: visualRun[Math.max(0, Math.min(visualRun.length - 1, i))].characterIndex,
      });
    }
    const bedTop = visualRun.map((letter, i) => ({
      x: letter.anchor.x,
      y: baseline + EMBER_BED_DROP + Math.sin(i * 1.7 + seed) * 10,
    }));
    const bedPoints = [
      { x: start.x - startSide * 18, y: baseline + EMBER_BED_DROP + 4 },
      ...bedTop,
      { x: end.x - endSide * 18, y: baseline + EMBER_BED_DROP + 2 },
    ];
    const sparks = nodes.slice(1, -1).flatMap((node, i) => {
      const first = {
        x: node.x + range(rng, -7, 7),
        y: node.y + range(rng, -6, 6),
        r: range(rng, 2.4, 4.6) * (i % 3 === 0 ? 1.2 : 1),
        phase: range(rng, 0, Math.PI * 2),
      };
      if (i % 2 !== 0) return [first];
      return [first, {
        x: node.x + range(rng, -26, 26),
        y: node.y + range(rng, -30, 10),
        r: range(rng, 1.8, 3.4),
        phase: range(rng, 0, Math.PI * 2),
      }];
    });
    const ribbon: EmberRibbon = {
      id: `ember-ribbon-${seed}-${logicalFirst.characterIndex}`,
      path: smoothPath(nodes),
      bedPath: bedPath(bedPoints, X_HEIGHT * 0.11),
      segments,
      nodes,
      sparks,
      fromIndex: logicalFirst.characterIndex,
      toIndex: logicalLast.characterIndex,
      calmGap,
      // Waiting sparks sit where typing continues: right of an
      // LTR word, left of an RTL one, whatever the ribbon order.
      gapAt: calmGap ? {
        x: (logicalLast.direction === 'rtl' ? start.x - X_HEIGHT * 0.3 : end.x + X_HEIGHT * 0.3),
        y: baseline - X_HEIGHT * 0.2,
      } : null,
      gapSide: logicalLast.direction === 'rtl' ? -1 : 1,
    };
    evictOldest(ribbonCache, 300);
    ribbonCache.set(cacheKey, ribbon);
    ribbons.push(ribbon);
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
  return ribbons;
}

/** Layered sparks: far pinpoints, mid embers, near foreground.
 * Capped so low-end phones stay smooth. */
function generateSparks(seed: number, contentWidth: number, lineCount: number): EmberSpark[] {
  if (contentWidth <= 0) return [];
  // Index-seeded tile band, filtered to width: appending a
  // letter reveals more sparks instead of moving every one.
  const TILE = 680;
  const PER_TILE = 14;
  const sparks: EmberSpark[] = [];
  for (let i = 0; i < PER_TILE * 8; i += 1) {
    const rng = rngFor(['ember-sparks', seed, i]);
    const x = Math.floor(i / PER_TILE) * TILE + range(rng, -120, TILE - 120);
    if (x > contentWidth + X_HEIGHT * 1.7) continue;
    const depth = range(rng, 0.08, 1);
    sparks.push({
      x,
      y: range(rng, -X_HEIGHT * 2.8, X_HEIGHT * 2.6),
      radius: 1.3 + depth * depth * 4.2,
      phase: range(rng, 0, 1),
      depth,
    });
  }
  // Wrapped lines carry their own rising sparks. Line one is
  // unchanged, so wrapping never moves sparks already rising;
  // lower lines no longer sit in cold, sparkless air.
  for (let line = 1; line < lineCount; line += 1) {
    for (let i = 0; i < PER_TILE * 8; i += 1) {
      if (i % 5 >= 3) continue;
      const rng = rngFor(['ember-sparks-line', seed, line, i]);
      const x = Math.floor(i / PER_TILE) * TILE + range(rng, -120, TILE - 120);
      if (x > contentWidth + X_HEIGHT * 1.7) continue;
      const depth = range(rng, 0.08, 1);
      sparks.push({
        x,
        y: line * MOBILE_LINE_HEIGHT + range(rng, -X_HEIGHT * 2.5, X_HEIGHT * 2.3),
        radius: 1.3 + depth * depth * 4.2,
        phase: range(rng, 0, 1),
        depth,
      });
    }
  }
  return sparks.sort((a, b) => a.depth - b.depth);
}

function generateGlowPools(
  seed: number,
  contentWidth: number,
  lineCount: number,
): EmberGlowPool[] {
  if (contentWidth <= 0) return [];
  // Index-seeded pools at fixed stations, filtered to width,
  // so existing glows never slide while typing. Every wrapped
  // line keeps its own pools; they used to jump to the last
  // line the moment a phrase wrapped.
  const pools: EmberGlowPool[] = [];
  for (let line = 0; line < lineCount; line += 1) {
    for (let i = 0; i < 9; i += 1) {
      if (line > 0 && i % 2 === 1) continue;
      const rng = line === 0
        ? rngFor(['ember-glow', seed, i])
        : rngFor(['ember-glow-line', seed, line, i]);
      const x = i * 500 + range(rng, -40, 340);
      if (x > contentWidth + 40) continue;
      const y = line * MOBILE_LINE_HEIGHT + X_HEIGHT * range(rng, 0.92, 1.72);
      const rx = range(rng, 76, 168) * (line > 0 ? 0.82 : 1);
      const paths = Array.from({ length: 2 }, (_, pathIndex) => {
        const yy = y + (pathIndex - 0.5) * rx * 0.13;
        const bend = range(rng, -0.12, 0.12) * rx;
        return `M ${f(x - rx)} ${f(yy)} C ${f(x - rx * 0.45)} ${f(yy - rx * 0.16 + bend)},`
          + ` ${f(x + rx * 0.18)} ${f(yy + rx * 0.15 - bend)}, ${f(x + rx)} ${f(yy - rx * 0.05)}`;
      });
      pools.push({ x, y, rx, phase: range(rng, 0, Math.PI * 2), paths });
    }
  }
  return pools;
}

export function generateEmberScene(
  text: string,
  seed: number,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
  baseDirection?: 'ltr' | 'rtl',
): EmberScene {
  const anchors = layoutText(text, widths, maxLineWidth, baseDirection);
  const letters = generateLetters(anchors, seed);
  const wisps = generateWisps(letters, seed);
  const ribbons = generateRibbons(anchors, letters, seed);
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
    wisps,
    ribbons,
    sparks: generateSparks(seed, contentWidth, lineCount),
    glowPools: generateGlowPools(seed, contentWidth, lineCount),
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function emberGrowthIds(scene: EmberScene): string[] {
  return [
    ...scene.letters.map((letter) => letter.id),
    ...scene.wisps.map((wisp) => wisp.id),
    ...scene.ribbons.map((ribbon) => ribbon.id),
  ];
}

/** Drag wind pull: near letters drift with the gust, wisps lean
 * less, far letters barely move, release springs back. */
export function windPull(point: Point, wind: Point | null, strength = 1): Point {
  if (!wind) return { x: 0, y: 0 };
  const dx = wind.x - point.x;
  const dy = wind.y - point.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const pull = 58 * Math.exp(-dist / 430) * strength;
  return { x: (dx / dist) * pull, y: (dy / dist) * pull };
}
