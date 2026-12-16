import { range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Neon Rain: each letter hangs its own lit sign on a shared wire.
 * Signs alternate shelves above and below the baseline like a wet
 * alley of shop signs, a tube frame and a small motif (bolt, drop,
 * ring, arrow, star) ride each sign, rain streaks fall through the
 * scene and every sign throws a smeared reflection into the puddle
 * line under the words. A space breaks the wire: no link crosses
 * it, the wire ends in a sparking stub, and the next word starts a
 * fresh run. Everything is seeded by seed, index and character, so
 * appending a letter never reshuffles signs already lit.
 */

export type NeonMotif = 'bolt' | 'drop' | 'ring' | 'arrow' | 'star';
export type NeonFrame = 'rounded' | 'circle' | 'diamond' | 'blade';

export interface NeonSign {
  id: string;
  characterIndex: number;
  char: string;
  /** Sign centre in local coordinates. */
  centre: Point;
  /** Glyph anchor the sign hangs from. */
  anchor: Point;
  frame: NeonFrame;
  motif: NeonMotif;
  /** Palette role variant, so neighbours never share one tube colour. */
  tone: 0 | 1 | 2 | 3;
  /** Sign half-extents. */
  rx: number;
  ry: number;
  tilt: number;
  /** Hanger wires from the glyph to the sign frame. */
  hangers: { from: Point; to: Point }[];
  /** Bulbs dotted along the frame edge. */
  bulbs: Point[];
  /** Drips falling off the sign's lower edge. */
  drips: { x: number; y: number; length: number; phase: number }[];
  /** Reflection smear under the baseline. */
  reflection: { x: number; width: number; length: number };
  layer: 'back' | 'front';
  phase: number;
  /** Seeded flicker rhythm: most signs hold steady, some buzz. */
  flicker: 'steady' | 'buzz' | 'blink';
  delay: number;
}

export interface NeonLink {
  id: string;
  fromIndex: number;
  toIndex: number;
  /** Sagging wire between neighbouring signs. Never crosses a space. */
  path: string;
  /** Small bulbs strung along the wire. */
  bulbs: Point[];
}

export interface NeonStub {
  id: string;
  /** Broken wire end: line edge or the cut a space leaves. */
  path: string;
  spark: Point;
  /** True when a trailing space cut the wire. */
  cutBySpace: boolean;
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
  signs: NeonSign[];
  links: NeonLink[];
  stubs: NeonStub[];
  rain: RainDrop[];
  /** Puddle ripple rings under the words. */
  ripples: { x: number; y: number; rx: number; phase: number }[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);

const MOTIFS: NeonMotif[] = ['bolt', 'drop', 'ring', 'arrow', 'star'];
const FRAMES: NeonFrame[] = ['rounded', 'circle', 'diamond', 'blade'];

function generateSign(anchor: CharacterAnchor, seed: number): NeonSign {
  const rng = rngFor(['neon-sign', seed, anchor.index, anchor.char]);
  // Six-step shelf rhythm like the other worlds, but signs hang
  // closer to the glyph line: an alley wall, not open sky.
  const shelf = anchor.index % 6;
  const below = shelf === 2 || shelf === 5;
  const side = (anchor.index % 2 === 0 ? -1 : 1) * (rng() < 0.2 ? -1 : 1);
  const centre: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.34, 0.66),
    y: anchor.y + (below
      ? X_HEIGHT * range(rng, 0.88, 1.18)
      : -X_HEIGHT * range(rng, 1.42, 1.78)),
  };
  const frame = FRAMES[anchor.index % FRAMES.length];
  const hero = anchor.index % 7 === 3;
  const base = X_HEIGHT * range(rng, 0.46, 0.6) * (hero ? 1.18 : 1);
  const rx = frame === 'blade' ? base * 0.52 : frame === 'rounded' ? base * 1.28 : base;
  const ry = frame === 'blade' ? base * 1.3 : frame === 'rounded' ? base * 0.72 : base;
  const tilt = range(rng, -7, 7);

  const bulbCount = 5 + Math.floor(rng() * 4);
  const bulbs = Array.from({ length: bulbCount }, (_, i) => {
    const angle = (i / bulbCount) * Math.PI * 2 + range(rng, -0.14, 0.14);
    return {
      x: centre.x + Math.cos(angle) * rx * 1.02,
      y: centre.y + Math.sin(angle) * ry * 1.02,
    };
  });
  const drips = Array.from({ length: 2 + Math.floor(rng() * 3) }, () => ({
    x: centre.x + range(rng, -rx * 0.8, rx * 0.8),
    y: centre.y + ry * range(rng, 0.85, 1.05),
    length: range(rng, 26, 58),
    phase: range(rng, 0, Math.PI * 2),
  }));
  const flickerRoll = rng();
  return {
    id: `neon-${seed}-${anchor.index}-${anchor.char}`,
    characterIndex: anchor.index,
    char: anchor.char,
    centre,
    anchor: { x: anchor.x, y: anchor.y },
    frame,
    motif: MOTIFS[(anchor.index * 2 + Math.floor(rng() * 2)) % MOTIFS.length],
    tone: ((anchor.index * 3 + Math.floor(rng() * 2)) % 4) as NeonSign['tone'],
    rx,
    ry,
    tilt,
    hangers: [
      { from: { x: anchor.x - anchor.width * 0.24, y: anchor.y - X_HEIGHT * (below ? 0.1 : 0.86) }, to: { x: centre.x - rx * 0.4, y: centre.y + (below ? -ry * 0.7 : ry * 0.55) } },
      { from: { x: anchor.x + anchor.width * 0.24, y: anchor.y - X_HEIGHT * (below ? 0.1 : 0.86) }, to: { x: centre.x + rx * 0.4, y: centre.y + (below ? -ry * 0.7 : ry * 0.55) } },
    ],
    bulbs,
    drips,
    reflection: {
      x: centre.x + range(rng, -10, 10),
      width: rx * range(rng, 0.7, 1.05),
      length: range(rng, 0.5, 0.95) * X_HEIGHT,
    },
    layer: anchor.index % 3 === 2 ? 'front' : 'back',
    phase: range(rng, 0, Math.PI * 2),
    flicker: flickerRoll < 0.55 ? 'steady' : flickerRoll < 0.85 ? 'buzz' : 'blink',
    delay: Math.min(anchor.index, 14) * 80,
  };
}

