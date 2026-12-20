import { evictOldest, range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Cosmic: each letter is a gravity anchor. A tilted orbit ring
 * threads the glyph, a banded planet or moon rides the ring, small
 * moons circle the planet, and a straight star-chart segment
 * joins one letter system to the next. Chart geometry only:
 * angular segments between sparkle nodes, never a smooth
 * runner threading the glyphs like Bloom's vine. A space grows nothing: it leaves an
 * orbital gap, and the next letter bridges it with a longer
 * constellation span. Everything is seeded by seed, index and
 * character, so appending a letter never reshuffles the systems
 * already on stage, exactly like Bloom plants.
 */

export type CosmicBodyKind = 'planet' | 'ringed' | 'moon' | 'star' | 'asteroid' | 'broken-star';

/** Our solar system, in order. Typing grows Mercury first,
 * then Venus, Earth, Mars, Jupiter, Saturn, Uranus,
 * Neptune and Pluto the dwarf, then named moons and dwarf
 * companions for longer words. Identity is by letter
 * ordinal (spaces grow nothing), so appending never
 * renames a planet already on stage. */
export type SolarBodyId =
  | 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn'
  | 'uranus' | 'neptune' | 'pluto' | 'ceres' | 'eris' | 'haumea'
  | 'makemake' | 'titan' | 'europa' | 'ganymede' | 'callisto'
  | 'enceladus' | 'triton' | 'charon' | 'io' | 'rhea' | 'iapetus'
  | 'oberon' | 'titania';

export const SOLAR_SEQUENCE: SolarBodyId[] = [
  'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn',
  'uranus', 'neptune', 'pluto', 'ceres', 'titan', 'europa',
  'ganymede', 'callisto', 'eris', 'haumea', 'makemake',
  'enceladus', 'triton', 'charon', 'io', 'rhea', 'iapetus',
  'oberon', 'titania',
];

export interface SolarBodySpec {
  name: string;
  /** Radius in X_HEIGHT units, relative size in spirit:
   * Jupiter leads, Mercury and Pluto stay small. */
  radius: number;
  /** Revolve period seconds: inner worlds faster. */
  period: number;
  hero: boolean;
  moons: number;
}

export const SOLAR_BODIES: Record<SolarBodyId, SolarBodySpec> = {
  mercury: { name: 'Mercury', radius: 0.3, period: 5.6, hero: false, moons: 0 },
  venus: { name: 'Venus', radius: 0.45, period: 6.6, hero: false, moons: 0 },
  earth: { name: 'Earth', radius: 0.49, period: 7.6, hero: true, moons: 1 },
  mars: { name: 'Mars', radius: 0.37, period: 8.6, hero: false, moons: 1 },
  jupiter: { name: 'Jupiter', radius: 0.66, period: 11.4, hero: true, moons: 3 },
  saturn: { name: 'Saturn', radius: 0.57, period: 13.2, hero: true, moons: 2 },
  uranus: { name: 'Uranus', radius: 0.48, period: 15, hero: false, moons: 1 },
  neptune: { name: 'Neptune', radius: 0.51, period: 16.8, hero: true, moons: 1 },
  pluto: { name: 'Pluto', radius: 0.28, period: 19.5, hero: false, moons: 1 },
  ceres: { name: 'Ceres', radius: 0.24, period: 10.2, hero: false, moons: 0 },
  eris: { name: 'Eris', radius: 0.25, period: 18.4, hero: false, moons: 0 },
  haumea: { name: 'Haumea', radius: 0.24, period: 17.6, hero: false, moons: 0 },
  makemake: { name: 'Makemake', radius: 0.24, period: 18, hero: false, moons: 0 },
  titan: { name: 'Titan', radius: 0.33, period: 12.4, hero: false, moons: 0 },
  europa: { name: 'Europa', radius: 0.28, period: 10.8, hero: false, moons: 0 },
  ganymede: { name: 'Ganymede', radius: 0.34, period: 11.8, hero: false, moons: 0 },
  callisto: { name: 'Callisto', radius: 0.33, period: 12.8, hero: false, moons: 0 },
  enceladus: { name: 'Enceladus', radius: 0.24, period: 11.2, hero: false, moons: 0 },
  triton: { name: 'Triton', radius: 0.28, period: 15.8, hero: false, moons: 0 },
  charon: { name: 'Charon', radius: 0.24, period: 19, hero: false, moons: 0 },
  io: { name: 'Io', radius: 0.29, period: 10.4, hero: false, moons: 0 },
  rhea: { name: 'Rhea', radius: 0.26, period: 12.2, hero: false, moons: 0 },
  iapetus: { name: 'Iapetus', radius: 0.27, period: 13.6, hero: false, moons: 0 },
  oberon: { name: 'Oberon', radius: 0.26, period: 14.6, hero: false, moons: 0 },
  titania: { name: 'Titania', radius: 0.26, period: 14.2, hero: false, moons: 0 },
};

export function solarBodyForOrdinal(ordinal: number): SolarBodyId {
  return SOLAR_SEQUENCE[ordinal % SOLAR_SEQUENCE.length];
}

export interface CosmicMoon {
  angle: number;
  distance: number;
  radius: number;
  phase: number;
}

export interface CosmicCrater {
  x: number;
  y: number;
  r: number;
}

export interface CosmicCompanion {
  kind: CosmicBodyKind;
  planet?: SolarBodyId;
  /** Offset from the main body, scene units. Companions sit on
   * the opposite shelf from their main body, so every letter
   * carries artwork above the cap line and below the baseline
   * the way Bloom clusters do. */
  dx: number;
  dy: number;
  radius: number;
  tone: 0 | 1 | 2 | 3;
  ringTilt: number;
  phase: number;
}

export interface CosmicSystem {
  id: string;
  planet: SolarBodyId;
  ordinal: number;
  hero: boolean;
  characterIndex: number;
  char: string;
  /** Gravity anchor: the glyph centre the orbit threads. */
  anchor: Point;
  /** Orbit ellipse around the anchor. */
  orbitRx: number;
  orbitRy: number;
  orbitTilt: number;
  /** Where the main body sits on its orbit, radians. */
  bodyAngle: number;
  body: Point;
  kind: CosmicBodyKind;
  radius: number;
  /** Palette role variant, so neighbouring bodies never share one flat fill. */
  tone: 0 | 1 | 2 | 3;
  /** 0 far chart ink to 1 near body: drives size, opacity and parallax. */
  depth: number;
  /** Most systems show one clean arc; a few carry the full ellipse. */
  orbitStyle: 'arc' | 'full' | 'none';
  ringScale: number;
  /** Band offsets across the planet disc, -1 to 1. */
  bands: number[];
  craters: CosmicCrater[];
  /** Ring tilt for ringed planets, degrees. */
  ringTilt: number;
  moons: CosmicMoon[];
  /** Companion bodies clustered on the opposite shelf: the
   * density Bloom gets from companion heads, in Cosmic form. */
  companions: CosmicCompanion[];
  /** Small companion stars pinned near the orbit. */
  sparks: { x: number; y: number; size: number; phase: number }[];
  /** Nebula wash behind this system: an irregular closed blob. */
  nebulaPath: string;
  nebulaTone: 0 | 1;
  layer: 'back' | 'front';
  phase: number;
  delay: number;
}

export interface ConstellationLink {
  id: string;
  fromIndex: number;
  toIndex: number;
  /** True when the span bridges one or more spaces (orbital gap). */
  bridgesGap: boolean;
  points: Point[];
  /** Star node sizes at each point. */
  sizes: number[];
}

export interface CosmicTail {
  id: string;
  path: string;
  head: Point;
  headAngle: number;
  /** A trailing space parks a small moon in the gap instead. */
  gapMoon: Point | null;
}

export interface FieldStar {
  x: number;
  y: number;
  size: number;
  phase: number;
  depth: number;
  /** 0 dot, 1 four-point sparkle, 2 cross. */
  shape: 0 | 1 | 2;
}

export interface CosmicScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  systems: CosmicSystem[];
  links: ConstellationLink[];
  tails: CosmicTail[];
  field: FieldStar[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);

/** Star-chart path: straight segments between nodes, M/L only.
 * No curve commands, so a constellation span can never read
 * as an organic vine. Birth draw and ghost retract animate
 * stroke-dashoffset over the same polyline. */
export function constellationPath(points: Point[]): string {
  return points.map((point, i) => `${i ? 'L' : 'M'} ${f(point.x)} ${f(point.y)}`).join(' ');
}

function orbitPoint(anchor: Point, rx: number, ry: number, tiltDeg: number, angle: number): Point {
  const tilt = (tiltDeg * Math.PI) / 180;
  const ex = Math.cos(angle) * rx;
  const ey = Math.sin(angle) * ry;
  return {
    x: anchor.x + ex * Math.cos(tilt) - ey * Math.sin(tilt),
    y: anchor.y + ex * Math.sin(tilt) + ey * Math.cos(tilt),
  };
}

/** Irregular nebula blob: uneven radii smoothed through midpoints,
 * so the wash reads as gas, never as a circle or an orb. */
function nebulaPath(centre: Point, radius: number, rng: () => number): string {
  const count = 7 + Math.floor(rng() * 3);
  const points = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + range(rng, -0.22, 0.22);
    const r = radius * range(rng, 0.55, 1.15);
    return { x: centre.x + Math.cos(angle) * r * 1.35, y: centre.y + Math.sin(angle) * r * 0.72 };
  });
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(points[points.length - 1], points[0]);
  let path = `M ${f(start.x)} ${f(start.y)}`;
  for (let i = 0; i < points.length; i += 1) {
    const end = mid(points[i], points[(i + 1) % points.length]);
    path += ` Q ${f(points[i].x)} ${f(points[i].y)} ${f(end.x)} ${f(end.y)}`;
  }
  return `${path} Z`;
}

