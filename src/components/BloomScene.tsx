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
import { isLightColour, relativeLuminance, themedGarden, artworkSeparation, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, crayonSaturate, crayonWidth, paintScale, type StyleMode, type StyleParams } from '../engine/styleModes';
import { TYPEFACES, type TypefaceId } from '../engine/typefaces';
import {
  fallingOpacity, fallingPopScale, popDropOpacity, popDropScale,
  type ButterflyPose, type FallingRose, type PopDrop,
} from '../engine/life';
import { X_HEIGHT } from '../engine/scene';
import { QUALITY_PROFILES, thinParticles, type QualityProfile } from '../engine/quality';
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
}

/** Resolved crayon rendering: solid wax redraws the same
 * garden without touching the scene model. */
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
  sepal: string;
  rim: string;
  shadow: string;
  shadowOpacity: number;
  vein: string;
  fitScale: number;
  /** Stroke widths in local units. */
  crayonW: number;
  quality: QualityProfile;
  controls: BloomMotion;
}

function mixColour(a: string, b: string, amount: number): string {
  const parse = (hex: string) => Number.parseInt(hex.slice(1), 16);
  const va = parse(a); const vb = parse(b);
  if (!Number.isFinite(va) || !Number.isFinite(vb)) return a;
  const channel = (shift: number) => Math.round(
    ((va >> shift) & 255) * (1 - amount) + ((vb >> shift) & 255) * amount,
  );
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}`;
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
    // Sepals stay recognisably green on every palette, even the
    // blue-vine signatures, tinted toward the palette leaf.
    sepal: crayonSaturate(mixColour(theme.leaf, '#276b45', 0.82)),
    ...artworkSeparation(theme),
    vein: shade(theme.leaf, 0.5),
    fitScale,
    crayonW: crayonWidth(params.crw, fitScale),
    quality,
    controls,
  };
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
  return base;
}

function stemPaint(rs: RenderStyle, width: number) {
  // Elegant hairline vine: the old flat 0.72 crayon width made
  // every stem, branch and tendril one thick blue rope tangling
  // over the glyphs. Width now follows the authored stem width.
  return {
    stroke: rs.vine,
    strokeWidth: rs.crayonW * 0.3 * Math.max(0.55, Math.min(1.15, width / 3.4)),
    strokeDasharray: undefined,
    strokeOpacity: 0.92,
  };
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
interface LobePoint { x: number; y: number; angle: number; r: number }

/** Seeded peak and valley points around a head, shared by the
 * silhouette and the petal layer so petals always land on the
 * lobes that shape the outline. */
function lobePoints(flower: FlowerSpec, compact = false): LobePoint[] {
  const radius = flower.diameter / 2;
  const count = flower.lobes.length;
  const peakAngle = (i: number) =>
    (i / count) * Math.PI * 2 - Math.PI / 2 + flower.lobes[i].jitter;
  return flower.lobes.flatMap((lobe, i) => {
    const angle = peakAngle(i);
    const nextAngle = peakAngle((i + 1) % count) + (i === count - 1 ? Math.PI * 2 : 0);
    const valleyAngle = angle + (nextAngle - angle) * 0.52;
    // Compact stage: damp the seeded extremes toward round. At
    // phone scale the full spread flattened into square blobs.
    const peak = compact ? 0.9 + (lobe.radius - 0.95) * 0.42 : lobe.radius;
    const valley = compact
      ? 0.84 + (lobe.radius * lobe.valley - 0.84) * 0.45
      : lobe.radius * lobe.valley;
    return [
      { x: Math.cos(angle) * radius * peak, y: Math.sin(angle) * radius * peak, angle, r: peak },
      { x: Math.cos(valleyAngle) * radius * valley, y: Math.sin(valleyAngle) * radius * valley, angle: valleyAngle, r: valley },
    ];
  });
}

function flowerPath(flower: FlowerSpec, compact = false): string {
  const points = lobePoints(flower, compact);
  // Quadratic spline through lobe midpoints with shallow valleys:
  // a soft scalloped cloud wider than tall. No corner ever forms
  // because the curve only approaches each peak, never lands on it.
  const mid = (a: LobePoint, b: LobePoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(points[points.length - 1], points[0]);
  let path = `M ${f(start.x)} ${f(start.y)}`;
  for (let i = 0; i < points.length; i += 1) {
    const control = points[i];
    const end = mid(points[i], points[(i + 1) % points.length]);
    path += ` Q ${f(control.x)} ${f(control.y)} ${f(end.x)} ${f(end.y)}`;
  }
  return `${path} Z`;
}

/** Layered cup petals, one per lobe. Each petal is a scoop:
 * rounded tip on the lobe peak, sides falling to the valleys,
 * and a concave inner edge bowing toward the centre, so the
 * head reads as an open flower at a glance. The inner edge
 * stops well short of the centre and curves, so petals never
 * read as citrus slices. Shade and lit petals alternate, an
 * inner ring half a step round folds toward the heart, and a
 * deep hairline traces each inner edge to define the layers.
 * Combined paths keep the node budget flat at every tier. */
function petalPaths(flower: FlowerSpec, compact = false): {
  shade: string; lit: string; inner: string; edge: string;
} {
  const radius = flower.diameter / 2;
  const points = lobePoints(flower, compact);
  const count = flower.lobes.length;
  const step = (Math.PI * 2) / count;
  const polar = (angle: number, r: number) => ({
    x: Math.cos(angle) * radius * r,
    y: Math.sin(angle) * radius * r,
  });
  const petal = (i: number, scale: number, turn: number) => {
    const peak = points[i * 2];
    const valleyNext = points[i * 2 + 1];
    const valleyPrev = points[(i * 2 - 1 + points.length) % points.length];
    const a = peak.angle + turn;
    const tip = polar(a, peak.r * 1.05 * scale);
    const notchL = polar(valleyPrev.angle + turn, valleyPrev.r * 0.84 * scale);
    const notchR = polar(valleyNext.angle + turn, valleyNext.r * 0.84 * scale);
    // Shoulder controls bow the petal sides outward so the tip
    // is a rounded cup lip, never a square corner or a point.
    const shoulderL = polar(a - step * 0.34, peak.r * 1.0 * scale);
    const shoulderR = polar(a + step * 0.34, peak.r * 1.0 * scale);
    // Concave inner edge: the cup opening. It dips toward the
    // centre at the petal middle and rises at the sides, the
    // curve that makes overlapping petals readable.
    const innerMid = polar(a, peak.r * 0.47 * scale);
    const innerL = polar(a - step * 0.3, peak.r * 0.6 * scale);
    const innerR = polar(a + step * 0.3, peak.r * 0.6 * scale);
    const body = `M ${f(notchL.x)} ${f(notchL.y)}`
      + ` C ${f(shoulderL.x)} ${f(shoulderL.y)}, ${f(shoulderL.x)} ${f(shoulderL.y)}, ${f(tip.x)} ${f(tip.y)}`
      + ` C ${f(shoulderR.x)} ${f(shoulderR.y)}, ${f(shoulderR.x)} ${f(shoulderR.y)}, ${f(notchR.x)} ${f(notchR.y)}`
      + ` Q ${f(innerR.x)} ${f(innerR.y)} ${f(innerMid.x)} ${f(innerMid.y)}`
      + ` Q ${f(innerL.x)} ${f(innerL.y)} ${f(notchL.x)} ${f(notchL.y)} Z`;
    const edge = `M ${f(notchR.x)} ${f(notchR.y)}`
      + ` Q ${f(innerR.x)} ${f(innerR.y)} ${f(innerMid.x)} ${f(innerMid.y)}`
      + ` Q ${f(innerL.x)} ${f(innerL.y)} ${f(notchL.x)} ${f(notchL.y)}`;
    return { body, edge };
  };
  const shade: string[] = [];
  const lit: string[] = [];
  const inner: string[] = [];
  const edge: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const outer = petal(i, 1, 0);
    (i % 2 === 0 ? shade : lit).push(outer.body);
    edge.push(outer.edge);
    // Inner ring half a step round and smaller, folding toward
    // the heart over the outer petals.
    const folded = petal(i, 0.6, step / 2);
    inner.push(folded.body);
  }
  return {
    shade: shade.join(' '), lit: lit.join(' '),
    inner: inner.join(' '), edge: edge.join(' '),
  };
}

/** Sepal cup where the stem meets the head: five pointed green
 * sepals fanning past the silhouette on the stem side, tips
 * clearly visible, so the head grows out of the vine instead
 * of floating on it. One combined path at every tier. */
function sepalPath(flower: FlowerSpec, direction: -1 | 1): string {
  const radius = flower.diameter / 2;
  const attach = direction === -1 ? Math.PI / 2 : -Math.PI / 2;
  return [-0.95, -0.48, 0, 0.48, 0.95].map((spread) => {
    const angle = attach + spread;
    const tipR = radius * (spread === 0 ? 1.1 : Math.abs(spread) < 0.6 ? 1.06 : 1.0);
    const baseR = radius * 0.34;
    const width = radius * 0.44;
    const tip = { x: Math.cos(angle) * tipR, y: Math.sin(angle) * tipR };
    const base = { x: Math.cos(angle) * baseR, y: Math.sin(angle) * baseR };
    const perp = angle + Math.PI / 2;
    const left = { x: base.x + Math.cos(perp) * width, y: base.y + Math.sin(perp) * width };
    const right = { x: base.x - Math.cos(perp) * width, y: base.y - Math.sin(perp) * width };
    const midL = {
      x: Math.cos(angle - 0.13) * radius * 0.88,
      y: Math.sin(angle - 0.13) * radius * 0.88,
    };
    const midR = {
      x: Math.cos(angle + 0.13) * radius * 0.88,
      y: Math.sin(angle + 0.13) * radius * 0.88,
    };
    return `M ${f(left.x)} ${f(left.y)} Q ${f(midL.x)} ${f(midL.y)} ${f(tip.x)} ${f(tip.y)} Q ${f(midR.x)} ${f(midR.y)} ${f(right.x)} ${f(right.y)} Q ${f(base.x)} ${f(base.y)} ${f(left.x)} ${f(left.y)} Z`;
  }).join(' ');
}

/** Front calyx lip: a small green cup overlapping the stem
 * side of the head, three scalloped points, so the sepal cup
 * reads from the front and not only as tips behind. */
function calyxPath(flower: FlowerSpec, direction: -1 | 1): string {
  const radius = flower.diameter / 2;
  const attach = direction === -1 ? Math.PI / 2 : -Math.PI / 2;
  const polar = (angle: number, r: number) => ({
    x: Math.cos(angle) * radius * r,
    y: Math.sin(angle) * radius * r,
  });
  const left = polar(attach - 0.6, 0.74);
  const right = polar(attach + 0.6, 0.74);
  const tipL = polar(attach - 0.34, 0.9);
  const tipM = polar(attach, 0.94);
  const tipR = polar(attach + 0.34, 0.9);
  const dipL = polar(attach - 0.17, 0.72);
  const dipR = polar(attach + 0.17, 0.72);
  const base = polar(attach, 0.66);
  return `M ${f(left.x)} ${f(left.y)}`
    + ` Q ${f(tipL.x)} ${f(tipL.y)} ${f(dipL.x)} ${f(dipL.y)}`
    + ` Q ${f(tipM.x)} ${f(tipM.y)} ${f(dipR.x)} ${f(dipR.y)}`
    + ` Q ${f(tipR.x)} ${f(tipR.y)} ${f(right.x)} ${f(right.y)}`
    + ` Q ${f(base.x)} ${f(base.y)} ${f(left.x)} ${f(left.y)} Z`;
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
  const petals = petalPaths(flower, compact);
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
        {rs.quality.tier !== 'low' && <path
          data-artwork-shadow="true"
          d={headPath}
          transform={`translate(${f(radius * 0.07)} ${f(radius * 0.1)}) scale(0.98)`}
          fill={rs.shadow}
          opacity={rs.shadowOpacity}
        />}
        <path
          d={headPath}
          transform={`translate(${f(radius * 0.05)} ${f(radius * 0.07)}) scale(0.97)`}
          fill={rs.flowerDeep}
          opacity="0.72"
          filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
        />
        {/* Sepal cup behind the head, tips peeking past the
            silhouette on the stem side. */}
        <path
          data-sepal="true"
          d={sepalPath(flower, direction)}
          fill={rs.sepal}
          fillOpacity={0.96}
          stroke={rs.rim}
          strokeOpacity={0.35}
          strokeWidth={rs.crayonW * 0.22}
          strokeLinejoin="round"
        />
        <path
          d={headPath}
          transform="scale(0.92)"
          fill={rs.flower}
          fillOpacity={1}
          stroke={rs.rim}
          strokeOpacity={0.42}
          strokeWidth={rs.crayonW * 0.3}
          filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
        />
        {/* Layered cup petals, one per lobe: deep shade and pale lit
            petals alternating round the head, then the inner ring
            folding toward the centre. Combined paths, so the
            structure costs three nodes at every tier. */}
        <path
          data-petal="shade"
          d={petals.shade}
          fill={rs.flowerDeep}
          fillOpacity={0.45}
          strokeLinejoin="round"
          filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
        />
        <path
          data-petal="lit"
          d={petals.lit}
          fill={rs.contour}
          fillOpacity={0.22}
          strokeLinejoin="round"
          filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}
        />
        <path
          data-petal="inner"
          d={petals.inner}
          fill={rs.flowerDeep}
          fillOpacity={0.34}
          strokeLinejoin="round"
        />
        {/* Deep hairline along each petal inner edge: defines the
            layered cups without slice lines to the centre. */}
        <path
          data-petal-edge="true"
          d={petals.edge}
          fill="none"
          stroke={rs.flowerDeep}
          strokeOpacity={0.45}
          strokeWidth={Math.max(1, rs.crayonW * 0.14)}
          strokeLinecap="round"
        />
        {/* Green calyx lip cupping the stem side of the head. */}
        <path
          data-calyx="true"
          d={calyxPath(flower, direction)}
          fill={rs.sepal}
          fillOpacity={0.92}
          stroke={rs.rim}
          strokeOpacity={0.3}
          strokeWidth={rs.crayonW * 0.2}
          strokeLinejoin="round"
        />
        <path d={headPath} fill={`url(#${rs.uid}-crayon-grain)`} />
        {/* Spiral heart: a deep scalloped centre the contour
            spiral winds out of. */}
        <path
          data-rose-centre="true"
          d={headPath}
          transform="scale(0.19)"
          fill={rs.flowerDeep}
          fillOpacity={0.42}
        />
        {/* Contours lead the ambient bloom slightly. */}
        <g
          data-ambient="true"
          fill="none"
          stroke={rs.contour}
          strokeOpacity={0.62}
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
              strokeWidth={Math.max(1.4, rs.crayonW * 0.26)}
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
  const w = l * (compact ? 0.09 + 0.02 * (0.5 + 0.5 * Math.sin(phase)) : 0.12 + 0.025 * (0.5 + 0.5 * Math.sin(phase)));
  const bend = compact ? Math.sin(phase * 1.7) * l * 0.07 : 0;
  const blade = `M 0 0 C ${f(-w * 0.95)} ${f(-l * 0.16)}, ${f(-w * 1.05)} ${f(-l * 0.42)}, ${f(-w * 0.55)} ${f(-l * 0.76)} C ${f(-w * 0.3)} ${f(-l * 0.92)}, ${f(-w * 0.08)} ${f(-l * 0.97)}, ${f(w * 0.22 + bend)} ${f(-l)} C ${f(w * 0.34)} ${f(-l * 0.9)}, ${f(w * 0.55)} ${f(-l * 0.74)}, ${f(w * 0.92)} ${f(-l * 0.44)} C ${f(w * 1.0)} ${f(-l * 0.2)}, ${f(w * 0.8)} ${f(-l * 0.06)}, 0 0 Z`;
  // Right half of the blade, shaded a step deeper so the leaf
  // folds along its centre vein instead of reading flat.
  const half = `M 0 0 C ${f(l * 0.02 + bend * 0.3)} ${f(-l * 0.38)}, ${f(l * 0.045 + bend * 0.7)} ${f(-l * 0.68)}, ${f(w * 0.22 + bend)} ${f(-l)} C ${f(w * 0.34)} ${f(-l * 0.9)}, ${f(w * 0.55)} ${f(-l * 0.74)}, ${f(w * 0.92)} ${f(-l * 0.44)} C ${f(w * 1.0)} ${f(-l * 0.2)}, ${f(w * 0.8)} ${f(-l * 0.06)}, 0 0 Z`;
  // Side veins branching off the centre vein toward the margin,
  // angled toward the tip like a real lanceolate leaf.
  const sideVeins = [0.3, 0.52, 0.72].map((t) => {
    const y = -l * t;
    const cx = l * 0.05 * t + bend * t;
    const reach = w * (1.05 - t * 0.55);
    return `M ${f(cx)} ${f(y)} Q ${f(cx - reach * 0.6)} ${f(y - l * 0.07)} ${f(cx - reach)} ${f(y - l * 0.15)} M ${f(cx)} ${f(y)} Q ${f(cx + reach * 0.6)} ${f(y - l * 0.07)} ${f(cx + reach)} ${f(y - l * 0.15)}`;
  }).join(' ');
  const lit = Math.sin(phase) > 0;
  return (
    <>
      {/* Petiole stalk joining blade to stem. */}
      <path
        data-petiole="true"
        d={`M 0 ${f(l * 0.09)} Q ${f(l * 0.012)} ${f(l * 0.02)} 0 ${f(-l * 0.06)}`}
        fill="none"
        stroke={rs.vine}
        strokeWidth={rs.crayonW * 0.26}
        strokeLinecap="round"
      />
      {rs.quality.tier !== 'low' && <path data-artwork-shadow="true" d={blade}
        transform={`translate(${f(l * 0.035)} ${f(l * 0.045)})`}
        fill={rs.shadow} opacity={rs.shadowOpacity * 0.8} />}
      <path
        d={blade}
        fill={lit ? rs.leaf : rs.vine}
        fillOpacity={1}
        stroke={rs.rim}
        strokeOpacity={0.38}
        strokeWidth={rs.crayonW * 0.26}
      />
      {rs.quality.tier !== 'low' && <path
        data-leaf-fold="true"
        d={half}
        fill={lit ? rs.vine : rs.leaf}
        fillOpacity={0.17}
      />}
      <path d={blade} fill={`url(#${rs.uid}-crayon-grain)`} />
      {rs.quality.tier !== 'low' && <>
        <path
          data-leaf-veins="true"
          d={sideVeins}
          fill="none"
          stroke={rs.contour}
          strokeOpacity={0.3}
          strokeWidth={Math.max(0.7, l * 0.009)}
          strokeLinecap="round"
        />
        <path
          d={`M 0 ${f(-l * 0.08)} C ${f(l * 0.02 + bend * 0.3)} ${f(-l * 0.38)}, ${f(l * 0.045 + bend * 0.7)} ${f(-l * 0.68)}, ${f(l * 0.055 + bend)} ${f(-l * 0.92)}`}
          fill="none"
          stroke={rs.contour}
          strokeOpacity={0.45}
          strokeWidth={Math.max(0.9, l * 0.014)}
          strokeLinecap="round"
        />
      </>}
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
        <g className={mode !== 'ungrow' ? 'leaf-wind' : undefined}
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
        {/* Bud: scalloped teardrop of folded petals in a green
            sepal cup, fold lines winding to the tip. */}
        <path
          data-sepal="true"
          d={`M ${f(-l * 0.34)} ${f(l * 0.1)} Q ${f(-l * 0.5)} ${f(l * 0.42)} ${f(-l * 0.16)} ${f(l * 0.58)} Q ${f(-l * 0.04)} ${f(l * 0.36)} ${f(l * 0.05)} ${f(l * 0.6)} Q ${f(l * 0.16)} ${f(l * 0.36)} ${f(l * 0.3)} ${f(l * 0.52)} Q ${f(l * 0.48)} ${f(l * 0.36)} ${f(l * 0.3)} ${f(l * 0.08)} Q 0 ${f(l * 0.28)} ${f(-l * 0.34)} ${f(l * 0.1)} Z`}
          fill={rs.sepal}
          fillOpacity={0.92}
          stroke={rs.rim}
          strokeOpacity={0.45}
          strokeWidth={rs.crayonW * 0.4}
          strokeLinejoin="round"
        />
        <path
          d={`M ${f(l * 0.04)} ${f(l * 0.36)} C ${f(-l * 0.46)} ${f(l * 0.12)}, ${f(-l * 0.48)} ${f(-l * 0.14)}, ${f(-l * 0.34)} ${f(-l * 0.36)} C ${f(-l * 0.26)} ${f(-l * 0.55)}, ${f(-l * 0.08)} ${f(-l * 0.42)}, ${f(l * 0.07)} ${f(-l * 0.64)} C ${f(l * 0.14)} ${f(-l * 0.46)}, ${f(l * 0.24)} ${f(-l * 0.5)}, ${f(l * 0.29)} ${f(-l * 0.3)} C ${f(l * 0.36)} ${f(-l * 0.1)}, ${f(l * 0.32)} ${f(l * 0.16)}, ${f(l * 0.04)} ${f(l * 0.36)} Z`}
          fill={rs.flower}
          fillOpacity={1}
          stroke={rs.rim}
          strokeOpacity={0.55}
          strokeWidth={rs.crayonW * 0.3}
        />
        {/* Folded petal layers: deep side petal, lit centre petal
            winding to the tip, so the bud reads as a flower
            about to open, not a plain teardrop. */}
        <path
          data-bud-petal="shade"
          d={`M ${f(l * 0.04)} ${f(l * 0.36)} C ${f(-l * 0.46)} ${f(l * 0.12)}, ${f(-l * 0.48)} ${f(-l * 0.14)}, ${f(-l * 0.34)} ${f(-l * 0.36)} C ${f(-l * 0.2)} ${f(-l * 0.18)}, ${f(-l * 0.12)} ${f(l * 0.08)}, ${f(l * 0.04)} ${f(l * 0.36)} Z`}
          fill={rs.flowerDeep}
          fillOpacity={0.38}
        />
        <path
          data-bud-petal="lit"
          d={`M ${f(l * 0.04)} ${f(l * 0.36)} C ${f(-l * 0.1)} ${f(l * 0.02)}, ${f(-l * 0.06)} ${f(-l * 0.36)}, ${f(l * 0.07)} ${f(-l * 0.64)} C ${f(l * 0.16)} ${f(-l * 0.34)}, ${f(l * 0.18)} ${f(l * 0.02)}, ${f(l * 0.04)} ${f(l * 0.36)} Z`}
          fill={rs.contour}
          fillOpacity={0.22}
        />
        <path
          data-bud-fold="true"
          d={`M ${f(-l * 0.3)} ${f(l * 0.2)} C ${f(-l * 0.12)} ${f(-l * 0.08)}, ${f(-l * 0.04)} ${f(-l * 0.34)}, ${f(l * 0.07)} ${f(-l * 0.6)} M ${f(l * 0.24)} ${f(l * 0.14)} C ${f(l * 0.14)} ${f(-l * 0.12)}, ${f(l * 0.1)} ${f(-l * 0.36)}, ${f(l * 0.07)} ${f(-l * 0.6)}`}
          fill="none"
          stroke={rs.contour}
          strokeOpacity={0.4}
          strokeWidth={Math.max(1, rs.crayonW * 0.2)}
          strokeLinecap="round"
        />
      </g>
    </g>
  );
});

