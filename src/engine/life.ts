import type { FlowerSpec, Point } from './scene';

/**
 * Ambient life: butterflies with a real enter, perch, play and
 * exit lifecycle, plus flowers that pop off with drops instead
 * of fading away. Pure simulation steps so flight, flap, pop
 * and falling can be tested without a browser. Positions are
 * local scene coordinates; bounds are the visible stage in the
 * same coordinates, which is what lets a butterfly fly in from
 * offscreen and leave the same way, never vanishing mid-stage.
 */

export type ButterflyMode =
  | 'enter' | 'perch' | 'takeoff' | 'flight' | 'land' | 'play' | 'exit' | 'away';
export type ButterflyRole = 'lonely' | 'visitor';

export interface ButterflyBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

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
  role: ButterflyRole;
  /** False only while away, which only happens offscreen. */
  visible: boolean;
}

export interface ButterflyState {
  pose: ButterflyPose;
  vx: number;
  vy: number;
  perchIndex: number;
  modeTime: number;
  flapPhase: number;
  wanderSeed: number;
  target: Point;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const OFFSCREEN = 110;

function offscreenPoint(bounds: ButterflyBounds, side: -1 | 1, y: number): Point {
  return {
    x: side < 0 ? bounds.minX - OFFSCREEN : bounds.maxX + OFFSCREEN,
    y: clamp(y, bounds.minY + 40, bounds.maxY - 60),
  };
}

function isOffscreen(pose: ButterflyPose, bounds: ButterflyBounds): boolean {
  return pose.x < bounds.minX - OFFSCREEN * 0.72
    || pose.x > bounds.maxX + OFFSCREEN * 0.72
    || pose.y < bounds.minY - OFFSCREEN * 0.72
    || pose.y > bounds.maxY + OFFSCREEN * 0.72;
}

function makeButterfly(
  role: ButterflyRole,
  start: Point,
  mode: ButterflyMode,
  seed: number,
): ButterflyState {
  return {
    pose: {
      x: start.x, y: start.y, angle: role === 'lonely' ? 0 : 180, bank: 0,
      wingOpen: 0.4, flapHz: 7, mode, speed: 0, role,
      visible: mode !== 'away',
    },
    vx: 0,
    vy: 0,
    perchIndex: 0,
    modeTime: 0,
    flapPhase: seed,
    wanderSeed: seed * 1.618,
    target: start,
  };
}

/** The lonely butterfly starts offscreen and flies in. Without
 * bounds (poster fallback) it simply perches. */
export function initialButterfly(
  perches: Point[],
  seed = 7,
  bounds?: ButterflyBounds,
): ButterflyState {
  const perch = perches[0] ?? { x: 0, y: -140 };
  if (!bounds) {
    const state = makeButterfly('lonely', perch, 'perch', seed);
    state.pose.angle = -90;
    state.pose.wingOpen = 0.18;
    state.pose.flapHz = 0.6;
    return state;
  }
  const side = seed % 2 === 0 ? -1 : 1;
  const start = offscreenPoint(bounds, side as -1 | 1, perch.y - 90);
  const state = makeButterfly('lonely', start, 'enter', seed);
  state.target = perch;
  state.vx = side < 0 ? 70 : -70;
  return state;
}

function setMode(state: ButterflyState, mode: ButterflyMode) {
  state.pose.mode = mode;
  state.modeTime = 0;
  state.pose.visible = mode !== 'away';
}

/** Steer toward a wandering aim point near the target so paths
 * curve, bank into turns, and flap by climb and glide. */
function flyToward(
  state: ButterflyState,
  target: Point,
  dt: number,
  timeSeconds: number,
  cruise: number,
  wanderAmp: number,
): number {
  const pose = state.pose;
  const dx = target.x - pose.x;
  const dy = target.y - pose.y;
  const dist = Math.hypot(dx, dy);
  const wander = Math.sin(timeSeconds * 0.9 + state.wanderSeed) * wanderAmp
    + Math.sin(timeSeconds * 2.3 + state.wanderSeed * 2) * wanderAmp * 0.34;
  const aimX = target.x + (dist > 130 ? wander : wander * 0.25);
  const aimY = target.y + Math.cos(timeSeconds * 1.27 + state.wanderSeed) * wanderAmp * 0.48;
  const ax = aimX - pose.x;
  const ay = aimY - pose.y;
  const aimDist = Math.max(1, Math.hypot(ax, ay));
  const speed = dist > 260 ? cruise : dist > 110 ? cruise * 0.72 : Math.max(38, cruise * 0.42);
  const steer = pose.mode === 'land' ? 3.4 : pose.mode === 'play' ? 2.6 : 1.8;
  state.vx += ((ax / aimDist) * speed - state.vx) * Math.min(1, steer * dt);
  state.vy += ((ay / aimDist) * speed - 6 - state.vy) * Math.min(1, steer * dt);
  // Bobbing: butterflies rise on wingbeats, sink between them.
  state.vy += Math.sin(timeSeconds * 9 + state.wanderSeed) * 26 * dt;
  return dist;
}

function integrate(state: ButterflyState, dt: number) {
  const pose = state.pose;
  const prevAngle = pose.angle;
  pose.x += state.vx * dt;
  pose.y += state.vy * dt;
  pose.speed = Math.hypot(state.vx, state.vy);
  if (pose.speed > 4) {
    const heading = (Math.atan2(state.vy, state.vx) * 180) / Math.PI;
    let delta = heading - pose.angle;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    pose.angle += delta * Math.min(1, dt * 5.5);
    const turnRate = dt > 0 ? (pose.angle - prevAngle) / dt : 0;
    pose.bank = lerp(pose.bank, clamp(turnRate * 0.32, -36, 36), Math.min(1, dt * 4));
  }
  const climbing = state.vy < -18;
  const gliding = state.vy > 26 && pose.speed > 62;
  pose.flapHz = pose.mode === 'takeoff' ? 13
    : pose.mode === 'play' ? 9.5
    : climbing ? 11.5 : gliding ? 2.4 : 7.5;
  state.flapPhase += dt * Math.PI * 2 * pose.flapHz;
  const flap = 0.5 + 0.5 * Math.sin(state.flapPhase);
  pose.wingOpen = gliding ? 0.82 + 0.14 * flap : 0.12 + 0.86 * flap;
}

function perchStep(state: ButterflyState, perch: Point, dt: number, timeSeconds: number) {
  const pose = state.pose;
  // Typing recentres the garden and resamples perch roses, so
  // the perch point can jump. Glide to it at flight speed
  // instead of teleporting with the rose.
  const dx = perch.x - pose.x;
  const dy = perch.y - pose.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.5) {
    const step = Math.min(dist, 260 * dt, Math.max(dist * dt * 2.4, 90 * dt));
    pose.x += (dx / dist) * step;
    pose.y += (dy / dist) * step;
    pose.speed = dt > 0 ? step / dt : 0;
  } else {
    pose.x = perch.x;
    pose.y = perch.y;
    pose.speed = 0;
  }
  pose.bank = lerp(pose.bank, Math.sin(timeSeconds * 0.7 + state.wanderSeed) * 4, dt * 2);
  const targetAngle = -90 + Math.sin(timeSeconds * 0.35 + state.wanderSeed) * 14;
  let angleDelta = targetAngle - pose.angle;
  while (angleDelta > 180) angleDelta -= 360;
  while (angleDelta < -180) angleDelta += 360;
  pose.angle += angleDelta * Math.min(1, dt * 1.5);
  const relocating = pose.speed > 24;
  state.flapPhase += dt * Math.PI * 2 * (relocating ? 9 : 2.2);
  pose.flapHz = relocating ? 9 : 2.2;
  pose.wingOpen = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(state.flapPhase));
}

