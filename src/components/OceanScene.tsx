import { forwardRef, memo, useId } from 'react';
import { ASCENDER, X_HEIGHT, type Point } from '../engine/scene';
import {
  currentPull,
  type OceanLetter,
  type OceanScene as Scene,
  type OceanWave,
} from '../engine/ocean';
import { themedReef, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, type StyleMode, type StyleParams } from '../engine/styleModes';
import {
  popDropOpacity, popDropScale, type PopDrop,
} from '../engine/life';
import { thinParticles, QUALITY_PROFILES, type QualityProfile } from '../engine/quality';
import {
  OCEAN_MOTION, motionDelay, motionDuration, type OceanMotion,
} from '../engine/authoredMotion';
import type { SceneFit, StageViewBox } from './BloomScene';
import type { ClickBurst } from '../engine/clickMotion';

/** Removed letters lingering while they pop like bubbles. */
export interface OceanGhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  stillIds: ReadonlySet<string>;
  ghosts: OceanGhostLayer[];
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  caretStill: boolean;
  hideCaret?: boolean;
  showCaret?: boolean;
  styleMode?: StyleMode;
  styleParams?: StyleParams;
  /** Bubbles from a popped letter. Never exported. */
  popDrops?: PopDrop[];
  /** Current trail in local scene coordinates, while dragging. */
  currentTrail?: Point[];
  /** Fish visitor crossing the stage. Stage only, never exported. */
  fish?: boolean;
  birthStartIndex?: number;
  backdrop?: 'full' | 'band';
  backdropIndex?: number;
  backgroundMode?: BackgroundMode;
  quality?: QualityProfile;
  clickBursts?: ClickBurst[];
  tappedLetter?: { id: string; nonce: number } | null;
  fishKey?: number;
  fishSummoned?: boolean;
}

interface Paint {
  mode: StyleMode;
  uid: string;
  page: string;
  text: string;
  wave: string;
  coral: string;
  shell: string;
  seaweed: string;
  pearl: string;
  crayonW: number;
  stitchCell: number;
  lightStage: boolean;
  signatureReef: boolean;
  backgroundMode: BackgroundMode;
  quality: QualityProfile;
  controls: OceanMotion;
  reef: ReturnType<typeof themedReef>;
}

function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return 0;
  return (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
}

function resolvePaint(
  theme: BackgroundTheme,
  mode: StyleMode,
  params: StyleParams,
  uid: string,
  fitScale: number,
  quality: QualityProfile,
  backgroundMode: BackgroundMode,
  controls: OceanMotion,
): Paint {
  const unit = 139 / Math.max(0.2, fitScale);
  const lightStage = luminance(theme.page) > 150;
  // On a light stage the bright roles wash out, so deep roles
  // carry the reef. A deep role that is itself pale (the cream
  // on Tomato) falls back to the text colour for contrast.
  const deep = (role: string) => (luminance(role) > 175 ? theme.text : role);
  return {
    mode, uid,
    page: theme.page,
    text: theme.text,
    wave: lightStage ? deep(theme.leaf) : theme.vine,
    coral: lightStage ? deep(theme.flowerDeep) : theme.flower,
    shell: lightStage ? deep(theme.flowerDeep) : (luminance(theme.contour) > 90 ? theme.contour : theme.flower),
    seaweed: lightStage ? deep(theme.leaf) : theme.leaf,
    pearl: lightStage ? theme.page : (luminance(theme.contour) > 120 ? theme.contour : '#ffffff'),
    crayonW: params.crw * unit * 1.1,
    stitchCell: (X_HEIGHT / params.spx) * 1.9 * (fitScale < 0.6 ? 1.45 : 1),
    lightStage,
    signatureReef: Boolean(theme.reef),
    backgroundMode,
    quality,
    controls,
    reef: themedReef(theme),
  };
}

const f = (n: number) => n.toFixed(1);
const FONT = "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif";

/** Sparse reef ornament at a letter edge. One small motif per
 * letter, alternating above and below, never a row of icons. */
