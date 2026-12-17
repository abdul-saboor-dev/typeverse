/**
 * Per-element Poster motion. Every preset moves the growth
 * itself (plants, systems, wisps, ribbons, links) with its own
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

  if (preset === 'breathe') {
    if (world === 'cosmic') {
      // Orbit drift: each system travels a small ellipse,
      // moons and rings ride with it, sparkle by scale.
      m.translateX = 9 * Math.cos(t * TAU + phase);
      m.translateY = 5.5 * Math.sin(t * TAU + phase);
      m.scale = 1 + 0.035 * wave2;
    } else if (world === 'ember') {
      // Ember sway: flames lean and stretch on a fast flicker
      // over a slow smoke sway.
      m.rotateDeg = 3.2 * wave + 1.1 * wave2;
      m.scaleY = 1 + 0.07 * wave2;
      m.translateY = -3 * Math.max(0, wave);
      m.opacity = 0.92 + 0.08 * wave2;
    } else {
      // Bloom breathe: plants sway from their roots and roses
      // swell in turn along the word.
      m.rotateDeg = 2.6 * wave;
      m.scale = 1 + 0.045 * Math.sin(t * TAU + phase + 0.9);
      m.translateY = -2.5 * Math.max(0, wave);
    }
    return m;
  }

  if (preset === 'grow-wither') {
    const open = stagger(t, ordinal, total);
    if (world === 'cosmic') {
      m.scale = 0.55 + 0.5 * open;
      m.rotateDeg = -7 * (1 - open);
      m.opacity = 0.15 + 0.85 * open;
      m.translateY = 10 * (1 - open);
    } else if (world === 'ember') {
      // Kindle: each wisp catches in turn, stretching tall as
      // it lights, then settles to a steady burn.
      m.scale = 0.5 + 0.55 * open;
      m.scaleY = 0.45 + 0.75 * open;
      m.opacity = 0.1 + 0.9 * open;
      m.translateY = 12 * (1 - open);
    } else {
      // Open and settle: roses unfold element by element.
      m.scale = 0.45 + 0.6 * open;
      m.rotateDeg = -9 * (1 - open);
      m.opacity = 0.12 + 0.88 * open;
    }
    return m;
  }

  if (preset === 'typed') {
    const share = total > 1 ? ordinal / total : 0;
    const shown = ease((t - share * 0.62) / 0.16);
    const hold = t > 0.92 ? 1 - ease((t - 0.92) / 0.08) : 1;
    const amount = shown * hold;
    m.scale = 0.5 + 0.5 * amount;
    m.opacity = amount;
    m.translateY = world === 'ember' ? 14 * (1 - amount) : 8 * (1 - amount);
    m.rotateDeg = world === 'bloom' ? -6 * (1 - amount) : 0;
    return m;
  }

  if (preset === 'gust') {
    // A travelling gust: the lean peaks as it passes each
    // element, left to right, then the garden springs back.
    const share = total > 1 ? ordinal / (total - 1) : 0;
    const gust = Math.max(0, Math.sin((t - share * 0.35) * TAU)) ** 2;
    if (world === 'cosmic') {
      m.translateX = 20 * gust;
      m.translateY = -6 * gust;
      m.rotateDeg = 2.4 * gust;
      m.scale = 1 + 0.03 * gust;
    } else if (world === 'ember') {
      m.rotateDeg = 13 * gust;
      m.scaleY = 1 - 0.16 * gust;
      m.translateX = 12 * gust;
      m.opacity = 1 - 0.18 * gust;
    } else {
      m.rotateDeg = 8.5 * gust;
      m.translateX = 10 * gust;
      m.translateY = -4 * gust;
      m.scale = 1 - 0.04 * gust;
    }
    return m;
  }

  if (preset === 'reach') {
    const reach = stagger(t, ordinal, total);
    if (world === 'cosmic') {
      m.translateX = 13 * reach * Math.cos(phase);
      m.translateY = -13 * reach;
      m.scale = 1 + 0.09 * reach;
    } else if (world === 'ember') {
      m.scaleY = 1 + 0.34 * reach;
      m.translateY = -9 * reach;
      m.rotateDeg = 2.5 * reach * Math.sin(phase);
    } else {
      m.scaleY = 1 + 0.2 * reach;
      m.translateY = -13 * reach;
      m.rotateDeg = 3 * reach * Math.sin(phase);
    }
    return m;
  }

  if (preset === 'scatter') {
    const drift = stagger(t, ordinal, total);
    if (world === 'cosmic') {
      m.translateX = 26 * drift * Math.cos(phase * 1.3);
      m.translateY = 16 * drift * Math.sin(phase * 1.3) - 8 * drift;
      m.rotateDeg = 10 * drift * Math.sin(phase);
      m.opacity = 1 - 0.55 * drift;
      m.scale = 1 - 0.12 * drift;
    } else if (world === 'ember') {
      // Ash drift: wisps lift, thin and fade like ash on air.
      m.translateX = 18 * drift * Math.sin(phase);
      m.translateY = -30 * drift;
      m.scale = 1 - 0.35 * drift;
      m.opacity = 1 - 0.7 * drift;
    } else {
      // Petal scatter: plants lift and turn as petals would.
      m.translateX = 20 * drift * Math.sin(phase * 1.2);
      m.translateY = 22 * drift;
      m.rotateDeg = 14 * drift * Math.sin(phase);
      m.opacity = 1 - 0.6 * drift;
      m.scale = 1 - 0.15 * drift;
    }
    return m;
  }

  // Visitor: the growth makes room, swaying gently while the
  // visitor crosses; elements near the visitor path lift most.
  if (world === 'cosmic') {
    m.translateX = 7 * Math.cos(t * TAU + phase);
    m.translateY = 4 * Math.sin(t * TAU + phase);
    m.scale = 1 + 0.03 * wave2;
  } else if (world === 'ember') {
    m.rotateDeg = 2.6 * wave + 0.9 * wave2;
    m.scaleY = 1 + 0.06 * wave2;
    m.opacity = 0.94 + 0.06 * wave2;
  } else {
    m.rotateDeg = 2.2 * wave;
    m.scale = 1 + 0.04 * Math.sin(t * TAU + phase + 0.9);
  }
  return m;
}

export interface VisitorPose {
  /** Fractions of the square frame, 0..1. */
  x: number;
  y: number;
  /** Heading in degrees, for comet and butterfly body. */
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
    const x = -0.12 + 1.24 * t;
    const y = 0.3 + 0.16 * Math.sin(t * Math.PI * 1.6);
    return {
      x, y,
      angleDeg: 14 * Math.cos(t * Math.PI * 1.6),
      flap: Math.sin(t * TAU * 3),
      presence,
    };
  }
  if (world === 'ember') {
    const x = 0.08 + 0.84 * t;
    const y = 0.52 + 0.2 * Math.sin(t * TAU * 1.5 + 0.6);
    return {
      x, y,
      angleDeg: 20 * Math.cos(t * TAU * 1.5 + 0.6),
      flap: Math.sin(t * TAU * 6),
      presence,
    };
  }
  const x = 0.06 + 0.88 * t;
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
    visitor: { label: 'Comet visit', description: 'Comet crosses the saved loop', glyph: '☄' },
  },
  ember: {
    breathe: { label: 'Ember sway', description: 'Flames lean and flicker over the smoke', glyph: '♨' },
    'grow-wither': { label: 'Kindle', description: 'Wisps catch light one by one', glyph: '✺' },
    typed: { label: 'Reveal', description: 'Fire appears along the word', glyph: '▸' },
    gust: { label: 'Wind gust', description: 'Wind bends each flame as it passes', glyph: '≋' },
    reach: { label: 'Flame stretch', description: 'Flames stretch tall in turn', glyph: '↑' },
    scatter: { label: 'Ash drift', description: 'Wisps lift and fade like ash', glyph: '✦' },
    visitor: { label: 'Firefly visit', description: 'Fireflies cross the saved loop', glyph: '✧' },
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
  const match = /^(?:plant|runner|tail|cosmic|constellation|comet-tail|ember|ember-wisp|ember-ribbon)-\d+-(\d+)/.exec(id);
  return match ? Number(match[1]) : fallback;
}
