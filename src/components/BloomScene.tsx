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
  flowerLight: string;
  contour: string;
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

function shade(hex: string, factor: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return hex;
  const channel = (shift: number) =>
    Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

function mixHex(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  if (!Number.isFinite(pa) || !Number.isFinite(pb)) return a;
  const channel = (shift: number) => Math.round(
    ((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t,
  );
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
    flowerDeep: theme.flowerDeep, flowerLight: theme.flower,
    contour: theme.contour,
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
  base.flowerDeep = crayonSaturate(theme.flowerDeep);
  base.vine = crayonSaturate(theme.vine);
  base.leaf = crayonSaturate(theme.leaf);
  if (relativeLuminance(theme.page) < 0.1) {
    base.text = '#ffffff';
    base.contour = '#fff3e8';
  }
  base.flowerLight = mixHex(base.flower, base.contour, 0.27);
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

/** Original Bloom rosette, designed for this theme rather than
 * copied from any reference: six broad outer petals, five inner
 * petals turned against them, three small heart petals and a
 * deep centre with pale stamens. Distinct rounded petals read
 * as a flower instantly, even at phone size, where a scalloped
 * disc read as a blob. Tonal petal layers carry the crayon
 * texture and sit inside every palette; no swirl line, no bar,
 * no lower wave. Seeded lobe values vary each head so no two
 * flowers are stamps, and existing heads never reshuffle. */
function petalPath(radius: number, length: number, width: number, lean: number): string {
  const r = radius;
  return `M ${f(-r * 0.05)} ${f(-r * 0.04)}`
    + ` C ${f(-width * 0.92)} ${f(-length * 0.18)}, ${f(-width)} ${f(-length * 0.62)}, ${f(-width * 0.52 + lean)} ${f(-length * 0.9)}`
    + ` Q ${f(lean)} ${f(-length * 1.02)} ${f(width * 0.52 + lean)} ${f(-length * 0.9)}`
    + ` C ${f(width)} ${f(-length * 0.62)}, ${f(width * 0.92)} ${f(-length * 0.18)}, ${f(r * 0.05)} ${f(-r * 0.04)}`
    + ` Q 0 ${f(r * 0.04)} ${f(-r * 0.05)} ${f(-r * 0.04)} Z`;
}

interface PetalSpec {
  angle: number;
  length: number;
  width: number;
  lean: number;
  fill: string;
  ring: 'outer' | 'inner' | 'heart';
}

function rosettePetals(flower: FlowerSpec, rs: RenderStyle, compact: boolean): PetalSpec[] {
  const radius = flower.diameter / 2;
  const seed = flower.contours[0];
  const turn = seed ? seed.start * 0.22 : 0;
  const vary = (i: number, salt: number) => {
    const lobe = flower.lobes[(i + salt) % flower.lobes.length];
    return {
      jitter: lobe ? lobe.jitter * 26 : 0,
      lengthScale: lobe ? 0.94 + (lobe.radius - 0.95) * 0.55 : 1,
      lean: lobe ? (lobe.valley - 0.93) * radius * 0.55 : 0,
    };
  };
  const petals: PetalSpec[] = [];
  const outerFills = [rs.flower, shade(rs.flower, 0.86), rs.flower, rs.flowerDeep, rs.flower, shade(rs.flower, 0.9)];
  for (let i = 0; i < 6; i += 1) {
    const v = vary(i, 0);
    petals.push({
      angle: turn + i * 60 + v.jitter,
      length: radius * (compact ? 0.96 : 1) * v.lengthScale,
      width: radius * 0.43,
      lean: v.lean,
      fill: outerFills[i],
      ring: 'outer',
    });
  }
  for (let i = 0; i < 5; i += 1) {
    const v = vary(i, 2);
    petals.push({
      angle: turn + 30 + i * 72 + v.jitter,
      length: radius * 0.65 * v.lengthScale,
      width: radius * 0.31,
      lean: v.lean * 0.7,
      fill: i % 2 ? rs.flowerLight : rs.flower,
      ring: 'inner',
    });
  }
  if (rs.quality.tier !== 'low') {
    for (let i = 0; i < 3; i += 1) {
      const v = vary(i, 4);
      petals.push({
        angle: turn + 18 + i * 120 + v.jitter,
        length: radius * 0.37 * v.lengthScale,
        width: radius * 0.2,
        lean: radius * 0.02,
        fill: i === 1 ? rs.flowerDeep : rs.flowerLight,
        ring: 'heart',
      });
    }
  }
  return petals;
}

function Rosette({ flower, rs, mode, birthDelay, compact = false }: {
  flower: FlowerSpec;
  rs: RenderStyle;
  mode: GrowthMode;
  birthDelay: number;
  compact?: boolean;
}) {
  const radius = flower.diameter / 2;
  const petals = rosettePetals(flower, rs, compact);
  const innerStyle: React.CSSProperties | undefined = mode === 'grow'
    ? {
      animationDelay: `${motionDelay(birthDelay + BIRTH_TIMING.contourDelayMs, rs.controls.growthSpeed)}ms`,
      animationDuration: `${motionDuration(BIRTH_TIMING.contourMs, rs.controls.growthSpeed)}ms`,
    }
    : undefined;
  const renderPetal = (petal: PetalSpec, i: number) => {
    const d = petalPath(radius, petal.length, petal.width, petal.lean);
    return (
      <g key={`${petal.ring}-${i}`} transform={`rotate(${f(petal.angle)})`}>
        <path
          data-petal={petal.ring}
          d={d}
          fill={petal.fill}
          stroke={rs.flowerDeep}
          strokeOpacity={0.22}
          strokeWidth={Math.max(0.7, rs.crayonW * 0.11)}
        />
        {petal.ring === 'outer' && rs.quality.tier !== 'low' && (
          <path d={d} fill={`url(#${rs.uid}-crayon-grain)`} />
        )}
      </g>
    );
  };
  return (
    <g data-flower="rosette" filter={rs.quality.crayonWarp ? `url(#${rs.uid}-rough)` : undefined}>
      {petals.filter((petal) => petal.ring === 'outer').map(renderPetal)}
      <g className={mode === 'grow' ? 'contour-in' : undefined} style={innerStyle}>
        {petals.filter((petal) => petal.ring !== 'outer').map(renderPetal)}
        <circle data-flower-centre="true" r={f(radius * 0.13)} fill={rs.flowerDeep} />
        {rs.quality.tier !== 'low' && [0, 1, 2, 3, 4].map((i) => {
          const angle = i * 1.26 + (flower.contours[0]?.start ?? 0) * 0.02;
          return (
            <circle
              key={i}
              data-stamen="true"
              cx={f(Math.cos(angle) * radius * 0.065)}
              cy={f(Math.sin(angle) * radius * 0.065)}
              r={f(Math.max(0.8, radius * 0.026))}
              fill={rs.contour}
            />
          );
        })}
      </g>
    </g>
  );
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
  // Rosette footprint: near round, a touch wider than tall, so
  // petals keep their shape instead of flattening into a disc.
  const headScale = compact ? 0.9 : 1;
  const headSquash = 0.9 + Math.max(0, Math.min(0.11, flower.squash - 0.69)) * 0.35;
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)}) scale(${headScale} ${f(headScale * headSquash)})`}>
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
        {rs.quality.tier !== 'low' && <ellipse
          data-artwork-shadow="true"
          cx={f(radius * 0.07)}
          cy={f(radius * 0.1)}
          rx={f(radius * 0.96)}
          ry={f(radius * 0.9)}
          fill={rs.shadow}
          opacity={rs.shadowOpacity}
        />}
        {/* Inner petals and centre lead the ambient bloom slightly. */}
        <g
          data-ambient="true"
          style={{
            transform: `scale(${ambientOn && !ambientExtra ? 1.02 : 1})`,
            transformBox: 'fill-box',
            transformOrigin: '50% 50%',
            transition: `transform ${Math.round(ambientMs * 0.78)}ms ease-in-out`,
          }}
        >
          <Rosette flower={flower} rs={rs} mode={mode} birthDelay={birthDelay} compact={compact} />
        </g>
      </g>
      </g>
    </g>
  );
});

function LeafShape({ length, theme, rs, compact = false, phase = 0 }: { length: number; theme: BackgroundTheme; rs: RenderStyle; compact?: boolean; phase?: number }) {
  const l = length;
  // Lanceolate pointed-oval blade, tapered base, pointed tip.
  // One thin central vein only: no side veins, no fold shading.
  const w = l * (compact ? 0.09 + 0.02 * (0.5 + 0.5 * Math.sin(phase)) : 0.12 + 0.025 * (0.5 + 0.5 * Math.sin(phase)));
  const bend = compact ? Math.sin(phase * 1.7) * l * 0.07 : Math.sin(phase * 1.3) * l * 0.03;
  const blade = `M 0 0 C ${f(-w * 0.95)} ${f(-l * 0.16)}, ${f(-w * 1.05)} ${f(-l * 0.42)}, ${f(-w * 0.55)} ${f(-l * 0.76)} C ${f(-w * 0.3)} ${f(-l * 0.92)}, ${f(-w * 0.08)} ${f(-l * 0.97)}, ${f(w * 0.22 + bend)} ${f(-l)} C ${f(w * 0.34)} ${f(-l * 0.9)}, ${f(w * 0.55)} ${f(-l * 0.74)}, ${f(w * 0.92)} ${f(-l * 0.44)} C ${f(w * 1.0)} ${f(-l * 0.2)}, ${f(w * 0.8)} ${f(-l * 0.06)}, 0 0 Z`;
  const lit = Math.sin(phase) > 0;
  return (
    <>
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
      <path d={blade} fill={`url(#${rs.uid}-crayon-grain)`} />
      <path
        data-leaf-vein="true"
        d={`M 0 ${f(-l * 0.06)} C ${f(l * 0.015 + bend * 0.3)} ${f(-l * 0.38)}, ${f(l * 0.035 + bend * 0.7)} ${f(-l * 0.68)}, ${f(w * 0.18 + bend)} ${f(-l * 0.94)}`}
        fill="none"
        stroke={rs.contour}
        strokeOpacity={0.45}
        strokeWidth={Math.max(0.8, l * 0.013)}
        strokeLinecap="round"
      />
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
  // Closed bud of the same rosette: three wrapped petals over a
  // leaf calyx, so the small scale reads as a flower about to
  // open rather than a miniature disc. Seeded from position so
  // a bud never reshuffles while typing.
  const seed = Math.sin(bud.x * 12.9898 + bud.y * 78.233) * 43758.5453;
  const frac = (n: number) => { const v = Math.sin(seed + n * 17.17) * 24634.63; return v - Math.floor(v); };
  const length = bud.length * 1.08;
  const width = length * (0.34 + frac(3) * 0.05);
  const lean = (frac(4) - 0.5) * length * 0.16;
  const petal = (scale: number, shift: number) =>
    `M ${f(shift)} 0 C ${f(shift - width * scale)} ${f(-length * 0.24)}, ${f(shift - width * 0.82 * scale)} ${f(-length * 0.72)}, ${f(shift + lean)} ${f(-length)}`
    + ` C ${f(shift + width * 0.82 * scale)} ${f(-length * 0.72)}, ${f(shift + width * scale)} ${f(-length * 0.24)}, ${f(shift)} 0 Z`;
  const sepal = (side: -1 | 1) =>
    `M 0 ${f(length * 0.04)} C ${f(side * width * 1.05)} ${f(-length * 0.05)}, ${f(side * width * 1.18)} ${f(-length * 0.34)}, ${f(side * width * 0.72)} ${f(-length * 0.52)}`
    + ` C ${f(side * width * 0.42)} ${f(-length * 0.3)}, ${f(side * width * 0.2)} ${f(-length * 0.12)}, 0 ${f(length * 0.04)} Z`;
  return (
    <g transform={`translate(${f(bud.x)} ${f(bud.y + length * 0.42)}) rotate(${f(bud.rotation)})`}>
      <g
        className={mode === 'grow' ? 'flower-grow' : mode === 'ungrow' ? 'flower-ungrow' : undefined}
        style={headMotionStyle(rs, mode, delayOverride ?? 0, direction)}
      >
        <path data-bud-sepal="true" d={sepal(-1)} fill={rs.leaf} stroke={rs.rim} strokeOpacity={0.4} strokeWidth={rs.crayonW * 0.18} />
        <path data-bud-sepal="true" d={sepal(1)} fill={rs.vine} stroke={rs.rim} strokeOpacity={0.4} strokeWidth={rs.crayonW * 0.18} />
        <path data-bud="closed" d={petal(1, -width * 0.34)} fill={rs.flowerDeep} stroke={rs.flowerDeep} strokeOpacity={0.4} strokeWidth={rs.crayonW * 0.14} />
        <path data-bud-petal="true" d={petal(1, width * 0.34)} fill={shade(rs.flower, 0.88)} stroke={rs.flowerDeep} strokeOpacity={0.4} strokeWidth={rs.crayonW * 0.14} />
        <path data-bud-petal="true" d={petal(0.78, 0)} fill={rs.flowerLight} stroke={rs.flowerDeep} strokeOpacity={0.34} strokeWidth={rs.crayonW * 0.12} />
        {rs.quality.tier !== 'low' && <path d={petal(0.78, 0)} fill={`url(#${rs.uid}-crayon-grain)`} />}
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
                <text {...common} x={-rs.crayonW * 0.14} y={rs.crayonW * 0.15} fill={rs.text} stroke={rs.text}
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
