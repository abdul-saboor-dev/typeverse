import { forwardRef, memo, useId, useMemo, useRef } from 'react';
import {
  BIRTH_TIMING,
  caretXFor,
  caretYFor,
  glyphRuns,
  type AmbientPhase,
  type BloomScene as Scene,
  type BudSpec,
  type FlowerSpec,
  type LeafSpec,
  type PlantSystem,
  type RunnerNode,
  type RunnerSegment,
} from '../engine/scene';
import { isLightColour, relativeLuminance, themedGarden, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, crayonSaturate, crayonWidth, paintScale, type StyleMode, type StyleParams } from '../engine/styleModes';
import { TYPEFACES, type TypefaceId } from '../engine/typefaces';
import {
  fallingOpacity, fallingPopScale, popDropOpacity, popDropScale,
  type ButterflyPose, type FallingRose, type PopDrop,
} from '../engine/life';
import { X_HEIGHT } from '../engine/scene';
import { QUALITY_PROFILES, thinParticles, type QualityProfile } from '../engine/quality';
import type { TapRipple } from '../engine/clickMotion';
import {
  BLOOM_MOTION, motionDelay, motionDuration, type BloomMotion,
} from '../engine/authoredMotion';

export interface StageViewBox { x: number; y: number; width: number; height: number; }

export interface SceneFit {
  scale: number;
  tx: number;
  ty: number;
  /** Rendered glyph condense and mixed-case cap squash. */
  condense: number;
  capSquash: number;
}

/** Removed growth lingering for the fast un-grow. Rendered at the
 * fit it had when cut, excluded from exports, gone in about 150ms.
 * Each part reverses its own birth: flower to bud, leaves fold,
 * stems retract. */
export interface GhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

/** How a plant's parts move: growing in, still at final size, or
 * un-growing on removal. */
type GrowthMode = 'grow' | 'still' | 'ungrow';

interface Props {
  ghosts: GhostLayer[];
  scene: Scene;
  theme: BackgroundTheme;
  prunedIds: ReadonlySet<string>;
  /** Growth restored by undo: shown at final size instantly, with no
   * replay of the rose pop. */
  stillIds: ReadonlySet<string>;
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  /** Reduced motion: caret stays steady instead of blinking. */
  caretStill: boolean;
  /** Idle bloom cycle phase. Roses scale up, hold, then shrink back. */
  ambientPhase: AmbientPhase;
  /** Increments each ambient cycle so falling drops replay. */
  ambientCycle: number;
  /** Which rose top the butterfly is perched on. */
  perchIndex: number;
  /** Poster artwork carries no caret. */
  hideCaret?: boolean;
  /** Preloader caret rides the typing word. Settled words carry none. */
  showCaret?: boolean;
  styleMode?: StyleMode;
  typeface?: TypefaceId;
  styleParams?: StyleParams;
  butterflyPose?: ButterflyPose | null;
  /** Live duo poses. Undefined keeps the poster perch fallback. */
  butterflyPoses?: ButterflyPose[];
  fallingRoses?: FallingRose[];
  popDrops?: PopDrop[];
  caretDim?: boolean;
  /** Character index where the newest growth starts. Rose delay is
   * measured from here, so one typed letter blooms promptly while
   * a pasted phrase still staggers left to right. */
  birthStartIndex?: number;
  /** Full stage garden, or one band of a stacked export frame. */
  backdrop?: 'full' | 'band' | 'frame' | 'none';
  /** False renders the still backdrop layer alone for Reveal. */
  artwork?: boolean;
  /** Preview lines: the container names the whole artwork once. */
  decorative?: boolean;
  /** Frame geometry when this line carries the one continuous
   * backdrop for a stacked Export or Poster frame. */
  backdropFrame?: { top: number; height: number };
  backdropIndex?: number;
  /** Minimal keeps the flat palette colour. Themed adds the
   * glow, soil horizon and pollen in palette roles. */
  backgroundMode?: BackgroundMode;
  quality?: QualityProfile;
  /** Transient tap ripples. Stage only, never exported. */
  tapRipples?: TapRipple[];
}

/** Resolved rendering for one style mode. Original is flat colour,
 * the other modes re-draw the same garden as stitches or
 * crayon without touching the scene model. */
interface RenderStyle {
  mode: StyleMode;
  params: StyleParams;
  uid: string;
  page: string;
  text: string;
  vine: string;
  leaf: string;
  flower: string;
  flowerDeep: string;
  contour: string;
  vein: string;
  fitScale: number;
  /** Stroke widths in local units. */
  crayonW: number;
  stitchCell: number;
  quality: QualityProfile;
  controls: BloomMotion;
}