type DuoPhase =
  | 'lonely-enter' | 'lonely-perch' | 'lonely-hop' | 'lonely-exit' | 'away'
  | 'visitor-enter' | 'play' | 'visitor-exit';

export interface ButterflyDuoState {
  lonely: ButterflyState;
  visitor: ButterflyState;
  phase: DuoPhase;
  phaseTime: number;
  /** Seconds until the current phase ends, where timed. */
  phaseFor: number;
  /** Perch events so far, used to guarantee regular visits. */
  events: number;
  playAngle: number;
}

export function initialButterflyDuo(
  perches: Point[],
  bounds: ButterflyBounds,
  seed = 7,
): ButterflyDuoState {
  const lonely = initialButterfly(perches, seed, bounds);
  const visitorStart = offscreenPoint(bounds, 1, (perches[0]?.y ?? -140) - 120);
  const visitor = makeButterfly('visitor', visitorStart, 'away', seed + 31);
  return {
    lonely,
    visitor,
    phase: 'lonely-enter',
    phaseTime: 0,
    phaseFor: 0,
    events: 0,
    playAngle: seed,
  };
}

function cloneButterfly(state: ButterflyState): ButterflyState {
  return { ...state, pose: { ...state.pose }, target: { ...state.target } };
}

function beginExit(state: ButterflyState, bounds: ButterflyBounds) {
  const centreX = (bounds.minX + bounds.maxX) / 2;
  const side = state.pose.x < centreX ? -1 : 1;
  state.target = offscreenPoint(bounds, side as -1 | 1, state.pose.y - 130);
  setMode(state, 'exit');
}