function generateSystem(
  anchor: CharacterAnchor,
  seed: number,
  ordinal = anchor.index,
): CosmicSystem {
  const planet = solarBodyForOrdinal(ordinal);
  const spec = SOLAR_BODIES[planet];
  const rng = rngFor(['cosmic-system', seed, anchor.index, anchor.char]);
  // Alternate above the cap line and below the baseline, with the
  // same every-fourth drop Bloom uses, so the two worlds share a
  // composition rhythm without sharing artwork.
  // A six-step sky rhythm keeps neighbours on different shelves.
  // Bodies sit clear of glyph centres, so type stays readable and
  // adjacent planets do not merge into one row of balls.
  // v104 rehaul: bodies live on the silhouette like Bloom
  // heads, on or above the cap line or hanging below the
  // baseline, pushed out over letter edges and gaps. The old
  // centres sat inside the glyph band, so discs embedded in
  // counters and revolving carried them through the type.
  const below = anchor.index % 3 === 2;
  const side = (anchor.index % 2 === 0 ? -1 : 1) * (rng() < 0.18 ? -1 : 1);
  const centre: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.5, 0.86),
    y: anchor.y + (below
      ? X_HEIGHT * range(rng, 0.72, 1.08)
      : -X_HEIGHT * range(rng, 1.48, 1.86)),
  };
  // The orbit circles a shelf anchor beside the letter, not the
  // glyph centre, so a full revolution stays on the silhouette:
  // over the top, around the edge, below the baseline.
  const orbitCentre: Point = {
    x: anchor.x + side * anchor.width * range(rng, 0.3, 0.48),
    y: anchor.y + (below ? X_HEIGHT * 0.84 : -X_HEIGHT * 1.58),
  };
  const orbitRx = Math.max(anchor.width * range(rng, 0.54, 0.74), X_HEIGHT * (spec.hero ? 0.68 : 0.54));
  const orbitRy = orbitRx * range(rng, 0.4, 0.52);
  const orbitTilt = planet === 'pluto' ? -32 : range(rng, -14, 14) + (below ? 5 : -5);
  const bodyAngle = Math.atan2(
    (centre.y - orbitCentre.y) / Math.max(1, orbitRy),
    (centre.x - orbitCentre.x) / Math.max(1, orbitRx),
  );
  const body = orbitPoint(orbitCentre, orbitRx, orbitRy, orbitTilt, bodyAngle);

  const kind: CosmicBodyKind = planet === 'saturn' || planet === 'uranus'
    ? 'ringed'
    : ordinal >= SOLAR_SEQUENCE.length ? 'moon' : 'planet';
  const depth = Math.min(1, 0.3 + (ordinal % 3) * 0.24 + range(rng, 0, 0.16));
  const hero = spec.hero;
  const radius = spec.radius * X_HEIGHT * range(rng, 0.96, 1.04);

  const bandBases = [[-0.82, -0.62, -0.4, -0.16, 0.1, 0.36, 0.62, 0.84], [-0.7, -0.44, -0.18, 0.08, 0.36, 0.64], [-0.86, -0.64, -0.42, -0.2, 0.04, 0.28, 0.52, 0.76], [-0.58, -0.3, -0.02, 0.28, 0.58]][anchor.index % 4];
  const bands = ['venus', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(planet)
    ? bandBases.map((base) => base + range(rng, -0.04, 0.04))
    : [];
  const craters = ['mercury', 'mars', 'ceres'].includes(planet) || kind === 'moon'
    ? Array.from({ length: planet === 'mercury' ? 11 : planet === 'mars' ? 7 : 5 }, () => {
        const angle = range(rng, 0, Math.PI * 2);
        const dist = range(rng, 0.1, 0.62);
        return {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          r: range(rng, 0.1, 0.24),
        };
      })
    : [];
  const moonCount = spec.moons;
  const moons: CosmicMoon[] = Array.from({ length: moonCount }, (_, i) => ({
    angle: range(rng, 0, Math.PI * 2),
    distance: radius * range(rng, 1.52, 1.88) + i * radius * 0.55,
    radius: range(rng, 0.085, 0.13) * X_HEIGHT,
    phase: range(rng, 0, Math.PI * 2),
  }));
  // Companion bodies: one on every letter, a second on every
  // third, sustained at any length (periodic by index, never
  // tapering, so long phrases stay planted like Bloom). They
  // sit on the opposite shelf from the main body, out over the
  // neighbouring gap, and revolve with the system.
  const companionCount = ordinal % 2 === 1 || ordinal % 6 === 5 ? 1 : 0;
  const companions: CosmicCompanion[] = Array.from(
    { length: companionCount },
    (_, i) => {
      const kindRoll = rng();
      // First companion clusters against the main body along
      // the shelf, like a Bloom companion head. The second, on
      // every third letter, carries the opposite shelf near
      // the letter edge. Random opposite placement piled
      // companions from neighbouring letters into one blob.
      const clustered = i === 0;
      const shelfY = below
        ? -X_HEIGHT * range(rng, 1.32, 1.58)
        : X_HEIGHT * range(rng, 0.6, 0.88);
      return {
        kind: (ordinal % 6 === 5 ? 'broken-star'
          : kindRoll < 0.55 ? 'asteroid' : 'moon') as CosmicBodyKind,
        dx: clustered
          ? side * anchor.width * range(rng, 0.62, 0.95)
          : -side * anchor.width * range(rng, 1.05, 1.35),
        dy: clustered
          ? (below ? -1 : 1) * X_HEIGHT * range(rng, 0.18, 0.42)
          : (anchor.y + shelfY) - body.y,
        radius: X_HEIGHT * (ordinal % 6 === 5 ? range(rng, 0.23, 0.29) : range(rng, 0.1, 0.16)),
        tone: ((anchor.index + i + 1) % 4) as CosmicCompanion['tone'],
        ringTilt: range(rng, -26, -12) * (rng() < 0.5 ? 1 : -1),
        phase: range(rng, 0, Math.PI * 2),
      };
    },
  );
  const sparks = Array.from({ length: ordinal % 4 === 2 ? 1 : 0 }, () => {
    const angle = range(rng, 0, Math.PI * 2);
    const point = orbitPoint(orbitCentre, orbitRx, orbitRy, orbitTilt, angle);
    return {
      x: point.x + range(rng, -14, 14),
      y: point.y + range(rng, -14, 14),
      size: range(rng, 4, 6),
      phase: range(rng, 0, Math.PI * 2),
    };
  });

  return {
    id: `cosmic-${seed}-${anchor.index}-${anchor.char}`,
    planet,
    ordinal,
    hero,
    characterIndex: anchor.index,
    char: anchor.char,
    anchor: orbitCentre,
    orbitRx,
    orbitRy,
    orbitTilt,
    bodyAngle,
    body,
    kind,
    radius,
    tone: ((anchor.index * 3 + Math.floor(rng() * 2)) % 4) as CosmicSystem['tone'],
    depth,
    orbitStyle: hero ? (planet === 'jupiter' || planet === 'saturn' ? 'full' : 'arc') : 'none',
    ringScale: planet === 'saturn' ? 1.9 : planet === 'uranus' ? 1.55 : 1,
    bands,
    craters,
    ringTilt: planet === 'saturn' ? -18 : planet === 'uranus' ? 72 : -14,
    moons,
    companions,
    sparks,
    nebulaPath: nebulaPath(body, radius * range(rng, 1.45, 1.95), rng),
    nebulaTone: rng() < 0.5 ? 0 : 1,
    // Small and medium bodies weave in front on two of three
    // letters; hero discs stay behind so counters stay open.
    layer: !hero && radius < X_HEIGHT * 0.4 && ordinal % 3 === 0 ? 'front' : 'back',
    phase: range(rng, 0, Math.PI * 2),
    delay: Math.min(anchor.index, 14) * 55,
  };
}