function shade(hex: string, factor: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return hex;
  const channel = (shift: number) =>
    Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

function resolveRenderStyle(
  theme: BackgroundTheme,
  mode: StyleMode,
  params: StyleParams,
  uid: string,
  fitScale: number,
  quality: QualityProfile,
  controls: BloomMotion,
): RenderStyle {
  const base: RenderStyle = {
    mode, params, uid,
    page: theme.page, text: theme.text, vine: theme.vine,
    leaf: theme.leaf, flower: theme.flower,
    flowerDeep: theme.flowerDeep, contour: theme.contour,
    vein: shade(theme.leaf, 0.5),
    fitScale,
    crayonW: crayonWidth(params.crw, fitScale),
    // Phone and export fits shrink local units hard, so crosses
    // grow to stay readable X stitches instead of halftone dots.
    // Smooth factor: a step at fitScale 0.6 re-gridded every
    // stitch on one keystroke.
    stitchCell: (X_HEIGHT / params.spx) * 1.9
      * Math.min(1.45, Math.max(1, 0.87 / Math.max(0.2, fitScale))),
    quality,
    controls,
  };
  if (mode === 'crayon') {
    // Solid wax: saturated flower, vine and leaf on every
    // stage; white type on dark stages at full opacity.
    base.flower = crayonSaturate(theme.flower);
    base.flowerDeep = crayonSaturate(theme.flowerDeep, 0.22);
    base.vine = crayonSaturate(theme.vine);
    base.leaf = crayonSaturate(theme.leaf);
    if (relativeLuminance(theme.page) < 0.1) {
      base.text = '#ffffff';
      base.contour = '#fff3e8';
    }
  }
  return base;
}

function stemPaint(rs: RenderStyle, width: number) {
  switch (rs.mode) {
    case 'cross-stitch':
      // Chunky X thread along the whole vine, rescaling with spx.
      return {
        stroke: `url(#${rs.uid}-stitch-vine)`,
        strokeWidth: Math.max(3, rs.stitchCell * 1.15),
        strokeDasharray: undefined,
      };
    case 'crayon':
      return { stroke: rs.vine, strokeWidth: rs.crayonW * 0.62, strokeDasharray: undefined };
    default:
      return { stroke: rs.vine, strokeWidth: width * 0.85, strokeDasharray: undefined };
  }
}

const f = (n: number) => n.toFixed(1);

function stemMotionStyle(rs: RenderStyle, mode: GrowthMode): React.CSSProperties | undefined {
  if (mode === 'grow') {
    return { animationDuration: `${motionDuration(BIRTH_TIMING.stemMs, rs.controls.growthSpeed)}ms` };
  }
  if (mode === 'ungrow') {
    return { animationDuration: `${motionDuration(BIRTH_TIMING.unGrowMs, rs.controls.pruneMotion)}ms` };
  }
  return undefined;
}

function headMotionStyle(
  rs: RenderStyle,
  mode: GrowthMode,
  delayMs: number,
  direction: -1 | 1,
): React.CSSProperties {
  return {
    transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
    animationDelay: mode === 'grow' && delayMs
      ? `${motionDelay(delayMs, rs.controls.growthSpeed)}ms`
      : undefined,
    animationDuration: mode === 'grow'
      ? `${motionDuration(BIRTH_TIMING.roseMs, rs.controls.growthSpeed)}ms`
      : mode === 'ungrow'
        ? `${motionDuration(BIRTH_TIMING.unGrowMs, rs.controls.pruneMotion)}ms`
        : undefined,
  };
}

/** Smooth scalloped rose silhouette: a quadratic spline through the
 * midpoints of uneven lobe and valley points, so every lobe is
 * rounded and no sharp point ever forms. Wider than tall, about
 * 1.2 to 1 once the flower group squashes it. */
function flowerPath(flower: FlowerSpec, compact = false): string {
  const radius = flower.diameter / 2;
  const count = flower.lobes.length;
  const peakAngle = (i: number) =>
    (i / count) * Math.PI * 2 - Math.PI / 2 + flower.lobes[i].jitter;
  const points = flower.lobes.flatMap((lobe, i) => {
    const angle = peakAngle(i);
    const nextAngle = peakAngle((i + 1) % count) + (i === count - 1 ? Math.PI * 2 : 0);
    const valleyAngle = angle + (nextAngle - angle) * 0.52;
    // Compact stage: damp the seeded extremes toward round. At
    // phone scale the full spread flattened into square blobs.
    const peak = compact ? 0.9 + (lobe.radius - 0.95) * 0.42 : lobe.radius;
    const valley = compact
      ? 0.84 + (lobe.radius * lobe.valley - 0.84) * 0.45
      : lobe.radius * lobe.valley;
    const valleyRadius = radius * valley;
    return [
      { x: Math.cos(angle) * radius * peak, y: Math.sin(angle) * radius * peak },
      { x: Math.cos(valleyAngle) * valleyRadius, y: Math.sin(valleyAngle) * valleyRadius },
    ];
  });
  if (compact) {
    // Catmull-Rom through every peak and valley: round scallops,
    // no flat quadratic chords squaring the silhouette.
    let smooth = `M ${f(points[0].x)} ${f(points[0].y)}`;
    for (let i = 0; i < points.length; i += 1) {
      const p0 = points[(i - 1 + points.length) % points.length];
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      const p3 = points[(i + 2) % points.length];
      smooth += ` C ${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)}, ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)}, ${f(p2.x)} ${f(p2.y)}`;
    }
    return `${smooth} Z`;
  }
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const start = mid(points[points.length - 1], points[0]);
  let path = `M ${f(start.x)} ${f(start.y)}`;
  for (let i = 0; i < points.length; i += 1) {
    const control = points[i];
    const end = mid(points[i], points[(i + 1) % points.length]);
    path += ` Q ${f(control.x)} ${f(control.y)} ${f(end.x)} ${f(end.y)}`;
  }
  return `${path} Z`;
}

/** Broken inner contour arc, like a petal folding into the centre.
 * Wavy arcs wobble in radius, reading as a scallop line near the
 * petal edge rather than a drawn circle. */
function innerArc(
  radius: number,
  startDeg: number,
  sweepDeg: number,
  cx = 0,
  cy = 0,
  wavy = false,
): string {
  if (!wavy) {
    // Central spiral: about 1.5 turns winding out from near the
    // centre, sampled so the curve stays smooth.
    const steps = 44;
    let spiral = '';
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const angle = ((startDeg + sweepDeg * t) * Math.PI) / 180;
      const r = radius * (0.22 + 0.78 * t);
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      spiral += `${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)} `;
    }
    return spiral.trim();
  }
  const steps = 26;
  let path = '';
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = ((startDeg + sweepDeg * t) * Math.PI) / 180;
    const r = radius * (1 + 0.05 * Math.sin(angle * 5 + startDeg));
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    path += `${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)} `;
  }
  return path.trim();
}

