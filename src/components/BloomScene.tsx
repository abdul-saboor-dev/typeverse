import { forwardRef, useId, useRef } from 'react';
import {
  ASCENDER,
  BIRTH_TIMING,
  caretXFor,
  caretYFor,
  type AmbientPhase,
  type BloomScene as Scene,
  type BudSpec,
  type FlowerSpec,
  type LeafSpec,
  type PlantSystem,
  type RunnerNode,
  type RunnerSegment,
} from '../engine/scene';
import type { BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, type StyleMode, type StyleParams } from '../engine/styleModes';
import {
  fallingOpacity, fallingPopScale, popDropOpacity, popDropScale,
  type ButterflyPose, type FallingRose, type PopDrop,
} from '../engine/life';
import { X_HEIGHT } from '../engine/scene';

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
}

/** Resolved rendering for one style mode. Original is flat colour,
 * the other modes re-draw the same garden as stitches, thread,
 * ink or crayon without touching the scene model. */
interface RenderStyle {
  mode: StyleMode;
  params: StyleParams;
  uid: string;
  page: string;
  text: string;
  vine: string;
  flower: string;
  contour: string;
  vein: string;
  /** Stroke widths in local units. */
  threadW: number;
  penW: number;
  crayonW: number;
  stitchCell: number;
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
): RenderStyle {
  const unit = 139 / Math.max(0.2, fitScale);
  const base: RenderStyle = {
    mode, params, uid,
    page: theme.page, text: theme.text, vine: theme.vine,
    flower: theme.flower, contour: theme.contour,
    vein: shade(theme.vine, 0.45),
    // Intensity multipliers keep min, default and max clearly
    // apart on screen. At the raw fraction the Thread and Pen
    // sliders moved by about a pixel end to end and read as dead.
    threadW: params.tw * unit * 1.55,
    penW: params.pw * unit * 1.7,
    crayonW: params.crw * unit * 1.35,
    stitchCell: (X_HEIGHT / params.spx) * 1.55,
  };
  if (mode === 'crayon') {
    // Crayon at its lightest weight still reads bright: white type
    // and red-orange roses on dark stages, full opacity.
    const darkStage = shade(theme.page, 1).match(/\d+/g)
      ?.reduce((sum, channel) => sum + Number(channel), 0) ?? 0;
    if (darkStage < 330) {
      base.text = '#ffffff';
      base.flower = '#ff4b24';
      base.contour = '#fff3e8';
    }
  }
  // Ink keeps the selected palette ground and ink colours. Only
  // the drawing language changes: hatched type, contour roses and
  // sparse ruled lines over the palette stage.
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
    case 'thread':
      return {
        stroke: rs.vine, strokeWidth: rs.threadW,
        // Paths carry pathLength 1, so dashes are fractions.
        strokeDasharray: '0.05 0.032',
      };
    case 'ink':
      return { stroke: rs.vine, strokeWidth: rs.penW * 0.82, strokeDasharray: undefined };
    case 'crayon':
      return { stroke: rs.vine, strokeWidth: rs.crayonW * 0.82, strokeDasharray: undefined };
    default:
      return { stroke: rs.vine, strokeWidth: width, strokeDasharray: undefined };
  }
}

const f = (n: number) => n.toFixed(1);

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

