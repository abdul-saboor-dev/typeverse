import { forwardRef, memo, useId } from 'react';
import { ASCENDER, X_HEIGHT, type Point } from '../engine/scene';
import {
  slashPull,
  type NeonScene as Scene,
  type NeonSign,
} from '../engine/neon';
import { themedAlley, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, type StyleMode, type StyleParams } from '../engine/styleModes';
import {
  popDropOpacity, popDropScale, type PopDrop,
} from '../engine/life';
import { range, rngFor } from '../engine/rng';
import { QUALITY_PROFILES, thinParticles, type QualityProfile } from '../engine/quality';
import {
  NEON_MOTION, motionDelay, motionDuration, type NeonMotion,
} from '../engine/authoredMotion';
import type { SceneFit, StageViewBox } from './BloomScene';
import type { ClickBurst } from '../engine/clickMotion';

/** Removed sign lingering while it short-circuits. */
export interface NeonGhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  stillIds: ReadonlySet<string>;
  ghosts: NeonGhostLayer[];
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  caretStill: boolean;
  hideCaret?: boolean;
  showCaret?: boolean;
  styleMode?: StyleMode;
  styleParams?: StyleParams;
  /** Sparks from a short-circuited sign. Never exported. */
  popDrops?: PopDrop[];
  /** Electric slash trail in local scene coordinates, while dragging. */
  slashTrail?: Point[];
  /** Storm visitor crossing the stage. Stage only, never exported. */
  storm?: boolean;
  birthStartIndex?: number;
  backdrop?: 'full' | 'band';
  backdropIndex?: number;
  backgroundMode?: BackgroundMode;
  quality?: QualityProfile;
  clickBursts?: ClickBurst[];
  tappedSign?: { id: string; nonce: number } | null;
  stormKey?: number;
  stormSummoned?: boolean;
}

interface Paint {
  mode: StyleMode;
  uid: string;
  page: string;
  text: string;
  tones: string[];
  deepTones: string[];
  contour: string;
  wire: string;
  crayonW: number;
  stitchCell: number;
  lightStage: boolean;
  signatureAlley: boolean;
  backgroundMode: BackgroundMode;
  quality: QualityProfile;
  controls: NeonMotion;
  alley: ReturnType<typeof themedAlley>;
}

function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return 0;
  return (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
}

function mixHex(a: string, b: string, amount: number): string {
  const parse = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  };
  const left = parse(a); const right = parse(b);
  return `#${left.map((channel, i) => Math.round(channel + (right[i] - channel) * amount)
    .toString(16).padStart(2, '0')).join('')}`;
}

function resolvePaint(
  theme: BackgroundTheme,
  mode: StyleMode,
  params: StyleParams,
  uid: string,
  fitScale: number,
  quality: QualityProfile,
  backgroundMode: BackgroundMode,
  controls: NeonMotion,
): Paint {
  const unit = 139 / Math.max(0.2, fitScale);
  return {
    mode, uid,
    page: theme.page,
    text: mode === 'crayon' && luminance(theme.page) < 110 ? '#ffffff' : theme.text,
    // Four tube variants from palette roles only, so every
    // background remaps the signs without off-palette hues.
    tones: [
      theme.flower,
      theme.vine,
      mixHex(theme.flower, theme.vine, 0.5),
      mixHex(theme.leaf, theme.contour, 0.35),
    ],
    deepTones: [theme.flowerDeep, theme.leaf, theme.flowerDeep, theme.leaf],
    contour: theme.contour,
    wire: theme.text,
    crayonW: params.crw * unit * 1.1,
    stitchCell: (X_HEIGHT / params.spx) * 1.9 * (fitScale < 0.6 ? 1.45 : 1),
    lightStage: luminance(theme.page) > 150,
    signatureAlley: Boolean(theme.alley),
    backgroundMode,
    quality,
    controls,
    alley: themedAlley(theme),
  };
}

const f = (n: number) => n.toFixed(1);

function sparkPath(size: number): string {
  const s = size;
  const w = size * 0.18;
  return `M 0 ${f(-s)} Q ${f(w)} ${f(-w)} ${f(s)} 0 Q ${f(w)} ${f(w)} 0 ${f(s)} Q ${f(-w)} ${f(w)} ${f(-s)} 0 Q ${f(-w)} ${f(-w)} 0 ${f(-s)} Z`;
}