const Flower = memo(function Flower({ flower, theme, rs, direction, mode, ambientPhase = 'idle', ambientExtra = false, delayOverride, compact = false }: {
  flower: FlowerSpec;
  theme: BackgroundTheme;
  rs: RenderStyle;
  direction: -1 | 1;
  mode: GrowthMode;
  ambientPhase?: AmbientPhase;
  /** Extra ambient rose: grows from nothing, shrinks away in place. */
  ambientExtra?: boolean;
  delayOverride?: number;
  compact?: boolean;
}) {
  const birthDelay = delayOverride ?? flower.delay;
  const ambientOn = ambientPhase === 'bloom' || ambientPhase === 'hold';
  const ambientStrength = rs.controls.ambient / 50;
  const ambientScale = ambientExtra
    ? (ambientOn ? 1 : 0.01)
    : ambientOn ? 1 + 0.05 * ambientStrength : 1;
  const ambientBaseMs = ambientPhase === 'bloom' ? 5500 : ambientPhase === 'wither' ? 6000 : 900;
  const ambientMs = Math.round(ambientBaseMs * 50 / Math.max(10, rs.controls.ambient));
  const radius = flower.diameter / 2;
  // Broken uneven arcs only: a wavy scallop line near the edge and
  // partial spiral arcs winding in. Never complete rings.
  const arcs = rs.quality.tier === 'low' ? flower.contours.slice(0, 2) : flower.contours;
  const headPath = flowerPath(flower, compact);
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)}) scale(${compact ? 0.9 : 1} ${f((compact ? 0.9 : 1) * (compact ? Math.min(0.94, flower.squash + 0.07) : flower.squash))})`}>
      {/* Ambient idle bloom: roses scale up about 1.4x over 5 to 6
          seconds, hold, then shrink back. Stems and leaves stay. */}
      <g
        data-ambient="true"
        style={{
          transform: `scale(${ambientScale})`,
          transformBox: 'fill-box',
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
          transition: `transform ${ambientMs}ms ease-in-out`,
        }}
      >
      {/* The rose is the only slow element: it blooms from a bud dot
          at the stem tip with a spring overshoot, no fade or
          rotation. On removal it shrinks back to that bud. */}
      <g
        className={mode === 'grow' ? 'flower-grow' : mode === 'ungrow' ? 'flower-ungrow' : undefined}
        style={headMotionStyle(rs, mode, birthDelay, direction)}
      >
        {(rs.mode === 'original' || rs.mode === 'crayon') && rs.quality.tier !== 'low' && (
          <path
            d={headPath}
            transform={`translate(${f(radius * 0.05)} ${f(radius * 0.07)}) scale(0.97)`}
            fill={rs.flowerDeep}
            opacity="0.55"
            filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
          />
        )}
        <path
          d={headPath}
          fill={
            rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)`
            : rs.flower
          }
          fillOpacity={1}
          stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)` : rs.mode === 'crayon' ? rs.flower : 'none'}
          strokeWidth={rs.mode === 'cross-stitch' ? rs.stitchCell * 0.72 : rs.crayonW * 0.6}
          filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
        />
        {/* Crayon fills the rose with saturated scribble layers. */}
        {(rs.mode === 'crayon') && [0.8, 0.58, 0.36].map((scale) => (
          <path
            key={scale}
            d={headPath}
            transform={`scale(${scale})`}
            fill="none"
            stroke={rs.flower}
            strokeOpacity={0.5}
            strokeWidth={rs.crayonW * 0.55}
            filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
          />
        ))}
        {rs.mode === 'crayon' && (
          <path d={headPath} fill={`url(#${rs.uid}-crayon-grain)`} />
        )}
        {rs.mode === 'original' && rs.quality.tier !== 'low' && (
          <path
            d={headPath}
            transform={`translate(${f(-radius * 0.1)} ${f(-radius * 0.12)}) scale(0.7)`}
            fill={rs.flowerDeep}
            opacity="0.32"
          />
        )}
        {/* Contours lead the ambient bloom slightly. */}
        <g
          data-ambient="true"
          fill="none"
          stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-contour)`
            : rs.contour}
          strokeLinecap="round"
          style={{
            transform: `scale(${ambientOn && !ambientExtra ? 1.02 : 1})`,
            transformBox: 'fill-box',
            transformOrigin: '50% 50%',
            transition: `transform ${Math.round(ambientMs * 0.78)}ms ease-in-out`,
          }}
        >
          {arcs.map((arc, i) => (
            <path
              key={i}
              className={mode === 'grow' ? 'contour-in' : mode === 'ungrow' ? 'contour-out' : undefined}
              pathLength={1}
              style={mode === 'grow'
                ? {
                  animationDelay: `${motionDelay(birthDelay + BIRTH_TIMING.contourDelayMs + i * BIRTH_TIMING.contourStaggerMs, rs.controls.growthSpeed)}ms`,
                  animationDuration: `${motionDuration(BIRTH_TIMING.contourMs, rs.controls.growthSpeed)}ms`,
                }
                : mode === 'ungrow'
                  ? { animationDuration: `${motionDuration(90, rs.controls.pruneMotion)}ms` }
                  : undefined}
              d={innerArc(radius * arc.r, arc.start, arc.sweep, radius * arc.cx, radius * arc.cy, arc.wavy)}
              strokeWidth={
                rs.mode === 'cross-stitch' ? Math.max(2.2, rs.stitchCell * 0.62)
                : rs.mode === 'crayon' ? rs.crayonW * 0.62
                : Math.min(radius * 0.09, Math.max(radius * 0.05, 1.5 / Math.max(0.2, rs.fitScale)))
              }
            />
          ))}
        </g>
      </g>
      </g>
    </g>
  );
});

function LeafShape({ length, theme, rs, compact = false, phase = 0 }: { length: number; theme: BackgroundTheme; rs: RenderStyle; compact?: boolean; phase?: number }) {
  const l = length;
  // Broad pointed blade, widest below the middle, so leaves read
  // as leaves on the vine and not blue spikes.
  // Compact leaves are slender willow blades, width and tip bend
  // seeded by phase so pairs never mirror as paddles.
  const w = l * (compact ? 0.09 + 0.026 * (0.5 + 0.5 * Math.sin(phase)) : 0.15 + 0.02 * (0.5 + 0.5 * Math.sin(phase)));
  const bend = compact ? Math.sin(phase * 1.7) * l * 0.07 : 0;
  const blade = `M 0 0 C ${f(-w * 0.95)} ${f(-l * 0.16)}, ${f(-w * 1.05)} ${f(-l * 0.42)}, ${f(-w * 0.55)} ${f(-l * 0.76)} C ${f(-w * 0.3)} ${f(-l * 0.92)}, ${f(-w * 0.08)} ${f(-l * 0.97)}, ${f(w * 0.22 + bend)} ${f(-l)} C ${f(w * 0.34)} ${f(-l * 0.9)}, ${f(w * 0.55)} ${f(-l * 0.74)}, ${f(w * 0.92)} ${f(-l * 0.44)} C ${f(w * 1.0)} ${f(-l * 0.2)}, ${f(w * 0.8)} ${f(-l * 0.06)}, 0 0 Z`;
  return (
    <>
      {/* Flat vine colour with one hairline centre vein cut in the
          stage colour, so no extra navy hue enters the palette. */}
      <path
        d={blade}
        fill={
          rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-vine)`
          : Math.sin(phase) > 0 ? rs.leaf : rs.vine
        }
        fillOpacity={1}
        stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-vine)` : rs.mode === 'crayon' ? rs.leaf : 'none'}
        strokeWidth={rs.mode === 'cross-stitch' ? rs.stitchCell * 0.62 : rs.crayonW * 0.55}
      />
      {rs.mode === 'crayon' && <path d={blade} fill={`url(#${rs.uid}-crayon-grain)`} />}
      {rs.quality.tier !== 'low' && <path
        d={`M 0 ${f(-l * 0.08)} C ${f(l * 0.02 + bend * 0.3)} ${f(-l * 0.38)}, ${f(l * 0.045 + bend * 0.7)} ${f(-l * 0.68)}, ${f(l * 0.055 + bend)} ${f(-l * 0.92)}`}
        fill="none"
        stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-contour)` : rs.mode === 'crayon' ? rs.contour : rs.vein}
        strokeWidth={rs.mode === 'cross-stitch' ? Math.max(1.8, rs.stitchCell * 0.5)
          : Math.max(1.2, l * 0.024)}
        strokeLinecap="round"
      />}
    </>
  );
}

const Leaf = memo(function Leaf({ leaf, theme, rs, mode = 'still', delayOverride, compact = false }: {
  leaf: LeafSpec;
  theme: BackgroundTheme;
  rs: RenderStyle;
  mode?: GrowthMode;
  delayOverride?: number;
  compact?: boolean;
}) {
  // Leaves unfold from their attachment on the stem with a small
  // stagger, complete within about 250ms of the keystroke, and
  // fold back to the attachment when the plant is removed.
  return (
    <g transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation + (compact ? Math.sin(leaf.phase) * 13 : 0))})`}>
      <g
        className={mode === 'grow' ? 'leaf-grow' : mode === 'ungrow' ? 'leaf-ungrow' : undefined}
        style={mode === 'grow'
          ? {
            animationDelay: `${motionDelay(delayOverride ?? leaf.delay, rs.controls.growthSpeed)}ms`,
            animationDuration: `${motionDuration(BIRTH_TIMING.leafMs, rs.controls.growthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(BIRTH_TIMING.unGrowMs, rs.controls.pruneMotion)}ms` }
            : undefined}
      >
        <g className={mode === 'still' ? 'leaf-wind' : undefined}
          style={mode === 'still' ? { animationDelay: `${-leaf.phase * 0.7}s`, animationDuration: `${2.2 + (leaf.phase % 1) * 0.9}s` } : undefined}>
          <LeafShape length={leaf.length * (compact ? 0.84 + 0.18 * (0.5 + 0.5 * Math.cos(leaf.phase)) : 1)} theme={theme} rs={rs} compact={compact} phase={leaf.phase} />
        </g>
      </g>
    </g>
  );
});

const Bud = memo(function Bud({ bud, theme, rs, direction, mode, delayOverride }: {
  bud: BudSpec;
  theme: BackgroundTheme;
  rs: RenderStyle;
  direction: -1 | 1;
  mode: GrowthMode;
  delayOverride?: number;
}) {
  const l = bud.length;
  return (
    <g transform={`translate(${f(bud.x)} ${f(bud.y)}) rotate(${f(bud.rotation)})`}>
      <g
        className={mode === 'grow' ? 'flower-grow' : mode === 'ungrow' ? 'flower-ungrow' : undefined}
        style={headMotionStyle(rs, mode, delayOverride ?? 0, direction)}
      >
        {/* Plain bud: small scalloped teardrop, no contours. */}
        <path
          d={`M ${f(l * 0.04)} ${f(l * 0.36)} C ${f(-l * 0.46)} ${f(l * 0.12)}, ${f(-l * 0.48)} ${f(-l * 0.14)}, ${f(-l * 0.34)} ${f(-l * 0.36)} C ${f(-l * 0.26)} ${f(-l * 0.55)}, ${f(-l * 0.08)} ${f(-l * 0.42)}, ${f(l * 0.07)} ${f(-l * 0.64)} C ${f(l * 0.14)} ${f(-l * 0.46)}, ${f(l * 0.24)} ${f(-l * 0.5)}, ${f(l * 0.29)} ${f(-l * 0.3)} C ${f(l * 0.36)} ${f(-l * 0.1)}, ${f(l * 0.32)} ${f(l * 0.16)}, ${f(l * 0.04)} ${f(l * 0.36)} Z`}
          fill={
            rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)`
            : rs.flower
          }
          fillOpacity={1}
          stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)` : rs.mode === 'crayon' ? rs.flower : 'none'}
          strokeWidth={rs.mode === 'cross-stitch' ? rs.stitchCell * 0.62 : rs.crayonW}
        />
      </g>
    </g>
  );
});