function generateLink(from: CosmicSystem, to: CosmicSystem, seed: number, bridgesGap = to.characterIndex - from.characterIndex > 1): ConstellationLink {
  const rng = rngFor(['cosmic-link', seed, from.characterIndex, from.char, to.char]);
  const nodes = bridgesGap ? 3 : 2;
  const points: Point[] = [from.body];
  const sizes: number[] = [7.5];
  // Angular chart kinks, not a bowed arc: intermediate nodes sit
  // near the straight body-to-body line, offset to alternating
  // sides, so segments meet at visible angles like a plotted
  // constellation. The old sin-bowed nodes smoothed into an
  // S-curve that read as Bloom's vine runner.
  const dx = to.body.x - from.body.x;
  const dy = to.body.y - from.body.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const perp = { x: -dy / length, y: dx / length };
  const side = rng() < 0.5 ? -1 : 1;
  for (let i = 1; i <= nodes; i += 1) {
    const t = i / (nodes + 1);
    const offset = side * (i % 2 ? 1 : -1) * range(rng, 15, 30);
    points.push({
      x: from.body.x + dx * t + perp.x * offset + range(rng, -6, 6),
      y: from.body.y + dy * t + perp.y * offset + range(rng, -6, 6),
    });
    sizes.push(range(rng, 6.5, 11.5));
  }
  points.push(to.body);
  sizes.push(7.5);
  return {
    id: `constellation-${seed}-${from.characterIndex}`,
    fromIndex: from.characterIndex,
    toIndex: to.characterIndex,
    bridgesGap,
    points,
    sizes,
  };
}

