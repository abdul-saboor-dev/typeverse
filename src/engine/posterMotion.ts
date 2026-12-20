/**
 * Per-element Poster motion. Every preset moves the growth
 * itself (plants, systems, links) with its own
 * world character, in preview and in the saved loop and frame
 * zip alike. The whole-frame transform in poster.ts is only a
 * gentle carrier now; the elements do the work. Pure maths so
 * preview, video keyframes and zip frames agree at any time.
 */
import type { PosterPresetId } from './poster';
import type { WorldId } from './world';

export interface ElementMotion {
  /** Local scene units. */
  translateX: number;
  translateY: number;
  rotateDeg: number;
  scale: number;
  scaleY: number;
  opacity: number;
}

export const STILL_ELEMENT_MOTION: ElementMotion = {
  translateX: 0, translateY: 0, rotateDeg: 0, scale: 1, scaleY: 1, opacity: 1,
};

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

/** Staggered open amount: element i of total opens in turn
 * over the first half, holds, then settles back. */
function stagger(t: number, ordinal: number, total: number): number {
  const share = total > 1 ? ordinal / (total - 1) : 0;
  const open = ease((t - share * 0.32) / 0.3);
  const close = ease((t - 0.68 - share * 0.12) / 0.2);
  return open * (1 - close);
}

/**
 * Motion for one growth element at loop progress 0..1.
 * Ordinal phases travel along the word so neighbouring
 * elements never move as one stamp.
 */