function beginEnter(
  state: ButterflyState,
  bounds: ButterflyBounds,
  target: Point,
  side: -1 | 1,
) {
  const start = offscreenPoint(bounds, side, target.y - 110);
  state.pose.x = start.x;
  state.pose.y = start.y;
  state.vx = side < 0 ? 76 : -76;
  state.vy = -12;
  state.target = target;
  setMode(state, 'enter');
}

/**
 * The duo lifecycle. The lonely butterfly flies in from an edge,
 * perches on a rose, hops between roses, sometimes leaves the
 * screen and returns later, and sometimes a second butterfly
 * flies in so the two chase and loop around each other before
 * the visitor leaves and the lonely one settles again. Nobody
 * ever appears or disappears inside the stage: visible only
 * turns false once a butterfly is past the edge. With no
 * perches (garden cleared) both fly out and wait offscreen.
 */
export function stepButterflyDuo(
  duo: ButterflyDuoState,
  perches: Point[],
  bounds: ButterflyBounds,
  dtSeconds: number,
  timeSeconds: number,
  random: () => number = Math.random,
): ButterflyDuoState {
  // Authored flight pace: entry, perch rests, hops, pair play,
  // exits and wingbeats all share one clock.
  const dt = clamp(dtSeconds, 0, 0.05);
  const next: ButterflyDuoState = {
    ...duo,
    lonely: cloneButterfly(duo.lonely),
    visitor: cloneButterfly(duo.visitor),
    phaseTime: duo.phaseTime + dt,
  };
  const { lonely, visitor } = next;
  // Watchdog: a non-finite pose or velocity (bad bounds from a
  // zero-scale fit, a resize mid-flight) must never freeze a
  // butterfly mid-stage. The lonely one re-enters from an
  // edge, the visitor waits offscreen for its next call.
  for (const butterfly of [lonely, visitor]) {
    const pose = butterfly.pose;
    if (![pose.x, pose.y, pose.angle, pose.wingOpen, butterfly.vx, butterfly.vy]
      .every(Number.isFinite)) {
      if (butterfly.pose.role === 'visitor') {
        const start = offscreenPoint(bounds, 1, bounds.minY + 200);
        pose.x = start.x; pose.y = start.y;
        butterfly.vx = 0; butterfly.vy = 0;
        setMode(butterfly, 'away');
      } else {
        beginEnter(butterfly, bounds,
          perches[0] ?? { x: (bounds.minX + bounds.maxX) / 2, y: bounds.minY + 220 }, -1);
        if (next.phase === 'away' || next.phase === 'lonely-exit') {
          next.phase = 'lonely-enter';
          next.phaseTime = 0;
        }
      }
      pose.angle = Number.isFinite(pose.angle) ? pose.angle : 0;
      pose.wingOpen = 0.5;
    }
  }
  // Resize or rotation can move the stage bounds far from a
  // flying butterfly. Pull a far-outside pose back to just past
  // the nearest edge so it flies in again instead of spending
  // half a minute crossing empty space or seeming to vanish.
  for (const butterfly of [lonely, visitor]) {
    if (!butterfly.pose.visible) continue;
    butterfly.pose.x = clamp(butterfly.pose.x, bounds.minX - OFFSCREEN, bounds.maxX + OFFSCREEN);
    butterfly.pose.y = clamp(butterfly.pose.y, bounds.minY - OFFSCREEN, bounds.maxY + OFFSCREEN);
  }
  lonely.modeTime += dt;
  visitor.modeTime += dt;
  const perch = perches[lonely.perchIndex % Math.max(1, perches.length)]
    ?? { x: (bounds.minX + bounds.maxX) / 2, y: bounds.minY + 220 };
  const centre: Point = perches.length > 0
    ? {
        x: perches.reduce((sum, p) => sum + p.x, 0) / perches.length,
        y: perches.reduce((sum, p) => sum + p.y, 0) / perches.length - 95,
      }
    : perch;

  const toPerch = () => {
    next.phase = 'lonely-perch';
    next.phaseTime = 0;
    next.phaseFor = next.events === 0 ? 3.5 + random() * 2 : 6 + random() * 5;
    setMode(lonely, 'perch');
    lonely.vx = 0;
    lonely.vy = 0;
    // Landing glides the last stretch in perchStep; snapping
    // here popped the butterfly onto the rose.

  };

  // Exit watchdog: steering wander can orbit a target without
  // crossing the edge on odd bounds. After nine seconds the
  // exit becomes a direct fast line out, so no phase can hold
  // a butterfly on stage forever.
  const exitStep = (butterfly: ButterflyState) => {
    if (butterfly.modeTime > 9) {
      const dx = butterfly.target.x - butterfly.pose.x;
      const dy = butterfly.target.y - butterfly.pose.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      butterfly.vx = (dx / dist) * 330;
      butterfly.vy = (dy / dist) * 330;
    } else {
      flyToward(butterfly, butterfly.target, dt, timeSeconds, 178, 24);
    }
    integrate(butterfly, dt);
  };

  // Garden gone: everyone flies out, then waits offscreen.
  if (perches.length === 0) {
    for (const butterfly of [lonely, visitor]) {
      if (butterfly.pose.mode === 'away') continue;
      if (butterfly.pose.mode !== 'exit') beginExit(butterfly, bounds);
      exitStep(butterfly);
      if (isOffscreen(butterfly.pose, bounds)) setMode(butterfly, 'away');
    }
    // Only truly away when both are offscreen: claiming away
    // while visible made a quick regrow teleport them.
    if (lonely.pose.mode === 'away' && visitor.pose.mode === 'away') {
      next.phase = 'away';
      next.phaseFor = 0;
    }
    return next;
  }

  switch (next.phase) {
    case 'away': {
      if (lonely.pose.visible || visitor.pose.visible) {
        for (const butterfly of [lonely, visitor]) {
          if (!butterfly.pose.visible) continue;
          if (butterfly.pose.mode !== 'exit') beginExit(butterfly, bounds);
          exitStep(butterfly);
          if (isOffscreen(butterfly.pose, bounds)) setMode(butterfly, 'away');
        }
        break;
      }
      if (next.phaseTime >= next.phaseFor) {
        const side = random() < 0.5 ? -1 : 1;
        beginEnter(lonely, bounds, perch, side as -1 | 1);
        next.phase = 'lonely-enter';
        next.phaseTime = 0;
      }
      break;
    }
    case 'lonely-enter': {
      const dist = flyToward(lonely, { x: perch.x, y: perch.y - 26 }, dt, timeSeconds, 132, 46);
      integrate(lonely, dt);
      if (dist < 30 || next.phaseTime > 16) toPerch();
      break;
    }
    case 'lonely-perch': {
      perchStep(lonely, perch, dt, timeSeconds);
      if (next.phaseTime >= next.phaseFor) {
        next.events += 1;
        // First event is a visit so the pair is seen early, then
        // visits keep coming at least every third event, mixed
        // with hops and trips offscreen.
        const roll = random();
        const visitChance = 0.3;
        const visit = (next.events === 1
          || next.events % 3 === 0 || roll < visitChance);
        const leave = !visit && roll > 0.78;
        next.phaseTime = 0;
        if (visit) {
          const side = lonely.pose.x < centre.x ? 1 : -1;
          beginEnter(visitor, bounds, centre, side as -1 | 1);
          setMode(lonely, 'takeoff');
          lonely.vy = -58;
          lonely.vx = (random() - 0.5) * 30;
          next.phase = 'visitor-enter';
        } else if (leave) {
          beginExit(lonely, bounds);
          next.phase = 'lonely-exit';
        } else if (perches.length > 1) {
          lonely.perchIndex = (lonely.perchIndex + 1
            + Math.floor(random() * (perches.length - 1))) % perches.length;
          setMode(lonely, 'takeoff');
          lonely.vy = -58;
          lonely.vx = (random() - 0.5) * 30;
          next.phase = 'lonely-hop';
        } else {
          next.phaseFor = 5 + random() * 4;
        }
      }
      break;
    }
    case 'lonely-hop': {
      if (lonely.pose.mode === 'takeoff') {
        lonely.vy -= 55 * dt;
        lonely.vx += Math.sin(timeSeconds * 3.1 + lonely.wanderSeed) * 38 * dt;
        integrate(lonely, dt);
        if (lonely.modeTime > 0.7) setMode(lonely, 'flight');
      } else {
        const dist = flyToward(lonely, { x: perch.x, y: perch.y - 22 }, dt, timeSeconds, 118, 52);
        integrate(lonely, dt);
        if (dist < 26 || next.phaseTime > 16) toPerch();
      }
      break;
    }
    case 'lonely-exit': {
      exitStep(lonely);
      if (isOffscreen(lonely.pose, bounds)) {
        setMode(lonely, 'away');
        next.phase = 'away';
        next.phaseTime = 0;
        next.phaseFor = 4 + random() * 4;
      }
      break;
    }
    case 'visitor-enter': {
      flyToward(visitor, centre, dt, timeSeconds, 150, 40);
      integrate(visitor, dt);
      if (lonely.pose.mode === 'takeoff') {
        lonely.vy -= 55 * dt;
        integrate(lonely, dt);
        if (lonely.modeTime > 0.65) setMode(lonely, 'play');
      } else {
        flyToward(lonely, centre, dt, timeSeconds, 104, 54);
        integrate(lonely, dt);
      }
      const visitorIn = visitor.pose.x > bounds.minX + 70
        && visitor.pose.x < bounds.maxX - 70;
      if (visitorIn && Math.hypot(visitor.pose.x - centre.x, visitor.pose.y - centre.y) < 330) {
        setMode(lonely, 'play');
        setMode(visitor, 'play');
        next.phase = 'play';
        next.phaseTime = 0;
        next.phaseFor = 9 + random() * 4;
        next.playAngle = Math.atan2(lonely.pose.y - centre.y, lonely.pose.x - centre.x);
      } else if (next.phaseTime > 14) {
        beginExit(visitor, bounds);
        next.phase = 'visitor-exit';
        next.phaseTime = 0;
      }
      break;
    }
    case 'play': {
      // Chasing loops: opposite orbit points around the roses,
      // each pulled a little toward the other, so they weave
      // around each other instead of flying a clean circle.
      next.playAngle += dt * 0.62;
      const radiusX = Math.min(165 + Math.sin(timeSeconds * 0.43) * 42, Math.max(54, (bounds.maxX - bounds.minX) * 0.3));
      const radiusY = Math.min(92 + Math.cos(timeSeconds * 0.57) * 26, Math.max(38, (bounds.maxY - bounds.minY) * 0.26));
      const lonelyTarget: Point = {
        x: centre.x + Math.cos(next.playAngle) * radiusX
          + (visitor.pose.x - centre.x) * 0.16,
        y: centre.y + Math.sin(next.playAngle) * radiusY
          + (visitor.pose.y - centre.y) * 0.16,
      };
      const visitorTarget: Point = {
        x: centre.x + Math.cos(next.playAngle + Math.PI) * radiusX * 0.92
          + (lonely.pose.x - centre.x) * 0.16,
        y: centre.y + Math.sin(next.playAngle + Math.PI) * radiusY
          + (lonely.pose.y - centre.y) * 0.16,
      };
      flyToward(lonely, lonelyTarget, dt, timeSeconds, 142, 30);
      integrate(lonely, dt);
      flyToward(visitor, visitorTarget, dt, timeSeconds, 150, 30);
      integrate(visitor, dt);
      if (next.phaseTime >= next.phaseFor) {
        beginExit(visitor, bounds);
        next.phase = 'visitor-exit';
        next.phaseTime = 0;
      }
      break;
    }
    case 'visitor-exit': {
      exitStep(visitor);
      if (isOffscreen(visitor.pose, bounds)) setMode(visitor, 'away');
      const dist = flyToward(lonely, { x: perch.x, y: perch.y - 22 }, dt, timeSeconds, 112, 48);
      integrate(lonely, dt);
      if ((dist < 28 && visitor.pose.mode === 'away') || next.phaseTime > 16) toPerch();
      else if (dist < 28) {
        // Lonely settles while the visitor is still on its way out.
        perchStep(lonely, perch, dt, timeSeconds);
        setMode(lonely, 'perch');
      }
      break;
    }
    default:
      break;
  }
  return next;
}