function generateTail(system: CosmicSystem, seed: number, side: -1 | 1, beforeGap = false): CosmicTail {
  const rng = rngFor(['cosmic-tail', seed, system.characterIndex, system.char, side]);
  const reach = (beforeGap ? range(rng, 0.62, 0.85) : range(rng, 0.62, 0.85)) * X_HEIGHT;
  const start = system.body;
  const end: Point = {
    x: start.x + side * reach,
    y: start.y + range(rng, -0.5, 0.34) * X_HEIGHT,
  };
  // One angular kink, straight segments: a plotted chart span
  // to the gap moon head, never a curving tendril.
  const kink: Point = {
    x: start.x + side * reach * 0.52,
    y: start.y + (end.y - start.y) * 0.52 + range(rng, -0.16, 0.16) * X_HEIGHT,
  };
  return {
    id: `gap-tail-${seed}-${system.characterIndex}-${side}`,
    path: constellationPath([start, kink, end]),
    head: end,
    headAngle: Math.atan2(end.y - kink.y, end.x - kink.x) * 180 / Math.PI,
    gapMoon: beforeGap ? end : null,
  };
}

/** Star field around the words: seeded magnitudes, sparkle and
 * cross shapes mixed with dots, clustered denser near the line so
 * it reads as a chart plate, not confetti. */