const PlantLayer = memo(function PlantLayer({ plant, theme, rs, layer, mode, ambientPhase, birthStartIndex = 0, heads = true, compact = false, tapRipple = null }: {
  plant: PlantSystem;
  theme: BackgroundTheme;
  rs: RenderStyle;
  layer: 'back' | 'front';
  mode: GrowthMode;
  ambientPhase: AmbientPhase;
  birthStartIndex?: number;
  /** Ghost layers hide heads: the flower itself pops off as a
   * falling rose with drops, only stem and leaves un-grow. */
  heads?: boolean;
  compact?: boolean;
  tapRipple?: TapRipple | null;
}) {
  const showBack = layer === 'back';
  const showFront = layer === 'front';
  // Vines draw first, leaves unfold next, roses bloom last with a
  // per-letter delay measured from the newest growth.
  // Cap the stagger like the engine: a pasted 48-char phrase
  // used to take about 8 seconds to finish blooming.
  const roseDelay = 320 + Math.min(12, Math.max(0, plant.characterIndex - birthStartIndex)) * 70;
  const stemClass = mode === 'grow' ? 'stem-draw' : mode === 'ungrow' ? 'stem-retract' : undefined;
  const rippleDistance = tapRipple
    ? Math.hypot(plant.base.x - tapRipple.x, plant.base.y - 120 - tapRipple.y) : Infinity;
  const lean = tapRipple && rippleDistance < 620 && mode === 'still';
  const stemStyle = stemMotionStyle(rs, mode);
  return (
    <g data-growth-id={plant.id} transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
      <g key={lean ? tapRipple.id : undefined}
        className={lean ? 'bloom-plant-lean' : undefined}
        style={lean ? {
          animationDelay: `${Math.round(rippleDistance * 0.55)}ms`,
          '--lean-deg': `${(plant.base.x >= tapRipple.x ? 1 : -1) * Math.max(0.6, 2.6 - rippleDistance / 280)}deg`,
        } as React.CSSProperties : undefined}>
      <g
        className="plant-sway"
        style={rs.controls.sway > 0 ? {
          // Travelling wind wave: delay steps along the word so
          // the gust passes letter to letter (windSway maths).
          animationDuration: `${(3.1 + (plant.swayDuration - 3.8) * 0.5) * 100 / rs.controls.sway}s`,
          animationDelay: `${-(plant.characterIndex * 0.44 + plant.phase * 0.13) * 100 / rs.controls.sway}s`,
        } : { animationName: 'none' }}
      >
        {showBack && (
          <>
            {/* Stems draw along their path over about 190ms, fast
                enough to look complete almost immediately, slow
                enough to feel grown rather than pasted. */}
            {!plant.stemFrontPath && <path
              className={stemClass}
              style={stemStyle}
              pathLength={1}
              d={plant.stemPath}
              fill="none"
              {...stemPaint(rs, plant.stemWidth)}
              strokeLinecap="round"
            />}
            {plant.branchPaths.map((branch, i) => (
              <path
                key={`branch-${i}`}
                className={stemClass}
                style={stemStyle}
                pathLength={1}
                d={branch}
                fill="none"
                {...stemPaint(rs, plant.stemWidth * 0.82)}
                strokeLinecap="round"
              />
            ))}
            {plant.tendrilPaths.map((tendril, i) => (
              <path
                key={i}
                className={stemClass}
                style={stemStyle}
                pathLength={1}
                d={tendril}
                fill="none"
                {...stemPaint(rs, plant.stemWidth * 0.82)}
                strokeLinecap="round"
              />
            ))}
            {plant.tipDot && (
              <circle cx={f(plant.tipDot.x)} cy={f(plant.tipDot.y)} r="4.2" fill={rs.vine} />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'back').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} rs={rs} mode={mode} delayOverride={leaf.delay} compact={compact} />
            ))}
            {heads && plant.flower?.layer === 'back' && (
              <Flower flower={plant.flower} theme={theme} rs={rs} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} delayOverride={roseDelay} compact={compact} />
            )}
            {heads && plant.bud?.layer === 'back' && <Bud bud={plant.bud} theme={theme} rs={rs} direction={plant.direction} mode={mode} delayOverride={roseDelay} />}
            {heads && plant.extraHeads.filter((head) => head.layer === 'back').map((head, i) => (
              <Flower key={`extra-back-${i}`} flower={head} theme={theme} rs={rs} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} delayOverride={roseDelay + 90} compact={compact} />
            ))}
          </>
        )}
        {showFront && (
          <>
            {plant.stemFrontPath && (
              <path
                className={stemClass}
                style={stemStyle}
                pathLength={1}
                d={plant.stemFrontPath}
                fill="none"
                {...stemPaint(rs, plant.stemWidth)}
                strokeLinecap="round"
              />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'front').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} rs={rs} mode={mode} delayOverride={leaf.delay} compact={compact} />
            ))}
            {heads && plant.flower?.layer === 'front' && (
              <Flower flower={plant.flower} theme={theme} rs={rs} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} delayOverride={roseDelay} compact={compact} />
            )}
            {heads && plant.bud?.layer === 'front' && (
              <Bud bud={plant.bud} theme={theme} rs={rs} direction={plant.direction} mode={mode} delayOverride={roseDelay} />
            )}
            {heads && plant.extraHeads.filter((head) => head.layer === 'front').map((head, i) => (
              <Flower key={`extra-front-${i}`} flower={head} theme={theme} rs={rs} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} delayOverride={roseDelay + 90} compact={compact} />
            ))}
          </>
        )}
      </g>
      </g>
    </g>
  );
});

const RunnerNodeMark = memo(function RunnerNodeMark({ node, theme, rs, mode, compact = false }: { node: RunnerNode; theme: BackgroundTheme; rs: RenderStyle; mode: GrowthMode; compact?: boolean }) {
  if (node.kind === 'bud') {
    return (
      <Bud
        bud={{
          x: node.x,
          y: node.y - node.length * 0.28,
          length: node.length,
          rotation: node.rotation,
          delay: node.delay,
          layer: 'back',
        }}
        theme={theme}
        rs={rs}
        direction={-1}
        mode={mode}
        delayOverride={node.delay}
      />
    );
  }
  return (
    <Leaf
      compact={compact}
      mode={mode}
      theme={theme}
      rs={rs}
      delayOverride={node.delay}
      leaf={{
        id: node.id,
        x: node.x,
        y: node.y,
        length: node.length,
        rotation: node.rotation,
        delay: node.delay,
        layer: 'back',
        phase: node.phase,
      }}
    />
  );
});

const Runner = memo(function Runner({ runner, theme, rs, part, mode, compact = false }: {
  runner: RunnerSegment;
  theme: BackgroundTheme;
  rs: RenderStyle;
  part: 'main' | 'front';
  mode: GrowthMode;
  compact?: boolean;
}) {
  const showMain = part === 'main';
  const showFront = part === 'front';
  const stemClass = mode === 'grow' ? 'stem-draw' : mode === 'ungrow' ? 'stem-retract' : undefined;
  const stemStyle = stemMotionStyle(rs, mode);
  return (
    <g>
      {showMain && !runner.frontPath && (
        <path
          data-growth-id={runner.id}
          className={stemClass}
          style={stemStyle}
          pathLength={1}
          d={runner.path}
          fill="none"
          {...stemPaint(rs, runner.stemWidth)}
          strokeLinecap="round"
        />
      )}
      {showMain && runner.nodes.map((node) => (
        <RunnerNodeMark key={node.id} node={node} theme={theme} rs={rs} mode={mode} compact={compact} />
      ))}
      {showFront && runner.frontPath && (
        <path
          className={stemClass}
          style={stemStyle}
          pathLength={1}
          d={runner.frontPath}
          fill="none"
          {...stemPaint(rs, runner.stemWidth)}
          strokeLinecap="round"
        />
      )}
    </g>
  );
});