function boltPath(size: number): string {
  return `M ${f(size * 0.22)} ${f(-size)} L ${f(-size * 0.55)} ${f(size * 0.18)} L ${f(-size * 0.05)} ${f(size * 0.18)} L ${f(-size * 0.28)} ${f(size)} L ${f(size * 0.58)} ${f(-size * 0.2)} L ${f(size * 0.08)} ${f(-size * 0.2)} Z`;
}

function motifPath(sign: NeonSign): string {
  const s = Math.min(sign.rx, sign.ry) * 0.58;
  switch (sign.motif) {
    case 'bolt': return boltPath(s);
    case 'drop': return `M 0 ${f(-s)} C ${f(s * 0.72)} ${f(-s * 0.1)}, ${f(s * 0.62)} ${f(s * 0.55)}, 0 ${f(s * 0.82)} C ${f(-s * 0.62)} ${f(s * 0.55)}, ${f(-s * 0.72)} ${f(-s * 0.1)}, 0 ${f(-s)} Z`;
    case 'ring': return `M ${f(-s * 0.72)} 0 A ${f(s * 0.72)} ${f(s * 0.72)} 0 1 0 ${f(s * 0.72)} 0 A ${f(s * 0.72)} ${f(s * 0.72)} 0 1 0 ${f(-s * 0.72)} 0 M ${f(-s * 0.34)} 0 A ${f(s * 0.34)} ${f(s * 0.34)} 0 1 1 ${f(s * 0.34)} 0 A ${f(s * 0.34)} ${f(s * 0.34)} 0 1 1 ${f(-s * 0.34)} 0`;
    case 'arrow': return `M ${f(-s)} ${f(s * 0.34)} L ${f(s * 0.28)} ${f(s * 0.34)} L ${f(s * 0.28)} ${f(s * 0.78)} L ${f(s)} 0 L ${f(s * 0.28)} ${f(-s * 0.78)} L ${f(s * 0.28)} ${f(-s * 0.34)} L ${f(-s)} ${f(-s * 0.34)} Z`;
    case 'star': return sparkPath(s);
  }
}

function frameElement(sign: NeonSign, stroke: string, strokeWidth: number, opacity: number, dash?: string) {
  const common = {
    fill: 'none', stroke, strokeWidth, opacity,
    strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
    strokeDasharray: dash,
  };
  if (sign.frame === 'circle') return <ellipse rx={f(sign.rx)} ry={f(sign.ry)} {...common} />;
  if (sign.frame === 'diamond') {
    return <polygon points={`0,${f(-sign.ry)} ${f(sign.rx)},0 0,${f(sign.ry)} ${f(-sign.rx)},0`} {...common} />;
  }
  return (
    <rect x={f(-sign.rx)} y={f(-sign.ry)} width={f(sign.rx * 2)} height={f(sign.ry * 2)}
      rx={f(Math.min(sign.rx, sign.ry) * 0.42)} {...common} />
  );
}