function wirePath(from: Point, to: Point, sag: number): string {
  const midX = (from.x + to.x) / 2;
  const midY = Math.max(from.y, to.y) + sag;
  return `M ${f(from.x)} ${f(from.y)} Q ${f(midX)} ${f(midY)} ${f(to.x)} ${f(to.y)}`;
}

function generateLink(from: NeonSign, to: NeonSign, seed: number): NeonLink {
  const rng = rngFor(['neon-link', seed, from.characterIndex, from.char, to.char]);
  const a = { x: from.centre.x + from.rx * 0.55, y: from.centre.y - from.ry * 0.35 };
  const b = { x: to.centre.x - to.rx * 0.55, y: to.centre.y - to.ry * 0.35 };
  const sag = range(rng, 10, 24);
  const bulbs = [0.3, 0.5, 0.7].map((t) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * sag * 0.92 + 7,
  }));
  return {
    id: `neon-wire-${seed}-${from.characterIndex}`,
    fromIndex: from.characterIndex,
    toIndex: to.characterIndex,
    path: wirePath(a, b, sag),
    bulbs,
  };
}

function generateStub(sign: NeonSign, seed: number, side: -1 | 1, cutBySpace: boolean): NeonStub {
  const rng = rngFor(['neon-stub', seed, sign.characterIndex, sign.char, side]);
  const start = {
    x: sign.centre.x + side * sign.rx * 0.55,
    y: sign.centre.y - sign.ry * 0.35,
  };
  const reach = (cutBySpace ? range(rng, 0.42, 0.6) : range(rng, 0.66, 0.92)) * X_HEIGHT;
  const end = { x: start.x + side * reach, y: start.y + range(rng, 0.08, 0.3) * X_HEIGHT };
  return {
    id: `neon-stub-${seed}-${sign.characterIndex}-${side}`,
    path: wirePath(start, end, range(rng, 10, 26)),
    spark: end,
    cutBySpace,
  };
}

