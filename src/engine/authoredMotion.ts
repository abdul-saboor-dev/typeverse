/**
 * Authored motion pace for every world.
 *
 * Animation timing is part of each world's design, not a user
 * setting. Bloom, Cosmic and Neon Rain keep their signature movement at
 * these fixed values on stage, in Poster and in exports, so a
 * saved file always carries the timing its label promises.
 * Values are percentages of the authored base durations in the
 * renderers; shed and ambient sit at 50 because their base
 * cycles were authored around that pace.
 */
export interface BloomMotion {
  growthSpeed: number;
  bloomPop: number;
  sway: number;
  butterflyFlight: number;
  shed: number;
  pruneMotion: number;
  ambient: number;
  tapBloom: number;
  visitorCall: number;
}

export interface CosmicMotion {
  orbitSpeed: number;
  drift: number;
  twinkle: number;
  cometSpeed: number;
  gravitySpring: number;
  birthSpeed: number;
  collapseSpeed: number;
  nebulaDrift: number;
  tapPulse: number;
  visitorCall: number;
}

export const BLOOM_MOTION: BloomMotion = {
  growthSpeed: 100,
  bloomPop: 100,
  sway: 100,
  butterflyFlight: 100,
  shed: 50,
  pruneMotion: 100,
  ambient: 50,
  tapBloom: 100,
  visitorCall: 100,
};

export interface NeonMotion {
  rainSpeed: number;
  flicker: number;
  glitch: number;
  birthSpeed: number;
  shortSpeed: number;
  slashSpring: number;
  visitorSpeed: number;
  tapSpark: number;
  visitorCall: number;
}

export const NEON_MOTION: NeonMotion = {
  rainSpeed: 100,
  flicker: 100,
  glitch: 100,
  birthSpeed: 100,
  shortSpeed: 100,
  slashSpring: 100,
  visitorSpeed: 100,
  tapSpark: 100,
  visitorCall: 100,
};

export const COSMIC_MOTION: CosmicMotion = {
  orbitSpeed: 100,
  drift: 100,
  twinkle: 100,
  cometSpeed: 100,
  gravitySpring: 100,
  birthSpeed: 100,
  collapseSpeed: 100,
  nebulaDrift: 100,
  tapPulse: 100,
  visitorCall: 100,
};

/** Duration for an authored speed percentage. */
export function motionDuration(baseMs: number, speedPercent: number): number {
  return Math.round(baseMs * 100 / Math.max(1, speedPercent));
}

export function motionDelay(baseMs: number, speedPercent: number): number {
  return Math.round(baseMs * 100 / Math.max(1, speedPercent));
}

/** Legacy Tune parameters from older share links. They are
 * stripped on rewrite and never change authored timing. */
export const LEGACY_MOTION_PARAMS = ['bmo', 'cmo', 'bc', 'cc'] as const;

export function stripLegacyMotionParams(url: string): string {
  const next = new URL(url);
  for (const param of LEGACY_MOTION_PARAMS) next.searchParams.delete(param);
  return next.toString();
}