function Flower({ flower, theme, rs, direction, mode, ambientPhase = 'idle', ambientExtra = false, delayOverride, compact = false }: {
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
  const ambientScale = ambientExtra ? (ambientOn ? 1 : 0.01) : ambientOn ? 1.05 : 1;
  const ambientMs = ambientPhase === 'bloom' ? 5500 : ambientPhase === 'wither' ? 6000 : 900;
  const radius = flower.diameter / 2;
  // Broken uneven arcs only: a wavy scallop line near the edge and
  // partial spiral arcs winding in. Never complete rings.
  const arcs = flower.contours;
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
        style={{
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
          animationDelay: mode === 'grow' && birthDelay ? `${birthDelay}ms` : undefined,
        }}
      >
        <path
          d={flowerPath(flower, compact)}
          fill={
            rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)`
            : rs.mode === 'thread' || rs.mode === 'ink' ? 'none'
            : rs.mode === 'crayon' ? rs.flower
            : theme.flower
          }
          fillOpacity={1}
          stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)` : rs.mode === 'thread' || rs.mode === 'ink' || rs.mode === 'crayon' ? rs.flower : 'none'}
          strokeWidth={rs.mode === 'cross-stitch' ? rs.stitchCell * 0.72 : rs.mode === 'thread' ? rs.threadW : rs.mode === 'ink' ? rs.penW : rs.crayonW * 1.15}
          strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.6} ${rs.threadW * 1.7}` : undefined}
          filter={rs.mode === 'crayon' ? `url(#${rs.uid}-rough)` : undefined}
        />
        {/* Thread fills the rose with concentric running-stitch
            rings. Crayon fills with saturated scribble layers. */}
        {(rs.mode === 'thread' || rs.mode === 'crayon' || rs.mode === 'ink') && [0.8, 0.6, 0.4, 0.22].map((scale) => (
          <path
            key={scale}
            d={flowerPath(flower, compact)}
            transform={`scale(${scale})`}
            fill="none"
            stroke={rs.flower}
            strokeOpacity={rs.mode === 'crayon' ? 0.62 : rs.mode === 'ink' ? 0.88 : 0.92}
            strokeWidth={rs.mode === 'thread' ? rs.threadW * 0.86 : rs.mode === 'ink' ? rs.penW * 0.95 : rs.crayonW * 1.2}
            strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.4} ${rs.threadW * 1.55}` : undefined}
            filter={rs.mode === 'crayon' ? `url(#${rs.uid}-rough)` : undefined}
          />
        ))}
        {/* Contours lead the ambient bloom slightly. */}
        <g
          data-ambient="true"
          fill="none"
          stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-contour)`
            : rs.mode === 'thread' || rs.mode === 'ink' ? rs.flower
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
              style={mode === 'grow' ? { animationDelay: `${birthDelay + BIRTH_TIMING.contourDelayMs + i * BIRTH_TIMING.contourStaggerMs}ms` } : undefined}
              d={innerArc(radius * arc.r, arc.start, arc.sweep, radius * arc.cx, radius * arc.cy, arc.wavy)}
              strokeWidth={
                rs.mode === 'cross-stitch' ? Math.max(2.2, rs.stitchCell * 0.62)
                : rs.mode === 'thread' ? rs.threadW * 0.8
                : rs.mode === 'ink' ? rs.penW
                : rs.mode === 'crayon' ? rs.crayonW * 1.35
                : Math.max(0.9, radius * 0.024)
              }
              strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.2} ${rs.threadW * 1.5}`
                : undefined}
            />
          ))}
        </g>
      </g>
      </g>
    </g>
  );
}