/** Rain streaks around the words, denser near the line. Depth
 * drives length and opacity so near drops read faster. */
function generateRain(seed: number, contentWidth: number, lineCount: number): RainDrop[] {
  if (contentWidth <= 0) return [];
  const rng = rngFor(['neon-rain', seed]);
  const height = (lineCount - 1) * MOBILE_LINE_HEIGHT;
  const count = Math.min(190, 64 + Math.round(contentWidth / 14));
  return Array.from({ length: count }, () => {
    const depth = range(rng, 0.15, 1);
    return {
      x: range(rng, -X_HEIGHT * 1.2, contentWidth + X_HEIGHT * 1.2),
      y: range(rng, -X_HEIGHT * 3.4, height + X_HEIGHT * 1.9),
      length: 22 + depth * 52,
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
  const letterAnchors = anchors.filter((anchor) => anchor.char.trim());
  const signs = letterAnchors.map((anchor) => generateSign(anchor, seed));

  const links: NeonLink[] = [];
  for (let i = 0; i < signs.length - 1; i += 1) {
    // A space breaks the wire. Only truly adjacent letters on the
    // same line stay connected; the next word starts a fresh run.
    const adjacent = signs[i + 1].characterIndex - signs[i].characterIndex === 1;
    if (adjacent && letterAnchors[i].y === letterAnchors[i + 1].y) {
      links.push(generateLink(signs[i], signs[i + 1], seed));
    }
  }

  const stubs: NeonStub[] = [];
  if (signs.length > 0) {
    const lines = [...new Set(letterAnchors.map((anchor) => anchor.y))];
    lines.forEach((y, lineIndex) => {
      const lineSigns = signs.filter((_, i) => letterAnchors[i].y === y);
      stubs.push(generateStub(lineSigns[0], seed, -1, false));
      const trailingSpace = lineIndex === lines.length - 1
        && anchors.length > 0 && !anchors[anchors.length - 1].char.trim();
      stubs.push(generateStub(lineSigns[lineSigns.length - 1], seed, 1, trailingSpace));
    });
  }

  const lineCount = anchors.length
    ? Math.max(...anchors.map((anchor) => anchor.y)) / MOBILE_LINE_HEIGHT + 1
    : 1;
  const contentWidth = anchors.reduce(
    (widest, anchor) => Math.max(widest, anchor.x + anchor.width / 2), 0,
  );
  const rng = rngFor(['neon-ripples', seed]);
  const ripples = contentWidth > 0
    ? Array.from({ length: Math.min(26, 8 + Math.round(contentWidth / 90)) }, () => ({
      x: range(rng, -40, contentWidth + 40),
      y: (lineCount - 1) * MOBILE_LINE_HEIGHT + X_HEIGHT * range(rng, 1.15, 1.75),
      rx: range(rng, 16, 44),
      phase: range(rng, 0, Math.PI * 2),
    }))
    : [];

  return {
    text,
    seed,
    fontSize: 220,
    anchors,
    signs,
    links,
    stubs,
    rain: generateRain(seed, contentWidth, lineCount),
    ripples,
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function neonGrowthIds(scene: NeonScene): string[] {
  return [
    ...scene.signs.map((sign) => sign.id),
    ...scene.links.map((link) => link.id),
    ...scene.stubs.map((stub) => stub.id),
  ];
}

/** Electric slash pull: signs near the drag path jitter toward it
 * and spark, far signs barely move. Pure, so the drag feel is
 * testable without a browser. */
export function slashPull(point: Point, slash: Point | null, strength = 1): Point {
  if (!slash) return { x: 0, y: 0 };
  const dx = slash.x - point.x;
  const dy = slash.y - point.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const pull = 120 * Math.exp(-dist / 340) * strength;
  return { x: (dx / dist) * pull, y: (dy / dist) * pull };
}
