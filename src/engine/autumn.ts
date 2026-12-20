import { evictOldest, range, rngFor } from './rng';
import {
  layoutText, MOBILE_LINE_HEIGHT, X_HEIGHT,
  type CharacterAnchor, type GlyphWidths, type Point,
} from './scene';

/**
 * Autumn: each letter grows a bare branch cluster of detailed
 * leaves (maple, oak and birch), weaving above the cap line,
 * below the baseline and through the gaps like Bloom, in rust,
 * amber, gold, crimson and ochre. A space grows nothing and
 * leaves a bare gap the next branch bridges. Everything is
 * seeded by seed, index and character, so appending a letter
 * never reshuffles clusters already on stage.
 *
 * Signature: leaves constantly detach and fall. Every falling
 * leaf has its own sway, rotation, drift and duration, wind
 * gusts cross the word, and the gust cursor pushes them.
 */

export type LeafKind = 'maple' | 'oak' | 'birch';
export type AutumnPropKind = 'acorn' | 'pinecone' | 'mushroom';

export interface AutumnLeaf {
  kind: LeafKind;
  /** Offset from the cluster anchor, scene units. */
  x: number;
  y: number;
  /** Leaf length, scene units. */
  size: number;
  rotation: number;
  /** 0 rust, 1 amber, 2 gold, 3 crimson, 4 ochre. */
  tone: 0 | 1 | 2 | 3 | 4;
  layer: 'back' | 'front';
  phase: number;
  delay: number;
}

export interface AutumnProp {
  kind: AutumnPropKind;
  x: number;
  y: number;
  size: number;
  rotation: number;
  layer: 'back' | 'front';
}

export interface AutumnCluster {
  id: string;
  ordinal: number;
  characterIndex: number;
  char: string;
  anchor: Point;
  /** Bare branch paths in scene coordinates: main twig plus
   * smaller forks. Front twig weaves over the glyph. */
  branchPaths: string[];
  branchFrontPath: string | null;
  branchWidth: number;
  leaves: AutumnLeaf[];
  props: AutumnProp[];
  phase: number;
  delay: number;
}

/** One constantly falling leaf. Seeded per leaf, so no two
 * share sway, spin, drift or duration. */
export interface FallingLeaf {
  id: string;
  kind: LeafKind;
  tone: 0 | 1 | 2 | 3 | 4;
  /** Start position in scene coordinates, near a cluster. */
  x: number;
  y: number;
  size: number;
  /** Fall duration seconds, 7 to 15. */
  duration: number;
  /** Cycle offset 0..1 so the fall never starts in unison. */
  offset: number;
  swayAmp: number;
  swayFreq: number;
  drift: number;
  spin: number;
  phase: number;
}

export interface AutumnScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  clusters: AutumnCluster[];
  falling: FallingLeaf[];
  contentWidth: number;
  lineCount: number;
  lineHeight: number;
}

const f = (n: number) => n.toFixed(1);
const LEAF_KINDS: LeafKind[] = ['maple', 'oak', 'birch'];

/** Shelf rhythm: clusters alternate above and below with
 * varied heights, so the word is dressed on every side and
 * never in one line. */
const SHELF = [-1, 1, -1, -1, 1, -1, 1, 1, -1, 1] as const;

function branchPath(
  rng: () => number, from: Point, to: Point, bend: number,
): string {
  const midX = (from.x + to.x) / 2 + range(rng, -bend, bend);
  const midY = (from.y + to.y) / 2 + range(rng, -bend, bend) * 0.6;
  return `M ${f(from.x)} ${f(from.y)} Q ${f(midX)} ${f(midY)} ${f(to.x)} ${f(to.y)}`;
}