function SignLayer({ sign, paint, part, mode, slash, birthStartIndex, tapNonce = 0 }: {
  sign: NeonSign;
  paint: Paint;
  part: 'back' | 'front';
  mode: 'grow' | 'still' | 'ungrow';
  slash: Point | null;
  birthStartIndex: number;
  tapNonce?: number;
}) {
  const showSign = (part === 'front') === (sign.layer === 'front');
  const tone = paint.tones[sign.tone];
  const delay = Math.max(0, sign.characterIndex - birthStartIndex) * 80;
  const pull = slashPull(sign.centre, slash, 0.7);
  const flickerClass = mode === 'still' && paint.quality.tier !== 'low'
    ? sign.flicker === 'buzz' ? 'neon-buzz' : sign.flicker === 'blink' ? 'neon-blink' : undefined
    : undefined;
  const tubeStroke = paint.mode === 'cross-stitch'
    ? `url(#${paint.uid}-stitch-tube-${sign.tone})` : tone;
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp
    ? `url(#${paint.uid}-rough)` : undefined;
  return (
    <g data-growth-id={sign.id}>
      {part === 'back' && (
        <>
          {/* Puddle reflection smear under the baseline. */}
          <g aria-hidden="true" opacity={paint.lightStage ? 0.16 : 0.3}>
            {[0, 1, 2].map((i) => (
              <rect key={i}
                x={f(sign.reflection.x - sign.reflection.width * (1 - i * 0.18))}
                y={f(sign.anchor.y + X_HEIGHT * (1.08 + i * 0.34))}
                width={f(sign.reflection.width * 2 * (1 - i * 0.18))}
                height={f(7 - i * 1.6)}
                rx="4" fill={tone} opacity={0.5 - i * 0.14}
                className={paint.quality.tier !== 'low' ? 'neon-puddle-shimmer' : undefined}
                style={{ animationDelay: `${-sign.phase - i * 0.4}s` }} />
            ))}
          </g>
          {/* Hanger wires from glyph to frame. */}
          {sign.hangers.map((hanger, i) => (
            <line key={i} x1={f(hanger.from.x)} y1={f(hanger.from.y)}
              x2={f(hanger.to.x)} y2={f(hanger.to.y)}
              stroke={paint.wire} strokeOpacity="0.32" strokeWidth="2" />
          ))}
        </>
      )}
      {showSign && (
        <g transform={`translate(${f(sign.centre.x + pull.x)} ${f(sign.centre.y + pull.y)}) rotate(${f(sign.tilt)})`}
          style={{
            transition: slash ? 'none' : `transform ${motionDuration(520, paint.controls.slashSpring)}ms cubic-bezier(0.22, 1.2, 0.36, 1)`,
          }}>
          <g
            className={mode === 'grow' ? 'neon-sign-on' : mode === 'ungrow' ? 'neon-short' : flickerClass}
            style={mode === 'grow'
              ? {
                animationDelay: `${motionDelay(delay, paint.controls.birthSpeed)}ms`,
                animationDuration: `${motionDuration(900, paint.controls.birthSpeed)}ms`,
              }
              : mode === 'ungrow'
                ? { animationDuration: `${motionDuration(560, paint.controls.shortSpeed)}ms` }
                : flickerClass
                  ? {
                    animationDelay: `${-sign.phase * 100 / paint.controls.flicker}s`,
                    animationDuration: `${(sign.flicker === 'buzz' ? 2.6 : 4.4) * 100 / paint.controls.flicker}s`,
                  }
                  : undefined}
          >
            <g key={tapNonce || undefined} data-tap-spark={tapNonce || undefined}
              className={mode === 'still' && tapNonce ? 'neon-tap-spark' : undefined} filter={rough}>
              {/* Tube glow, body and hot core. Glow is the sign
                  itself, kept to the frame and motif only. */}
              {paint.mode === 'original' && frameElement(sign, tone, 13, paint.lightStage ? 0.16 : 0.3)}
              {frameElement(sign, tubeStroke,
                paint.mode === 'cross-stitch' ? paint.stitchCell * 0.62
                  : paint.mode === 'crayon' ? paint.crayonW * 0.72 : 5,
                0.96)}
              {paint.mode === 'original' && frameElement(sign, paint.contour, 1.7, 0.9)}
              <path d={motifPath(sign)}
                fill={paint.mode === 'cross-stitch' ? `url(#${paint.uid}-stitch-tube-${sign.tone})` : tone}
                fillOpacity={sign.motif === 'ring' ? 0.9 : 0.92}
                stroke={paint.mode === 'crayon' ? paint.deepTones[sign.tone] : 'none'}
                strokeWidth={paint.crayonW * 0.4} />
              {thinParticles(sign.bulbs, paint.quality.particleScale).map((bulb, i) => (
                <circle key={i}
                  cx={f(bulb.x - sign.centre.x)} cy={f(bulb.y - sign.centre.y)}
                  r={paint.mode === 'cross-stitch' ? paint.stitchCell * 0.2 : 4.2}
                  fill={paint.mode === 'cross-stitch' ? `url(#${paint.uid}-stitch-contour)` : paint.contour}
                  stroke={tone} strokeWidth="1.6" />
              ))}
            </g>
          </g>
          {/* Drips off the lower edge. */}
          {thinParticles(sign.drips, paint.quality.particleScale).map((drip, i) => (
            <line key={i}
              x1={f(drip.x - sign.centre.x)} y1={f(drip.y - sign.centre.y)}
              x2={f(drip.x - sign.centre.x - 4)} y2={f(drip.y - sign.centre.y + drip.length)}
              stroke={paint.alley.rain} strokeOpacity="0.55" strokeWidth="2.4"
              strokeLinecap="round"
              className={paint.quality.tier !== 'low' ? 'neon-drip' : undefined}
              style={{ animationDelay: `${-drip.phase}s`, animationDuration: `${2.2 * 100 / paint.controls.rainSpeed}s` }} />
          ))}
        </g>
      )}
    </g>
  );
}

