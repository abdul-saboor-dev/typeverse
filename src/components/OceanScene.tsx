import { forwardRef, memo, useId } from 'react';
import { ASCENDER, X_HEIGHT, type Point } from '../engine/scene';
import {
  currentPull,
  type OceanLetter,
  type OceanReefForm,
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

/** Removed letters and reef forms lingering while they pop. */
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
  popDrops?: PopDrop[];
  currentTrail?: Point[];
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
  waveDeep: string;
  coral: string;
  coralDeep: string;
  shell: string;
  shellDeep: string;
  seaweed: string;
  seaweedDeep: string;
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
  const deep = (role: string) => (luminance(role) > 175 ? theme.text : role);
  return {
    mode, uid,
    page: theme.page,
    text: theme.text,
    wave: lightStage ? deep(theme.leaf) : theme.vine,
    waveDeep: lightStage ? deep(theme.leaf) : theme.leaf,
    coral: lightStage ? deep(theme.flowerDeep) : theme.flower,
    coralDeep: deep(theme.flowerDeep),
    shell: lightStage ? deep(theme.flowerDeep) : (luminance(theme.contour) > 90 ? theme.contour : theme.flower),
    shellDeep: lightStage ? deep(theme.flower) : theme.flowerDeep,
    seaweed: lightStage ? deep(theme.leaf) : theme.leaf,
    seaweedDeep: lightStage ? theme.text : deep(theme.leaf),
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

function reefColours(form: OceanReefForm, paint: Paint) {
  if (form.kind === 'coral') return { main: paint.coral, deep: paint.coralDeep, light: paint.shell };
  if (form.kind === 'shell') return { main: paint.shell, deep: paint.shellDeep, light: paint.pearl };
  return { main: paint.wave, deep: paint.seaweed, light: paint.pearl };
}

/**
 * Hero reef form rooted at a glyph edge. Coral branches, shell
 * ribs and seaweed blades are drawn at rose/planet scale with
 * a deep underlay and a light edge, never as a pasted icon.
 */
function ReefForm({ form, paint, mode, current }: {
  form: OceanReefForm;
  paint: Paint;
  mode: 'grow' | 'still' | 'ungrow';
  current: Point | null;
}) {
  const colours = reefColours(form, paint);
  const s = form.size / 112;
  const direction = 1;
  const pull = currentPull(form.root, current, 0.42 + form.depth * 0.25);
  const stitch = paint.mode === 'cross-stitch';
  const fill = stitch
    ? `url(#${paint.uid}-stitch-${form.kind})`
    : colours.main;
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp
    ? `url(#${paint.uid}-rough)` : undefined;
  const bend = form.bend * 12;
  return (
    <g
      aria-hidden="true"
      data-growth-id={form.id}
      data-ocean-reef-form={form.kind}
      data-ocean-layer={form.layer}
      transform={`translate(${f(form.root.x + pull.x)} ${f(form.root.y + pull.y)}) rotate(${f(form.rotation + pull.x * 0.035)}) scale(${f(s)} ${f(s * direction)})`}
      opacity={0.72 + form.depth * 0.28}
      style={{
        transition: current
          ? 'none'
          : `transform ${motionDuration(700, paint.controls.currentSpring)}ms cubic-bezier(0.22, 1.12, 0.36, 1)`,
      }}
    >
      <g
        className={mode === 'grow' ? 'ocean-reef-birth'
          : mode === 'ungrow' ? 'ocean-pop'
            : paint.quality.tier !== 'low' ? 'ocean-reef-sway' : undefined}
        style={mode === 'grow'
          ? {
            animationDelay: `${motionDelay(form.delay, paint.controls.birthSpeed)}ms`,
            animationDuration: `${motionDuration(900, paint.controls.birthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(560, paint.controls.popSpeed)}ms` }
            : paint.quality.tier !== 'low'
              ? {
                animationDelay: `${-form.phase * 100 / paint.controls.tideSpeed}s`,
                animationDuration: `${5.4 * 100 / paint.controls.tideSpeed}s`,
              }
              : undefined}
        filter={rough}
      >
        {/* Root mound ties the form to the tide and glyph edge. */}
        <ellipse cx="0" cy="8" rx="42" ry="13" fill={colours.deep}
          opacity={paint.lightStage ? 0.2 : 0.34} />
        <path d={`M-42 8 C-20 -2 18 -3 42 8 C20 15 -20 15 -42 8 Z`}
          fill={paint.wave} opacity={paint.lightStage ? 0.16 : 0.24} />
        {form.kind === 'coral' && (
          <g fill="none" strokeLinecap="round">
            <g stroke={colours.deep} opacity="0.72" transform="translate(4 4)">
              <path d={`M0 10 C${f(-4 + bend)} -28 ${f(5 + bend)} -62 ${f(bend)} -104`} strokeWidth="17" />
              <path d={`M-2 -34 C-30 -48 -44 -70 -50 -98`} strokeWidth="13" />
              <path d={`M3 -52 C30 -64 42 -84 46 -112`} strokeWidth="12" />
            </g>
            <g stroke={stitch ? colours.main : fill}>
              <path d={`M0 10 C${f(-4 + bend)} -28 ${f(5 + bend)} -62 ${f(bend)} -104`} strokeWidth="15" />
              <path d="M-2 -34 C-30 -48 -44 -70 -50 -98" strokeWidth="11" />
              <path d="M3 -52 C30 -64 42 -84 46 -112" strokeWidth="10" />
              <path d="M-28 -66 C-44 -72 -54 -84 -58 -100" strokeWidth="7" />
              <path d="M24 -78 C38 -88 50 -92 62 -92" strokeWidth="6.5" />
              <path d={`M${f(2 + bend)} -76 C${f(-12 + bend)} -88 ${f(-16 + bend)} -102 ${f(-12 + bend)} -118`} strokeWidth="6" />
            </g>
            <g stroke={colours.light} strokeWidth="2.4" opacity="0.72">
              <path d={`M-4 2 C${f(-7 + bend)} -30 ${f(1 + bend)} -62 ${f(bend - 3)} -98`} />
              <path d="M-6 -38 C-28 -52 -40 -72 -45 -94" />
              <path d="M0 -56 C24 -68 36 -86 41 -108" />
            </g>
            <g fill={colours.light} stroke="none">
              <circle cx={f(bend)} cy="-108" r="7" />
              <circle cx="-51" cy="-102" r="6" />
              <circle cx="47" cy="-116" r="6" />
              <circle cx="-59" cy="-104" r="4.5" />
              <circle cx="65" cy="-92" r="4.5" />
              <circle cx={f(bend - 12)} cy="-122" r="4.5" />
            </g>
          </g>
        )}
        {form.kind === 'shell' && (
          <g>
            <path d={`M-58 12 C-66 -42 -38 -82 ${f(bend)} -88 C42 -82 66 -40 56 12 C34 28 -34 28 -58 12 Z`}
              fill={colours.deep} opacity="0.62" transform="translate(5 5)" />
            <path d={`M-58 12 C-66 -42 -38 -82 ${f(bend)} -88 C42 -82 66 -40 56 12 C34 28 -34 28 -58 12 Z`}
              fill={fill} fillOpacity={paint.lightStage ? 0.72 : 0.9}
              stroke={colours.deep} strokeWidth="4" strokeLinejoin="round" />
            <path d={`M-44 8 C-48 -32 -28 -66 ${f(bend)} -72 C30 -66 48 -30 42 8 C24 18 -26 18 -44 8 Z`}
              fill={colours.light} opacity={paint.lightStage ? 0.34 : 0.42} />
            <g fill="none" stroke={colours.deep} strokeWidth="3.2" strokeLinecap="round" opacity="0.78">
              <path d={`M0 18 L${f(bend)} -84`} />
              <path d="M0 18 L-34 -70" />
              <path d="M0 18 L34 -70" />
              <path d="M0 18 L-52 -34" />
              <path d="M0 18 L52 -34" />
              <path d="M-48 -6 C-24 4 24 4 48 -6" opacity="0.55" />
              <path d="M-38 -38 C-18 -28 18 -28 38 -38" opacity="0.45" />
            </g>
            <circle cx="0" cy="17" r="10" fill={colours.deep} />
            <circle cx="-3" cy="13" r="3.4" fill={paint.pearl} />
          </g>
        )}
        {form.kind === 'seaweed' && (
          <g>
            {[
              { x: -42, h: 92, w: 12, o: 0.62, b: -18 },
              { x: -20, h: 126, w: 15, o: 0.86, b: 12 },
              { x: 2, h: 142, w: 17, o: 1, b: -8 },
              { x: 25, h: 112, w: 14, o: 0.78, b: 18 },
              { x: 45, h: 78, w: 11, o: 0.56, b: -12 },
            ].map((blade, i) => (
              <g key={i} opacity={blade.o}>
                <path
                  d={`M${blade.x - blade.w / 2} 12 C${blade.x - blade.w} ${-blade.h * 0.34}, ${blade.x + blade.b + bend} ${-blade.h * 0.68}, ${blade.x + blade.b * 0.4 + bend} ${-blade.h} C${blade.x + blade.w * 0.8} ${-blade.h * 0.62}, ${blade.x + blade.w / 2} ${-blade.h * 0.3}, ${blade.x + blade.w / 2} 12 Z`}
                  fill={i % 2 ? colours.deep : fill}
                />
                <path
                  d={`M${blade.x} 8 C${blade.x + blade.b * 0.3} ${-blade.h * 0.38}, ${blade.x + blade.b * 0.55 + bend} ${-blade.h * 0.72}, ${blade.x + blade.b * 0.4 + bend} ${-blade.h + 8}`}
                  fill="none" stroke={colours.light} strokeWidth="2.2"
                  strokeLinecap="round" opacity="0.62"
                />
              </g>
            ))}
            <g fill={paint.shell}>
              <circle cx="-18" cy="-54" r="5" />
              <circle cx="8" cy="-88" r="6" />
              <circle cx="28" cy="-42" r="4.5" />
            </g>
          </g>
        )}
      </g>
    </g>
  );
}

function LetterLayer({ letter, paint, fit, mode, current, birthStartIndex, tapNonce = 0 }: {
  letter: OceanLetter;
  paint: Paint;
  fit: SceneFit;
  mode: 'grow' | 'still' | 'ungrow';
  current: Point | null;
  birthStartIndex: number;
  tapNonce?: number;
}) {
  const pull = currentPull(letter.centre, current, 0.72 + letter.depth * 0.3);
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
        transform: `translate(${f(letter.anchor.x + pull.x)}px, ${f(letter.anchor.y + letter.lift + pull.y)}px) rotate(${f(letter.tilt + pull.x * 0.025)}deg) scale(${fit.condense}, ${glyphY})`,
        transition: current
          ? 'none'
          : `transform ${motionDuration(680, paint.controls.currentSpring)}ms cubic-bezier(0.22, 1.15, 0.36, 1)`,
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
            animationDuration: `${motionDuration(860, paint.controls.birthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(560, paint.controls.popSpeed)}ms` }
            : bob
              ? {
                animationDelay: `${-letter.phase * 100 / paint.controls.tideSpeed}s`,
                animationDuration: `${(5.2 - letter.depth * 1.1) * 100 / paint.controls.tideSpeed}s`,
              }
              : undefined}
        filter={rough}
      >
        {paint.mode === 'original' && (<>
          <text {...common} x={f(3 + letter.depth * 4)} y={f(8 + letter.depth * 5)}
            fill={paint.waveDeep} opacity={paint.lightStage ? 0.16 : 0.34}>{letter.char}</text>
          <text {...common} fill={paint.text} stroke={paint.wave}
            strokeWidth="1.7" strokeLinejoin="round">{letter.char}</text>
          <text {...common} x="-1.2" y="-1.2" fill="none" stroke={paint.pearl}
            strokeWidth="1" opacity={paint.lightStage ? 0.32 : 0.52}>{letter.char}</text>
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

/**
 * Connected tide. Back layer carries the full current and the
 * lower ribbon; front layer redraws alternating segments over
 * glyph edges, so the water visibly weaves through the word.
 */
function CurrentLayer({ wave, paint, mode, layer }: {
  wave: OceanWave;
  paint: Paint;
  mode: 'grow' | 'still' | 'ungrow';
  layer: 'back' | 'front';
}) {
  const stitch = paint.mode === 'cross-stitch';
  const stroke = stitch ? `url(#${paint.uid}-stitch-wave)` : paint.wave;
  const mainWidth = stitch ? paint.stitchCell * 0.58
    : paint.mode === 'crayon' ? paint.crayonW : 5.2;
  if (layer === 'front') {
    return (
      <g aria-hidden="true" data-ocean-current-front="true">
        {wave.segments.filter((segment) => segment.layer === 'front').map((segment, i) => (
          <g key={i}>
            <path d={segment.path} fill="none" stroke={stroke}
              strokeWidth={mainWidth} strokeLinecap="round" opacity="0.94" />
            {paint.mode === 'original' && (
              <path d={segment.path} fill="none" stroke={paint.pearl}
                strokeWidth="1.5" strokeLinecap="round" opacity={paint.lightStage ? 0.42 : 0.68} />
            )}
          </g>
        ))}
        {wave.foam.filter((_, i) => i % 2 === 1).map((foam, i) => (
          <circle key={i} cx={f(foam.x)} cy={f(foam.y)} r={f(foam.r)}
            fill={paint.pearl} opacity={paint.lightStage ? 0.5 : 0.82}
            className={paint.quality.tier !== 'low' ? 'ocean-foam' : undefined}
            style={{ animationDelay: `${-foam.phase}s` }} />
        ))}
      </g>
    );
  }
  return (
    <g data-growth-id={wave.id} data-ocean-wave="true" data-ocean-current="true"
      className={mode === 'ungrow' ? 'ocean-pop' : undefined}
      style={mode === 'ungrow'
        ? { animationDuration: `${motionDuration(560, paint.controls.popSpeed)}ms` }
        : undefined}>
      <path d={wave.echoPath} fill="none" stroke={stroke}
        strokeWidth={stitch ? paint.stitchCell * 0.4 : 2.8}
        strokeLinecap="round" opacity="0.36" />
      {paint.mode === 'original' && (
        <path d={wave.path} fill="none" stroke={paint.wave} strokeWidth="15"
          strokeLinecap="round" opacity={paint.lightStage ? 0.09 : 0.16} />
      )}
      <path d={wave.path} fill="none" stroke={stroke}
        strokeWidth={mainWidth} strokeLinecap="round" opacity="0.96"
        className={mode === 'grow' ? 'ocean-wave-draw' : undefined}
        pathLength={1}
        style={mode === 'grow' ? {
          animationDuration: `${motionDuration(900, paint.controls.birthSpeed)}ms`,
        } : undefined} />
      {wave.foam.filter((_, i) => i % 2 === 0).map((foam, i) => (
        <circle key={i} cx={f(foam.x)} cy={f(foam.y)} r={f(foam.r)}
          fill={paint.pearl} opacity={paint.lightStage ? 0.42 : 0.68}
          className={paint.quality.tier !== 'low' ? 'ocean-foam' : undefined}
          style={{ animationDelay: `${-foam.phase}s` }} />
      ))}
      {wave.calmGap && wave.gapAt && (
        <g fill={paint.pearl} fillOpacity="0.14" stroke={paint.reef.bubble} strokeWidth="2.6"
          className={paint.quality.tier !== 'low' ? 'ocean-gap-bubbles' : undefined}>
          <circle cx={f(wave.gapAt.x)} cy={f(wave.gapAt.y)} r="10" />
          <circle cx={f(wave.gapAt.x + 24)} cy={f(wave.gapAt.y - 20)} r="6.5" />
          <circle cx={f(wave.gapAt.x + 9)} cy={f(wave.gapAt.y - 38)} r="4" />
        </g>
      )}
    </g>
  );
}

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
  const strength = (paint.signatureReef ? 0.92 : 0.62)
    * (paint.lightStage ? 0.52 : 1)
    * (paint.mode === 'cross-stitch' ? 0.45 : paint.mode === 'crayon' ? 0.75 : 1);
  const kelp = (baseX: number, height: number, lean: number, opacity: number) => (
    <path
      d={`M${f(baseX)} ${f(y + h)} C${f(baseX + lean)} ${f(y + h - height * 0.34)}, ${f(baseX - lean)} ${f(y + h - height * 0.68)}, ${f(baseX + lean * 0.45)} ${f(y + h - height)} C${f(baseX + lean * 1.7)} ${f(y + h - height * 0.62)}, ${f(baseX + lean * 0.9)} ${f(y + h - height * 0.3)}, ${f(baseX + w * 0.018)} ${f(y + h)} Z`}
      fill={paint.seaweedDeep} opacity={opacity * strength}
    />
  );
  return (
    <g aria-hidden="true" data-background-mode="themed" data-ocean-reef={paint.signatureReef ? 'deep-reef' : 'derived'}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-reef-base)`} />
      <ellipse cx={x + w * 0.24} cy={y + h * 0.4} rx={w * 0.42} ry={h * 0.4}
        fill={`url(#${paint.uid}-reef-glow-a)`} opacity={0.42 * strength} />
      <ellipse cx={x + w * 0.8} cy={y + h * 0.46} rx={w * 0.4} ry={h * 0.38}
        fill={`url(#${paint.uid}-reef-glow-b)`} opacity={0.48 * strength} />
      {!band && (<>
        <g fill={paint.reef.bubble} opacity={0.026 * strength}>
          <polygon points={`${x + w * 0.18},${y} ${x + w * 0.3},${y} ${x + w * 0.42},${y + h} ${x + w * 0.24},${y + h}`} />
          <polygon points={`${x + w * 0.58},${y} ${x + w * 0.66},${y} ${x + w * 0.82},${y + h} ${x + w * 0.68},${y + h}`} />
        </g>
        <g fill="none" stroke={paint.reef.bubble} strokeLinecap="round"
          opacity={0.1 * strength} strokeWidth={Math.max(1.4, w * 0.0016)}>
          <path d={`M${x + w * 0.08} ${y + h * 0.08} C${x + w * 0.24} ${y + h * 0.05}, ${x + w * 0.38} ${y + h * 0.11}, ${x + w * 0.54} ${y + h * 0.08}`} />
          <path d={`M${x + w * 0.48} ${y + h * 0.14} C${x + w * 0.64} ${y + h * 0.11}, ${x + w * 0.78} ${y + h * 0.17}, ${x + w * 0.94} ${y + h * 0.13}`} />
        </g>
        {kelp(x + w * 0.035, h * 0.52, w * 0.018, 0.2)}
        {kelp(x + w * 0.075, h * 0.38, -w * 0.014, 0.15)}
        {kelp(x + w * 0.925, h * 0.48, -w * 0.02, 0.19)}
        {kelp(x + w * 0.962, h * 0.34, w * 0.013, 0.14)}
      </>)}
      <path
        d={`M${x} ${y + h * 0.94} C${x + w * 0.18} ${y + h * 0.88}, ${x + w * 0.34} ${y + h * 0.97}, ${x + w * 0.52} ${y + h * 0.92} C${x + w * 0.7} ${y + h * 0.87}, ${x + w * 0.86} ${y + h * 0.96}, ${x + w} ${y + h * 0.91} L${x + w} ${y + h} L${x} ${y + h} Z`}
        fill={paint.reef.sand} opacity={0.34 * strength}
      />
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

function FishBody({ paint, companion = false }: { paint: Paint; companion?: boolean }) {
  const body = companion ? paint.coral : paint.wave;
  const fin = companion ? paint.wave : paint.coral;
  return (
    <g data-ocean-fish={companion ? 'companion' : 'visitor'}>
      <g className="ocean-fish-tail">
        <path d="M-54 0 L-94 -32 C-85 -9 -85 11 -94 34 Z" fill={fin} opacity="0.92" />
        <path d="M-58 0 L-84 -18 M-58 0 L-84 18" stroke={paint.pearl}
          strokeWidth="2.4" strokeLinecap="round" opacity="0.5" />
      </g>
      <path d="M-62 0 C-34 -34 30 -38 64 -5 C72 1 72 7 64 13 C30 42 -34 36 -62 0 Z"
        fill={body} opacity="0.94" />
      <path d="M-8 -25 C7 -45 32 -47 45 -31 C26 -25 8 -21 -8 -25 Z" fill={fin} opacity="0.88" />
      <path d="M-6 18 C8 34 30 35 42 24 C25 18 8 15 -6 18 Z" fill={fin} opacity="0.72" />
      <path d="M-48 5 C-16 24 32 26 60 9 C31 36 -26 34 -48 5 Z" fill={paint.pearl} opacity="0.48" />
      <path d="M20 -20 C11 -5 11 11 20 26" fill="none" stroke={paint.pearl}
        strokeWidth="3" strokeLinecap="round" opacity="0.58" />
      <path d="M-24 -22 C-32 -6 -32 10 -24 25 M-2 -27 C-9 -9 -9 12 -2 29"
        fill="none" stroke={paint.pearl} strokeWidth="2.2" strokeLinecap="round" opacity="0.34" />
      <circle cx="44" cy="-4" r="5.2" fill={paint.page} />
      <circle cx="45.6" cy="-5.6" r="1.8" fill={paint.pearl} />
      <path d="M62 5 C66 7 66 10 61 11" fill="none" stroke={paint.page}
        strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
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
  const bubbles = thinParticles(scene.bubbles, quality.particleScale);
  const pairFish = fishSummoned || (scene.seed + fishKey) % 2 === 0;

  const bubbleLayer = (front: boolean) => (
    <g aria-hidden="true" data-ocean-bubbles={front ? 'front' : 'back'}>
      {bubbles.filter((bubble) => front ? bubble.depth > 0.82 : bubble.depth <= 0.82).map((bubble, i) => (
        <g key={i}
          className={quality.tier !== 'low' ? 'ocean-bubble-rise' : undefined}
          style={quality.tier !== 'low' ? {
            animationDelay: `${-bubble.phase * 7 * 100 / controls.bubbleSpeed}s`,
            animationDuration: `${(8.6 - bubble.depth * 3.4) * 100 / controls.bubbleSpeed}s`,
          } : undefined}>
          <circle cx={f(bubble.x)} cy={f(bubble.y)} r={f(bubble.radius)}
            fill={paint.pearl} fillOpacity={front ? 0.12 : 0.07}
            stroke={paint.reef.bubble}
            strokeOpacity={0.12 + bubble.depth * 0.34}
            strokeWidth={1.2 + bubble.depth * 1.3} />
          <circle cx={f(bubble.x - bubble.radius * 0.34)} cy={f(bubble.y - bubble.radius * 0.36)}
            r={f(Math.max(1.1, bubble.radius * 0.2))}
            fill={paint.pearl} opacity={0.3 + bubble.depth * 0.48} />
        </g>
      ))}
    </g>
  );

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
          <pattern id={`${uid}-stitch-coral`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.coral)}
          </pattern>
          <pattern id={`${uid}-stitch-shell`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.shell)}
          </pattern>
          <pattern id={`${uid}-stitch-seaweed`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.seaweed)}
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
        {bubbleLayer(false)}
        <g aria-hidden="true" data-ocean-caustics="true">
          {thinParticles(scene.caustics, quality.particleScale).map((pool, i) => (
            <g key={i}
              className={quality.tier !== 'low' ? 'ocean-caustic' : undefined}
              style={{ animationDelay: `${-pool.phase}s` }}>
              <ellipse cx={f(pool.x)} cy={f(pool.y)} rx={f(pool.rx)} ry={f(pool.rx * 0.13)}
                fill={paint.reef.glowB} opacity={paint.lightStage ? 0.032 : 0.045} />
              {pool.paths.map((path, j) => (
                <path key={j} d={path} fill="none" stroke={paint.reef.bubble}
                  strokeWidth={j === 1 ? 2.4 : 1.5} strokeLinecap="round"
                  opacity={paint.lightStage ? 0.08 : 0.13} />
              ))}
            </g>
          ))}
        </g>
        {scene.reef.filter((form) => form.layer === 'back').map((form) => (
          <ReefForm key={form.id} form={form} paint={paint}
            mode={modeFor(form.id)} current={current} />
        ))}
        {scene.waves.map((wave) => (
          <CurrentLayer key={wave.id} wave={wave} paint={paint}
            mode={modeFor(wave.id)} layer="back" />
        ))}
        {scene.letters.map((letter) => (
          <LetterLayer key={letter.id} letter={letter} paint={paint} fit={fit}
            mode={modeFor(letter.id)} current={current} birthStartIndex={birthStartIndex}
            tapNonce={tappedLetter?.id === letter.id ? tappedLetter.nonce : 0} />
        ))}
        {scene.waves.map((wave) => (
          <CurrentLayer key={`front-${wave.id}`} wave={wave} paint={paint}
            mode={modeFor(wave.id)} layer="front" />
        ))}
        {scene.reef.filter((form) => form.layer === 'front').map((form) => (
          <ReefForm key={form.id} form={form} paint={paint}
            mode={modeFor(form.id)} current={current} />
        ))}
        {bubbleLayer(true)}
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
          {ghost.scene.reef.filter((form) => ghost.ids.has(form.id)).map((form) => (
            <ReefForm key={form.id} form={form} paint={paint} mode="ungrow" current={null} />
          ))}
          {ghost.scene.waves.filter((wave) => ghost.ids.has(wave.id)).map((wave) => (
            <CurrentLayer key={wave.id} wave={wave} paint={paint} mode="ungrow" layer="back" />
          ))}
          {ghost.scene.letters.filter((letter) => ghost.ids.has(letter.id)).map((letter) => (
            <LetterLayer key={letter.id} letter={letter} paint={paint} fit={ghost.fit}
              mode="ungrow" current={null} birthStartIndex={0} />
          ))}
        </g>
      ))}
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
      {currentTrail.length > 1 && (
        <g aria-hidden="true" data-export-ignore="true" data-current="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <polyline points={currentTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.wave} strokeOpacity="0.26"
            strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={currentTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.pearl} strokeOpacity="0.9"
            strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray="2 14" className="ocean-current-flow" />
          {currentTrail.filter((_, i) => i % 4 === 0).map((point, i) => (
            <circle key={i} cx={f(point.x)} cy={f(point.y - 12 - (i % 3) * 7)}
              r={f(3 + (i % 3) * 1.6)} fill={paint.pearl} fillOpacity="0.14"
              stroke={paint.reef.bubble} strokeWidth="1.8" />
          ))}
        </g>
      )}
      {fish && (
        <g key={fishKey} aria-hidden="true" data-export-ignore="true" data-fish-visitor="true"
          data-fish-pair={pairFish || undefined}
          data-fish-summoned={fishSummoned || undefined} className="ocean-fish"
          style={{
            animationDuration: `${(fishSummoned
              ? 15
              : 4.5 + 19.5 * 100 / Math.max(10, controls.visitorCall)) * 100 / controls.visitorSpeed}s`,
            animationDelay: fishSummoned
              ? '0s'
              : `${2.5 * 100 / Math.max(10, controls.visitorCall) * 100 / controls.visitorSpeed}s`,
          }}>
          <g className="ocean-fish-body">
            <FishBody paint={paint} />
          </g>
          {pairFish && (
            <g className="ocean-fish-companion" transform="translate(-150 58) scale(0.62)">
              <FishBody paint={paint} companion />
            </g>
          )}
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