/**
 * Call the visitor in now, from a tap, the visitor button or
 * the keyboard. The visitor always enters through an edge and the
 * lonely butterfly rises to play; nobody teleports mid-stage.
 * Calling during a visit simply lets the pair play longer.
 */
export function summonButterflyVisitor(
  duo: ButterflyDuoState,
  perches: Point[],
  bounds: ButterflyBounds,
  random: () => number = Math.random,
): ButterflyDuoState {
  if (perches.length === 0) return duo;
  const next: ButterflyDuoState = {
    ...duo,
    lonely: cloneButterfly(duo.lonely),
    visitor: cloneButterfly(duo.visitor),
  };
  const centre: Point = {
    x: perches.reduce((sum, p) => sum + p.x, 0) / perches.length,
    y: perches.reduce((sum, p) => sum + p.y, 0) / perches.length - 95,
  };
  if (next.phase === 'play') {
    next.phaseFor = Math.max(next.phaseFor, next.phaseTime + 7);
    return next;
  }
  if (next.phase === 'visitor-enter') return next;
  const side = next.lonely.pose.x < centre.x ? 1 : -1;
  // A butterfly already on stage and leaving turns around in
  // place. beginEnter would snap it to the edge, breaking the
  // never-vanishes-mid-stage contract.
  if (next.phase === 'visitor-exit' && next.visitor.pose.mode !== 'away') {
    next.visitor.target = centre;
    setMode(next.visitor, 'enter');
  } else {
    beginEnter(next.visitor, bounds, centre, side as -1 | 1);
  }
  if (next.lonely.pose.mode === 'away' || next.phase === 'away') {
    const perch = perches[next.lonely.perchIndex % perches.length];
    beginEnter(next.lonely, bounds, perch, (side * -1) as -1 | 1);
  } else {
    setMode(next.lonely, 'takeoff');
    next.lonely.vy = -58;
    next.lonely.vx = (random() - 0.5) * 30;
  }
  next.phase = 'visitor-enter';
  next.phaseTime = 0;
  next.phaseFor = 0;
  return next;
}