function Ornament({ letter, paint }: { letter: OceanLetter; paint: Paint }) {
  const s = letter.ornamentSize / 40;
  const flip = 1;
  const stitch = paint.mode === 'cross-stitch';
  return (
    <g aria-hidden="true" data-ocean-ornament={letter.ornament}
      transform={`translate(${f(letter.ornamentAt.x)} ${f(letter.ornamentAt.y)}) scale(${f(s)} ${f(s * flip)})`}
      opacity={stitch ? 0.9 : 0.96}>
      {letter.ornament === 'coral' && (
        <g fill="none" stroke={paint.coral} strokeWidth="7" strokeLinecap="round">
          <path d="M0 26 C-2 8 2 -8 0 -28" />
          <path d="M0 4 C-14 -2 -20 -12 -24 -26" />
          <path d="M1 -6 C14 -12 19 -20 23 -32" />
          <path d="M-13 -13 C-20 -16 -25 -15 -31 -20" strokeWidth="5.5" />
          <circle cx="0" cy="-31" r="4.5" fill={paint.shell} stroke="none" />
          <circle cx="-25" cy="-29" r="4" fill={paint.shell} stroke="none" />
          <circle cx="24" cy="-35" r="4" fill={paint.shell} stroke="none" />
        </g>
      )}
      {letter.ornament === 'shell' && (
        <g>
          <path d="M-30 18 C-34 -12 -16 -30 0 -30 C16 -30 34 -12 30 18 C18 26 -18 26 -30 18 Z"
            fill={paint.shell} fillOpacity={paint.lightStage ? 0.55 : 0.82}
            stroke={paint.coral} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M0 20 L0 -28 M0 20 L-18 -22 M0 20 L18 -22 M0 20 L-28 -4 M0 20 L28 -4"
            fill="none" stroke={paint.coral} strokeWidth="2.6" strokeLinecap="round" opacity="0.75" />
          <circle cx="0" cy="20" r="5" fill={paint.coral} />
        </g>
      )}
      {letter.ornament === 'seaweed' && (
        <g fill={paint.seaweed} opacity="0.9">
          <path d="M-16 28 C-24 4 -8 -14 -16 -36 C-2 -18 -4 6 -6 28 Z" />
          <path d="M2 28 C-4 2 12 -16 4 -42 C18 -20 14 8 12 28 Z" opacity="0.82" />
          <path d="M18 28 C14 8 26 -8 20 -28 C30 -12 28 10 26 28 Z" opacity="0.7" />
        </g>
      )}
      {letter.ornament === 'bubbles' && (
        <g fill={paint.pearl} fillOpacity="0.14" stroke={paint.reef.bubble} strokeWidth="3">
          <circle cx="-14" cy="10" r="10" />
          <circle cx="8" cy="-8" r="14" />
          <circle cx="22" cy="14" r="7" />
          <circle cx="3" cy="-14" r="3.4" fill={paint.pearl} fillOpacity="0.85" stroke="none" />
        </g>
      )}
    </g>
  );
}

/**
 * One pearl letter floating over the tide. Original keeps the
 * serif readable with a soft water shadow; Cross-stitch and
 * Crayon redraw the same letter in their own material.
 */