export function posterElementMotion(
  world: WorldId,
  preset: PosterPresetId,
  progress: number,
  ordinal: number,
  total: number,
): ElementMotion {
  const t = ((progress % 1) + 1) % 1;
  const phase = ordinal * 0.83;
  const wave = Math.sin(t * TAU + phase);
  const wave2 = Math.sin(t * TAU * 2 + phase * 1.7);
  const m: ElementMotion = { ...STILL_ELEMENT_MOTION };
  // Cosmic planets revolve constantly in every preset, in
  // preview and in the saved loop alike: a base elliptical
  // travel under the preset motion, inner ordinals faster,
  // one full circuit per loop so the seam stays seamless.
  // Asymmetrical like the stage orbits: axis radii, wobble
  // and direction vary by ordinal (Venus and Uranus slots
  // retrograde), so no two neighbours trace the same loop
  // and no loop is a symmetrical ellipse. Still periodic,
  // so the saved loop seam stays seamless.
  const orbitRx = 10 + ((ordinal * 7) % 8);
  const orbitRy = 6 + ((ordinal * 5) % 7);
  const orbitDir = ordinal % 9 === 1 || ordinal % 9 === 6 ? -1 : 1;
  const orbitAngle = phase + orbitDir * (t * TAU
    + 0.22 * (Math.sin(t * TAU + phase * 1.3) - Math.sin(phase * 1.3)));
  const orbitSwell = 1 + 0.24 * Math.cos(orbitAngle - phase)
    + 0.07 * Math.sin(2 * orbitAngle + phase);
  const cosmicOrbit = world === 'cosmic'
    ? {
      x: orbitRx * orbitSwell * Math.cos(orbitAngle),
      y: orbitRy * orbitSwell * Math.sin(orbitAngle),
    }
    : { x: 0, y: 0 };
  // Autumn leaves fall in every preset: a periodic sway and
  // drop that returns home at the seam, varied per element,
  // so saved loops show falling leaves without a cut.
  const fallPhase = phase * 1.31;
  const autumnFall = world === 'autumn'
    ? {
      x: 16 * Math.sin(t * TAU + fallPhase) + 7 * Math.sin(t * TAU * 2 + fallPhase * 1.7),
      y: 20 * (0.5 - 0.5 * Math.cos(t * TAU + fallPhase * 0.6)),
      rotate: 13 * Math.sin(t * TAU + fallPhase + 0.8),
    }
    : { x: 0, y: 0, rotate: 0 };
  const finish = (): ElementMotion => {
    m.translateX += cosmicOrbit.x + autumnFall.x;
    m.translateY += cosmicOrbit.y + autumnFall.y;
    m.rotateDeg += autumnFall.rotate;
    return m;
  };

  if (preset === 'breathe') {
    if (world === 'cosmic') {
      // Orbit drift: each system travels a small ellipse,
      // moons and rings ride with it, sparkle by scale.
      m.translateX = (orbitRx + 3) * orbitSwell * Math.cos(orbitAngle);
      m.translateY = (orbitRy + 2) * orbitSwell * Math.sin(orbitAngle);
      m.scale = 1 + 0.09 * wave2;
    } else if (world === 'autumn') {
      // Leaf fall: clusters sway and shed, leaves drift down.
      m.rotateDeg = 6.5 * wave;
      m.scale = 1 + 0.05 * Math.sin(t * TAU + phase + 0.9);
      m.translateX = 9 * Math.sin(t * TAU + phase + 0.5);
    } else {
      // Bloom breathe: plants sway from their roots and roses
      // swell in turn along the word.
      m.rotateDeg = 5.4 * wave;
      m.scale = 1 + 0.075 * Math.sin(t * TAU + phase + 0.9);
      m.translateX = 7 * Math.sin(t * TAU + phase + 0.5);
      m.translateY = -5 * Math.max(0, wave);
    }
    return finish();
  }

  if (preset === 'grow-wither') {
    const open = stagger(t, ordinal, total);
    if (world === 'cosmic') {
      m.scale = 0.55 + 0.5 * open;
      m.rotateDeg = -7 * (1 - open);
      m.opacity = 0.15 + 0.85 * open;
      m.translateY = 10 * (1 - open);
    } else {
      // Open and settle: roses unfold element by element.
      m.scale = 0.45 + 0.6 * open;
      m.rotateDeg = -9 * (1 - open);
      m.opacity = 0.12 + 0.88 * open;
    }
    return finish();
  }

  if (preset === 'typed') {
    const share = total > 1 ? ordinal / total : 0;
    const shown = ease((t - share * 0.5) / 0.16);
    // Wither back in reverse order over the last fifth, in
    // step with the reveal clip, so the loop seam is blank
    // meeting blank instead of full artwork cutting to blank.
    const hold = 1 - ease((t - 0.8 - (1 - share) * 0.08) / 0.12);
    const amount = shown * hold;
    m.scale = 0.5 + 0.5 * amount;
    m.opacity = amount;
    m.translateY = 8 * (1 - amount);
    m.rotateDeg = world === 'cosmic' ? 0 : -6 * (1 - amount);
    return finish();
  }

  if (preset === 'gust') {
    // A travelling gust: the lean peaks as it passes each
    // element, left to right, then the garden springs back.
    const share = total > 1 ? ordinal / (total - 1) : 0;
    const gust = Math.max(0, Math.sin((t - share * 0.35) * TAU)) ** 2;
    if (world === 'cosmic') {
      m.translateX = 30 * gust;
      m.translateY = -9 * gust;
      m.rotateDeg = 3.6 * gust;
      m.scale = 1 + 0.03 * gust;
    } else if (world === 'autumn') {
      // Leaf-blower gust: leaves lift, spin and scatter right.
      m.rotateDeg = 17 * gust;
      m.translateX = 34 * gust;
      m.translateY = -14 * gust;
      m.scale = 1 - 0.05 * gust;
    } else {
      m.rotateDeg = 11 * gust;
      m.translateX = 15 * gust;
      m.translateY = -6 * gust;
      m.scale = 1 - 0.04 * gust;
    }
    return finish();
  }

  if (preset === 'reach') {
    const reach = stagger(t, ordinal, total);
    if (world === 'cosmic') {
      m.translateX = 13 * reach * Math.cos(phase);
      m.translateY = -13 * reach;
      m.scale = 1 + 0.09 * reach;
    } else {
      m.scaleY = 1 + 0.2 * reach;
      m.translateY = -13 * reach;
      m.rotateDeg = 3 * reach * Math.sin(phase);
    }
    return finish();
  }

  if (preset === 'scatter') {
    const drift = stagger(t, ordinal, total);
    if (world === 'cosmic') {
      m.translateX = 26 * drift * Math.cos(phase * 1.3);
      m.translateY = 16 * drift * Math.sin(phase * 1.3) - 8 * drift;
      m.rotateDeg = 10 * drift * Math.sin(phase);
      m.opacity = 1 - 0.55 * drift;
      m.scale = 1 - 0.12 * drift;
    } else {
      // Petal or leaf scatter: lift, turn and fall away.
      m.translateX = 20 * drift * Math.sin(phase * 1.2);
      m.translateY = (world === 'autumn' ? 34 : 22) * drift;
      m.rotateDeg = (world === 'autumn' ? 26 : 14) * drift * Math.sin(phase);
      m.opacity = 1 - 0.6 * drift;
      m.scale = 1 - 0.15 * drift;
    }
    return finish();
  }

  // Visitor: the growth makes room, swaying gently while the
  // visitor crosses; elements near the visitor path lift most.
  if (world === 'cosmic') {
    m.translateX = 13 * Math.cos(t * TAU + phase);
    m.translateY = 8 * Math.sin(t * TAU + phase);
    m.scale = 1 + 0.05 * wave2;
  } else {
    m.rotateDeg = 4 * wave;
    m.scale = 1 + 0.065 * Math.sin(t * TAU + phase + 0.9);
    m.translateX = 5 * Math.sin(t * TAU + phase + 0.5);
  }
  return finish();
}

