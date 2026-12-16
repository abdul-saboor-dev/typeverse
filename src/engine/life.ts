import type { FlowerSpec, Point } from './scene';

/**
 * Ambient life: an organic butterfly and slow shedding roses.
 * Pure simulation steps so flight, flap and falling can be tested
 * without a browser. Positions are local scene coordinates.
 */

export type ButterflyMode = 'perch' | 'takeoff' | 'flight' | 'land';

export interface ButterflyPose {
  x: number;
  y: number;
  /** Heading in degrees, 0 pointing right, from velocity. */
  angle: number;
  /** Bank roll in degrees, leaning into turns. */
  bank: number;
  /** Wing openness 0 folded to 1 flat. */
  wingOpen: number;
  flapHz: number;
  mode: ButterflyMode;
  speed: number;
}

export interface ButterflyState {
  pose: ButterflyPose;
  vx: number;
  vy: number;
  perchIndex: number;
  modeTime: number;
  perchFor: number;
  flapPhase: number;
  wanderSeed: number;
  target: Point;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function initialButterfly(perches: Point[], seed = 7): ButterflyState {
  const start = perches[0] ?? { x: 0, y: -140 };
  return {
    pose: {
      x: start.x, y: start.y, angle: -90, bank: 0,
      wingOpen: 0.18, flapHz: 0.6, mode: 'perch', speed: 0,
    },
    vx: 0,
    vy: 0,
    perchIndex: 0,
    modeTime: 0,
    perchFor: 5 + (seed % 5),
    flapPhase: 0,
    wanderSeed: seed * 1.618,
    target: start,
  };
}

/**
 * One simulation step. Flight steers toward a wandering point near
 * the next rose with sinusoidal cross-wind, so the path curves and
 * never runs straight. Banking follows turn rate, flap rate rises
 * in a climb, drops in a glide, and slows to a lazy open-close on
 * a perch. Takeoff arcs up before forward flight.
 */
export function stepButterfly(
  state: ButterflyState,
  perches: Point[],
  dtSeconds: number,
  timeSeconds: number,
  random: () => number = Math.random,
): ButterflyState {
  if (perches.length === 0) return state;
  const dt = clamp(dtSeconds, 0, 0.05);
  const next: ButterflyState = {
    ...state,
    pose: { ...state.pose },
    modeTime: state.modeTime + dt,
  };
  const pose = next.pose;

  if (pose.mode === 'perch') {
    const perch = perches[next.perchIndex % perches.length];
    pose.x = perch.x;
    pose.y = perch.y;
    pose.speed = 0;
    pose.bank = lerp(pose.bank, Math.sin(timeSeconds * 0.7 + next.wanderSeed) * 4, dt * 2);
    pose.angle = lerp(pose.angle, -90 + Math.sin(timeSeconds * 0.35) * 14, dt * 1.5);
    // Lazy wing open-close while resting.
    next.flapPhase += dt * Math.PI * 2 * 0.55;
    pose.flapHz = 0.55;
    pose.wingOpen = 0.16 + 0.3 * (0.5 + 0.5 * Math.sin(next.flapPhase));
    if (next.modeTime >= next.perchFor && perches.length > 1) {
      pose.mode = 'takeoff';
      next.modeTime = 0;
      next.perchIndex = (next.perchIndex + 1 + Math.floor(random() * (perches.length - 1))) % perches.length;
      next.target = perches[next.perchIndex];
      next.vx = (random() - 0.5) * 26;
      next.vy = -46;
    }
    return next;
  }

  if (pose.mode === 'takeoff') {
    // Arc up and away before committing to the next rose.
    next.vy -= 55 * dt;
    next.vx += Math.sin(timeSeconds * 3.1 + next.wanderSeed) * 38 * dt;
    if (next.modeTime > 0.75) {
      pose.mode = 'flight';
      next.modeTime = 0;
    }
  } else {
    const target = perches[next.perchIndex % perches.length];
    next.target = target;
    const dx = target.x - pose.x;
    const dy = target.y - pose.y;
    const dist = Math.hypot(dx, dy);
    // Wandering aim point: orbit the target loosely until close,
    // with a slow sine cross-wind, so approaches curve.
    const wander = Math.sin(timeSeconds * 0.9 + next.wanderSeed) * 54
      + Math.sin(timeSeconds * 2.3 + next.wanderSeed * 2) * 18;
    const aimX = target.x + (dist > 130 ? wander : wander * 0.25);
    const aimY = target.y - 34 + Math.cos(timeSeconds * 1.27 + next.wanderSeed) * 26;
    const ax = aimX - pose.x;
    const ay = aimY - pose.y;
    const aimDist = Math.max(1, Math.hypot(ax, ay));
    const cruise = dist > 220 ? 118 : dist > 90 ? 82 : 46;
    const desiredVx = (ax / aimDist) * cruise;
    const desiredVy = (ay / aimDist) * cruise - 8;
    const steer = pose.mode === 'land' ? 3.2 : 1.65;
    next.vx += (desiredVx - next.vx) * Math.min(1, steer * dt);
    next.vy += (desiredVy - next.vy) * Math.min(1, steer * dt);
    // Bobbing: butterflies rise on wingbeats, sink between them.
    next.vy += Math.sin(timeSeconds * 9 + next.wanderSeed) * 26 * dt;
    if (pose.mode === 'flight' && dist < 56) {
      pose.mode = 'land';
      next.modeTime = 0;
    }
    if (pose.mode === 'land' && dist < 13) {
      pose.mode = 'perch';
      next.modeTime = 0;
      next.perchFor = 6 + random() * 9;
      next.vx = 0;
      next.vy = 0;
      pose.x = target.x;
      pose.y = target.y;
      return next;
    }
  }

  const prevAngle = pose.angle;
  pose.x += next.vx * dt;
  pose.y += next.vy * dt;
  pose.speed = Math.hypot(next.vx, next.vy);
  if (pose.speed > 4) {
    const heading = (Math.atan2(next.vy, next.vx) * 180) / Math.PI;
    let delta = heading - pose.angle;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    pose.angle += delta * Math.min(1, dt * 5.5);
    const turnRate = dt > 0 ? (pose.angle - prevAngle) / dt : 0;
    pose.bank = lerp(pose.bank, clamp(turnRate * 0.32, -34, 34), Math.min(1, dt * 4));
  }
  // Flap hard climbing, glide descending, cruise between.
  const climbing = next.vy < -18;
  const gliding = next.vy > 26 && pose.speed > 62;
  pose.flapHz = pose.mode === 'takeoff' ? 13 : climbing ? 11.5 : gliding ? 2.4 : 7.5;
  next.flapPhase += dt * Math.PI * 2 * pose.flapHz;
  const flap = 0.5 + 0.5 * Math.sin(next.flapPhase);
  pose.wingOpen = gliding ? 0.82 + 0.14 * flap : 0.12 + 0.86 * flap;
  return next;
}

export type FallingKind = 'ambient' | 'edit';

export interface FallingRose {
  id: number;
  /** Ambient shed drifts slowly. Edit detachments clear in about
   * a second so backspace, Enter and pruning never contaminate
   * the next garden. */
  kind: FallingKind;
  flower: FlowerSpec;
  /** Absolute local position at detach. */
  x: number;
  y: number;
  rotation: number;
  /** Slow fall, 5 to 10 local units per second, near px at scale. */
  fallSpeed: number;
  driftPhase: number;
  age: number;
  lifeSeconds: number;
  /** Fit the rose detached under, so recentring never moves it. */
  fit?: { scale: number; tx: number; ty: number };
}

let fallingId = 0;

export function makeFallingRose(
  flower: FlowerSpec,
  x: number,
  y: number,
  random: () => number = Math.random,
  fit?: { scale: number; tx: number; ty: number },
  kind: FallingKind = 'ambient',
): FallingRose {
  fallingId += 1;
  return {
    id: fallingId,
    kind,
    flower,
    x,
    y,
    rotation: flower.rotation,
    fallSpeed: kind === 'edit' ? 52 + random() * 34 : 5 + random() * 5,
    driftPhase: random() * Math.PI * 2,
    age: 0,
    lifeSeconds: kind === 'edit' ? 0.95 + random() * 0.2 : 9 + random() * 6,
    fit,
  };
}

/** Ambient shed roses drift down slowly and fade inside a bounded
 * life. Edit roses fall faster and are gone in about a second. */
export function stepFallingRoses(roses: FallingRose[], dtSeconds: number): FallingRose[] {
  const dt = clamp(dtSeconds, 0, 0.1);
  return roses
    .map((rose) => ({
      ...rose,
      age: rose.age + dt,
      y: rose.y + rose.fallSpeed * dt,
      x: rose.x + Math.sin(rose.driftPhase + rose.age * 0.55) * 7 * dt,
      rotation: rose.rotation + Math.sin(rose.driftPhase + rose.age * 0.4) * 3.2 * dt,
    }))
    .filter((rose) => rose.age < rose.lifeSeconds);
}

export function fallingOpacity(rose: FallingRose): number {
  const fadeIn = clamp(rose.age / 0.12, 0, 1);
  const fadeWindow = rose.kind === 'edit' ? 0.38 : 2.4;
  const fadeOut = clamp((rose.lifeSeconds - rose.age) / fadeWindow, 0, 1);
  return Math.min(fadeIn, fadeOut);
}
