import { range, rngFor } from './rng';
import type { QualityTier } from './quality';

/** Cosmic shooting stars: small, fast, irregular sky events.
 *
 * They are deliberately distinct from the spaceship visitor,
 * a large summoned guest that crosses high over the words.
 * A shooting star is a bright head with a short
 * straight tapering trail, gone in about a second, arriving at
 * irregular intervals with quiet stretches and the occasional
 * overlapping pair. Stage ambience only: Poster and Export
 * never render them, so saved loop seams stay seamless.
 *
 * The schedule is a pure seeded sequence, so timing bounds are
 * testable and a session never turns into metronomic rain. */

export interface ShootingStarEvent {
  /** Seconds from the start of the schedule cycle. */
  start: number;
  /** Flight time. Fast: roughly a second, never a slow drift. */
  duration: number;
  /** Travel direction: 1 enters from the left, -1 from the right. */
  direction: 1 | -1;
  /** Descent angle below horizontal, degrees. */
  angleDeg: number;
  /** Entry height as a fraction of stage height. */
  startY: number;
  /** Horizontal travel as a fraction of stage width. Below 1
   * fades out mid-sky, above 1 leaves through the far edge. */
  travel: number;
  /** Peak opacity before quality dimming. */
  brightness: number;
  /** Trail length in stage pixels at a 1200px-wide stage. */
  trail: number;
  /** Head radius in stage pixels at a 1200px-wide stage. */
  head: number;
}

export interface ShootingStarPose {
  x: number;
  y: number;
  /** Direction of travel, degrees, for rotating the trail. */
  angleDeg: number;
  opacity: number;
  trail: number;
  head: number;
}

export const SHOOTING_STAR_LIMITS = {
  durationMin: 0.72,
  durationMax: 1.45,
  angleMin: 17,
  angleMax: 38,
  brightnessMin: 0.62,
  brightnessMax: 1,
  trailMin: 88,
  trailMax: 214,
  headMin: 2.1,
  headMax: 4.1,
  /** Ordinary quiet gap between one star ending and the next. */
  gapMin: 2.6,
  gapMax: 8.6,
  /** Long quiet stretch: sometimes there is simply nothing. */
  quietMin: 9,
  quietMax: 16,
  quietChance: 0.18,
  /** Occasional overlapping pair, never a shower. */
  pairChance: 0.16,
  pairDelayMin: 0.22,
  pairDelayMax: 0.9,
} as const;

/** Quality scaling: low quality gets fewer and dimmer stars,
 * balanced sits between. Reduced motion is handled by the
 * caller never enabling the layer at all. */
export function shootingStarQuality(tier: QualityTier): {
  gapScale: number;
  brightnessScale: number;
  pairChance: number;
  maxConcurrent: number;
} {
  if (tier === 'low') {
    return { gapScale: 1.85, brightnessScale: 0.52, pairChance: 0, maxConcurrent: 1 };
  }
  if (tier === 'balanced') {
    return { gapScale: 1.28, brightnessScale: 0.78, pairChance: 0.08, maxConcurrent: 2 };
  }
  return {
    gapScale: 1,
    brightnessScale: 1,
    pairChance: SHOOTING_STAR_LIMITS.pairChance,
    maxConcurrent: 2,
  };
}

/** One schedule cycle of events. The renderer loops the cycle;
 * at roughly three minutes per cycle the repeat is not a rhythm
 * anyone can feel, and the wrap gap keeps the seam quiet. */