export interface VisitorPose {
  /** Fractions of the square frame, 0..1. */
  x: number;
  y: number;
  /** Heading in degrees, for spaceship and butterfly body. */
  angleDeg: number;
  /** Wing or glow pulse, -1..1. */
  flap: number;
  /** 0 at the edges, 1 mid-crossing. */
  presence: number;
}

/** Deterministic visitor crossing for the saved loop: enters
 * from one edge, weaves over the word, leaves the other edge.
 * The same path drives the canvas visitor in video and zip. */
export function posterVisitorPose(world: WorldId, progress: number): VisitorPose {
  const t = ((progress % 1) + 1) % 1;
  const presence = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
  if (world === 'cosmic') {
    // Fully out at both ends (ship half width is 0.15 of the
    // frame) and opaque the whole crossing: it exits the
    // frame edge, never fades mid frame. The y wander is the
    // gravity bob: pulled toward the word, then drifting away.
    const x = -0.2 + 1.4 * t;
    const y = 0.4 + 0.13 * Math.sin(t * TAU) + 0.04 * Math.sin(t * TAU * 2.7);
    return {
      x, y,
      angleDeg: 20 * Math.sin(t * TAU * 0.9),
      flap: Math.sin(t * TAU * 3),
      presence: 1,
    };
  }
  if (world === 'autumn') {
    // Squirrel scamper: fully out at both ends, bobbing along
    // the branch line with a seated pause mid-crossing.
    const pause = Math.exp(-((t - 0.5) ** 2) / 0.004);
    const travel = t - 0.08 * Math.sin(t * Math.PI) * pause;
    return {
      x: -0.14 + 1.28 * travel,
      y: 0.36 + 0.04 * Math.sin(travel * TAU * 2.2)
        - 0.016 * Math.abs(Math.sin(t * TAU * 8)) * (1 - pause),
      angleDeg: -14 * pause + 5 * Math.sin(travel * TAU * 2),
      flap: pause,
      presence: 1,
    };
  }
  const x = -0.08 + 1.16 * t;
  const y = 0.42 + 0.18 * Math.sin(t * TAU * 2);
  return {
    x, y,
    angleDeg: 24 * Math.cos(t * TAU * 2),
    flap: Math.sin(t * TAU * 9),
    presence,
  };
}