function generateCluster(
  anchor: CharacterAnchor, seed: number, ordinal: number,
): AutumnCluster {
  const rng = rngFor(['autumn-cluster', seed, anchor.index, anchor.char]);
  const shelf = SHELF[ordinal % SHELF.length];
  const base: Point = {
    x: anchor.x + range(rng, -anchor.width * 0.28, anchor.width * 0.28),
    y: anchor.y - X_HEIGHT * range(rng, 0.28, 0.5),
  };
  const tip: Point = {
    x: anchor.x + range(rng, -0.62, 0.62) * X_HEIGHT,
    y: shelf < 0
      ? anchor.y - X_HEIGHT * range(rng, 1.3, 1.72)
      : anchor.y + X_HEIGHT * range(rng, 0.58, 0.98),
  };
  const branchPaths = [branchPath(rng, base, tip, 26)];
  const forks = 2 + Math.floor(rng() * 2);
  const forkTips: Point[] = [];
  for (let i = 0; i < forks; i += 1) {
    const t = range(rng, 0.35, 0.85);
    const from = {
      x: base.x + (tip.x - base.x) * t,
      y: base.y + (tip.y - base.y) * t,
    };
    const forkTip = {
      x: from.x + range(rng, -0.55, 0.55) * X_HEIGHT,
      y: from.y + shelf * range(rng, 0.18, 0.5) * X_HEIGHT,
    };
    forkTips.push(forkTip);
    branchPaths.push(branchPath(rng, from, forkTip, 16));
  }
  // A short front twig crosses the glyph edge, weaving the
  // branch over the type the way Bloom stems do.
  const frontTip: Point = {
    x: anchor.x + range(rng, -0.4, 0.4) * X_HEIGHT,
    y: anchor.y - X_HEIGHT * range(rng, 0.55, 0.95),
  };
  const branchFrontPath = ordinal % 2 === 0
    ? branchPath(rng, base, frontTip, 14) : null;

  const leafCount = 4 + Math.floor(rng() * 2);
  const anchorsAt = [tip, ...forkTips, frontTip];
  const leaves: AutumnLeaf[] = Array.from({ length: leafCount }, (_, i) => {
    const at = anchorsAt[i % anchorsAt.length];
    const spread = i === 0 ? 0.14 : 0.46;
    return {
      kind: LEAF_KINDS[Math.floor(rng() * 3)],
      x: at.x - anchor.x + range(rng, -spread, spread) * X_HEIGHT,
      y: at.y - anchor.y + range(rng, -spread, spread) * 0.7 * X_HEIGHT,
      size: X_HEIGHT * range(rng, i === 0 ? 0.88 : 0.56, i === 0 ? 1.18 : 0.86),
      rotation: range(rng, -170, 170),
      tone: ((ordinal + i + Math.floor(rng() * 2)) % 5) as AutumnLeaf['tone'],
      layer: i % 3 === 2 ? 'front' as const : 'back' as const,
      phase: rng(),
      delay: i * 70,
    };
  });
  // One companion leaf on the opposite shelf, so every letter
  // carries colour above and below like Bloom clusters.
  leaves.push({
    kind: LEAF_KINDS[Math.floor(rng() * 3)],
    x: range(rng, -0.5, 0.5) * X_HEIGHT,
    y: shelf < 0
      ? X_HEIGHT * range(rng, 0.42, 0.78)
      : -X_HEIGHT * range(rng, 1.24, 1.58),
    size: X_HEIGHT * range(rng, 0.58, 0.84),
    rotation: range(rng, -170, 170),
    tone: ((ordinal + 3) % 5) as AutumnLeaf['tone'],
    layer: ordinal % 2 ? 'front' : 'back',
    phase: rng(),
    delay: 420,
  });

  const props: AutumnProp[] = [];
  if (ordinal % 3 === 1) {
    props.push({
      kind: 'acorn',
      x: tip.x - anchor.x + range(rng, -20, 20),
      y: tip.y - anchor.y + range(rng, 6, 26),
      size: X_HEIGHT * range(rng, 0.2, 0.27),
      rotation: range(rng, -24, 24),
      layer: 'front',
    });
  }
  if (ordinal % 4 === 3) {
    props.push({
      kind: 'pinecone',
      x: range(rng, -0.45, 0.45) * X_HEIGHT,
      y: shelf < 0 ? X_HEIGHT * range(rng, 0.34, 0.55) : -X_HEIGHT * range(rng, 0.95, 1.2),
      size: X_HEIGHT * range(rng, 0.3, 0.4),
      rotation: range(rng, -30, 30),
      layer: 'back',
    });
  }
  if (ordinal % 5 === 4) {
    props.push({
      kind: 'mushroom',
      x: range(rng, -0.55, 0.55) * X_HEIGHT,
      y: X_HEIGHT * range(rng, 0.42, 0.6),
      size: X_HEIGHT * range(rng, 0.26, 0.36),
      rotation: range(rng, -8, 8),
      layer: 'front',
    });
  }

  return {
    id: `autumn-${seed}-${anchor.index}-${anchor.char}`,
    ordinal,
    characterIndex: anchor.index,
    char: anchor.char,
    anchor: { x: anchor.x, y: anchor.y },
    branchPaths,
    branchFrontPath,
    branchWidth: range(rng, 7, 10),
    leaves,
    props,
    phase: rng(),
    delay: ordinal * 60,
  };
}

