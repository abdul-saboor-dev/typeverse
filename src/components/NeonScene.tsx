import { forwardRef, memo, useId } from 'react';
import { ASCENDER, X_HEIGHT, type Point } from '../engine/scene';
import {
  slashPull,
  type NeonBoard,
  type NeonLetter,
  type NeonRail,
  type NeonScene as Scene,
} from '../engine/neon';
import { themedAlley, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, type StyleMode, type StyleParams } from '../engine/styleModes';
import {
  popDropOpacity, popDropScale, type PopDrop,
} from '../engine/life';
import { thinParticles, QUALITY_PROFILES, type QualityProfile } from '../engine/quality';
import {
  NEON_MOTION, motionDelay, motionDuration, type NeonMotion,
} from '../engine/authoredMotion';
import type { SceneFit, StageViewBox } from './BloomScene';
import type { ClickBurst } from '../engine/clickMotion';

/** Removed letters lingering while they short-circuit. */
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
  /** Sparks from a short-circuited letter. Never exported. */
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
  /** One tube tone per word, alternating. */
  tones: [string, string];
  deepTones: [string, string];
  core: string;
  boardFill: string;
  boardEdge: string;
  cable: string;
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
  const lightStage = luminance(theme.page) > 150;
  // On a light stage the bright tube roles wash out, so the deep
  // roles carry the sign. A deep role that is itself pale (the
  // cream on Tomato) falls back to the text colour for contrast.
  const deep = (role: string) => (luminance(role) > 175 ? theme.text : role);
  const tones: [string, string] = lightStage
    ? [deep(theme.flowerDeep), deep(theme.leaf)]
    : [theme.flower, theme.vine];
  return {
    mode, uid,
    page: theme.page,
    text: theme.text,
    tones,
    deepTones: [deep(theme.flowerDeep), deep(theme.leaf)],
    core: lightStage ? theme.page : (luminance(theme.contour) > 120 ? theme.contour : '#ffffff'),
    boardFill: lightStage ? '#ffffff' : '#000000',
    boardEdge: tones[0],
    cable: theme.text,
    crayonW: params.crw * unit * 1.1,
    stitchCell: (X_HEIGHT / params.spx) * 1.9 * (fitScale < 0.6 ? 1.45 : 1),
    lightStage,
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
  const w = size * 0.16;
  return `M 0 ${f(-s)} Q ${f(w)} ${f(-w)} ${f(s)} 0 Q ${f(w)} ${f(w)} 0 ${f(s)} Q ${f(-w)} ${f(w)} ${f(-s)} 0 Q ${f(-w)} ${f(-w)} 0 ${f(-s)} Z`;
}

const FONT = "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif";

/**
 * One letter as a bent glass tube: wide soft glow, saturated
 * tube wall, hot core. The glyph interior stays dark like a real
 * sign, so the word reads as light, not as white type with icons
 * around it. Cross-stitch and Crayon redraw the same letter in
 * their own material.
 */