function LetterLayer({ letter, paint, fit, mode, current, birthStartIndex, tapNonce = 0 }: {
  letter: OceanLetter;
  paint: Paint;
  fit: SceneFit;
  mode: 'grow' | 'still' | 'ungrow';
  current: Point | null;
  birthStartIndex: number;
  tapNonce?: number;
}) {
  const pull = currentPull(letter.centre, current, 0.85);
  const isCap = /[\p{Lu}0-9]/u.test(letter.char);
  const glyphY = isCap ? fit.capSquash : 1;
  const delay = Math.max(0, letter.characterIndex - birthStartIndex) * 70;
  const bob = mode === 'still' && paint.quality.tier !== 'low';
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp
    ? `url(#${paint.uid}-rough)` : undefined;
  const common = {
    className: 'scene-text',
    fontFamily: FONT,
    fontSize: 220,
    fontWeight: 500,
    textAnchor: 'middle' as const,
  };
  return (
    <g data-growth-id={letter.id} data-ocean-letter="true"
      style={{
        transform: `translate(${f(letter.anchor.x + pull.x)}px, ${f(letter.anchor.y + letter.lift + pull.y)}px) rotate(${f(letter.tilt)}deg) scale(${fit.condense}, ${glyphY})`,
        transition: current
          ? 'none'
          : `transform ${motionDuration(640, paint.controls.currentSpring)}ms cubic-bezier(0.22, 1.15, 0.36, 1)`,
      }}>
      <g
        key={tapNonce || undefined}
        data-tap-ripple={tapNonce || undefined}
        className={mode === 'grow' ? 'ocean-surface'
          : mode === 'ungrow' ? 'ocean-pop'
            : tapNonce ? 'ocean-tap-ripple'
              : bob ? 'ocean-bob' : undefined}
        style={mode === 'grow'
          ? {
            animationDelay: `${motionDelay(delay, paint.controls.birthSpeed)}ms`,
            animationDuration: `${motionDuration(820, paint.controls.birthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(560, paint.controls.popSpeed)}ms` }
            : bob
              ? {
                animationDelay: `${-letter.phase * 100 / paint.controls.tideSpeed}s`,
                animationDuration: `${4.6 * 100 / paint.controls.tideSpeed}s`,
              }
              : undefined}
        filter={rough}
      >
        {paint.mode === 'original' && (<>
          <text {...common} x="0" y="7" fill={paint.wave} opacity={paint.lightStage ? 0.18 : 0.3}>{letter.char}</text>
          <text {...common} fill={paint.text} stroke={paint.wave}
            strokeWidth="1.8" strokeLinejoin="round">{letter.char}</text>
          <text {...common} x="-1.2" y="-1.2" fill="none" stroke={paint.pearl}
            strokeWidth="1" opacity={paint.lightStage ? 0.35 : 0.55}>{letter.char}</text>
        </>)}
        {paint.mode === 'cross-stitch' && (
          <text {...common}
            fill={`url(#${paint.uid}-stitch-pearl)`}
            stroke={`url(#${paint.uid}-stitch-pearl)`}
            strokeWidth={paint.stitchCell * 0.55} strokeLinejoin="round">{letter.char}</text>
        )}
        {paint.mode === 'crayon' && (<>
          <text {...common} x={-1.4} y={1} fill={paint.wave} stroke={paint.wave}
            strokeWidth={paint.crayonW * 1.5} opacity="0.45" strokeLinejoin="round">{letter.char}</text>
          <text {...common} fill={paint.text} stroke={paint.wave}
            strokeWidth={paint.crayonW * 0.8} strokeLinejoin="round">{letter.char}</text>
        </>)}
      </g>
    </g>
  );
}

/** One tide line under a word, with a fainter echo. A trailing
 * space leaves bubbles waiting in the calm gap. */