export function butterflyVisitorActive(duo: ButterflyDuoState | null): boolean {
  return Boolean(duo && (duo.phase === 'visitor-enter' || duo.phase === 'play'));
}

/** Visible poses, lonely first. Away butterflies are offscreen
 * and omitted, which is the only way one leaves the stage. */
export function duoPoses(duo: ButterflyDuoState): ButterflyPose[] {
  return [duo.lonely.pose, duo.visitor.pose].filter((pose) => pose.visible);
}

export type FallingKind = 'ambient' | 'edit';

export interface FallingRose {
  id: number;
  kind: FallingKind;
  flower: FlowerSpec;
  /** Absolute local position at detach. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  spin: number;
  age: number;
  lifeSeconds: number;
  /** Bloom pop energy, 0 gentle to 2 exuberant. */
  popEnergy?: number;
  /** Simulation clock scale from prune or pop motion. */
  motionScale?: number;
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
  popEnergy = 1,
  motionScale = 1,
): FallingRose {
  fallingId += 1;
  const energy = clamp(popEnergy, 0, 2);
  const launch = 0.3 + energy * 0.7;
  return {
    id: fallingId,
    kind,
    flower,
    x,
    y,
    // Pops off the stem: a little jump up and out, then gravity.
    // Bloom pop scales the launch; zero still leaves gently.
    vx: (random() - 0.5) * (kind === 'edit' ? 86 : 46) * launch,
    vy: -(kind === 'edit' ? 58 + random() * 52 : 34 + random() * 30) * launch,
    rotation: flower.rotation,
    spin: (random() - 0.5) * 130 * launch,
    age: 0,
    lifeSeconds: kind === 'edit' ? 0.95 + random() * 0.25 : 1.7 + random() * 0.7,
    popEnergy: energy,
    motionScale: clamp(motionScale, 0.25, 2),
    fit,
  };
}

