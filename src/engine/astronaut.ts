import { range, rngFor } from './rng';

/** Astronaut visitor journeys. Every appearance is seeded, so
 * no two drifts share an entry edge, curve, bob, tumble or
 * ending. The astronaut starts small and near, wanders with
 * gravity, then recedes into deep space: shrinking with
 * perspective, softening and desaturating until it is a tiny
 * speck that disappears. Sometimes it leaves by the far edge
 * instead. Pure maths, so stage, Poster and tests share it. */

export interface AstronautPlan {
  seed: string;
  /** 1 enters from the left, -1 from the right. */
  direction: 1 | -1;
  exit: 'deep' | 'edge';
  durationSeconds: number;
  entryY: number;
  vanishX: number;
  vanishY: number;
  bobCycles: number;
  bobPhase: number;
  bobAmp: number;
  curveAmp: number;
  curvePhase: number;
  tumbleDeg: number;
  startAngleDeg: number;
  startScale: number;
  endScale: number;
  limbCycles: number;
  limbPhase: number;
  speedWarp: number;
}

export interface AstronautPose {
  /** Fractions of the stage box; x may sit outside 0..1. */
  x: number;
  y: number;
  angleDeg: number;
  scale: number;
  opacity: number;
  blurPx: number;
  saturate: number;
  limbSwayDeg: number;
  tetherSwayDeg: number;
}

export function astronautPlan(seed: string | number): AstronautPlan {
  const rng = rngFor(['astronaut-journey', seed]);
  // Warm up: neighbouring seeds must not share a first draw,
  // or consecutive summons would enter from the same edge.
  for (let i = 0; i < 5; i += 1) rng();
  const direction = rng() < 0.5 ? 1 : -1;
  // Most journeys recede into the deep; some leave by the edge.
  const exit = rng() < 0.72 ? 'deep' : 'edge';
  const startScale = range(rng, 0.46, 0.58);
  return {
    seed: String(seed),
    direction,
    exit,
    durationSeconds: range(rng, 11, 15),
    entryY: range(rng, 0.3, 0.6),
    vanishX: range(rng, 0.58, 0.86),
    vanishY: range(rng, 0.24, 0.52),
    bobCycles: range(rng, 1.6, 3.4),
    bobPhase: range(rng, 0, Math.PI * 2),
    bobAmp: range(rng, 0.025, 0.06),
    curveAmp: range(rng, -0.13, 0.13),
    curvePhase: range(rng, 0, Math.PI * 2),
    tumbleDeg: range(rng, 55, 150) * (rng() < 0.5 ? -1 : 1),
    startAngleDeg: range(rng, -18, 18),
    startScale,
    endScale: exit === 'deep'
      ? range(rng, 0.05, 0.11)
      : startScale * range(rng, 0.55, 0.75),
    limbCycles: range(rng, 2.2, 4.2),
    limbPhase: range(rng, 0, Math.PI * 2),
    speedWarp: range(rng, 0.05, 0.13),
  };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};

/** Pose at journey progress 0..1. Organic, not a straight
 * line: speed breathes, the path bobs and curves under
 * gravity, limbs and tether sway on their own phases, and
 * the whole figure recedes, shrinking most in the last
 * stretch so the disappearance reads as distance. */
export function astronautPoseAt(plan: AstronautPlan, progress: number): AstronautPose {
  const t = clamp01(progress);
  // Gravity breathing: hurries, lingers, hurries again.
  const travelled = clamp01(
    t + plan.speedWarp * Math.sin(t * Math.PI * 2 + plan.curvePhase) * t * (1 - t) * 4 * 0.25,
  );
  const fromX = plan.direction === 1 ? -0.14 : 1.14;
  const toX = plan.exit === 'deep'
    ? (plan.direction === 1 ? plan.vanishX : 1 - plan.vanishX)
    : (plan.direction === 1 ? 1.16 : -0.16);
  const x = fromX + (toX - fromX) * travelled;
  const bob = Math.sin(t * Math.PI * 2 * plan.bobCycles + plan.bobPhase)
    * plan.bobAmp * (1 - t * 0.55);
  const curve = Math.sin(t * Math.PI + plan.curvePhase * 0.35) * plan.curveAmp;
  const y = plan.entryY + (plan.vanishY - plan.entryY) * smooth(t) + bob + curve * Math.sin(t * Math.PI);
  // Perspective recession: near and small at first, then the
  // shrink accelerates as the distance opens up.
  const depth = smooth((t - 0.18) / 0.82);
  const scale = plan.startScale
    * Math.pow(plan.endScale / plan.startScale, Math.pow(depth, 1.25));
  const opacity = plan.exit === 'deep'
    ? 1 - smooth((t - 0.8) / 0.2)
    : 1;
  return {
    x,
    y,
    angleDeg: plan.startAngleDeg + plan.tumbleDeg * smooth(t),
    scale,
    opacity,
    blurPx: plan.exit === 'deep' ? 2.4 * smooth((t - 0.55) / 0.45) : 0.5 * depth,
    saturate: 1 - 0.45 * depth,
    limbSwayDeg: Math.sin(t * Math.PI * 2 * plan.limbCycles + plan.limbPhase) * 7,
    tetherSwayDeg: Math.sin(t * Math.PI * 2 * plan.limbCycles * 0.62 + plan.limbPhase + 1.4) * 6,
  };
}

/** Ambient schedule: a long quiet cycle, one journey inside
 * it, and the appearance index seeds the next different
 * journey. Offset keeps the first visit from landing at once. */
export const ASTRONAUT_AMBIENT_CYCLE_SECONDS = 168;
export const ASTRONAUT_AMBIENT_OFFSET_SECONDS = 96;

export function ambientAstronautAt(elapsedSeconds: number): {
  appearance: number;
  progress: number;
} | null {
  const shifted = elapsedSeconds + ASTRONAUT_AMBIENT_OFFSET_SECONDS;
  const appearance = Math.floor(shifted / ASTRONAUT_AMBIENT_CYCLE_SECONDS);
  const within = shifted - appearance * ASTRONAUT_AMBIENT_CYCLE_SECONDS;
  const plan = astronautPlan(`ambient-${appearance}`);
  if (within > plan.durationSeconds) return null;
  return { appearance, progress: within / plan.durationSeconds };
}