function generateField(
  seed: number,
  contentWidth: number,
  lineCount: number,
): FieldStar[] {
  if (contentWidth <= 0) return [];
  // Each star is seeded by index and placed in a fixed tile
  // band, then filtered to the current width. Appending a
  // letter reveals more sky instead of reshuffling every
  // existing star, which read as the whole field jumping.
  const TILE = 680;
  const PER_TILE = 25;
  const stars: FieldStar[] = [];
  for (let i = 0; i < PER_TILE * 8; i += 1) {
    // Index thinning keeps every surviving star in place.
    if (i % 5 === 4) continue;
    const rng = rngFor(['cosmic-field', seed, i]);
    const x = Math.floor(i / PER_TILE) * TILE + range(rng, -90, TILE - 90);
    if (x > contentWidth + X_HEIGHT * 1.15) continue;
    const nearLine = rng() < 0.62;
    const y = nearLine
      ? range(rng, -X_HEIGHT * 2.55, X_HEIGHT * 2.2)
      : range(rng, -X_HEIGHT * 3.9, X_HEIGHT * 3.4);
    const roll = rng();
    stars.push({
      x,
      y,
      size: roll < 0.16 ? range(rng, 6, 9.5) : range(rng, 2, 6.8),
      depth: range(rng, 0.15, 1),
      phase: range(rng, 0, Math.PI * 2),
      shape: (roll < 0.035 ? 1 : roll < 0.07 ? 2 : 0) as FieldStar['shape'],
    });
  }
  // Wrapped lines get their own quieter field. Line one stays
  // byte-identical, so adding a line never reshuffles the sky
  // already on stage; lines two and three no longer sit in
  // bare space below the first line's stars.
  for (let line = 1; line < lineCount; line += 1) {
    for (let i = 0; i < PER_TILE * 8; i += 1) {
      if (i % 5 >= 3) continue;
      const rng = rngFor(['cosmic-field-line', seed, line, i]);
      const x = Math.floor(i / PER_TILE) * TILE + range(rng, -90, TILE - 90);
      if (x > contentWidth + X_HEIGHT * 1.15) continue;
      const roll = rng();
      stars.push({
        x,
        y: line * MOBILE_LINE_HEIGHT
          + range(rng, -X_HEIGHT * 2.2, X_HEIGHT * 2),
        size: roll < 0.12 ? range(rng, 6, 11) : range(rng, 1.8, 5.6),
        depth: range(rng, 0.15, 1),
        phase: range(rng, 0, Math.PI * 2),
        shape: (roll < 0.03 ? 1 : roll < 0.06 ? 2 : 0) as FieldStar['shape'],
      });
    }
  }
  return stars;
}