export function shootingStarSchedule(
  seed: number,
  tier: QualityTier,
  cycleSeconds = 180,
): ShootingStarEvent[] {
  const rng = rngFor(['shooting-stars', seed, tier]);
  const quality = shootingStarQuality(tier);
  const limits = SHOOTING_STAR_LIMITS;
  const events: ShootingStarEvent[] = [];
  // First star arrives soon enough to be noticed, never at load.
  let cursor = range(rng, 1.1, 3.8) * quality.gapScale;
  let pairUsed = false;
  while (cursor < cycleSeconds - limits.durationMax) {
    const event: ShootingStarEvent = {
      start: cursor,
      duration: range(rng, limits.durationMin, limits.durationMax),
      direction: rng() < 0.58 ? 1 : -1,
      angleDeg: range(rng, limits.angleMin, limits.angleMax),
      startY: range(rng, 0.05, 0.46),
      travel: range(rng, 0.58, 1.28),
      brightness: range(rng, limits.brightnessMin, limits.brightnessMax),
      trail: range(rng, limits.trailMin, limits.trailMax),
      head: range(rng, limits.headMin, limits.headMax),
    };
    events.push(event);
    const roll = rng();
    if (!pairUsed && roll < quality.pairChance) {
      pairUsed = true;
      // A companion follows inside the first flight, offset so
      // the pair reads as one lucky moment, not a volley.
      cursor += range(rng, limits.pairDelayMin, limits.pairDelayMax);
    } else if (roll < quality.pairChance + limits.quietChance) {
      pairUsed = false;
      cursor += event.duration
        + range(rng, limits.quietMin, limits.quietMax) * quality.gapScale;
    } else {
      pairUsed = false;
      cursor += event.duration
        + range(rng, limits.gapMin, limits.gapMax) * quality.gapScale;
    }
  }
  return events;
}

/** Pose of one event at an elapsed time, or null when the star
 * is not flying. Straight diagonal path, quick fade in, longer
 * fade out so it dissolves rather than switching off. */
export function shootingStarPose(
  event: ShootingStarEvent,
  elapsedSeconds: number,
  width: number,
  height: number,
  tier: QualityTier,
): ShootingStarPose | null {
  const local = elapsedSeconds - event.start;
  if (local < 0 || local > event.duration) return null;
  const progress = local / event.duration;
  // Slight deceleration: meteors burn brightest early.
  const eased = 1 - (1 - progress) ** 1.18;
  const scale = Math.min(1.18, Math.max(0.52, width / 1200));
  const dx = event.direction * event.travel * width;
  const dy = Math.min(Math.tan(event.angleDeg * Math.PI / 180) * Math.abs(dx), 0.78 * height);
  const startX = event.direction === 1 ? -0.07 * width : 1.07 * width;
  // Keep the whole flight inside the sky band above the dock:
  // a steep long flight starts higher instead of diving into
  // the controls.
  const startY = Math.min(event.startY * height, Math.max(0.04 * height, 0.84 * height - dy));
  const fadeIn = Math.min(1, progress / 0.12);
  const fadeOut = Math.min(1, (1 - progress) / 0.38);
  const envelope = Math.min(fadeIn, fadeOut ** 1.35);
  return {
    x: startX + dx * eased,
    y: startY + dy * eased,
    angleDeg: event.direction === 1 ? event.angleDeg : 180 - event.angleDeg,
    opacity: envelope * event.brightness * shootingStarQuality(tier).brightnessScale,
    trail: event.trail * scale,
    head: event.head * Math.max(0.72, scale),
  };
}

/** Active poses at a moment in the looping schedule, capped by
 * quality so a pair can never become a crowd. */
export function shootingStarsAt(
  events: readonly ShootingStarEvent[],
  elapsedSeconds: number,
  width: number,
  height: number,
  tier: QualityTier,
  cycleSeconds = 180,
): ShootingStarPose[] {
  const t = ((elapsedSeconds % cycleSeconds) + cycleSeconds) % cycleSeconds;
  const poses: ShootingStarPose[] = [];
  for (const event of events) {
    const pose = shootingStarPose(event, t, width, height, tier);
    if (pose && pose.opacity > 0.004) poses.push(pose);
    if (poses.length >= shootingStarQuality(tier).maxConcurrent) break;
  }
  return poses;
}