const clusterCache = new Map<string, AutumnCluster>();
function cachedCluster(
  anchor: CharacterAnchor, seed: number, ordinal: number,
): AutumnCluster {
  const key = `${seed}|${anchor.index}|${anchor.char}|${anchor.x.toFixed(1)}|${anchor.y}|${ordinal}`;
  let cluster = clusterCache.get(key);
  if (!cluster) {
    evictOldest(clusterCache, 900);
    cluster = generateCluster(anchor, seed, ordinal);
    clusterCache.set(key, cluster);
  }
  return cluster;
}

/** Falling leaves detach near clusters and drift to the
 * ground below the baseline. Count scales with letters and
 * caps, so long phrases stay calm, not a leaf storm. */
function generateFalling(
  clusters: AutumnCluster[], seed: number,
): FallingLeaf[] {
  if (clusters.length === 0) return [];
  const count = Math.min(26, 6 + clusters.length * 2);
  return Array.from({ length: count }, (_, i) => {
    const rng = rngFor(['autumn-fall', seed, i]);
    const cluster = clusters[i % clusters.length];
    const leaf = cluster.leaves[i % cluster.leaves.length];
    return {
      id: `fall-${seed}-${i}`,
      kind: leaf.kind,
      tone: leaf.tone,
      x: cluster.anchor.x + leaf.x + range(rng, -30, 30),
      y: cluster.anchor.y + Math.min(leaf.y, -X_HEIGHT * 0.4),
      size: X_HEIGHT * range(rng, 0.42, 0.64),
      duration: range(rng, 7, 15),
      offset: rng(),
      swayAmp: range(rng, 26, 74),
      swayFreq: range(rng, 0.5, 1.4),
      drift: range(rng, -90, 150),
      spin: range(rng, -340, 340),
      phase: rng() * Math.PI * 2,
    };
  });
}

export function generateAutumnScene(
  text: string,
  seed: number,
  widths?: GlyphWidths,
  maxLineWidth = Number.POSITIVE_INFINITY,
  baseDirection?: 'ltr' | 'rtl',
): AutumnScene {
  const anchors = layoutText(text, widths, maxLineWidth, baseDirection);
  const letterAnchors = anchors.filter((anchor) => anchor.char.trim());
  const clusters = letterAnchors.map((anchor, ordinal) => cachedCluster(anchor, seed, ordinal));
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
    clusters,
    falling: generateFalling(clusters, seed),
    contentWidth,
    lineCount,
    lineHeight: MOBILE_LINE_HEIGHT,
  };
}

export function autumnGrowthIds(scene: AutumnScene): string[] {
  return scene.clusters.map((cluster) => cluster.id);
}

/** Pose of one falling leaf at time t. Pure maths: the stage
 * driver, Poster loops and tests share it. The leaf detaches,
 * sways and spins as it falls to the litter below the
 * baseline, rests a breath, then the cycle restarts at the
 * branch. Gust pushes it sideways with a decaying shove. */