/** Per-system cache, same reason as the Bloom plant cache:
 * appending a letter should not regenerate every planet.
 * De-collision clones only a body it actually shrinks, so
 * unchanged systems keep object identity and memoised layers
 * skip work on append; the cached base radius stays pristine. */
const systemCache = new Map<string, CosmicSystem>();

function cachedSystem(
  anchor: Parameters<typeof generateSystem>[0],
  seed: number,
  ordinal: number,
): CosmicSystem {
  const key = [seed, anchor.index, anchor.char, ordinal,
    anchor.x.toFixed(2), anchor.y, anchor.width.toFixed(2),
    anchor.direction].join('|');
  let base = systemCache.get(key);
  if (!base) {
    evictOldest(systemCache, 600);
    base = generateSystem(anchor, seed, ordinal);
    systemCache.set(key, base);
  }
  return base;
}

const shrunkCache = new Map<string, CosmicSystem>();
const linkCache = new Map<string, ConstellationLink>();
const tailCache = new Map<string, CosmicTail>();

function cachedLink(from: CosmicSystem, to: CosmicSystem, seed: number, bridgesGap: boolean): ConstellationLink {
  const key = [seed, from.id, from.body.x.toFixed(2), from.body.y.toFixed(2),
    to.id, to.body.x.toFixed(2), to.body.y.toFixed(2), bridgesGap].join('|');
  let hit = linkCache.get(key);
  if (!hit) {
    evictOldest(linkCache, 600);
    hit = generateLink(from, to, seed, bridgesGap);
    linkCache.set(key, hit);
  }
  return hit;
}