/** World-specific card copy. Every description names motion
 * the saved loop and frames actually perform. */
export const POSTER_MOTION_COPY: Record<WorldId, Record<PosterPresetId, {
  label: string; description: string; glyph: string;
}>> = {
  bloom: {
    breathe: { label: 'Breathe', description: 'Roses sway and swell in turn', glyph: '✿' },
    'grow-wither': { label: 'Open and settle', description: 'Roses unfold one by one, then settle', glyph: '❀' },
    typed: { label: 'Reveal', description: 'Growth appears along the word', glyph: '▸' },
    gust: { label: 'Gust', description: 'A gust leans each plant as it passes', glyph: '≋' },
    reach: { label: 'Reach', description: 'Plants stretch up toward the light', glyph: '↑' },
    scatter: { label: 'Petal scatter', description: 'Plants lift, turn and fade like petals', glyph: '✦' },
    visitor: { label: 'Butterfly visit', description: 'Butterfly crosses the saved loop', glyph: '❦' },
  },
  cosmic: {
    breathe: { label: 'Orbit drift', description: 'Systems drift on small orbits', glyph: '◎' },
    'grow-wither': { label: 'Open and settle', description: 'Planets pop in one by one, then settle', glyph: '◐' },
    typed: { label: 'Reveal', description: 'Systems appear along the word', glyph: '▸' },
    gust: { label: 'Solar wind', description: 'Solar wind pushes each system as it passes', glyph: '≋' },
    reach: { label: 'Orbit reach', description: 'Systems swing out on wider orbits', glyph: '↗' },
    scatter: { label: 'Drift and fade', description: 'Systems drift apart and fade', glyph: '✦' },
    visitor: { label: 'Spaceship visit', description: 'Spaceship crosses the saved loop', glyph: '✦' },
  },
  autumn: {
    breathe: { label: 'Leaf fall', description: 'Leaves sway, spin and drift down', glyph: '❧' },
    'grow-wither': { label: 'Open and settle', description: 'Leaf clusters open one by one, then settle', glyph: '❀' },
    typed: { label: 'Reveal', description: 'Branches appear along the word', glyph: '▸' },
    gust: { label: 'Leaf gust', description: 'A gust lifts and scatters each cluster', glyph: '≋' },
    reach: { label: 'Reach', description: 'Branches stretch toward the light', glyph: '↑' },
    scatter: { label: 'Leaf scatter', description: 'Leaves turn, fall and fade to the litter', glyph: '✦' },
    visitor: { label: 'Squirrel visit', description: 'Squirrel scampers across the saved loop', glyph: '❦' },
  },
};

/** SVG transform for one element, around its own centre, in
 * parent scene coordinates, preserving any base transform. */
export function elementMotionTransform(
  motion: ElementMotion,
  centre: { x: number; y: number },
  baseTransform: string | null,
): string {
  const f = (n: number) => Math.round(n * 100) / 100;
  const parts = [
    `translate(${f(centre.x + motion.translateX)} ${f(centre.y + motion.translateY)})`,
    `rotate(${f(motion.rotateDeg)})`,
    `scale(${f(motion.scale)} ${f(motion.scale * motion.scaleY)})`,
    `translate(${f(-centre.x)} ${f(-centre.y)})`,
  ];
  if (baseTransform) parts.push(baseTransform);
  return parts.join(' ');
}

/** Character ordinal encoded in a growth id, so stagger and
 * gust travel along the word even though back/front layers
 * interleave in the DOM. Falls back to document order. */
export function growthOrdinal(id: string, fallback: number): number {
  const match = /^(?:plant|runner|tail|cosmic|autumn|constellation|gap-tail)-\d+-(\d+)/.exec(id);
  return match ? Number(match[1]) : fallback;
}