function LeafShape({ length, theme, rs, compact = false, phase = 0 }: { length: number; theme: BackgroundTheme; rs: RenderStyle; compact?: boolean; phase?: number }) {
  const l = length;
  // Broad pointed blade, widest below the middle, so leaves read
  // as leaves on the vine and not blue spikes.
  // Compact leaves are slender willow blades, width and tip bend
  // seeded by phase so pairs never mirror as paddles.
  const w = l * (compact ? 0.105 + 0.03 * (0.5 + 0.5 * Math.sin(phase)) : 0.19);
  const bend = compact ? Math.sin(phase * 1.7) * l * 0.07 : 0;
  return (
    <>
      {/* Flat vine colour with one hairline centre vein cut in the
          stage colour, so no extra navy hue enters the palette. */}
      <path
        d={`M 0 0 C ${f(-w * 0.95)} ${f(-l * 0.16)}, ${f(-w * 1.05)} ${f(-l * 0.42)}, ${f(-w * 0.55)} ${f(-l * 0.76)} C ${f(-w * 0.3)} ${f(-l * 0.92)}, ${f(-w * 0.08)} ${f(-l * 0.97)}, ${f(w * 0.22 + bend)} ${f(-l)} C ${f(w * 0.34)} ${f(-l * 0.9)}, ${f(w * 0.55)} ${f(-l * 0.74)}, ${f(w * 0.92)} ${f(-l * 0.44)} C ${f(w * 1.0)} ${f(-l * 0.2)}, ${f(w * 0.8)} ${f(-l * 0.06)}, 0 0 Z`}
        fill={
          rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-vine)`
          : rs.mode === 'thread' || rs.mode === 'ink' ? 'none'
          : rs.mode === 'crayon' ? rs.vine
          : theme.vine
        }
        fillOpacity={1}
        stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-vine)` : rs.mode === 'thread' || rs.mode === 'ink' || rs.mode === 'crayon' ? rs.vine : 'none'}
        strokeWidth={rs.mode === 'cross-stitch' ? rs.stitchCell * 0.62 : rs.mode === 'thread' ? rs.threadW : rs.mode === 'ink' ? rs.penW : rs.crayonW * 0.72}
        strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.4} ${rs.threadW * 1.6}` : undefined}
      />
      <path
        d={`M 0 ${f(-l * 0.08)} C ${f(l * 0.02 + bend * 0.3)} ${f(-l * 0.38)}, ${f(l * 0.045 + bend * 0.7)} ${f(-l * 0.68)}, ${f(l * 0.055 + bend)} ${f(-l * 0.92)}`}
        fill="none"
        stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-contour)` : rs.mode === 'thread' || rs.mode === 'crayon' ? rs.contour : rs.vein}
        strokeWidth={rs.mode === 'cross-stitch' ? Math.max(1.8, rs.stitchCell * 0.5)
          : rs.mode === 'thread' ? rs.threadW * 0.8
          : Math.max(1.2, l * 0.024)}
        strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.2} ${rs.threadW * 1.5}`
          : undefined}
        strokeLinecap="round"
      />
    </>
  );
}

function Leaf({ leaf, theme, rs, mode = 'still', delayOverride, compact = false }: {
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
        style={mode === 'grow' ? { animationDelay: `${delayOverride ?? leaf.delay}ms` } : undefined}
      >
        <LeafShape length={leaf.length * (compact ? 0.84 + 0.18 * (0.5 + 0.5 * Math.cos(leaf.phase)) : 1)} theme={theme} rs={rs} compact={compact} phase={leaf.phase} />
      </g>
    </g>
  );
}

function Bud({ bud, theme, rs, direction, mode, delayOverride }: {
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
        style={{
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
          animationDelay: mode === 'grow' && delayOverride ? `${delayOverride}ms` : undefined,
        }}
      >
        {/* Plain bud: small scalloped teardrop, no contours. */}
        <path
          d={`M ${f(l * 0.04)} ${f(l * 0.36)} C ${f(-l * 0.46)} ${f(l * 0.12)}, ${f(-l * 0.48)} ${f(-l * 0.14)}, ${f(-l * 0.34)} ${f(-l * 0.36)} C ${f(-l * 0.26)} ${f(-l * 0.55)}, ${f(-l * 0.08)} ${f(-l * 0.42)}, ${f(l * 0.07)} ${f(-l * 0.64)} C ${f(l * 0.14)} ${f(-l * 0.46)}, ${f(l * 0.24)} ${f(-l * 0.5)}, ${f(l * 0.29)} ${f(-l * 0.3)} C ${f(l * 0.36)} ${f(-l * 0.1)}, ${f(l * 0.32)} ${f(l * 0.16)}, ${f(l * 0.04)} ${f(l * 0.36)} Z`}
          fill={
            rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)`
            : rs.mode === 'thread' || rs.mode === 'ink' ? 'none'
            : rs.flower
          }
          fillOpacity={1}
          stroke={rs.mode === 'cross-stitch' ? `url(#${rs.uid}-stitch-flower)` : rs.mode === 'thread' || rs.mode === 'ink' || rs.mode === 'crayon' ? rs.flower : 'none'}
          strokeWidth={rs.mode === 'cross-stitch' ? rs.stitchCell * 0.62 : rs.mode === 'thread' ? rs.threadW : rs.mode === 'ink' ? rs.penW : rs.crayonW}
          strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.4} ${rs.threadW * 1.6}` : undefined}
        />
      </g>
    </g>
  );
}

function PlantLayer({ plant, theme, rs, layer, mode, ambientPhase, birthStartIndex = 0, heads = true, compact = false }: {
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
}) {
  const showBack = layer === 'back';
  const showFront = layer === 'front';
  // Vines draw first, leaves unfold next, roses bloom last with a
  // per-letter delay measured from the newest growth.
  const roseDelay = 700 + Math.max(0, plant.characterIndex - birthStartIndex) * 130;
  const stemClass = mode === 'grow' ? 'stem-draw' : mode === 'ungrow' ? 'stem-retract' : undefined;
  return (
    <g data-growth-id={plant.id} transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
      <g
        className="plant-sway"
        style={{
          animationDuration: `${plant.swayDuration}s`,
          animationDelay: `${-plant.phase}s`,
        }}
      >
        {showBack && (
          <>
            {/* Stems draw along their path over about 190ms, fast
                enough to look complete almost immediately, slow
                enough to feel grown rather than pasted. */}
            {!plant.stemFrontPath && <path
              className={stemClass}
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
  );
}

function RunnerNodeMark({ node, theme, rs, mode, compact = false }: { node: RunnerNode; theme: BackgroundTheme; rs: RenderStyle; mode: GrowthMode; compact?: boolean }) {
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
      />
    );
  }
  return (
    <Leaf
      compact={compact}
      mode={mode}
      theme={theme}
      rs={rs}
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
}

function Runner({ runner, theme, rs, part, mode, compact = false }: {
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
  return (
    <g>
      {showMain && !runner.frontPath && (
        <path
          data-growth-id={runner.id}
          className={stemClass}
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
          pathLength={1}
          d={runner.frontPath}
          fill="none"
          {...stemPaint(rs, runner.stemWidth)}
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

/** Original butterfly, top-down: two wings either side of a slim
 * body, wing openness driven by the flight simulation so flap
 * rate, glide and perch open-close all read in the pose. Heading
 * and bank come from velocity. Never exported. */
function Butterfly({ scene, theme, rs, perchIndex, pose, compact = false }: {
  scene: Scene;
  theme: BackgroundTheme;
  rs: RenderStyle;
  perchIndex: number;
  pose?: ButterflyPose | null;
  compact?: boolean;
}) {
  const b = scene.butterfly;
  const perch = b?.perches[perchIndex % Math.max(1, b.perches.length)] ?? { x: 0, y: -160 };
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
    : rs.mode === 'thread' || rs.mode === 'ink' ? 'none'
    : visitor ? rs.vine : rs.flower;
  const wingAltFill = rs.mode === 'cross-stitch'
    ? `url(#${rs.uid}-stitch-${visitor ? 'flower' : 'vine'})`
    : rs.mode === 'thread' || rs.mode === 'ink' ? 'none'
    : visitor ? rs.flower : rs.vine;
  const wingStroke = rs.mode === 'thread' || rs.mode === 'ink' || rs.mode === 'crayon'
    ? rs.flower : 'none';
  const wingStrokeWidth = rs.mode === 'thread' ? rs.threadW
    : rs.mode === 'ink' ? rs.penW : rs.crayonW;
  const wingDash = rs.mode === 'thread'
    ? `${rs.threadW * 2.4} ${rs.threadW * 1.6}` : undefined;
  const eye = rs.contour;
  const wingScale = 0.3 + live.wingOpen * 0.7;
  return (
    <g aria-hidden="true" data-export-ignore="true" data-butterfly={live.role} data-butterfly-mode={live.mode}>
      <g
        style={{
          transform: `translate(${f(live.x)}px, ${f(live.y)}px) rotate(${f(live.angle + 90)}deg) skewX(${f(live.bank * 0.35)}deg) scale(${(b?.scale ?? 0.78) * (visitor ? 0.86 : 1) * (compact ? 0.78 : 1)})`,
        }}
      >
        <g style={{ transform: `scale(${f(wingScale)}, 1)`, transformOrigin: '0 0' }}>
          <path d="M 0 -4 C -16 -30, -42 -38, -46 -24 C -49 -12, -24 2, -2 4 Z"
            fill={wingFill} fillOpacity={rs.mode === 'crayon' ? 0.82 : 1}
            stroke={wingStroke} strokeWidth={wingStrokeWidth} strokeDasharray={wingDash}
            filter={rs.mode === 'crayon' ? `url(#${rs.uid}-rough)` : undefined} />
          <path d="M -2 4 C -22 2, -38 12, -34 24 C -30 34, -10 22, -1 10 Z"
            fill={wingAltFill} fillOpacity={rs.mode === 'crayon' ? 0.72 : 0.92}
            stroke={rs.mode === 'thread' || rs.mode === 'ink' ? rs.vine : wingStroke}
            strokeWidth={wingStrokeWidth} strokeDasharray={wingDash}
            filter={rs.mode === 'crayon' ? `url(#${rs.uid}-rough)` : undefined} />
          <circle cx="-30" cy="-20" r={compact ? 3 : 4} fill={eye} />
        </g>
        <g style={{ transform: `scale(${f(wingScale)}, 1)`, transformOrigin: '0 0' }}>
          <path d="M 0 -4 C 16 -30, 42 -38, 46 -24 C 49 -12, 24 2, 2 4 Z"
            fill={wingFill} fillOpacity={rs.mode === 'crayon' ? 0.82 : 1}
            stroke={wingStroke} strokeWidth={wingStrokeWidth} strokeDasharray={wingDash}
            filter={rs.mode === 'crayon' ? `url(#${rs.uid}-rough)` : undefined} />
          <path d="M 2 4 C 22 2, 38 12, 34 24 C 30 34, 10 22, 1 10 Z"
            fill={wingAltFill} fillOpacity={rs.mode === 'crayon' ? 0.72 : 0.92}
            stroke={rs.mode === 'thread' || rs.mode === 'ink' ? rs.vine : wingStroke}
            strokeWidth={wingStrokeWidth} strokeDasharray={wingDash}
            filter={rs.mode === 'crayon' ? `url(#${rs.uid}-rough)` : undefined} />
          <circle cx="30" cy="-20" r={compact ? 3 : 4} fill={eye} />
        </g>
        <ellipse cx="0" cy="2" rx="3.4" ry="17" fill={rs.mode === 'thread' || rs.mode === 'ink' ? 'none' : rs.vine}
          stroke={rs.vine} strokeWidth={rs.mode === 'ink' ? rs.penW : 1.4} strokeDasharray={wingDash} />
        <circle cx="0" cy="-15" r="4.4" fill={rs.vine} />
        <path d="M -1 -18 C -8 -28, -14 -32, -20 -34 M 1 -18 C 8 -28, 14 -32, 20 -34" fill="none" stroke={rs.vine} strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
  );
}