function WaveLayer({ wave, paint, mode }: {
  wave: OceanWave;
  paint: Paint;
  mode: 'grow' | 'still' | 'ungrow';
}) {
  const stitch = paint.mode === 'cross-stitch';
  const stroke = stitch ? `url(#${paint.uid}-stitch-wave)` : paint.wave;
  return (
    <g data-growth-id={wave.id} data-ocean-wave="true"
      className={mode === 'ungrow' ? 'ocean-pop' : undefined}
      style={mode === 'ungrow'
        ? { animationDuration: `${motionDuration(560, paint.controls.popSpeed)}ms` }
        : undefined}>
      {paint.mode === 'original' && (
        <path d={wave.path} fill="none" stroke={paint.wave} strokeWidth="14"
          strokeLinecap="round" opacity={paint.lightStage ? 0.1 : 0.18} />
      )}
      <path d={wave.echoPath} fill="none" stroke={stroke}
        strokeWidth={stitch ? paint.stitchCell * 0.42 : 3}
        strokeLinecap="round" opacity="0.38" />
      <path d={wave.path} fill="none" stroke={stroke}
        strokeWidth={stitch ? paint.stitchCell * 0.6
          : paint.mode === 'crayon' ? paint.crayonW : 5.5}
        strokeLinecap="round" opacity="0.96"
        className={mode === 'grow' ? 'ocean-wave-draw' : undefined}
        pathLength={1}
        style={mode === 'grow' ? {
          animationDuration: `${motionDuration(760, paint.controls.birthSpeed)}ms`,
        } : undefined} />
      {paint.mode === 'original' && (
        <path d={wave.path} fill="none" stroke={paint.pearl} strokeWidth="1.6"
          strokeLinecap="round" opacity={paint.lightStage ? 0.45 : 0.65} />
      )}
      {wave.calmGap && wave.gapAt && (
        <g fill={paint.pearl} fillOpacity="0.14" stroke={paint.reef.bubble} strokeWidth="2.6"
          className={paint.quality.tier !== 'low' ? 'ocean-gap-bubbles' : undefined}>
          <circle cx={f(wave.gapAt.x)} cy={f(wave.gapAt.y)} r="9" />
          <circle cx={f(wave.gapAt.x + 22)} cy={f(wave.gapAt.y - 18)} r="6" />
          <circle cx={f(wave.gapAt.x + 8)} cy={f(wave.gapAt.y - 34)} r="4" />
        </g>
      )}
    </g>
  );
}

/**
 * Deep water backdrop inside the SVG, so stage, Poster and
 * exports share it: deep gradient, two soft glows, quiet light
 * rays, a sandy floor and a vignette. Minimal renders the flat
 * palette only.
 */
function OceanBackdrop({ paint, viewBox, band }: {
  paint: Paint;
  viewBox: StageViewBox;
  band: boolean;
}) {
  const { x, y, width: w, height: h } = viewBox;
  if (paint.backgroundMode === 'minimal') {
    return (
      <rect x={x} y={y} width={w} height={h} fill={paint.page}
        data-background-mode="minimal" />
    );
  }
  const strength = (paint.signatureReef ? 0.9 : 0.6)
    * (paint.lightStage ? 0.5 : 1)
    * (paint.mode === 'cross-stitch' ? 0.45 : paint.mode === 'crayon' ? 0.75 : 1);
  return (
    <g aria-hidden="true" data-background-mode="themed" data-ocean-reef={paint.signatureReef ? 'deep-reef' : 'derived'}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-reef-base)`} />
      <ellipse cx={x + w * 0.24} cy={y + h * 0.4} rx={w * 0.42} ry={h * 0.4}
        fill={`url(#${paint.uid}-reef-glow-a)`} opacity={0.42 * strength} />
      <ellipse cx={x + w * 0.8} cy={y + h * 0.46} rx={w * 0.4} ry={h * 0.38}
        fill={`url(#${paint.uid}-reef-glow-b)`} opacity={0.48 * strength} />
      {!band && (
        <g fill={paint.reef.bubble} opacity={0.028 * strength}>
          <polygon points={`${x + w * 0.18},${y} ${x + w * 0.3},${y} ${x + w * 0.42},${y + h} ${x + w * 0.24},${y + h}`} />
          <polygon points={`${x + w * 0.58},${y} ${x + w * 0.66},${y} ${x + w * 0.82},${y + h} ${x + w * 0.68},${y + h}`} />
        </g>
      )}
      <ellipse cx={x + w / 2} cy={y + h * 1.06} rx={w * 0.7} ry={h * 0.3}
        fill={`url(#${paint.uid}-reef-sand)`} opacity={0.6 * strength} />
      <rect x={x} y={y} width={w} height={h}
        fill={`url(#${paint.uid}-reef-vignette)`} opacity={band ? 0.55 : 1} />
      {paint.quality.filters && paint.quality.tier === 'high' && (
        <rect x={x} y={y} width={w} height={h} fill="#ffffff"
          opacity={paint.lightStage ? 0.008 : 0.013}
          filter={`url(#${paint.uid}-reef-grain)`} />
      )}
    </g>
  );
}