/**
 * Wet alley backdrop inside the SVG, so stage, Poster and exports
 * share it: blue-black wall, faint brick courses, two distant
 * sign glows at the edges, an awning line high up, puddle glow
 * low down and fine grain. Minimal renders the flat palette only.
 */
function NeonBackdrop({ paint, viewBox, seed, band, index }: {
  paint: Paint;
  viewBox: StageViewBox;
  seed: number;
  band: boolean;
  index: number;
}) {
  const { x, y, width: w, height: h } = viewBox;
  if (paint.backgroundMode === 'minimal') {
    return (
      <rect x={x} y={y} width={w} height={h} fill={paint.page}
        data-background-mode="minimal" />
    );
  }
  const rng = rngFor(['neon-alley', seed, index]);
  const styleFactor = paint.mode === 'cross-stitch' ? 0.4
    : paint.mode === 'crayon' ? 0.74 : 0.88;
  const strength = (paint.signatureAlley ? 0.85 : 0.55)
    * (paint.lightStage ? 0.55 : 1) * styleFactor;
  const brickRows = paint.quality.tier === 'low' ? 5 : 9;
  const bricks = Array.from({ length: brickRows }, (_, i) => y + ((i + 1) / (brickRows + 1)) * h);
  const distant = Array.from({ length: paint.quality.tier === 'low' ? 2 : 4 }, (_, i) => ({
    x: x + (i % 2 === 0 ? range(rng, 0.02, 0.1) : range(rng, 0.9, 0.98)) * w,
    y: y + range(rng, 0.12, 0.72) * h,
    rx: range(rng, 0.02, 0.045) * w,
    ry: range(rng, 0.05, 0.13) * h,
    tone: i % 2,
  }));
  return (
    <g aria-hidden="true" data-background-mode="themed" data-neon-alley={paint.signatureAlley ? 'neon-alley' : 'derived'}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-alley-base)`} />
      {bricks.map((by, i) => (
        <line key={i} x1={x} y1={f(by)} x2={x + w} y2={f(by)}
          stroke={paint.alley.rain} strokeOpacity={0.05 * strength + 0.02} strokeWidth="1.4" />
      ))}
      {/* Awning line high in the frame. */}
      <path d={`M ${f(x)} ${f(y + h * 0.09)} L ${f(x + w)} ${f(y + h * (band ? 0.05 : 0.07))}`}
        stroke={paint.alley.glowB} strokeOpacity={0.22 * strength} strokeWidth="3" />
      {distant.map((sign, i) => (
        <g key={i} opacity={0.5 * strength}>
          <rect x={f(sign.x - sign.rx)} y={f(sign.y - sign.ry)}
            width={f(sign.rx * 2)} height={f(sign.ry * 2)} rx={f(sign.rx * 0.5)}
            fill="none" stroke={sign.tone ? paint.alley.glowB : paint.alley.glowA}
            strokeWidth="3" opacity="0.55"
            filter={paint.quality.filters ? `url(#${paint.uid}-alley-blur)` : undefined} />
          <line x1={f(sign.x)} y1={f(sign.y + sign.ry)} x2={f(sign.x - 3)} y2={f(sign.y + sign.ry + h * 0.05)}
            stroke={paint.alley.rain} strokeOpacity="0.4" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
      {/* Puddle glow low in the frame. */}
      <ellipse cx={x + w / 2} cy={y + h * 1.02} rx={w * 0.66} ry={h * 0.3}
        fill={`url(#${paint.uid}-alley-puddle)`} opacity={0.5 * strength} />
      <rect x={x} y={y} width={w} height={h}
        fill={`url(#${paint.uid}-alley-vignette)`} opacity={band ? 0.55 : 1} />
      {paint.quality.filters && (
        <rect x={x} y={y} width={w} height={h} fill="#ffffff"
          opacity={paint.lightStage ? 0.012 : 0.02}
          filter={`url(#${paint.uid}-alley-grain)`} />
      )}
    </g>
  );
}