/** Original butterfly, top-down: two wings either side of a slim
 * body, wing openness driven by the flight simulation so flap
 * rate, glide and perch open-close all read in the pose. Heading
 * and bank come from velocity. Never exported. */
function Butterfly({ scene, theme, rs, perchIndex, pose, compact = false, prunedIds }: {
  scene: Scene;
  theme: BackgroundTheme;
  rs: RenderStyle;
  perchIndex: number;
  pose?: ButterflyPose | null;
  compact?: boolean;
  prunedIds?: ReadonlySet<string>;
}) {
  const b = scene.butterfly;
  const livePerches = b?.perches.filter((item) => !prunedIds?.has(item.plantId)) ?? [];
  const perch = livePerches[perchIndex % Math.max(1, livePerches.length)] ?? { x: 0, y: -160 };
  const live: ButterflyPose = pose ?? {
    x: perch.x, y: perch.y, angle: -90, bank: 0,
    wingOpen: 0.3, flapHz: 0.6, mode: 'perch', speed: 0,
    role: 'lonely', visible: true,
  };
  if (!live.visible) return null;
  if (!pose && !b) return null;
  const visitor = live.role === 'visitor';
  // Palette coloured and style rendered like the garden around it.
  // The visitor wears the palette swapped, vine over flower, so
  // the pair reads as two individuals while they play.
  const wingFill = rs.mode === 'cross-stitch'
    ? `url(#${rs.uid}-stitch-${visitor ? 'vine' : 'flower'})`
    : visitor ? rs.vine : rs.flower;
  const wingAltFill = rs.mode === 'cross-stitch'
    ? `url(#${rs.uid}-stitch-${visitor ? 'flower' : 'vine'})`
    : visitor ? rs.flower : rs.vine;
  const wingStroke = rs.mode === 'crayon'
    ? rs.flower : 'none';
  const wingStrokeWidth = rs.crayonW;
  const eye = rs.contour;
  const wingScale = 0.3 + live.wingOpen * 0.7;
  return (
    <g aria-hidden="true" data-export-ignore="true" data-butterfly={live.role} data-butterfly-mode={live.mode}>
      <g
        className={!pose ? 'butterfly-fallback' : undefined}
        style={{
          transform: `translate(${f(live.x)}px, ${f(live.y)}px) rotate(${f(live.angle + 90)}deg) skewX(${f(live.bank * 0.35)}deg) scale(${(b?.scale ?? 0.78) * (visitor ? 0.86 : 1) * (compact ? 1.45 : 1.25)})`,
        }}
      >
        <g style={{ transform: `scale(${f(wingScale)}, 1)`, transformOrigin: '0 0' }}>
          <path d="M 0 -4 C -16 -30, -42 -38, -46 -24 C -49 -12, -24 2, -2 4 Z"
            fill={wingFill} fillOpacity={rs.mode === 'crayon' ? 0.82 : 1}
            stroke={wingStroke} strokeWidth={wingStrokeWidth}
            filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <path d="M -2 4 C -22 2, -38 12, -34 24 C -30 34, -10 22, -1 10 Z"
            fill={wingAltFill} fillOpacity={rs.mode === 'crayon' ? 0.72 : 0.92}
            stroke={wingStroke}
            strokeWidth={wingStrokeWidth}
            filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <circle cx="-30" cy="-20" r={compact ? 4.2 : 4.6} fill={eye} />
        </g>
        <g style={{ transform: `scale(${f(wingScale)}, 1)`, transformOrigin: '0 0' }}>
          <path d="M 0 -4 C 16 -30, 42 -38, 46 -24 C 49 -12, 24 2, 2 4 Z"
            fill={wingFill} fillOpacity={rs.mode === 'crayon' ? 0.82 : 1}
            stroke={wingStroke} strokeWidth={wingStrokeWidth}
            filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <path d="M 2 4 C 22 2, 38 12, 34 24 C 30 34, 10 22, 1 10 Z"
            fill={wingAltFill} fillOpacity={rs.mode === 'crayon' ? 0.72 : 0.92}
            stroke={wingStroke}
            strokeWidth={wingStrokeWidth}
            filter={rs.mode === 'crayon' && rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <circle cx="30" cy="-20" r={compact ? 4.2 : 4.6} fill={eye} />
        </g>
        <ellipse cx="0" cy="2" rx="4.2" ry="18" fill={rs.vine}
          stroke={rs.vine} strokeWidth={1.4} />
        <circle cx="0" cy="-15" r="4.4" fill={rs.vine} />
        <path d="M -1 -18 C -8 -28, -14 -32, -20 -34 M 1 -18 C 8 -28, 14 -32, 20 -34" fill="none" stroke={rs.vine} strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
  );
}


/** Signature garden for Themed mode, rendered inside the SVG
 * so stage, Poster and exports match. Rose and leaf glow, the
 * soil horizon and edge pollen are tinted by the selected palette.
 * No dome, arch or trellis lines: Pink asked for those out.
 * Minimal mode is one flat palette rect and no extra nodes. */
const BloomBackdrop = memo(function BloomBackdrop({ theme, rs, viewBox, band, index, quality, backgroundMode }: {
  theme: BackgroundTheme;
  rs: RenderStyle;
  viewBox: StageViewBox;
  band: boolean;
  index: number;
  quality: QualityProfile;
  backgroundMode: BackgroundMode;
}) {
  const { x, y, width: w, height: h } = viewBox;
  if (backgroundMode === 'minimal') {
    return (
      <rect x={x} y={y} width={w} height={h} fill={rs.page}
        data-background-mode="minimal" data-layer="backdrop" />
    );
  }
  const garden = themedGarden(theme);
  const styleFactor = rs.mode === 'cross-stitch' ? 0.42
    : rs.mode === 'crayon' ? 0.78 : 1;
  const lightStage = isLightColour(rs.page);
  const strength = (band ? 0.58 : 1) * styleFactor * (lightStage ? 0.68 : 1);
  const shift = (index % 3 - 1) * w * 0.045;
  const pollen = thinParticles(Array.from({ length: 18 }, (_, i) => {
    const edge = i % 2 === 0;
    const t = ((i * 37 + index * 13) % 100) / 100;
    return {
      cx: x + (edge ? 0.035 + (i % 4) * 0.018 : 0.9 + (i % 4) * 0.02) * w,
      cy: y + (0.08 + t * 0.84) * h,
      r: 1.1 + (i % 3) * 0.55,
      opacity: 0.14 + (i % 4) * 0.045,
    };
  }), quality.particleScale);
  return (
    <g aria-hidden="true" data-background-mode="themed" data-layer="backdrop" data-bloom-garden={theme.id}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${rs.uid}-garden-base)`} opacity={band ? 0.5 : 1} />
      <ellipse cx={x + w * 0.12 + shift} cy={y + h * 1.02} rx={w * 0.46} ry={h * 0.34}
        fill={`url(#${rs.uid}-garden-rose)`} opacity={0.62 * strength} />
      <ellipse cx={x + w * 0.92 - shift} cy={y - h * 0.04} rx={w * 0.34} ry={h * 0.3}
        fill={`url(#${rs.uid}-garden-leaf)`} opacity={0.5 * strength} />
      {/* Low soil horizon only. The dome and trellis lines
          were removed at Pink's direction; glow stays. */}
      <path d={`M ${f(x)} ${f(y + h * 0.88)} C ${f(x + w * 0.28)} ${f(y + h * 0.82)}, ${f(x + w * 0.72)} ${f(y + h * 0.94)}, ${f(x + w)} ${f(y + h * 0.86)} L ${f(x + w)} ${f(y + h)} L ${f(x)} ${f(y + h)} Z`}
        fill={garden.horizon} opacity={0.9 * strength} />
      {pollen.map((dot, i) => (
        <circle key={i} cx={f(dot.cx)} cy={f(dot.cy)} r={f(dot.r)}
          fill={garden.pollen} opacity={dot.opacity * strength} />
      ))}
      <rect x={x} y={y} width={w} height={h}
        fill={`url(#${rs.uid}-garden-vignette)`} opacity={band ? 0.55 : 1} />
    </g>
  );
});

const BloomTapRipples = memo(function BloomTapRipples({ ripples, rs }: { ripples: TapRipple[]; rs: RenderStyle }) {
  return (
    <>
      {ripples.map((ripple) => (
        <g
          key={ripple.id}
          aria-hidden="true"
          data-export-ignore="true"
          data-tap-ripple="bloom"
          transform={`translate(${f(ripple.fit.tx)} ${f(ripple.fit.ty)}) scale(${ripple.fit.scale})`}
        >
          <g transform={`translate(${f(ripple.x)} ${f(ripple.y)})`}>
            {[0, 1, 2].map((i) => (
              <ellipse key={i} className="tap-ripple-wave"
                style={{ animationDelay: `${i * 190}ms` }}
                rx={f(ripple.radius * 1.5)} ry={f(ripple.radius * 0.62)}
                fill="none" stroke={i === 1 ? rs.flower : rs.contour}
                strokeWidth={i === 1 ? 2 : 2.6} />
            ))}
            {[[52, 34, 38], [96, 58, 74], [-38, 46, -42], [132, 22, 96], [-84, 70, -78]].map(([dx, dy, rot], i) => (
              <path key={i} className="tap-ripple-petal"
                style={{
                  '--drift-x': `${dx * ripple.energy}px`,
                  '--drift-y': `${dy * ripple.energy}px`,
                  '--drift-rot': `${rot}deg`,
                  animationDelay: `${i * 90}ms`,
                } as React.CSSProperties}
                d={`M 0 ${f(-ripple.radius * 0.3)} C ${f(ripple.radius * 0.16)} ${f(-ripple.radius * 0.12)}, ${f(ripple.radius * 0.13)} ${f(ripple.radius * 0.18)}, 0 ${f(ripple.radius * 0.34)} C ${f(-ripple.radius * 0.13)} ${f(ripple.radius * 0.18)}, ${f(-ripple.radius * 0.16)} ${f(-ripple.radius * 0.12)}, 0 ${f(-ripple.radius * 0.3)} Z`}
                fill={i % 2 ? rs.leaf : rs.flower} opacity="0.88" />
            ))}
          </g>
        </g>
      ))}
    </>
  );
});

export const BloomScene = memo(forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, stillIds, ghosts, displayText, viewBox, fit, exportFit, caretStill, ambientPhase, ambientCycle, perchIndex, hideCaret, showCaret, styleMode = 'original', typeface = 'playfair', styleParams = DEFAULT_STYLE_PARAMS, butterflyPose, butterflyPoses, fallingRoses = [], popDrops = [], caretDim, birthStartIndex = 0, backdrop = 'full', artwork = true, decorative = false, backdropIndex = 0, backdropFrame, backgroundMode = 'themed', quality = QUALITY_PROFILES.high, tapRipples = [] },
  ref,
) {
  // The letter and recentring are instant on removal. The removed
  // plant alone lingers about 150ms un-growing: flower to bud,
  // leaves fold, stems retract. No fade, droop, fall or stagger.
  const livePlants = scene.plants.filter((plant) => !prunedIds.has(plant.id));
  const liveRunners = scene.runners.filter((runner) => !prunedIds.has(runner.id));
  const liveLinks = scene.links.filter((link) => !prunedIds.has(link.id));
  const liveTails = scene.tails.filter((tail) => !prunedIds.has(tail.id));
  const caretX = caretXFor(scene);
  const caretY = caretYFor(scene);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const controls = BLOOM_MOTION;
  const bucketScale = paintScale(fit.scale);
  const rs = useMemo(
    () => resolveRenderStyle(theme, styleMode, styleParams, uid, bucketScale, quality, controls),
    [theme, styleMode, styleParams, uid, bucketScale, quality, controls],
  );
  const backdropViewBox = useMemo(
    () => (backdrop === 'frame' && backdropFrame
      ? { x: viewBox.x, y: -backdropFrame.top, width: viewBox.width, height: backdropFrame.height }
      : viewBox),
    [backdrop, backdropFrame?.top, backdropFrame?.height, viewBox],
  );
  const garden = backgroundMode === 'themed' ? themedGarden(theme) : null;
  // Phone stage only. Poster and export frames are 1080 wide, so
  // their artwork keeps the desktop proportions untouched.
  const compact = viewBox.width < 700;
  const svgNodeRef = useRef<SVGSVGElement | null>(null);
  // Style switches are instant: same seed, same layout, colours
  // swap in one frame with no crossfade dimming the white and
  // coral. The scene never remounts.
  const setSvgRef = (node: SVGSVGElement | null) => {
    svgNodeRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as { current: SVGSVGElement | null }).current = node;
  };
  const stitch = (color: string) => (
    // True sampled crosses on the aida grid. No colour ground
    // under them, so the pattern never reads as halftone dots.
    <path d={`M ${f(rs.stitchCell * 0.12)} ${f(rs.stitchCell * 0.12)} L ${f(rs.stitchCell * 0.88)} ${f(rs.stitchCell * 0.88)} M ${f(rs.stitchCell * 0.88)} ${f(rs.stitchCell * 0.12)} L ${f(rs.stitchCell * 0.12)} ${f(rs.stitchCell * 0.88)}`}
      stroke={color} strokeWidth={Math.max(0.9, rs.stitchCell * 0.34)} strokeLinecap="round" fill="none" />
  );

  return (
    <svg
      ref={setSvgRef}
      className="bloom-svg"
      data-compact={compact || undefined}
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role={artwork && !decorative ? "img" : "presentation"}
      aria-label={artwork && !decorative ? (displayText ? `Garden spelling ${displayText}` : 'Empty garden, type a word') : undefined}
      xmlns="http://www.w3.org/2000/svg"
      style={{
        ...(rs.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' as const } : {}),
        ['--bloom-pop' as string]: String(controls.bloomPop / 100),
        ['--sway-deg' as string]: `${3.4 * controls.sway / 100}deg`,
      } as React.CSSProperties}
    >
      <defs>
        {rs.mode === 'cross-stitch' && (<>
        <pattern id={`${uid}-stitch-flower`} width={rs.stitchCell} height={rs.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(rs.flower)}
        </pattern>
        <pattern id={`${uid}-stitch-vine`} width={rs.stitchCell} height={rs.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(rs.vine)}
        </pattern>
        <pattern id={`${uid}-stitch-text`} width={rs.stitchCell} height={rs.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(rs.text)}
        </pattern>
        <pattern id={`${uid}-stitch-contour`} width={rs.stitchCell} height={rs.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(rs.contour)}
        </pattern>
        <pattern id={`${uid}-aida`} width={rs.stitchCell} height={rs.stitchCell} patternUnits="userSpaceOnUse">
          <circle cx={rs.stitchCell / 2} cy={rs.stitchCell / 2} r={Math.max(0.55, rs.stitchCell * 0.07)} fill={rs.text} opacity="0.3" />
        </pattern>
        </>)}
        {garden && (
          <>
            <linearGradient id={`${uid}-garden-base`} x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0%" stopColor={garden.deep} />
              <stop offset="52%" stopColor={rs.page} />
              <stop offset="100%" stopColor={garden.horizon} />
            </linearGradient>
            <radialGradient id={`${uid}-garden-rose`}>
              <stop offset="0%" stopColor={garden.roseGlow} stopOpacity="0.5" />
              <stop offset="58%" stopColor={garden.roseGlow} stopOpacity="0.18" />
              <stop offset="100%" stopColor={garden.roseGlow} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-garden-leaf`}>
              <stop offset="0%" stopColor={garden.leafGlow} stopOpacity="0.46" />
              <stop offset="58%" stopColor={garden.leafGlow} stopOpacity="0.16" />
              <stop offset="100%" stopColor={garden.leafGlow} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-garden-vignette`} cx="50%" cy="46%" r="78%">
              <stop offset="58%" stopColor={garden.deep} stopOpacity="0" />
              <stop offset="100%" stopColor={garden.deep} stopOpacity="0.42" />
            </radialGradient>
          </>
        )}
        {rs.mode === 'crayon' && (
        <pattern id={`${uid}-crayon-grain`} width={Math.max(7, rs.crayonW * 1.7)} height={Math.max(7, rs.crayonW * 1.7)} patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          {/* Wax grain: stage-coloured flecks erode every solid
              fill, so crayon texture survives even where the
              displacement filter is off (low quality, exports). */}
          <circle cx={rs.crayonW * 0.32} cy={rs.crayonW * 0.4} r={Math.max(1.1, rs.crayonW * 0.16)} fill={rs.page} opacity="0.55" />
          <circle cx={rs.crayonW * 1.18} cy={rs.crayonW * 0.95} r={Math.max(0.9, rs.crayonW * 0.12)} fill={rs.page} opacity="0.45" />
          <path d={`M ${f(rs.crayonW * 0.1)} ${f(rs.crayonW * 1.35)} L ${f(rs.crayonW * 0.85)} ${f(rs.crayonW * 1.2)}`} stroke={rs.page} strokeWidth={Math.max(1, rs.crayonW * 0.13)} strokeLinecap="round" opacity="0.4" />
          <circle cx={rs.crayonW * 1.45} cy={rs.crayonW * 0.25} r={Math.max(0.8, rs.crayonW * 0.1)} fill={rs.page} opacity="0.5" />
        </pattern>
        )}
        {rs.mode === 'crayon' && quality.crayonWarp && (
        <filter id={`${uid}-rough`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.min(8, Math.max(1.8, rs.crayonW * 0.55))} />
        </filter>
        )}
      </defs>
      {backdrop !== 'none' && (
        <BloomBackdrop theme={theme} rs={rs} viewBox={backdropViewBox} band={backdrop === 'band'} index={backdropIndex} quality={quality} backgroundMode={backgroundMode} />
      )}
      {rs.mode === 'cross-stitch' && backdrop !== 'none' && (
        <rect x={viewBox.x} y={backdrop === 'frame' && backdropFrame ? -backdropFrame.top : viewBox.y} width={viewBox.width} height={backdrop === 'frame' && backdropFrame ? backdropFrame.height : viewBox.height} fill={`url(#${uid}-aida)`} data-layer="backdrop" />
      )}
      {artwork && (<>
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
       <g>
        <g aria-hidden="true">
          {liveTails.map((tail) => (
            <g key={tail.id}>
            <path
              data-growth-id={tail.id}
              className={!stillIds.has(tail.id) ? 'stem-draw' : undefined}
              style={stemMotionStyle(rs, stillIds.has(tail.id) ? 'still' : 'grow')}
              pathLength={1}
              d={tail.path}
              fill="none"
              {...stemPaint(rs, tail.stemWidth)}
              strokeLinecap="round"
            />
            {tail.cutBud && <Bud bud={tail.cutBud} theme={theme} rs={rs} direction={-1} mode={!stillIds.has(tail.id) ? 'grow' : 'still'} delayOverride={900} />}
            </g>
          ))}
          {liveLinks.map((link) => (
            <path
              key={link.id}
              data-growth-id={link.id}
              className={!stillIds.has(link.id) ? 'stem-draw' : undefined}
              style={stemMotionStyle(rs, stillIds.has(link.id) ? 'still' : 'grow')}
              pathLength={1}
              d={link.path}
              fill="none"
              {...stemPaint(rs, link.stemWidth)}
              strokeLinecap="round"
            />
          ))}
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-main`} runner={runner} theme={theme} rs={rs} part="main" compact={compact} mode={stillIds.has(runner.id) ? 'still' : 'grow'} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} rs={rs} layer="back" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} birthStartIndex={birthStartIndex} compact={compact} tapRipple={tapRipples[tapRipples.length - 1] ?? null} />
          ))}
        </g>
        {/* One text element per glyph so uppercase can squash
            vertically in mixed case while lowercase keeps the
            tall Didone x-height. Condense transitions with the
            recentring glide, never a scale jump. */}
        {glyphRuns(scene.anchors).map((run) => {
          const anchor = {
            char: run.text, index: run.startIndex, x: run.x, y: run.y,
            width: run.width, direction: run.direction,
          };
          const isCap = /[\p{Lu}0-9]/u.test(anchor.char);
          const glyphY = isCap ? fit.capSquash : 1;
          const glyph = anchor.char === ' ' ? '\u00A0' : anchor.char;
          const common = {
            className: 'scene-text',
            fontFamily: TYPEFACES[typeface].stack,
            fontSize: scene.fontSize * TYPEFACES[typeface].scale,
            // Sturdier serif: weight 500 thickens the horizontals
            // and hairlines at stage scale.
            fontWeight: TYPEFACES[typeface].weight,
            textAnchor: 'middle' as const,
            direction: run.direction,
            ...(run.direction === 'rtl' && run.endIndex > run.startIndex
              ? {
                  textLength: run.width / Math.max(0.1, fit.condense),
                  lengthAdjust: 'spacingAndGlyphs' as const,
                }
              : {}),
          };
          // Translate lands with the growth; only condense glides.
          // Transitioning the whole transform left glyphs behind
          // their plants on wrap reflow.
          const transform = `translate(${f(anchor.x)}px, ${f(anchor.y)}px)`;
          const glyphScale = `scale(${fit.condense}, ${glyphY})`;
          if (rs.mode === 'crayon') {
            return (
              <g key={anchor.index} aria-hidden="true" style={{ transform }}><g style={{ transform: glyphScale, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
                <text {...common} x={-rs.crayonW * 0.22} y={rs.crayonW * 0.15} fill={rs.text} stroke={rs.text}
                  strokeWidth={rs.crayonW * 1.15} strokeLinejoin="round" opacity="0.45" filter={rs.quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                <text {...common} x={0} y={0} fill={rs.text} stroke={rs.text}
                  strokeWidth={rs.crayonW * 0.75} strokeLinejoin="round" opacity="1" filter={rs.quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                <text {...common} x={0} y={0} fill={`url(#${uid}-crayon-grain)`} stroke="none" aria-hidden="true">{glyph}</text>
              </g></g>
            );
          }
          const paint = rs.mode === 'cross-stitch'
            ? { fill: `url(#${uid}-stitch-text)`, stroke: `url(#${uid}-stitch-text)`, strokeWidth: rs.stitchCell * 0.58, strokeDasharray: undefined }
            : { fill: rs.text, stroke: 'none', strokeWidth: 0, strokeDasharray: undefined };
          return (
            <g key={anchor.index} aria-hidden="true" style={{ transform }}>
              <text
                {...common}
                {...paint}
                style={{
                  transform: glyphScale,
                  transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)',
                }}
              >
                {glyph}
              </text>
            </g>
          );
        })}
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-front`} runner={runner} theme={theme} rs={rs} part="front" compact={compact} mode={stillIds.has(runner.id) ? 'still' : 'grow'} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-front`} plant={plant} theme={theme} rs={rs} layer="front" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} birthStartIndex={birthStartIndex} compact={compact} tapRipple={tapRipples[tapRipples.length - 1] ?? null} />
          ))}
        </g>
        {/* Ambient extra roses and falling drops. Both are idle-only
            life and are excluded from exports. */}
        <g aria-hidden="true" data-export-ignore="true">
          {scene.ambientHeads.map((head) => (
            <Flower
              key={head.id}
              flower={head.flower}
              theme={theme}
              rs={rs}
              direction={head.direction}
              mode="still"
              ambientPhase={ambientPhase}
              compact={compact}
              ambientExtra
            />
          ))}
          {(ambientPhase === 'bloom' || ambientPhase === 'wither') && scene.ambient.map((drop) => (
            <path
              key={`${ambientCycle}-${ambientPhase}-${drop.id}`}
              className="ambient-drop"
              style={{
                animationDelay: `${drop.delay * 50 / Math.max(10, controls.ambient)}s`,
                animationDuration: `${drop.duration * 50 / Math.max(10, controls.ambient)}s`,
                ['--drop-drift' as string]: `${drop.drift}px`,
              }}
              d={`M ${f(drop.x)} ${f(drop.y - drop.size)} C ${f(drop.x + drop.size * 0.62)} ${f(drop.y + drop.size * 0.2)}, ${f(drop.x + drop.size * 0.4)} ${f(drop.y + drop.size)}, ${f(drop.x)} ${f(drop.y + drop.size)} C ${f(drop.x - drop.size * 0.4)} ${f(drop.y + drop.size)}, ${f(drop.x - drop.size * 0.62)} ${f(drop.y + drop.size * 0.2)}, ${f(drop.x)} ${f(drop.y - drop.size)} Z`}
              fill={rs.flower}
            />
          ))}
        </g>
        {controls.butterflyFlight > 0 && (butterflyPoses
          ? butterflyPoses.map((pose) => (
            <Butterfly key={pose.role} scene={scene} theme={theme} rs={rs} perchIndex={perchIndex} pose={pose} compact={compact} prunedIds={prunedIds} />
          ))
          : <Butterfly scene={scene} theme={theme} rs={rs} perchIndex={perchIndex} pose={butterflyPose} compact={compact} prunedIds={prunedIds} />)}
       </g>
      </g>
      {/* Removed growth: stem and leaves un-grow fast while the
          flower pops off below as a falling rose with drops.
          Nothing fades in place. */}
      {ghosts.map((ghost) => (
        <g
          key={ghost.key}
          aria-hidden="true"
          data-export-ignore="true"
          data-ghost="true"
          className="orphan-roses"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}
        >
          {ghost.scene.plants.filter((plant) => ghost.ids.has(plant.id)).map((plant) => (
            <g key={plant.id}>
              <PlantLayer plant={plant} theme={theme} rs={rs} layer="back" mode="ungrow" ambientPhase="idle" heads={false} compact={compact} />
              <PlantLayer plant={plant} theme={theme} rs={rs} layer="front" mode="ungrow" ambientPhase="idle" heads={false} compact={compact} />
            </g>
          ))}
          {ghost.scene.runners.filter((runner) => ghost.ids.has(runner.id)).map((runner) => (
            <g key={runner.id}>
              <Runner runner={runner} theme={theme} rs={rs} part="main" mode="ungrow" compact={compact} />
              <Runner runner={runner} theme={theme} rs={rs} part="front" mode="ungrow" compact={compact} />
            </g>
          ))}
          {/* Tails and links un-grow with the rest. They used to
              vanish in the same frame the letter left, while the
              runner beside them was still retracting. */}
          {ghost.scene.tails.filter((tail) => ghost.ids.has(tail.id)).map((tail) => (
            <g key={tail.id}>
              <path
                data-growth-id={tail.id}
                className="stem-retract"
                style={stemMotionStyle(rs, 'ungrow')}
                pathLength={1}
                d={tail.path}
                fill="none"
                {...stemPaint(rs, tail.stemWidth)}
                strokeLinecap="round"
              />
              {tail.cutBud && <Bud bud={tail.cutBud} theme={theme} rs={rs} direction={-1} mode="ungrow" delayOverride={0} />}
            </g>
          ))}
          {ghost.scene.links.filter((link) => ghost.ids.has(link.id)).map((link) => (
            <path
              key={link.id}
              data-growth-id={link.id}
              className="stem-retract"
              style={stemMotionStyle(rs, 'ungrow')}
              pathLength={1}
              d={link.path}
              fill="none"
              {...stemPaint(rs, link.stemWidth)}
              strokeLinecap="round"
            />
          ))}
        </g>
      ))}
      {/* Tall white caret after the last letter, dead centre when
          empty. Rendered last, above artwork and un-grow ghosts, so
          it is visible in every settled frame outside its blink.
          Hard blink, steady under reduced motion, never exported. */}
      {fallingRoses.map((rose) => (
        <g
          key={rose.id}
          aria-hidden="true"
          data-export-ignore="true"
          opacity={fallingOpacity(rose)}
          transform={rose.fit
            ? `translate(${f(rose.fit.tx)} ${f(rose.fit.ty)}) scale(${rose.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}
        >
          <Flower
            flower={{
              ...rose.flower,
              x: rose.x, y: rose.y, rotation: rose.rotation,
              diameter: rose.flower.diameter * fallingPopScale(rose),
            }}
            theme={theme}
            rs={rs}
            direction={-1}
            mode="still"
            compact={compact}
          />
        </g>
      ))}
      {popDrops.map((drop) => (
        <g
          key={drop.id}
          aria-hidden="true"
          data-export-ignore="true"
          data-pop-drop="true"
          opacity={popDropOpacity(drop)}
          transform={drop.fit
            ? `translate(${f(drop.fit.tx)} ${f(drop.fit.ty)}) scale(${drop.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}
        >
          <g transform={`translate(${f(drop.x)} ${f(drop.y)}) rotate(${f(drop.rotation)}) scale(${f(popDropScale(drop))})`}>
            {drop.petal ? (
              <path
                d={`M 0 ${f(-drop.size)} C ${f(drop.size * 0.85)} ${f(-drop.size * 0.35)}, ${f(drop.size * 0.7)} ${f(drop.size * 0.75)}, 0 ${f(drop.size)} C ${f(-drop.size * 0.7)} ${f(drop.size * 0.75)}, ${f(-drop.size * 0.85)} ${f(-drop.size * 0.35)}, 0 ${f(-drop.size)} Z`}
                fill={rs.flower}
                stroke={rs.flower}
                strokeWidth={0}
                    />
            ) : (
              <path
                d={`M 0 ${f(-drop.size * 1.15)} C ${f(drop.size * 0.62)} ${f(-drop.size * 0.1)}, ${f(drop.size * 0.48)} ${f(drop.size * 0.72)}, 0 ${f(drop.size * 0.88)} C ${f(-drop.size * 0.48)} ${f(drop.size * 0.72)}, ${f(-drop.size * 0.62)} ${f(-drop.size * 0.1)}, 0 ${f(-drop.size * 1.15)} Z`}
                fill={rs.contour}
                stroke={rs.flower}
                strokeWidth={0}
                    />
            )}
          </g>
        </g>
      ))}
      <BloomTapRipples ripples={tapRipples} rs={rs} />
      {!hideCaret && (showCaret ?? displayText.length === 0) && (
      <g
        aria-hidden="true"
        data-export-ignore="true"
        className="scene-fit"
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <rect
          className={caretDim ? 'stage-caret caret-dim' : caretStill ? 'stage-caret still' : 'stage-caret'}
          x={f(caretX)}
          y={f(caretY - TYPEFACES[typeface].capHeightEm * TYPEFACES[typeface].scale * 220 * 0.95)}
          width="2.2"
          height={f(TYPEFACES[typeface].capHeightEm * TYPEFACES[typeface].scale * 220 * 0.95)}
          fill={rs.text}
          opacity={caretDim ? 0.85 : 1}
        />
      </g>
      )}
      </>)}
    </svg>
  );
}));