function OceanClickBursts({ bursts, paint }: { bursts: ClickBurst[]; paint: Paint }) {
  return (
    <>
      {bursts.map((burst) => (
        <g key={burst.id} aria-hidden="true" data-export-ignore="true" data-click-burst="ocean"
          transform={`translate(${f(burst.fit.tx)} ${f(burst.fit.ty)}) scale(${burst.fit.scale})`}>
          <g transform={`translate(${f(burst.x)} ${f(burst.y)})`}
            style={{ '--tap-energy': String(burst.energy) } as React.CSSProperties}>
            <circle className="click-burst-ring" r={f(burst.radius * 0.55)} fill="none"
              stroke={paint.wave} strokeWidth="3" />
            <circle className="click-burst-ring" r={f(burst.radius * 0.34)} fill="none"
              stroke={paint.pearl} strokeWidth="2" opacity="0.7" />
            {[0, 72, 144, 216, 288].map((angle, i) => (
              <circle key={angle} className="click-burst-spark"
                style={{ '--burst-angle': `${angle}deg`, animationDelay: `${i * 26}ms` } as React.CSSProperties}
                cx="0" cy={f(-burst.radius * 0.95)} r={f(5 + (i % 3) * 2.4)}
                fill={paint.pearl} fillOpacity="0.16"
                stroke={i % 2 ? paint.coral : paint.wave} strokeWidth="2.4" />
            ))}
          </g>
        </g>
      ))}
    </>
  );
}

/** One elegant fish: pearl belly, coral fin, quiet eye. */
function FishVisitor({ paint }: { paint: Paint }) {
  return (
    <g>
      <path d="M-58 0 C-30 -30 28 -34 62 -4 C70 2 70 6 62 12 C28 40 -30 34 -58 0 Z"
        fill={paint.wave} opacity="0.92" />
      <path d="M-54 0 L-92 -30 C-84 -8 -84 10 -92 32 Z" fill={paint.coral} opacity="0.9" />
      <path d="M-6 -24 C8 -42 30 -44 42 -30 C24 -24 8 -20 -6 -24 Z" fill={paint.coral} opacity="0.85" />
      <path d="M-44 4 C-14 22 30 24 58 8 C30 34 -22 32 -44 4 Z" fill={paint.pearl} opacity="0.5" />
      <circle cx="42" cy="-4" r="5" fill={paint.page} />
      <circle cx="43.5" cy="-5.5" r="1.8" fill={paint.pearl} />
      <path d="M18 -18 C10 -4 10 10 18 24" fill="none" stroke={paint.pearl}
        strokeWidth="3" strokeLinecap="round" opacity="0.55" />
    </g>
  );
}