function NeonClickBursts({ bursts, paint }: { bursts: ClickBurst[]; paint: Paint }) {
  return (
    <>
      {bursts.map((burst) => (
        <g key={burst.id} aria-hidden="true" data-export-ignore="true" data-click-burst="neon-rain"
          transform={`translate(${f(burst.fit.tx)} ${f(burst.fit.ty)}) scale(${burst.fit.scale})`}>
          <g transform={`translate(${f(burst.x)} ${f(burst.y)})`}
            style={{ '--tap-energy': String(burst.energy) } as React.CSSProperties}>
            <circle className="click-burst-ring" r={f(burst.radius * 0.55)} fill="none"
              stroke={paint.tones[1]} strokeWidth="3" />
            {[0, 72, 144, 216, 288].map((angle, i) => (
              <path key={angle} className="click-burst-spark"
                style={{ '--burst-angle': `${angle}deg`, animationDelay: `${i * 22}ms` } as React.CSSProperties}
                d={boltPath(burst.radius * 0.24)}
                transform={`translate(0 ${f(-burst.radius * 0.95)})`}
                fill={paint.tones[i % paint.tones.length]} />
            ))}
          </g>
        </g>
      ))}
    </>
  );
}

export const NeonScene = memo(forwardRef<SVGSVGElement, Props>(function NeonScene(
  {
    scene, theme, stillIds, ghosts, displayText, viewBox, fit, exportFit,
    caretStill, hideCaret, showCaret, styleMode = 'original',
    styleParams = DEFAULT_STYLE_PARAMS, popDrops = [], slashTrail = [],
    storm = false, birthStartIndex = 0, backdrop = 'full', backdropIndex = 0,
    backgroundMode = 'themed', quality = QUALITY_PROFILES.high,
    clickBursts = [], tappedSign = null, stormKey = 0, stormSummoned = false,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const controls = NEON_MOTION;
  const paint = resolvePaint(theme, styleMode, styleParams, uid, fit.scale, quality, backgroundMode, controls);
  const caretAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = caretAnchor ? caretAnchor.x + caretAnchor.width / 2 + 10 : 0;
  const caretY = caretAnchor?.y ?? 0;
  const slash = slashTrail.length > 0 ? slashTrail[slashTrail.length - 1] : null;
  const stitch = (color: string) => (
    <path d={`M ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.88)} M ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.88)}`}
      stroke={color} strokeWidth={Math.max(0.9, paint.stitchCell * 0.34)} strokeLinecap="round" fill="none" />
  );
  const modeFor = (id: string) => (stillIds.has(id) ? 'still' as const : 'grow' as const);

  return (
    <svg
      ref={ref}
      className="bloom-svg neon-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={displayText ? `Neon Rain signs spelling ${displayText}` : 'Empty alley, type a word'}
      xmlns="http://www.w3.org/2000/svg"
      style={paint.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' as const } : undefined}
    >
      <defs>
        {paint.mode === 'cross-stitch' && (<>
          {paint.tones.map((tone, i) => (
            <pattern key={i} id={`${uid}-stitch-tube-${i}`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
              {stitch(tone)}
            </pattern>
          ))}
          <pattern id={`${uid}-stitch-text`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.text)}
          </pattern>
          <pattern id={`${uid}-stitch-contour`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.contour)}
          </pattern>
          <pattern id={`${uid}-aida`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            <circle cx={paint.stitchCell / 2} cy={paint.stitchCell / 2} r={Math.max(0.55, paint.stitchCell * 0.07)} fill={paint.text} opacity="0.3" />
          </pattern>
        </>)}
        {backgroundMode === 'themed' && (<>
          <linearGradient id={`${uid}-alley-base`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor={paint.alley.deep} />
            <stop offset="45%" stopColor={paint.page} />
            <stop offset="80%" stopColor={paint.alley.wall} />
            <stop offset="100%" stopColor={paint.alley.deep} />
          </linearGradient>
          <radialGradient id={`${uid}-alley-puddle`}>
            <stop offset="0%" stopColor={paint.alley.puddle} stopOpacity={paint.lightStage ? 0.35 : 0.65} />
            <stop offset="60%" stopColor={paint.alley.glowB} stopOpacity={paint.lightStage ? 0.1 : 0.2} />
            <stop offset="100%" stopColor={paint.alley.puddle} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-alley-vignette`} cx="50%" cy="46%" r="78%">
            <stop offset="54%" stopColor={paint.alley.deep} stopOpacity="0" />
            <stop offset="100%" stopColor={paint.alley.deep} stopOpacity={paint.lightStage ? 0.14 : 0.48} />
          </radialGradient>
        </>)}
        {quality.filters && backgroundMode === 'themed' && (<>
          <filter id={`${uid}-alley-blur`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <filter id={`${uid}-alley-grain`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="9" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </>)}
        {paint.mode === 'crayon' && quality.crayonWarp && (
          <filter id={`${uid}-rough`} x="-8%" y="-8%" width="116%" height="116%">
            <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="2" seed="13" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.max(1.2, paint.crayonW * 1.25)} />
          </filter>
        )}
      </defs>
      <NeonBackdrop paint={paint} viewBox={viewBox} seed={scene.seed}
        band={backdrop === 'band'} index={backdropIndex} />
      {paint.mode === 'cross-stitch' && (
        <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={`url(#${uid}-aida)`} />
      )}
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <g aria-hidden="true">
          {/* Rain streaks, near drops longer and brighter. */}
          {thinParticles(scene.rain, quality.particleScale).map((drop, i) => (
            <line key={i}
              x1={f(drop.x)} y1={f(drop.y)}
              x2={f(drop.x - drop.length * 0.16)} y2={f(drop.y + drop.length)}
              stroke={paint.alley.rain}
              strokeOpacity={0.12 + drop.depth * 0.4}
              strokeWidth={1.4 + drop.depth * 1.6}
              strokeLinecap="round"
              className={quality.tier !== 'low' && i % 2 === 0 ? 'neon-rain-fall' : undefined}
              style={quality.tier !== 'low' && i % 2 === 0 ? {
                animationDelay: `${-drop.phase * 1.15 * 100 / controls.rainSpeed}s`,
                animationDuration: `${(1.35 - drop.depth * 0.45) * 100 / controls.rainSpeed}s`,
              } : undefined} />
          ))}
          {/* Puddle ripples under the words. */}
          {thinParticles(scene.ripples, quality.particleScale).map((ripple, i) => (
            <ellipse key={i} cx={f(ripple.x)} cy={f(ripple.y)}
              rx={f(ripple.rx)} ry={f(ripple.rx * 0.24)}
              fill="none" stroke={paint.alley.rain}
              strokeOpacity={paint.lightStage ? 0.22 : 0.34} strokeWidth="2"
              className={quality.tier !== 'low' ? 'neon-ripple' : undefined}
              style={{ animationDelay: `${-ripple.phase}s` }} />
          ))}
          {/* Wires between adjacent signs, bulbs strung along. */}
          {scene.links.map((link) => (
            <g key={link.id} data-growth-id={link.id}>
              <path d={link.path} fill="none" stroke={paint.wire}
                strokeOpacity="0.4" strokeWidth="2.6" strokeLinecap="round"
                className={modeFor(link.id) === 'grow' ? 'neon-wire-draw' : undefined}
                pathLength={1}
                style={modeFor(link.id) === 'grow' ? {
                  animationDuration: `${motionDuration(700, controls.birthSpeed)}ms`,
                } : undefined} />
              {link.bulbs.map((bulb, i) => (
                <circle key={i} cx={f(bulb.x)} cy={f(bulb.y)} r="4.6"
                  fill={paint.contour} stroke={paint.tones[(link.fromIndex + i) % 4]}
                  strokeWidth="1.8" />
              ))}
            </g>
          ))}
          {/* Broken wire stubs at line edges and space cuts. */}
          {scene.stubs.map((stub) => (
            <g key={stub.id} data-growth-id={stub.id}>
              <path d={stub.path} fill="none" stroke={paint.wire}
                strokeOpacity="0.42" strokeWidth="2.6" strokeLinecap="round"
                strokeDasharray={stub.cutBySpace ? '7 6' : undefined} />
              <path d={sparkPath(stub.cutBySpace ? 17 : 12)}
                transform={`translate(${f(stub.spark.x)} ${f(stub.spark.y)})`}
                fill={paint.tones[1]}
                className={quality.tier !== 'low' ? 'neon-spark-pulse' : undefined} />
            </g>
          ))}
          {scene.signs.map((sign) => (
            <SignLayer key={`${sign.id}-back`} sign={sign} paint={paint} part="back"
              mode={modeFor(sign.id)} slash={slash} birthStartIndex={birthStartIndex}
              tapNonce={tappedSign?.id === sign.id ? tappedSign.nonce : 0} />
          ))}
        </g>
        {/* Word reflection in the wet ground, mirrored and dim. */}
        {paint.mode === 'original' && scene.anchors.map((anchor) => {
          const glyph = anchor.char === ' ' ? '\u00A0' : anchor.char;
          return (
            <g key={`refl-${anchor.index}`} aria-hidden="true" opacity={paint.lightStage ? 0.06 : 0.09}
              style={{
                transform: `translate(${f(anchor.x)}px, ${f(anchor.y + X_HEIGHT * 1.38)}px) scale(${fit.condense * 0.84}, -0.38)`,
                transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)',
              }}>
              <text className="scene-text"
                fontFamily="'Playfair Display', Didot, 'Bodoni MT', Georgia, serif"
                fontSize={scene.fontSize} fontWeight={700} textAnchor="middle"
                fill={paint.tones[anchor.index % 4]}>{glyph}</text>
            </g>
          );
        })}
        {scene.anchors.map((anchor) => {
          const isCap = /[\p{Lu}0-9]/u.test(anchor.char);
          const glyphY = isCap ? fit.capSquash : 1;
          const glyph = anchor.char === ' ' ? '\u00A0' : anchor.char;
          const common = {
            className: 'scene-text',
            fontFamily: "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif",
            fontSize: scene.fontSize,
            fontWeight: 700,
            textAnchor: 'middle' as const,
          };
          // Bold condensed sign lettering: narrower than the serif
          // worlds, stroked so the tube weight reads at a glance.
          const transform = `translate(${f(anchor.x)}px, ${f(anchor.y)}px) scale(${fit.condense * 0.84}, ${glyphY})`;
          if (paint.mode === 'crayon') {
            return (
              <g key={`${anchor.index}-${anchor.char}`} aria-hidden="true" style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
                <text {...common} x={-1.6} y={1.1} fill={paint.text} stroke={paint.text}
                  strokeWidth={paint.crayonW * 1.6} opacity="0.58" filter={quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                <text {...common} x={0.8} y={-0.6} fill={paint.text} stroke={paint.text}
                  strokeWidth={paint.crayonW} opacity="1" filter={quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
              </g>
            );
          }
          const textPaint = paint.mode === 'cross-stitch'
            ? { fill: `url(#${uid}-stitch-text)`, stroke: `url(#${uid}-stitch-text)`, strokeWidth: paint.stitchCell * 0.58 }
            : { fill: paint.text, stroke: paint.text, strokeWidth: 2.4 };
          return (
            <g key={`${anchor.index}-${anchor.char}`} aria-hidden="true"
              style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
              {paint.mode === 'original' && anchor.char.trim() && (
                <>
                  {/* Chromatic glitch split, quiet until it jumps. */}
                  <text {...common} x={-3.2} fill="none" stroke={paint.tones[0]} strokeWidth="2"
                    opacity={paint.lightStage ? 0.22 : 0.42}
                    className={quality.tier !== 'low' ? 'neon-glitch-a' : undefined}
                    style={{ animationDelay: `${-(anchor.index % 5) * 0.9}s` }}>{glyph}</text>
                  <text {...common} x={3.2} fill="none" stroke={paint.tones[1]} strokeWidth="2"
                    opacity={paint.lightStage ? 0.22 : 0.42}
                    className={quality.tier !== 'low' ? 'neon-glitch-b' : undefined}
                    style={{ animationDelay: `${-(anchor.index % 5) * 0.9}s` }}>{glyph}</text>
                </>
              )}
              <text {...common} {...textPaint}>{glyph}</text>
            </g>
          );
        })}
        <g aria-hidden="true">
          {scene.signs.map((sign) => (
            <SignLayer key={`${sign.id}-front`} sign={sign} paint={paint} part="front"
              mode={modeFor(sign.id)} slash={slash} birthStartIndex={birthStartIndex}
              tapNonce={tappedSign?.id === sign.id ? tappedSign.nonce : 0} />
          ))}
        </g>
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
          {ghost.scene.signs.filter((sign) => ghost.ids.has(sign.id)).map((sign) => (
            <g key={sign.id}>
              <SignLayer sign={sign} paint={paint} part="back" mode="ungrow"
                slash={null} birthStartIndex={0} />
              <SignLayer sign={sign} paint={paint} part="front" mode="ungrow"
                slash={null} birthStartIndex={0} />
            </g>
          ))}
        </g>
      ))}
      {/* Sparks from a short-circuited sign, never a fade. */}
      {popDrops.map((drop) => (
        <g key={drop.id} aria-hidden="true" data-export-ignore="true" data-sparks="true"
          opacity={popDropOpacity(drop)}
          transform={drop.fit
            ? `translate(${f(drop.fit.tx)} ${f(drop.fit.ty)}) scale(${drop.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <g transform={`translate(${f(drop.x)} ${f(drop.y)}) rotate(${f(drop.rotation)}) scale(${f(popDropScale(drop))})`}>
            <path d={boltPath(drop.size * 1.3)} fill={paint.tones[1]} />
            <circle r={f(drop.size * 0.26)} fill={paint.contour} />
          </g>
        </g>
      ))}
      {/* Electric slash while dragging: jagged glowing trail. */}
      {slashTrail.length > 1 && (
        <g aria-hidden="true" data-export-ignore="true" data-electric-slash="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <polyline points={slashTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.tones[1]} strokeOpacity="0.35"
            strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={slashTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.contour} strokeOpacity="0.95"
            strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray="16 7" className="neon-slash-flow" />
        </g>
      )}
      {/* Storm visitor: a bolt sprite rides a sheet of rain in
          from one edge and out the other, like the comet and the
          butterfly in their worlds. */}
      {storm && (
        <g key={stormKey} aria-hidden="true" data-export-ignore="true" data-storm-visitor="true"
          data-storm-summoned={stormSummoned || undefined} className="neon-storm"
          style={{
            animationDuration: `${(stormSummoned
              ? 21
              : 4.14 + 16.86 * 100 / Math.max(10, controls.visitorCall)) * 100 / controls.visitorSpeed}s`,
            animationDelay: stormSummoned
              ? '0s'
              : `${3 * 100 / Math.max(10, controls.visitorCall) * 100 / controls.visitorSpeed}s`,
          }}>
          {thinParticles([-120, -70, -25, 30, 80, 130], quality.particleScale).map((x, i) => (
            <line key={x} x1={x} y1={-70 + (i % 3) * 26} x2={x - 16} y2={30 + (i % 3) * 26}
              stroke={paint.alley.rain} strokeOpacity="0.55" strokeWidth="3.4" strokeLinecap="round" />
          ))}
          <path d={boltPath(58)} fill={paint.tones[0]} stroke={paint.contour} strokeWidth="3" />
          <path d={sparkPath(24)} transform="translate(52 -38)" fill={paint.tones[1]} />
        </g>
      )}
      <NeonClickBursts bursts={clickBursts} paint={paint} />
      {!hideCaret && (showCaret ?? displayText.length === 0) && (
        <g aria-hidden="true" data-export-ignore="true" className="scene-fit"
          style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}>
          <rect
            className={caretStill ? 'stage-caret still' : 'stage-caret'}
            x={f(caretX)}
            y={f(caretY - ASCENDER * 0.62)}
            width="2.6"
            height={f(ASCENDER * 0.62)}
            fill={paint.tones[1]}
          />
        </g>
      )}
    </svg>
  );
}));