function cachedTail(system: CosmicSystem, seed: number, side: -1 | 1, beforeGap = false): CosmicTail {
  const key = [seed, system.id, system.body.x.toFixed(2), system.body.y.toFixed(2), side, beforeGap].join('|');
  let hit = tailCache.get(key);
  if (!hit) {
    evictOldest(tailCache, 600);
    hit = generateTail(system, seed, side, beforeGap);
    tailCache.set(key, hit);
  }
  return hit;
}

export function generateCosmicScene(
  text: string,
  seed: number,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
  baseDirection?: 'ltr' | 'rtl',
): CosmicScene {
  const anchors = layoutText(text, widths, maxLineWidth, baseDirection);
  const letterAnchors = anchors.filter((anchor) => anchor.char.trim());
  const systems = letterAnchors.map((anchor, ordinal) => cachedSystem(anchor, seed, ordinal));
  // Append-safe de-collision: a body only ever shrinks toward
  // the previous same-line body, never moves an earlier one,
  // so typing a new letter cannot reshuffle planets on stage.
  systems.forEach((system, index) => {
    // Shrink only against an earlier-typed visual neighbour, so
    // appending stays append-safe even at direction boundaries
    // where the logical previous body sits across the segment.
    const visual = systems
      .map((candidate, i) => ({ candidate, anchor: letterAnchors[i] }))
      .filter(({ anchor }) => anchor.y === letterAnchors[index].y)
      .sort((a, b) => a.anchor.x - b.anchor.x);
    const at = visual.findIndex(({ candidate }) => candidate === system);
    const neighbour = [visual[at - 1], visual[at + 1]]
      .filter(Boolean)
      .find(({ candidate }) => candidate.characterIndex < system.characterIndex);
    if (!neighbour) return;
    const previous = neighbour.candidate;
    const distance = Math.hypot(
      system.body.x - previous.body.x,
      system.body.y - previous.body.y,
    );
    const room = distance - previous.radius - 14;
    if (room < system.radius) {
      const radius = Math.max(system.radius * 0.9, Math.min(system.radius, room));
      const key = `${system.id}|${system.body.x.toFixed(2)}|${radius.toFixed(3)}`;
      let shrunk = shrunkCache.get(key);
      if (!shrunk) {
        evictOldest(shrunkCache, 600);
        shrunk = { ...system, radius };
        shrunkCache.set(key, shrunk);
      }
      systems[index] = shrunk;
    }
  });

  const links: ConstellationLink[] = [];
  // Visual neighbours per line, like Bloom: a logical span at a
  // direction boundary slashed across intervening glyphs.
  for (const y of [...new Set(letterAnchors.map((anchor) => anchor.y))]) {
    const visual = systems
      .map((system, i) => ({ system, anchor: letterAnchors[i] }))
      .filter(({ anchor }) => anchor.y === y)
      .sort((a, b) => a.anchor.x - b.anchor.x);
    for (let i = 0; i < visual.length - 1; i += 1) {
      const [from, to] = visual[i].system.characterIndex < visual[i + 1].system.characterIndex
        ? [visual[i].system, visual[i + 1].system]
        : [visual[i + 1].system, visual[i].system];
      const bridgesGap = anchors.some((anchor) => anchor.char === ' '
        && anchor.index > from.characterIndex && anchor.index < to.characterIndex);
      links.push(cachedLink(from, to, seed, bridgesGap));
    }
  }

  const tails: CosmicTail[] = [];
  if (systems.length > 0) {
    const lines = [...new Set(letterAnchors.map((anchor) => anchor.y))];
    lines.forEach((y, lineIndex) => {
      const lineSystems = systems.filter((_, i) => letterAnchors[i].y === y);
      const visual = [...lineSystems].sort((a, b) => a.anchor.x - b.anchor.x);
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
    systems,
    links,
    tails,
    field: generateField(seed, contentWidth, lineCount),
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function cosmicGrowthIds(scene: CosmicScene): string[] {
  return [
    ...scene.systems.map((system) => system.id),
    ...scene.links.map((link) => link.id),
    ...scene.tails.map((tail) => tail.id),
  ];
}

/** Gravity well pull for one point: bodies near the drag point
 * lean toward it, far bodies barely move. Pure, so the drag feel
 * is testable without a browser. */
export function gravityPull(point: Point, well: Point | null, strength = 1): Point {
  if (!well) return { x: 0, y: 0 };
  const dx = well.x - point.x;
  const dy = well.y - point.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  // Rises quickly into the well, then fades with distance, so the
  // lean is strongest in the ring around the pointer, not at it.
  const pull = 285 * (dist / (dist + 170)) * Math.exp(-dist / 720) * strength;
  return { x: (dx / dist) * pull, y: (dy / dist) * pull };
}

/** Constant revolving: the signature Cosmic motion. Each body
 * travels its full tilted orbit around its letter anchor,
 * period about 7.5 to 13 seconds by index, direction
 * alternating in seeded runs so neighbours do not march in
 * lockstep. In two seconds a body covers roughly a sixth to a
 * quarter of its orbit, so the revolving is unmistakable at a
 * glance. Depth cue: bodies swell on the near side of the
 * ellipse and shrink on the far side. Pure maths; the
 * renderer drives DOM transforms from it without
 * re-rendering the scene. */
export function revolvePeriod(system: CosmicSystem): number {
  return SOLAR_BODIES[system.planet].period;
}
export function revolveDirection(_system: CosmicSystem): 1 | -1 {
  // One shared orbital direction, like the real system.
  // Pluto distinction is its tilted orbit, not reversal.
  return 1;
}
export function revolvePoint(
  system: CosmicSystem, tSeconds: number,
): { x: number; y: number; scale: number; near: boolean } {
  const angle = system.bodyAngle
    + revolveDirection(system) * (tSeconds / revolvePeriod(system)) * Math.PI * 2;
  const point = orbitPoint(system.anchor, system.orbitRx, system.orbitRy, system.orbitTilt, angle);
  const near = Math.sin(angle) > 0;
  return { ...point, scale: 1 + Math.sin(angle) * 0.14, near };
}