function LetterLayer({ letter, paint, fit, mode, slash, birthStartIndex, tapNonce = 0 }: {
  letter: NeonLetter;
  paint: Paint;
  fit: SceneFit;
  mode: 'grow' | 'still' | 'ungrow';
  slash: Point | null;
  birthStartIndex: number;
  tapNonce?: number;
}) {
  const tone = paint.tones[letter.tone];
  const pull = slashPull(letter.centre, slash, 0.8);
  const isCap = /[\p{Lu}0-9]/u.test(letter.char);
  const glyphY = isCap ? fit.capSquash : 1;
  const delay = Math.max(0, letter.characterIndex - birthStartIndex) * 70;
  const buzz = mode === 'still' && letter.flicker === 'buzz'
    && paint.quality.tier !== 'low';
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp
    ? `url(#${paint.uid}-rough)` : undefined;
  const common = {
    className: 'scene-text',
    fontFamily: FONT,
    fontSize: 220,
    fontWeight: 700,
    textAnchor: 'middle' as const,
  };
  return (
    <g data-growth-id={letter.id} data-neon-letter="true"
      style={{
        transform: `translate(${f(letter.anchor.x + pull.x)}px, ${f(letter.anchor.y + letter.lift + pull.y)}px) rotate(${f(letter.tilt)}deg) scale(${fit.condense * 0.92}, ${glyphY})`,
        transition: slash
          ? 'none'
          : `transform ${motionDuration(520, paint.controls.slashSpring)}ms cubic-bezier(0.22, 1.2, 0.36, 1)`,
      }}>
      <g
        key={tapNonce || undefined}
        data-tap-spark={tapNonce || undefined}
        className={mode === 'grow' ? 'neon-letter-on'
          : mode === 'ungrow' ? 'neon-short'
            : tapNonce ? 'neon-tap-flare'
              : buzz ? 'neon-buzz' : undefined}
        style={mode === 'grow'
          ? {
            animationDelay: `${motionDelay(delay, paint.controls.birthSpeed)}ms`,
            animationDuration: `${motionDuration(760, paint.controls.birthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(520, paint.controls.shortSpeed)}ms` }
            : buzz
              ? {
                animationDelay: `${-letter.phase * 100 / paint.controls.flicker}s`,
                animationDuration: `${3.4 * 100 / paint.controls.flicker}s`,
              }
              : undefined}
        filter={rough}
      >
        {paint.mode === 'original' && (<>
          <text {...common} fill="none" stroke={tone} strokeWidth="24"
            opacity={paint.lightStage ? 0.1 : 0.2} strokeLinejoin="round">{letter.char}</text>
          <text {...common} fill={tone} fillOpacity={paint.lightStage ? 0.07 : 0.13}
            stroke={tone} strokeWidth="10.5" opacity="0.96" strokeLinejoin="round">{letter.char}</text>
          <text {...common} fill="none" stroke={paint.core} strokeWidth="3.1"
            opacity={paint.lightStage ? 0.75 : 0.95} strokeLinejoin="round">{letter.char}</text>
        </>)}
        {paint.mode === 'cross-stitch' && (
          <text {...common}
            fill={`url(#${paint.uid}-stitch-tube-${letter.tone})`}
            stroke={`url(#${paint.uid}-stitch-tube-${letter.tone})`}
            strokeWidth={paint.stitchCell * 0.55} strokeLinejoin="round">{letter.char}</text>
        )}
        {paint.mode === 'crayon' && (<>
          <text {...common} x={-1.4} y={1} fill={tone} stroke={tone}
            strokeWidth={paint.crayonW * 1.5} opacity="0.5" strokeLinejoin="round">{letter.char}</text>
          <text {...common} fill={tone} stroke={paint.deepTones[letter.tone]}
            strokeWidth={paint.crayonW * 0.8} strokeLinejoin="round">{letter.char}</text>
        </>)}
      </g>
    </g>
  );
}

/** Underline tube under one word, with end caps. A trailing
 * space leaves the right cap sparking where the tube was cut. */
function RailLayer({ rail, paint, mode }: {
  rail: NeonRail;
  paint: Paint;
  mode: 'grow' | 'still' | 'ungrow';
}) {
  const tone = paint.tones[rail.tone];
  const stitch = paint.mode === 'cross-stitch';
  return (
    <g data-growth-id={rail.id} data-neon-rail="true"
      className={mode === 'ungrow' ? 'neon-short' : undefined}
      style={mode === 'ungrow'
        ? { animationDuration: `${motionDuration(520, paint.controls.shortSpeed)}ms` }
        : undefined}>
      {paint.mode === 'original' && (
        <path d={rail.path} fill="none" stroke={tone} strokeWidth="15"
          strokeLinecap="round" opacity={paint.lightStage ? 0.1 : 0.22} />
      )}
      <path d={rail.path} fill="none"
        stroke={stitch ? `url(#${paint.uid}-stitch-tube-${rail.tone})` : tone}
        strokeWidth={stitch ? paint.stitchCell * 0.6
          : paint.mode === 'crayon' ? paint.crayonW : 6}
        strokeLinecap="round" opacity="0.96"
        className={mode === 'grow' ? 'neon-rail-draw' : undefined}
        pathLength={1}
        style={mode === 'grow' ? {
          animationDuration: `${motionDuration(640, paint.controls.birthSpeed)}ms`,
        } : undefined} />
      {paint.mode === 'original' && (
        <path d={rail.path} fill="none" stroke={paint.core} strokeWidth="2"
          strokeLinecap="round" opacity={paint.lightStage ? 0.7 : 0.9} />
      )}
      {rail.caps.map((cap, i) => (
        <g key={i}>
          <circle cx={f(cap.x)} cy={f(cap.y)} r="6.5" fill={tone} />
          <circle cx={f(cap.x)} cy={f(cap.y)} r="2.4" fill={paint.core} />
        </g>
      ))}
      {rail.cutBySpace && (
        <path d={sparkPath(15)}
          transform={`translate(${f(rail.caps[1].x + 16)} ${f(rail.caps[1].y - 4)})`}
          fill={paint.tones[1]}
          className={paint.quality.tier !== 'low' ? 'neon-spark-pulse' : undefined} />
      )}
    </g>
  );
}