/** Popped roses jump, tumble and fall under gravity. They never
 * drift and fade in place. */
export function stepFallingRoses(roses: FallingRose[], dtSeconds: number): FallingRose[] {
  const baseDt = clamp(dtSeconds, 0, 0.1);
  return roses
    .map((rose) => {
      const dt = baseDt * (rose.motionScale ?? 1);
      const vy = rose.vy + 390 * dt;
      return {
        ...rose,
        age: rose.age + dt,
        vy,
        vx: rose.vx * (1 - 0.55 * dt),
        x: rose.x + rose.vx * dt,
        y: rose.y + vy * dt,
        rotation: rose.rotation + rose.spin * dt,
      };
    })
    .filter((rose) => rose.age < rose.lifeSeconds);
}

/** Pop scale: overshoot first, then shrink away as it falls.
 * The shrink, not a fade, is what removes the flower. */
export function fallingPopScale(rose: FallingRose): number {
  const t = rose.age;
  const overshoot = 0.26 * clamp(rose.popEnergy ?? 1, 0, 2);
  if (t < 0.11) return 1 + overshoot * (t / 0.11);
  if (t < 0.3) return 1 + overshoot - (0.08 + overshoot) * ((t - 0.11) / 0.19);
  const rest = clamp((t - 0.3) / Math.max(0.1, rose.lifeSeconds - 0.3), 0, 1);
  return Math.max(0.06, 0.92 * (1 - rest) + 0.06 * rest);
}