export const OceanScene = memo(forwardRef<SVGSVGElement, Props>(function OceanScene(
  {
    scene, theme, stillIds, ghosts, displayText, viewBox, fit, exportFit,
    caretStill, hideCaret, showCaret, styleMode = 'original',
    styleParams = DEFAULT_STYLE_PARAMS, popDrops = [], currentTrail = [],
    fish = false, birthStartIndex = 0, backdrop = 'full',
    backgroundMode = 'themed', quality = QUALITY_PROFILES.high,
    clickBursts = [], tappedLetter = null, fishKey = 0, fishSummoned = false,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const controls = OCEAN_MOTION;
  const paint = resolvePaint(theme, styleMode, styleParams, uid, fit.scale, quality, backgroundMode, controls);
  const caretAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = caretAnchor ? caretAnchor.x + caretAnchor.width / 2 + 12 : 0;
  const caretY = caretAnchor?.y ?? 0;
  const current = currentTrail.length > 0 ? currentTrail[currentTrail.length - 1] : null;
  const stitch = (color: string) => (
    <path d={`M ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.88)} M ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.88)}`}
      stroke={color} strokeWidth={Math.max(0.9, paint.stitchCell * 0.34)} strokeLinecap="round" fill="none" />
  );
  const modeFor = (id: string) => (stillIds.has(id) ? 'still' as const : 'grow' as const);

  return (
    <svg
      ref={ref}
      className="bloom-svg ocean-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={displayText ? `Ocean reef spelling ${displayText}` : 'Empty water, type a word'}
      xmlns="http://www.w3.org/2000/svg"
      style={paint.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' as const } : undefined}
    >
      <defs>
        {paint.mode === 'cross-stitch' && (<>
          <pattern id={`${uid}-stitch-pearl`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.text)}
          </pattern>
          <pattern id={`${uid}-stitch-wave`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.wave)}
          </pattern>
          <pattern id={`${uid}-aida`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            <circle cx={paint.stitchCell / 2} cy={paint.stitchCell / 2} r={Math.max(0.55, paint.stitchCell * 0.07)} fill={paint.text} opacity="0.28" />
          </pattern>
        </>)}
        {backgroundMode === 'themed' && (<>
          <linearGradient id={`${uid}-reef-base`} x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor={paint.reef.water} />
            <stop offset="46%" stopColor={paint.page} />
            <stop offset="100%" stopColor={paint.reef.deep} />
          </linearGradient>
          <radialGradient id={`${uid}-reef-glow-a`}>
            <stop offset="0%" stopColor={paint.reef.glowA} stopOpacity={paint.lightStage ? 0.26 : 0.4} />
            <stop offset="100%" stopColor={paint.reef.glowA} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-reef-glow-b`}>
            <stop offset="0%" stopColor={paint.reef.glowB} stopOpacity={paint.lightStage ? 0.28 : 0.44} />
            <stop offset="100%" stopColor={paint.reef.glowB} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-reef-sand`}>
            <stop offset="0%" stopColor={paint.reef.sand} stopOpacity={paint.lightStage ? 0.4 : 0.7} />
            <stop offset="100%" stopColor={paint.reef.sand} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-reef-vignette`} cx="50%" cy="46%" r="78%">
            <stop offset="56%" stopColor={paint.reef.deep} stopOpacity="0" />
            <stop offset="100%" stopColor={paint.reef.deep} stopOpacity={paint.lightStage ? 0.12 : 0.42} />
          </radialGradient>
        </>)}
        {quality.filters && quality.tier === 'high' && backgroundMode === 'themed' && (
          <filter id={`${uid}-reef-grain`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="9" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        )}
        {paint.mode === 'crayon' && quality.crayonWarp && (
          <filter id={`${uid}-rough`} x="-8%" y="-8%" width="116%" height="116%">
            <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="2" seed="13" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.max(1.2, paint.crayonW * 1.25)} />
          </filter>
        )}
      </defs>
      <OceanBackdrop paint={paint} viewBox={viewBox} band={backdrop === 'band'} />
      {paint.mode === 'cross-stitch' && (
        <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={`url(#${uid}-aida)`} />
      )}
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        {/* Rising bubbles behind the word. */}
        <g aria-hidden="true">
          {thinParticles(scene.bubbles, quality.particleScale).map((bubble, i) => (
            <g key={i}
              className={quality.tier !== 'low' ? 'ocean-bubble-rise' : undefined}
              style={quality.tier !== 'low' ? {
                animationDelay: `${-bubble.phase * 7 * 100 / controls.bubbleSpeed}s`,
                animationDuration: `${(8 - bubble.depth * 3) * 100 / controls.bubbleSpeed}s`,
              } : undefined}>
              <circle cx={f(bubble.x)} cy={f(bubble.y)} r={f(bubble.radius)}
                fill={paint.pearl} fillOpacity="0.08"
                stroke={paint.reef.bubble}
                strokeOpacity={0.14 + bubble.depth * 0.3}
                strokeWidth={1.4 + bubble.depth} />
              <circle cx={f(bubble.x - bubble.radius * 0.34)} cy={f(bubble.y - bubble.radius * 0.36)}
                r={f(Math.max(1.2, bubble.radius * 0.2))}
                fill={paint.pearl} opacity={0.35 + bubble.depth * 0.4} />
            </g>
          ))}
        </g>
        {/* Caustic light pools low in the water. */}
        <g aria-hidden="true">
          {thinParticles(scene.caustics, quality.particleScale).map((pool, i) => (
            <ellipse key={i} cx={f(pool.x)} cy={f(pool.y)}
              rx={f(pool.rx)} ry={f(pool.rx * 0.14)}
              fill={paint.reef.glowB} opacity={paint.lightStage ? 0.05 : 0.07}
              className={quality.tier !== 'low' ? 'ocean-caustic' : undefined}
              style={{ animationDelay: `${-pool.phase}s` }} />
          ))}
        </g>
        {scene.letters.map((letter) => (
          <Ornament key={`ornament-${letter.id}`} letter={letter} paint={paint} />
        ))}
        {scene.waves.map((wave) => (
          <WaveLayer key={wave.id} wave={wave} paint={paint} mode={modeFor(wave.id)} />
        ))}
        {scene.letters.map((letter) => (
          <LetterLayer key={letter.id} letter={letter} paint={paint} fit={fit}
            mode={modeFor(letter.id)} current={current} birthStartIndex={birthStartIndex}
            tapNonce={tappedLetter?.id === letter.id ? tappedLetter.nonce : 0} />
        ))}
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
          {ghost.scene.waves.filter((wave) => ghost.ids.has(wave.id)).map((wave) => (
            <WaveLayer key={wave.id} wave={wave} paint={paint} mode="ungrow" />
          ))}
          {ghost.scene.letters.filter((letter) => ghost.ids.has(letter.id)).map((letter) => (
            <LetterLayer key={letter.id} letter={letter} paint={paint} fit={ghost.fit}
              mode="ungrow" current={null} birthStartIndex={0} />
          ))}
        </g>
      ))}
      {/* Bubbles from a popped letter, never a plain fade. */}
      {popDrops.map((drop) => (
        <g key={drop.id} aria-hidden="true" data-export-ignore="true" data-bubbles="true"
          opacity={popDropOpacity(drop)}
          transform={drop.fit
            ? `translate(${f(drop.fit.tx)} ${f(drop.fit.ty)}) scale(${drop.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <g transform={`translate(${f(drop.x)} ${f(drop.y)}) scale(${f(popDropScale(drop))})`}>
            <circle r={f(drop.size * 1.15)} fill={paint.pearl} fillOpacity="0.12"
              stroke={paint.reef.bubble} strokeWidth="2.4" />
            <circle cx={f(-drop.size * 0.36)} cy={f(-drop.size * 0.4)}
              r={f(Math.max(1.4, drop.size * 0.24))} fill={paint.pearl} opacity="0.85" />
          </g>
        </g>
      ))}
      {/* Drag current: one smooth flowing trail. */}
      {currentTrail.length > 1 && (
        <g aria-hidden="true" data-export-ignore="true" data-current="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <polyline points={currentTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.wave} strokeOpacity="0.28"
            strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={currentTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.pearl} strokeOpacity="0.9"
            strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray="2 14" className="ocean-current-flow" />
        </g>
      )}
      {/* Fish visitor swims edge to edge, then leaves. */}
      {fish && (
        <g key={fishKey} aria-hidden="true" data-export-ignore="true" data-fish-visitor="true"
          data-fish-summoned={fishSummoned || undefined} className="ocean-fish"
          style={{
            animationDuration: `${(fishSummoned
              ? 15
              : 4.5 + 19.5 * 100 / Math.max(10, controls.visitorCall)) * 100 / controls.visitorSpeed}s`,
            animationDelay: fishSummoned
              ? '0s'
              : `${2.5 * 100 / Math.max(10, controls.visitorCall) * 100 / controls.visitorSpeed}s`,
          }}>
          <FishVisitor paint={paint} />
        </g>
      )}
      <OceanClickBursts bursts={clickBursts} paint={paint} />
      {!hideCaret && (showCaret ?? displayText.length === 0) && (
        <g aria-hidden="true" data-export-ignore="true" className="scene-fit"
          style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}>
          <rect
            className={caretStill ? 'stage-caret still' : 'stage-caret'}
            x={f(caretX)}
            y={f(caretY - ASCENDER * 0.62)}
            width="3"
            height={f(ASCENDER * 0.62)}
            fill={paint.wave}
          />
        </g>
      )}
    </svg>
  );
}));