/** The sign board one line hangs on, with its two cables. */
function BoardLayer({ board, paint }: { board: NeonBoard; paint: Paint }) {
  return (
    <g aria-hidden="true" data-neon-board="true">
      {board.cables.map((cable, i) => (
        <g key={i}>
          <line x1={f(cable.x)} y1={f(cable.y - X_HEIGHT * 1.7)}
            x2={f(cable.x)} y2={f(cable.y)}
            stroke={paint.cable} strokeOpacity="0.22" strokeWidth="2.6" />
          <circle cx={f(cable.x)} cy={f(cable.y + 14)} r="5"
            fill="none" stroke={paint.cable} strokeOpacity="0.45" strokeWidth="2.4" />
        </g>
      ))}
      <rect x={f(board.x)} y={f(board.y)} width={f(board.width)} height={f(board.height)}
        rx={f(X_HEIGHT * 0.34)}
        fill={paint.boardFill} fillOpacity={paint.lightStage ? 0.34 : 0.36}
        stroke={paint.tones[board.tone]} strokeOpacity={paint.lightStage ? 0.4 : 0.3}
        strokeWidth="2.6"
        strokeDasharray={paint.mode === 'cross-stitch' ? '10 8' : undefined} />
    </g>
  );
}

/**
 * Wet night backdrop inside the SVG, so stage, Poster and exports
 * share it: deep wall, one soft glow in each tube tone, a puddle
 * sheen low down and a vignette. No brick courses, awning lines
 * or distant signs; the word is the only sign. Minimal renders
 * the flat palette only.
 */