export function fallingLeafPose(
  leaf: FallingLeaf, tSeconds: number, gust = 0,
): { x: number; y: number; rotation: number; opacity: number; scale: number } {
  const cycle = ((tSeconds / leaf.duration + leaf.offset) % 1 + 1) % 1;
  const fall = Math.min(1, cycle / 0.86);
  const eased = fall * fall * (3 - 2 * fall) * 0.35 + fall * 0.65;
  const groundY = X_HEIGHT * 0.92;
  const startY = leaf.y;
  const y = startY + (groundY - startY) * eased;
  const sway = Math.sin(cycle * Math.PI * 2 * leaf.swayFreq + leaf.phase)
    * leaf.swayAmp * Math.sin(Math.min(1, fall) * Math.PI);
  const x = leaf.x + leaf.drift * eased + sway + gust * 90 * Math.sin(Math.min(1, fall) * Math.PI);
  const rotation = leaf.spin * eased
    + 38 * Math.sin(cycle * Math.PI * 2 * leaf.swayFreq + leaf.phase);
  const opacity = cycle < 0.04 ? cycle / 0.04
    : cycle > 0.93 ? Math.max(0, (1 - cycle) / 0.07) : 1;
  const scale = 1 - 0.18 * eased;
  return { x, y, rotation, opacity, scale };
}

/** Squirrel visitor journey: scamper in along a branch line,
 * pause and sit up mid-word, then dash out the far edge.
 * Seeded per summon, so direction and pauses vary. */
export interface SquirrelPlan {
  direction: 1 | -1;
  durationSeconds: number;
  pauseAt: number;
  bobFreq: number;
  seed: number;
}

export function squirrelPlan(seedKey: string | number): SquirrelPlan {
  const rng = rngFor(['autumn-squirrel', seedKey]);
  return {
    direction: rng() < 0.5 ? 1 : -1,
    durationSeconds: range(rng, 6.5, 9),
    pauseAt: range(rng, 0.38, 0.62),
    bobFreq: range(rng, 7, 11),
    seed: Math.floor(rng() * 1e9),
  };
}

export function squirrelPoseAt(
  plan: SquirrelPlan, progress: number,
): { x: number; y: number; angleDeg: number; sitting: number; opacity: number } {
  const t = Math.max(0, Math.min(1, progress));
  // Travel with a seated pause: ease into pauseAt, hold,
  // then dash. Piecewise so the ends stay fully off frame.
  const pauseStart = plan.pauseAt - 0.09;
  const pauseEnd = plan.pauseAt + 0.13;
  let travel: number;
  if (t < pauseStart) travel = (t / pauseStart) * plan.pauseAt;
  else if (t < pauseEnd) travel = plan.pauseAt;
  else travel = plan.pauseAt + ((t - pauseEnd) / (1 - pauseEnd)) * (1 - plan.pauseAt);
  const sitting = t >= pauseStart && t <= pauseEnd
    ? Math.sin(((t - pauseStart) / (pauseEnd - pauseStart)) * Math.PI) : 0;
  const scamper = (1 - sitting) * Math.abs(Math.sin(t * Math.PI * 2 * plan.bobFreq));
  const x = plan.direction === 1 ? -0.14 + 1.28 * travel : 1.14 - 1.28 * travel;
  const y = 0.43 + 0.04 * Math.sin(travel * Math.PI * 2.2) - scamper * 0.018 - sitting * 0.012;
  return {
    x, y,
    angleDeg: plan.direction * (-14 * sitting + 5 * Math.sin(travel * Math.PI * 4)),
    sitting,
    opacity: 1,
  };
}

/** Ambient squirrel cadence: rare, on its own long cycle. */
export function ambientSquirrelAt(
  tSeconds: number,
): { appearance: number; progress: number } | null {
  const cycle = 150;
  const appearance = Math.floor(tSeconds / cycle);
  const within = tSeconds - appearance * cycle;
  const plan = squirrelPlan(`ambient-${appearance}`);
  if (within > plan.durationSeconds) return null;
  return { appearance, progress: within / plan.durationSeconds };
}