export const BloomScene = forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, stillIds, ghosts, displayText, viewBox, fit, exportFit, caretStill, ambientPhase, ambientCycle, perchIndex, hideCaret, showCaret, styleMode = 'original', styleParams = DEFAULT_STYLE_PARAMS, butterflyPose, butterflyPoses, fallingRoses = [], popDrops = [], caretDim, birthStartIndex = 0 },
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
  const rs = resolveRenderStyle(theme, styleMode, styleParams, uid, fit.scale);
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
    <path d={`M ${f(rs.stitchCell * 0.16)} ${f(rs.stitchCell * 0.16)} L ${f(rs.stitchCell * 0.84)} ${f(rs.stitchCell * 0.84)} M ${f(rs.stitchCell * 0.84)} ${f(rs.stitchCell * 0.16)} L ${f(rs.stitchCell * 0.16)} ${f(rs.stitchCell * 0.84)}`}
      stroke={color} strokeWidth={Math.max(0.9, rs.stitchCell * 0.3)} strokeLinecap="round" fill="none" />
  );

  return (
    <svg
      ref={setSvgRef}
      className="bloom-svg"
      data-compact={compact || undefined}
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={displayText ? `Garden spelling ${displayText}` : 'Empty garden, type a word'}
      xmlns="http://www.w3.org/2000/svg"
      style={rs.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' } : undefined}
    >
      <defs>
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
        {/* Pen weight drives hatch density as well as line width:
            heavier pen, tighter and bolder scribble fill. */}
        <pattern id={`${uid}-hatch`} width={Math.max(2.6, 5.4 - rs.penW * 0.72)} height={Math.max(2.6, 5.4 - rs.penW * 0.72)} patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <path d={`M 0 0 L 0 ${Math.max(2.6, 5.4 - rs.penW * 0.72)}`} stroke={rs.text} strokeWidth={rs.penW * 0.8} />
        </pattern>
        <filter id={`${uid}-rough`} x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.max(1.2, (rs.mode === 'ink' ? rs.penW : rs.crayonW) * 1.25)} />
        </filter>
      </defs>
      <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={rs.page} />
      {rs.mode === 'cross-stitch' && (
        <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={`url(#${uid}-aida)`} />
      )}
      {rs.mode === 'ink' && (
        <>
          {/* Notebook ruling every 122px over the selected palette
              ground: eight faint lines and one red margin. */}
          {Array.from(
            { length: Math.max(1, Math.floor(viewBox.height / 122)) },
            (_, i) => viewBox.y + 122 * (i + 1),
          ).filter((y) => y < viewBox.y + viewBox.height).map((y) => (
            <line key={y} x1={viewBox.x} y1={y} x2={viewBox.x + viewBox.width} y2={y}
              stroke={rs.text} strokeOpacity="0.16" strokeWidth="1.2" />
          ))}
          <line x1={viewBox.x + Math.min(135, viewBox.width * 0.12)} y1={viewBox.y}
            x2={viewBox.x + Math.min(135, viewBox.width * 0.12)} y2={viewBox.y + viewBox.height}
            stroke="#d66a5e" strokeOpacity="0.78" strokeWidth="2" />
        </>
      )}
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
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} rs={rs} layer="back" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} birthStartIndex={birthStartIndex} compact={compact} />
          ))}
        </g>
        {/* One text element per glyph so uppercase can squash
            vertically in mixed case while lowercase keeps the
            tall Didone x-height. Condense transitions with the
            recentring glide, never a scale jump. */}
        {scene.anchors.map((anchor) => {
          const isCap = /[\p{Lu}0-9]/u.test(anchor.char);
          const glyphY = isCap ? fit.capSquash : 1;
          const glyph = anchor.char === ' ' ? '\u00A0' : anchor.char;
          const common = {
            className: 'scene-text',
            fontFamily: "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif",
            fontSize: scene.fontSize,
            // Sturdier serif: weight 500 thickens the horizontals
            // and hairlines at stage scale.
            fontWeight: 500,
            textAnchor: 'middle' as const,
          };
          const transform = `translate(${f(anchor.x)}px, ${f(anchor.y)}px) scale(${fit.condense}, ${glyphY})`;
          if (rs.mode === 'crayon') {
            return (
              <g key={`${anchor.index}-${anchor.char}`} aria-hidden="true" style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
                <text {...common} x={-1.6} y={1.1} fill={rs.text} stroke={rs.text}
                  strokeWidth={rs.crayonW * 1.5} opacity="0.58" filter={`url(#${uid}-rough)`}>{glyph}</text>
                <text {...common} x={0.8} y={-0.6} fill={rs.text} stroke={rs.text}
                  strokeWidth={rs.crayonW * 0.9} opacity="1" filter={`url(#${uid}-rough)`}>{glyph}</text>
              </g>
            );
          }
          if (rs.mode === 'thread') {
            return (
              <text
                key={`thread-${anchor.index}-${anchor.char}`}
                aria-hidden="true"
                {...common}
                className="scene-text thread-letter"
                fill="none"
                stroke={rs.text}
                strokeWidth={rs.threadW * 0.92}
                strokeDasharray={`${rs.threadW * 2.5} ${rs.threadW * 1.55}`}
                style={{
                  transform,
                  transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)',
                  animationDelay: `${350 + Math.max(0, anchor.index - birthStartIndex) * 90}ms`,
                }}
              >
                {glyph}
              </text>
            );
          }
          if (rs.mode === 'ink') {
            return (
              <text key={`${anchor.index}-${anchor.char}`} aria-hidden="true" {...common}
                fill={`url(#${uid}-hatch)`} stroke={rs.text} strokeWidth={rs.penW * 0.72}
                style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>{glyph}</text>
            );
          }
          const paint = rs.mode === 'cross-stitch'
            ? { fill: `url(#${uid}-stitch-text)`, stroke: `url(#${uid}-stitch-text)`, strokeWidth: rs.stitchCell * 0.58, strokeDasharray: undefined }
            : { fill: rs.text, stroke: 'none', strokeWidth: 0, strokeDasharray: undefined };
          return (
            <text
              key={`${anchor.index}-${anchor.char}`}
              aria-hidden="true"
              {...common}
              {...paint}
              style={{
                transform,
                transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)',
              }}
            >
              {glyph}
            </text>
          );
        })}
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-front`} runner={runner} theme={theme} rs={rs} part="front" compact={compact} mode={stillIds.has(runner.id) ? 'still' : 'grow'} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-front`} plant={plant} theme={theme} rs={rs} layer="front" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} birthStartIndex={birthStartIndex} compact={compact} />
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
                animationDelay: `${drop.delay}s`,
                animationDuration: `${drop.duration}s`,
                ['--drop-drift' as string]: `${drop.drift}px`,
              }}
              d={`M ${f(drop.x)} ${f(drop.y - drop.size)} C ${f(drop.x + drop.size * 0.62)} ${f(drop.y + drop.size * 0.2)}, ${f(drop.x + drop.size * 0.4)} ${f(drop.y + drop.size)}, ${f(drop.x)} ${f(drop.y + drop.size)} C ${f(drop.x - drop.size * 0.4)} ${f(drop.y + drop.size)}, ${f(drop.x - drop.size * 0.62)} ${f(drop.y + drop.size * 0.2)}, ${f(drop.x)} ${f(drop.y - drop.size)} Z`}
              fill={rs.flower}
            />
          ))}
        </g>
        {butterflyPoses
          ? butterflyPoses.map((pose) => (
            <Butterfly key={pose.role} scene={scene} theme={theme} rs={rs} perchIndex={perchIndex} pose={pose} compact={compact} />
          ))
          : <Butterfly scene={scene} theme={theme} rs={rs} perchIndex={perchIndex} pose={butterflyPose} compact={compact} />}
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
                fill={rs.mode === 'thread' || rs.mode === 'ink' ? 'none' : rs.flower}
                stroke={rs.flower}
                strokeWidth={rs.mode === 'thread' ? rs.threadW : rs.mode === 'ink' ? rs.penW : 0}
                strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.2} ${rs.threadW * 1.5}` : undefined}
              />
            ) : (
              <path
                d={`M 0 ${f(-drop.size * 1.15)} C ${f(drop.size * 0.62)} ${f(-drop.size * 0.1)}, ${f(drop.size * 0.48)} ${f(drop.size * 0.72)}, 0 ${f(drop.size * 0.88)} C ${f(-drop.size * 0.48)} ${f(drop.size * 0.72)}, ${f(-drop.size * 0.62)} ${f(-drop.size * 0.1)}, 0 ${f(-drop.size * 1.15)} Z`}
                fill={rs.mode === 'thread' || rs.mode === 'ink' ? 'none' : rs.contour}
                stroke={rs.flower}
                strokeWidth={rs.mode === 'thread' ? rs.threadW : rs.mode === 'ink' ? rs.penW : 0}
                strokeDasharray={rs.mode === 'thread' ? `${rs.threadW * 2.2} ${rs.threadW * 1.5}` : undefined}
              />
            )}
          </g>
        </g>
      ))}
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
          y={f(caretY - ASCENDER * 0.62)}
          width="2.2"
          height={f(ASCENDER * 0.62)}
          fill={rs.text}
          opacity={caretDim ? 0.85 : 1}
        />
      </g>
      )}
    </svg>
  );
});