function NeonBackdrop({ paint, viewBox, band }: {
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
  const strength = (paint.signatureAlley ? 0.9 : 0.6)
    * (paint.lightStage ? 0.5 : 1)
    * (paint.mode === 'cross-stitch' ? 0.45 : paint.mode === 'crayon' ? 0.75 : 1);
  return (
    <g aria-hidden="true" data-background-mode="themed" data-neon-alley={paint.signatureAlley ? 'neon-alley' : 'derived'}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-alley-base)`} />
      <ellipse cx={x + w * 0.22} cy={y + h * 0.42} rx={w * 0.42} ry={h * 0.4}
        fill={`url(#${paint.uid}-alley-glow-a)`} opacity={0.55 * strength} />
      <ellipse cx={x + w * 0.8} cy={y + h * 0.5} rx={w * 0.4} ry={h * 0.38}
        fill={`url(#${paint.uid}-alley-glow-b)`} opacity={0.5 * strength} />
      <ellipse cx={x + w / 2} cy={y + h * 1.04} rx={w * 0.68} ry={h * 0.3}
        fill={`url(#${paint.uid}-alley-puddle)`} opacity={0.55 * strength} />
      <rect x={x} y={y} width={w} height={h}
        fill={`url(#${paint.uid}-alley-vignette)`} opacity={band ? 0.55 : 1} />
      {paint.quality.filters && paint.quality.tier === 'high' && (
        <rect x={x} y={y} width={w} height={h} fill="#ffffff"
          opacity={paint.lightStage ? 0.01 : 0.016}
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
                d={sparkPath(burst.radius * 0.3)}
                transform={`translate(0 ${f(-burst.radius * 0.95)})`}
                fill={paint.tones[i % 2]} />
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
    storm = false, birthStartIndex = 0, backdrop = 'full',
    backgroundMode = 'themed', quality = QUALITY_PROFILES.high,
    clickBursts = [], tappedSign = null, stormKey = 0, stormSummoned = false,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const controls = NEON_MOTION;
  const paint = resolvePaint(theme, styleMode, styleParams, uid, fit.scale, quality, backgroundMode, controls);
  const caretAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = caretAnchor ? caretAnchor.x + caretAnchor.width / 2 + 12 : 0;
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
      aria-label={displayText ? `Neon Rain sign spelling ${displayText}` : 'Empty night, type a word'}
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
          <pattern id={`${uid}-aida`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            <circle cx={paint.stitchCell / 2} cy={paint.stitchCell / 2} r={Math.max(0.55, paint.stitchCell * 0.07)} fill={paint.text} opacity="0.28" />
          </pattern>
        </>)}
        {backgroundMode === 'themed' && (<>
          <linearGradient id={`${uid}-alley-base`} x1="0" y1="0" x2="0.25" y2="1">
            <stop offset="0%" stopColor={paint.alley.deep} />
            <stop offset="48%" stopColor={paint.page} />
            <stop offset="100%" stopColor={paint.alley.wall} />
          </linearGradient>
          <radialGradient id={`${uid}-alley-glow-a`}>
            <stop offset="0%" stopColor={paint.alley.glowA} stopOpacity={paint.lightStage ? 0.32 : 0.5} />
            <stop offset="100%" stopColor={paint.alley.glowA} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-alley-glow-b`}>
            <stop offset="0%" stopColor={paint.alley.glowB} stopOpacity={paint.lightStage ? 0.3 : 0.46} />
            <stop offset="100%" stopColor={paint.alley.glowB} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-alley-puddle`}>
            <stop offset="0%" stopColor={paint.alley.puddle} stopOpacity={paint.lightStage ? 0.35 : 0.65} />
            <stop offset="60%" stopColor={paint.alley.glowB} stopOpacity={paint.lightStage ? 0.1 : 0.2} />
            <stop offset="100%" stopColor={paint.alley.puddle} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-alley-vignette`} cx="50%" cy="46%" r="78%">
            <stop offset="56%" stopColor={paint.alley.deep} stopOpacity="0" />
            <stop offset="100%" stopColor={paint.alley.deep} stopOpacity={paint.lightStage ? 0.12 : 0.44} />
          </radialGradient>
        </>)}
        {paint.tones.map((tone, i) => (
          <linearGradient key={i} id={`${uid}-streak-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={tone} stopOpacity={paint.lightStage ? 0.3 : 0.5} />
            <stop offset="100%" stopColor={tone} stopOpacity="0" />
          </linearGradient>
        ))}
        {quality.filters && quality.tier === 'high' && backgroundMode === 'themed' && (
          <filter id={`${uid}-alley-grain`}>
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
      <NeonBackdrop paint={paint} viewBox={viewBox} band={backdrop === 'band'} />
      {paint.mode === 'cross-stitch' && (
        <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={`url(#${uid}-aida)`} />
      )}
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        {/* Sparse rain behind the sign. */}
        <g aria-hidden="true">
          {thinParticles(scene.rain, quality.particleScale).map((drop, i) => (
            <line key={i}
              x1={f(drop.x)} y1={f(drop.y)}
              x2={f(drop.x - drop.length * 0.14)} y2={f(drop.y + drop.length)}
              stroke={paint.alley.rain}
              strokeOpacity={0.05 + drop.depth * 0.17}
              strokeWidth={1 + drop.depth * 1.2}
              strokeLinecap="round"
              className={quality.tier !== 'low' ? 'neon-rain-fall' : undefined}
              style={quality.tier !== 'low' ? {
                animationDelay: `${-drop.phase * 1.3 * 100 / controls.rainSpeed}s`,
                animationDuration: `${(1.5 - drop.depth * 0.5) * 100 / controls.rainSpeed}s`,
              } : undefined} />
          ))}
        </g>
        {scene.boards.map((board, i) => (
          <BoardLayer key={i} board={board} paint={paint} />
        ))}
        {/* Puddle streaks: each letter throws its colour down
            into the wet ground. No mirrored word, no mud. */}
        {paint.mode === 'original' && (
          <g aria-hidden="true">
            {scene.letters.map((letter) => (
              <path key={`streak-${letter.id}`}
                d={`M ${f(letter.anchor.x - letter.width * 0.11)} ${f(letter.anchor.y + X_HEIGHT * 1.04)} h ${f(letter.width * 0.22)} v ${f(X_HEIGHT * 0.69)} a ${f(letter.width * 0.11)} ${f(X_HEIGHT * 0.11)} 0 0 1 ${f(-letter.width * 0.22)} 0 Z`}
                fill={`url(#${uid}-streak-${letter.tone})`}
                opacity={paint.lightStage ? 0.34 : 0.42}
                className={quality.tier !== 'low' ? 'neon-puddle-shimmer' : undefined}
                style={{ animationDelay: `${-letter.phase}s` }} />
            ))}
          </g>
        )}
        <g aria-hidden="true">
          {thinParticles(scene.ripples, quality.particleScale).map((ripple, i) => (
            <ellipse key={i} cx={f(ripple.x)} cy={f(ripple.y)}
              rx={f(ripple.rx)} ry={f(ripple.rx * 0.22)}
              fill="none" stroke={paint.alley.rain}
              strokeOpacity={paint.lightStage ? 0.16 : 0.22} strokeWidth="2"
              className={quality.tier !== 'low' ? 'neon-ripple' : undefined}
              style={{ animationDelay: `${-ripple.phase}s` }} />
          ))}
        </g>
        {scene.rails.map((rail) => (
          <RailLayer key={rail.id} rail={rail} paint={paint} mode={modeFor(rail.id)} />
        ))}
        {scene.letters.map((letter) => (
          <LetterLayer key={letter.id} letter={letter} paint={paint} fit={fit}
            mode={modeFor(letter.id)} slash={slash} birthStartIndex={birthStartIndex}
            tapNonce={tappedSign?.id === letter.id ? tappedSign.nonce : 0} />
        ))}
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
          {ghost.scene.rails.filter((rail) => ghost.ids.has(rail.id)).map((rail) => (
            <RailLayer key={rail.id} rail={rail} paint={paint} mode="ungrow" />
          ))}
          {ghost.scene.letters.filter((letter) => ghost.ids.has(letter.id)).map((letter) => (
            <LetterLayer key={letter.id} letter={letter} paint={paint} fit={ghost.fit}
              mode="ungrow" slash={null} birthStartIndex={0} />
          ))}
        </g>
      ))}
      {/* Sparks from a short-circuited letter, never a fade. */}
      {popDrops.map((drop) => (
        <g key={drop.id} aria-hidden="true" data-export-ignore="true" data-sparks="true"
          opacity={popDropOpacity(drop)}
          transform={drop.fit
            ? `translate(${f(drop.fit.tx)} ${f(drop.fit.ty)}) scale(${drop.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <g transform={`translate(${f(drop.x)} ${f(drop.y)}) rotate(${f(drop.rotation)}) scale(${f(popDropScale(drop))})`}>
            <path d={sparkPath(drop.size * 1.5)} fill={paint.tones[1]} />
            <circle r={f(drop.size * 0.24)} fill={paint.core} />
          </g>
        </g>
      ))}
      {/* Electric slash while dragging: one glowing trail. */}
      {slashTrail.length > 1 && (
        <g aria-hidden="true" data-export-ignore="true" data-electric-slash="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <polyline points={slashTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.tones[1]} strokeOpacity="0.32"
            strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={slashTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.core} strokeOpacity="0.95"
            strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray="16 7" className="neon-slash-flow" />
        </g>
      )}
      {/* Storm visitor: a sheet of rain and a soft flash wash
          cross the stage edge to edge, then leave. No sprite. */}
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
          <ellipse cx="0" cy="40" rx="230" ry="300"
            fill={paint.tones[1]} opacity="0.1" />
          {thinParticles([-170, -120, -75, -35, 5, 45, 90, 135, 180], quality.particleScale).map((x, i) => (
            <line key={x} x1={x} y1={-190 + (i % 3) * 60} x2={x - 34} y2={90 + (i % 3) * 60}
              stroke={paint.alley.rain} strokeOpacity="0.5" strokeWidth="3"
              strokeLinecap="round" />
          ))}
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
            width="3"
            height={f(ASCENDER * 0.62)}
            fill={paint.tones[1]}
          />
        </g>
      )}
    </svg>
  );
}));