const PlantLayer = memo(function PlantLayer({ plant, theme, rs, layer, mode, ambientPhase, birthStartIndex = 0, heads = true, compact = false }: {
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
  // Cap the stagger like the engine: a pasted 48-char phrase
  // used to take about 8 seconds to finish blooming.
  const roseDelay = 320 + Math.min(12, Math.max(0, plant.characterIndex - birthStartIndex)) * 70;
  const stemClass = mode === 'grow' ? 'stem-draw' : mode === 'ungrow' ? 'stem-retract' : undefined;
  const stemStyle = stemMotionStyle(rs, mode);
  return (
    <g data-growth-id={plant.id} transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
      <g>
      <g
        className="plant-sway"
        style={rs.controls.sway > 0 ? {
          // Travelling wind wave: delay steps along the word so
          // the gust passes letter to letter (windSway maths).
          // One shared period for every plant, phase from the
          // windSway maths (0.62 rad per letter). Per-plant
          // periods drifted the travelling wave apart over time.
          animationDuration: `${3.6 * 100 / rs.controls.sway}s`,
          animationDelay: `${-(plant.characterIndex * 0.355 - plant.phase * 0.103) * 100 / rs.controls.sway}s`,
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
  const wingFill = visitor ? rs.vine : rs.flower;
  const wingAltFill = visitor ? rs.flower : rs.vine;
  const wingStroke = rs.flower;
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
            fill={wingFill} fillOpacity={0.82}
            stroke={wingStroke} strokeWidth={wingStrokeWidth}
            filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <path d="M -2 4 C -22 2, -38 12, -34 24 C -30 34, -10 22, -1 10 Z"
            fill={wingAltFill} fillOpacity={0.72}
            stroke={wingStroke}
            strokeWidth={wingStrokeWidth}
            filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <circle cx="-30" cy="-20" r={compact ? 4.2 : 4.6} fill={eye} />
        </g>
        <g style={{ transform: `scale(${f(wingScale)}, 1)`, transformOrigin: '0 0' }}>
          <path d="M 0 -4 C 16 -30, 42 -38, 46 -24 C 49 -12, 24 2, 2 4 Z"
            fill={wingFill} fillOpacity={0.82}
            stroke={wingStroke} strokeWidth={wingStrokeWidth}
            filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
          <path d="M 2 4 C 22 2, 38 12, 34 24 C 30 34, 10 22, 1 10 Z"
            fill={wingAltFill} fillOpacity={0.72}
            stroke={wingStroke}
            strokeWidth={wingStrokeWidth}
            filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined} />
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


/** Proper themed garden for Themed mode, rendered inside the
 * SVG so stage, Poster and exports match: layered canopy sky,
 * a soft sun glow, blurred distant foliage, hanging leaves at
 * the edges, dappled light, soil shadow, drifting pollen and
 * petals, vignette and grain, all tinted by palette roles.
 * The word and roses stay hero: every layer sits at the edges
 * or behind them at low strength. No dome, arch or trellis
 * lines. Minimal mode is one flat palette rect, no extra nodes. */
function gardenLeafPath(length: number, width: number): string {
  return `M 0 0 C ${f(width)} ${f(length * 0.28)}, ${f(width * 0.72)} ${f(length * 0.78)}, 0 ${f(length)} `
    + `C ${f(-width * 0.72)} ${f(length * 0.78)}, ${f(-width)} ${f(length * 0.28)}, 0 0 Z`;
}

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
  const lightStage = isLightColour(rs.page);
  const strength = (band ? 0.55 : 0.88) * (lightStage ? 0.66 : 1);
  const shift = (index % 3 - 1) * w * 0.04;
  const low = quality.tier === 'low';
  const sunX = x + w * 0.84 + shift;
  const sunY = y + h * 0.13;
  const unit = Math.min(w, h * 1.6);

  // Canopy crowns along the top edge, denser at the corners so
  // the centre above the word stays open sky.
  const canopy = [0.02, 0.13, 0.26, 0.72, 0.86, 0.99].map((t, i) => ({
    cx: x + t * w + (i % 2 ? shift : -shift),
    cy: y - h * (0.05 + (i % 3) * 0.025),
    rx: w * (0.13 + (i % 3) * 0.025),
    ry: h * (0.13 + (i % 2) * 0.035),
  }));
  // Distant foliage: a scalloped silhouette low in the frame,
  // blurred into depth behind the soil.
  const farY = y + h * 0.84;
  const farPath = `M ${f(x - w * 0.04)} ${f(y + h)} L ${f(x - w * 0.04)} ${f(farY + h * 0.05)} `
    + [0.08, 0.2, 0.34, 0.48, 0.62, 0.76, 0.9, 1.04].map((t, i) =>
      `Q ${f(x + (t - 0.06) * w)} ${f(farY - h * (0.018 + (i % 3) * 0.013))} ${f(x + t * w)} ${f(farY + h * 0.04)}`).join(' ')
    + ` L ${f(x + w * 1.04)} ${f(y + h)} Z`;
  // Hanging vines frame the left and right edges only.
  const hanging = [
    { side: -1, at: 0.035, len: 0.42, sway: 14 },
    { side: -1, at: 0.1, len: 0.3, sway: -10 },
    { side: 1, at: 0.965, len: 0.38, sway: -14 },
    { side: 1, at: 0.9, len: 0.27, sway: 10 },
  ].slice(0, low ? 2 : 4);
  const rays = [0, 1, 2, 3].slice(0, low ? 2 : 4).map((i) => {
    const spread = (i - 1.5) * w * 0.12;
    return `M ${f(sunX)} ${f(sunY)} L ${f(x + w * 0.24 + spread)} ${f(y + h * 1.02)} `
      + `L ${f(x + w * 0.34 + spread)} ${f(y + h * 1.02)} Z`;
  });
  const dapple = Array.from({ length: 9 }, (_, i) => ({
    cx: x + (0.14 + ((i * 29 + index * 7) % 72) / 100) * w,
    cy: y + (0.2 + ((i * 41) % 58) / 100) * h,
    rx: unit * (0.026 + (i % 3) * 0.012),
    ry: unit * (0.014 + (i % 2) * 0.008),
    opacity: 0.012 + (i % 3) * 0.006,
  }));
  const pollen = thinParticles(Array.from({ length: 30 }, (_, i) => {
    const t = ((i * 37 + index * 13) % 100) / 100;
    const edgeBias = i % 3 === 0 ? 0.5 : (i % 2 === 0 ? 0.14 : 0.86);
    return {
      cx: x + (edgeBias + (((i * 17) % 23) - 11) / 100) * w,
      cy: y + (0.07 + t * 0.84) * h,
      r: 1 + (i % 3) * 0.55,
      opacity: 0.12 + (i % 4) * 0.04,
      delay: -(i * 1.7) % 18,
      duration: 13 + (i % 5) * 2.4,
    };
  }), quality.particleScale);
  const petals = thinParticles(Array.from({ length: 11 }, (_, i) => ({
    cx: x + (0.08 + ((i * 31 + index * 11) % 84) / 100) * w,
    cy: y + (0.1 + ((i * 43) % 68) / 100) * h,
    size: unit * (0.012 + (i % 3) * 0.004),
    angle: (i * 47) % 140 - 70,
    opacity: 0.2 + (i % 3) * 0.09,
    delay: -(i * 2.3) % 22,
    duration: 17 + (i % 4) * 3.5,
  })), quality.particleScale);
  const soilSpecks = thinParticles(Array.from({ length: 22 }, (_, i) => ({
    cx: x + (0.04 + ((i * 41) % 92) / 100) * w,
    cy: y + (0.92 + ((i * 13) % 7) / 100) * h,
    r: 1 + (i % 3) * 0.7,
    opacity: 0.1 + (i % 3) * 0.05,
  })), quality.particleScale);

  return (
    <g aria-hidden="true" data-background-mode="themed" data-layer="backdrop" data-bloom-garden={theme.id}>
      <rect data-garden-layer="sky" x={x} y={y} width={w} height={h}
        fill={`url(#${rs.uid}-garden-sky)`} opacity={band ? 0.55 : 1} />
      <ellipse cx={x + w * 0.1 + shift} cy={y + h * 1.02} rx={w * 0.46} ry={h * 0.34}
        fill={`url(#${rs.uid}-garden-rose)`} opacity={0.55 * strength} />
      <ellipse cx={x + w * 0.94 - shift} cy={y - h * 0.05} rx={w * 0.34} ry={h * 0.3}
        fill={`url(#${rs.uid}-garden-leaf)`} opacity={0.45 * strength} />
      <g data-garden-layer="sun">
        <circle cx={f(sunX)} cy={f(sunY)} r={f(unit * 0.3)}
          fill={`url(#${rs.uid}-garden-sun)`} opacity={0.8 * strength} />
        <circle cx={f(sunX)} cy={f(sunY)} r={f(unit * 0.045)}
          fill={garden.sun} opacity={0.5 * strength} />
      </g>
      <g data-garden-layer="rays" className="garden-rays"
        filter={quality.filters ? `url(#${rs.uid}-garden-blur-md)` : undefined}>
        {rays.map((d, i) => (
          <path key={i} d={d} fill={`url(#${rs.uid}-garden-ray)`}
            opacity={(0.026 - i * 0.004) * strength} />
        ))}
      </g>
      <g data-garden-layer="dapple">
        {dapple.map((spot, i) => (
          <ellipse key={i} cx={f(spot.cx)} cy={f(spot.cy)} rx={f(spot.rx)} ry={f(spot.ry)}
            fill={garden.ray} opacity={spot.opacity * strength}
            transform={`rotate(-18 ${f(spot.cx)} ${f(spot.cy)})`} />
        ))}
      </g>
      <path data-garden-layer="foliage-far" d={farPath} fill={garden.foliageFar}
        opacity={0.3 * strength}
        filter={quality.filters ? `url(#${rs.uid}-garden-blur-lg)` : undefined} />
      <g data-garden-layer="canopy" className="garden-canopy-sway"
        filter={quality.filters ? `url(#${rs.uid}-garden-blur-md)` : undefined}>
        {canopy.map((crown, i) => (
          <ellipse key={i} cx={f(crown.cx)} cy={f(crown.cy)} rx={f(crown.rx)} ry={f(crown.ry)}
            fill={i % 2 ? garden.foliageFar : garden.canopy} opacity={0.5 * strength} />
        ))}
      </g>
      <g data-garden-layer="hanging">
        {hanging.map((vine, i) => {
          const topX = x + vine.at * w;
          const len = h * vine.len;
          const bend = vine.side * -unit * 0.035;
          return (
            <g key={i} className="garden-hanging-sway"
              style={{ animationDelay: `${-i * 2.6}s`, animationDuration: `${9 + i * 1.8}s` }}>
              <path d={`M ${f(topX)} ${f(y - h * 0.02)} C ${f(topX + bend)} ${f(y + len * 0.4)}, `
                + `${f(topX - bend)} ${f(y + len * 0.72)}, ${f(topX + bend * 0.6)} ${f(y + len)}`}
                fill="none" stroke={garden.foliageNear} strokeWidth={Math.max(1.6, unit * 0.004)}
                strokeLinecap="round" opacity={0.66 * strength} />
              {[0.18, 0.42, 0.66, 0.9].map((t, j) => (
                <path key={j}
                  d={gardenLeafPath(unit * (0.055 - t * 0.018), unit * 0.02)}
                  fill={j % 2 ? garden.foliageNear : garden.canopy}
                  opacity={0.72 * strength}
                  transform={`translate(${f(topX + bend * (1 - t * 1.4))} ${f(y + len * t)}) `
                    + `rotate(${vine.sway + (j % 2 ? 38 : -38) * vine.side})`} />
              ))}
            </g>
          );
        })}
      </g>
      <g data-garden-layer="soil">
        <path d={`M ${f(x)} ${f(y + h * 0.89)} C ${f(x + w * 0.28)} ${f(y + h * 0.83)}, ${f(x + w * 0.72)} ${f(y + h * 0.95)}, ${f(x + w)} ${f(y + h * 0.87)} L ${f(x + w)} ${f(y + h)} L ${f(x)} ${f(y + h)} Z`}
          fill={`url(#${rs.uid}-garden-soil)`} opacity={0.92 * strength} />
        <ellipse cx={f(x + w * 0.5)} cy={f(y + h * 1.04)} rx={f(w * 0.52)} ry={f(h * 0.16)}
          fill={garden.soil} opacity={0.5 * strength}
          filter={quality.filters ? `url(#${rs.uid}-garden-blur-lg)` : undefined} />
        {soilSpecks.map((dot, i) => (
          <circle key={i} cx={f(dot.cx)} cy={f(dot.cy)} r={f(dot.r)}
            fill={garden.pollen} opacity={dot.opacity * strength} />
        ))}
      </g>
      <g data-garden-layer="foliage-near">
        {[-1, 1].map((side) => (
          <g key={side}>
            {[0, 1, 2].map((j) => (
              <path key={j}
                d={gardenLeafPath(unit * (0.16 - j * 0.035), unit * 0.045)}
                fill={garden.foliageNear} opacity={(0.5 - j * 0.09) * strength}
                transform={`translate(${f(x + (side < 0 ? 0.015 + j * 0.035 : 0.985 - j * 0.035) * w)} ${f(y + h * 1.01)}) `
                  + `rotate(${180 + side * (24 + j * 17)})`} />
            ))}
          </g>
        ))}
      </g>
      <g data-garden-layer="petals">
        {petals.map((petal, i) => (
          <g key={i} transform={`translate(${f(petal.cx)} ${f(petal.cy)}) rotate(${petal.angle})`}>
            <path className="garden-petal-drift"
              style={{ animationDelay: `${petal.delay}s`, animationDuration: `${petal.duration}s` }}
              d={gardenLeafPath(petal.size * 2, petal.size)}
              fill={garden.petal} opacity={petal.opacity * strength} />
          </g>
        ))}
      </g>
      <g data-garden-layer="pollen">
        {pollen.map((dot, i) => (
          <circle key={i} className="garden-pollen-drift"
            style={{ animationDelay: `${dot.delay}s`, animationDuration: `${dot.duration}s` }}
            cx={f(dot.cx)} cy={f(dot.cy)} r={f(dot.r)}
            fill={garden.pollen} opacity={dot.opacity * strength} />
        ))}
      </g>
      {quality.heavyFilters && (
        <rect data-garden-layer="grain" x={x} y={y} width={w} height={h}
          filter={`url(#${rs.uid}-garden-grain)`} opacity={0.05 * strength} />
      )}
      <rect data-garden-layer="vignette" x={x} y={y} width={w} height={h}
        fill={`url(#${rs.uid}-garden-vignette)`} opacity={band ? 0.55 : 1} />
    </g>
  );
});

export const BloomScene = memo(forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, stillIds, ghosts, displayText, viewBox, fit, exportFit, caretStill, ambientPhase, ambientCycle, perchIndex, hideCaret, showCaret, styleMode = 'crayon', typeface = 'playfair', styleParams = DEFAULT_STYLE_PARAMS, butterflyPose, butterflyPoses, fallingRoses = [], popDrops = [], caretDim, birthStartIndex = 0, backdrop = 'full', artwork = true, decorative = false, backdropIndex = 0, backdropFrame, backgroundMode = 'themed', quality = QUALITY_PROFILES.high },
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
        ['--bloom-pop' as string]: String(controls.bloomPop / 100),
        ['--sway-deg' as string]: `${3.4 * controls.sway / 100}deg`,
      } as React.CSSProperties}
    >
      <defs>
        {garden && (
          <>
            <linearGradient id={`${uid}-garden-base`} x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0%" stopColor={garden.deep} />
              <stop offset="52%" stopColor={rs.page} />
              <stop offset="100%" stopColor={garden.horizon} />
            </linearGradient>
            <linearGradient id={`${uid}-garden-sky`} x1="0.15" y1="0" x2="0.55" y2="1">
              <stop offset="0%" stopColor={garden.canopy} />
              <stop offset="34%" stopColor={garden.deep} />
              <stop offset="68%" stopColor={rs.page} />
              <stop offset="100%" stopColor={garden.horizon} />
            </linearGradient>
            <radialGradient id={`${uid}-garden-sun`}>
              <stop offset="0%" stopColor={garden.sun} stopOpacity="0.55" />
              <stop offset="42%" stopColor={garden.sun} stopOpacity="0.2" />
              <stop offset="100%" stopColor={garden.sun} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${uid}-garden-ray`} x1="1" y1="0" x2="0.25" y2="1">
              <stop offset="0%" stopColor={garden.ray} stopOpacity="0.85" />
              <stop offset="100%" stopColor={garden.ray} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-garden-soil`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={garden.horizon} />
              <stop offset="100%" stopColor={garden.soil} />
            </linearGradient>
            {quality.filters && (
              <>
                <filter id={`${uid}-garden-blur-lg`} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="14" />
                </filter>
                <filter id={`${uid}-garden-blur-md`} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="7" />
                </filter>
              </>
            )}
            {quality.heavyFilters && (
              <filter id={`${uid}-garden-grain`}>
                <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11" stitchTiles="stitch" />
                <feColorMatrix type="saturate" values="0" />
              </filter>
            )}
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
        <pattern id={`${uid}-crayon-grain`} width={Math.max(7, rs.crayonW * 1.7)} height={Math.max(7, rs.crayonW * 1.7)} patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          {/* Wax grain: stage-coloured flecks erode every solid
              fill, so crayon texture survives even where the
              displacement filter is off (low quality, exports). */}
          <circle cx={rs.crayonW * 0.32} cy={rs.crayonW * 0.4} r={Math.max(1.1, rs.crayonW * 0.16)} fill={rs.page} opacity="0.55" />
          <circle cx={rs.crayonW * 1.18} cy={rs.crayonW * 0.95} r={Math.max(0.9, rs.crayonW * 0.12)} fill={rs.page} opacity="0.45" />
          <path d={`M ${f(rs.crayonW * 0.1)} ${f(rs.crayonW * 1.35)} L ${f(rs.crayonW * 0.85)} ${f(rs.crayonW * 1.2)}`} stroke={rs.page} strokeWidth={Math.max(1, rs.crayonW * 0.13)} strokeLinecap="round" opacity="0.4" />
          <circle cx={rs.crayonW * 1.45} cy={rs.crayonW * 0.25} r={Math.max(0.8, rs.crayonW * 0.1)} fill={rs.page} opacity="0.5" />
        </pattern>
        {quality.crayonWarp && (
        <filter id={`${uid}-rough`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.min(8, Math.max(1.8, rs.crayonW * 0.55))} />
        </filter>
        )}
      </defs>
      {backdrop !== 'none' && (
        <BloomBackdrop theme={theme} rs={rs} viewBox={backdropViewBox} band={backdrop === 'band'} index={backdropIndex} quality={quality} backgroundMode={backgroundMode} />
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
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} rs={rs} layer="back" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} birthStartIndex={birthStartIndex} compact={compact} />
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
          {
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