export function fallingOpacity(rose: FallingRose): number {
  // Full strength through the pop and most of the fall. Only the
  // last sliver, already shrunk small, softens out.
  const fadeStart = rose.lifeSeconds * 0.82;
  if (rose.age < fadeStart) return 1;
  return clamp((rose.lifeSeconds - rose.age) / (rose.lifeSeconds - fadeStart), 0, 1);
}

export interface PopDrop {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  spin: number;
  age: number;
  lifeSeconds: number;
  petal: boolean;
  motionScale?: number;
  fit?: { scale: number; tx: number; ty: number };
}

let dropId = 0;

/** A few drops and petals pop off a flower head, scatter up and
 * out, then fall and shrink away. */
export function makePopDrops(
  x: number,
  y: number,
  count: number,
  random: () => number = Math.random,
  fit?: { scale: number; tx: number; ty: number },
  energy = 1,
  motionScale = 1,
): PopDrop[] {
  return Array.from({ length: count }, (_, i) => {
    dropId += 1;
    const angle = -Math.PI / 2 + (random() - 0.5) * 2.15;
    const speed = (58 + random() * 96) * energy;
    return {
      id: dropId,
      x: x + (random() - 0.5) * 22,
      y: y + (random() - 0.5) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 7.5 + random() * 8.5,
      rotation: random() * 360,
      spin: (random() - 0.5) * 340,
      age: 0,
      lifeSeconds: 0.78 + random() * 0.42,
      petal: i % 2 === 1,
      motionScale: clamp(motionScale, 0.25, 2),
      fit,
    };
  });
}

export function stepPopDrops(drops: PopDrop[], dtSeconds: number): PopDrop[] {
  const baseDt = clamp(dtSeconds, 0, 0.1);
  return drops
    .map((drop) => {
      const dt = baseDt * (drop.motionScale ?? 1);
      const vy = drop.vy + 430 * dt;
      return {
        ...drop,
        age: drop.age + dt,
        vy,
        vx: drop.vx * (1 - 0.8 * dt),
        x: drop.x + drop.vx * dt,
        y: drop.y + vy * dt,
        rotation: drop.rotation + drop.spin * dt,
      };
    })
    .filter((drop) => drop.age < drop.lifeSeconds);
}

export function popDropOpacity(drop: PopDrop): number {
  const fadeStart = drop.lifeSeconds * 0.68;
  if (drop.age < fadeStart) return 1;
  return clamp((drop.lifeSeconds - drop.age) / (drop.lifeSeconds - fadeStart), 0, 1);
}

export function popDropScale(drop: PopDrop): number {
  const t = clamp(drop.age / drop.lifeSeconds, 0, 1);
  return t < 0.16 ? 0.55 + 0.65 * (t / 0.16) : Math.max(0.25, 1.2 - 0.95 * ((t - 0.16) / 0.84));
}
