import type { CosmicScene } from './cosmic';
import type { BloomScene, Point } from './scene';
import type { WorldId } from './world';

/**
 * Click and tap life. A tap never edits the words: Bloom finds
 * the nearest rose and pops drops from it, Cosmic finds the
 * nearest body and pulses its orbit. Bursts are transient stage
 * feedback, rendered with data-export-ignore and capped by the
 * adaptive quality tier, so exports and low-end phones stay clean.
 */
export interface ClickBurst {
  id: number;
  world: WorldId;
  x: number;
  y: number;
  radius: number;
  /** 0 quiet to 2 exuberant, from the Tune tap control. */
  energy: number;
  /** Fit at tap time, so recentring never drags the burst. */
  fit: { scale: number; tx: number; ty: number };
}

export interface BloomTapTarget {
  plantId: string;
  x: number;
  y: number;
  radius: number;
  distance: number;
}

export interface CosmicTapTarget {
  systemId: string;
  x: number;
  y: number;
  radius: number;
  orbitRx: number;
  orbitRy: number;
  orbitTilt: number;
  distance: number;
}

/** Nearest live rose head, companion heads included. The reach
 * is generous because a phone tap is a fingertip, not a cursor,
 * but a tap far from every rose still ripples where it landed. */
export function nearestBloomTap(
  scene: BloomScene,
  prunedIds: ReadonlySet<string>,
  point: Point,
  maxDistance = 230,
): BloomTapTarget | null {
  let best: BloomTapTarget | null = null;
  for (const plant of scene.plants) {
    if (prunedIds.has(plant.id)) continue;
    const heads = [
      ...(plant.flower ? [plant.flower] : []),
      ...plant.extraHeads,
    ];
    for (const head of heads) {
      const x = plant.base.x + head.x;
      const y = plant.base.y + head.y;
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance <= maxDistance && (!best || distance < best.distance)) {
        best = {
          plantId: plant.id,
          x,
          y,
          radius: Math.max(34, head.diameter * 0.58),
          distance,
        };
      }
    }
    if (plant.bud) {
      const x = plant.base.x + plant.bud.x;
      const y = plant.base.y + plant.bud.y;
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance <= maxDistance && (!best || distance < best.distance)) {
        best = {
          plantId: plant.id,
          x,
          y,
          radius: Math.max(30, plant.bud.length * 0.62),
          distance,
        };
      }
    }
  }
  return best;
}

/** Nearest planet, moon or star body. Orbit geometry rides
 * along so the tap ripple can echo the system's own ellipse. */
export function nearestCosmicTap(
  scene: CosmicScene,
  point: Point,
  maxDistance = 260,
): CosmicTapTarget | null {
  let best: CosmicTapTarget | null = null;
  for (const system of scene.systems) {
    const distance = Math.hypot(point.x - system.body.x, point.y - system.body.y);
    if (distance <= maxDistance && (!best || distance < best.distance)) {
      best = {
        systemId: system.id,
        x: system.body.x,
        y: system.body.y,
        radius: Math.max(36, system.radius * 1.18),
        orbitRx: system.orbitRx,
        orbitRy: system.orbitRy,
        orbitTilt: system.orbitTilt,
        distance,
      };
    }
  }
  return best;
}

/** Visitor calls are delightful once, spammy every tap. The
 * Tune visitor-call pace shortens or stretches the quiet gap
 * between tap-summoned visits; zero disables summoning. */
export function visitorSummonReady(
  lastSummonAt: number,
  now: number,
  visitorCall: number,
  visitorActive: boolean,
): boolean {
  if (visitorCall <= 0 || visitorActive) return false;
  const quietMs = 9000 * 100 / Math.max(10, visitorCall);
  return now - lastSummonAt >= quietMs;
}

/** Burst budget by quality tier name, kept tiny on low-end. */
export function clickBurstLimit(tier: 'high' | 'balanced' | 'low'): number {
  return tier === 'low' ? 2 : tier === 'balanced' ? 3 : 4;
}

export function clickDropCount(tier: 'high' | 'balanced' | 'low'): number {
  return tier === 'low' ? 3 : tier === 'balanced' ? 5 : 7;
}
