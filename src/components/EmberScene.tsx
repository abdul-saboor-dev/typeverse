import { forwardRef, memo, useId, useMemo } from 'react';
import { ASCENDER, X_HEIGHT, glyphRuns, type Point } from '../engine/scene';
import {
  windPull,
  type EmberLetter,
  type EmberWisp,
  type EmberScene as Scene,
  type EmberRibbon,
} from '../engine/ember';
import { isLightColour, relativeLuminance, themedHearth, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, paintScale, type StyleMode, type StyleParams } from '../engine/styleModes';
import {
  popDropOpacity, popDropScale, type PopDrop,
} from '../engine/life';
import { thinParticles, QUALITY_PROFILES, type QualityProfile } from '../engine/quality';
import {
  EMBER_MOTION, motionDelay, motionDuration, type EmberMotion,
} from '../engine/authoredMotion';
import type { SceneFit, StageViewBox } from './BloomScene';
import type { ClickBurst } from '../engine/clickMotion';

/** Removed letters and wisps lingering while they ash. */
export interface EmberGhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  stillIds: ReadonlySet<string>;
  ghosts: EmberGhostLayer[];
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  caretStill: boolean;
  hideCaret?: boolean;
  showCaret?: boolean;
  caretDim?: boolean;
  styleMode?: StyleMode;
  styleParams?: StyleParams;
  popDrops?: PopDrop[];
  windTrail?: Point[];
  fireflies?: boolean;
  birthStartIndex?: number;
  backdrop?: 'full' | 'band' | 'frame' | 'none';
  /** False renders the still backdrop layer alone for Reveal. */
  artwork?: boolean;
  /** Preview lines: the container names the whole artwork once. */
  decorative?: boolean;
  /** Frame geometry when this line carries the one continuous
   * backdrop for a stacked Export or Poster frame. */
  backdropFrame?: { top: number; height: number };
  backdropIndex?: number;
  backgroundMode?: BackgroundMode;
  quality?: QualityProfile;
  clickBursts?: ClickBurst[];
  tappedLetter?: { id: string; nonce: number } | null;
  fireflyKey?: number;
  fireflySummoned?: boolean;
}

interface Paint {
  mode: StyleMode;
  uid: string;
  page: string;
  text: string;
  smoke: string;
  smokeDeep: string;
  flame: string;
  flameDeep: string;
  amber: string;
  amberDeep: string;
  coal: string;
  coalDeep: string;
  ivory: string;
  crayonW: number;
  stitchCell: number;
  lightStage: boolean;
  signatureHearth: boolean;
  backgroundMode: BackgroundMode;
  quality: QualityProfile;
  controls: EmberMotion;
  compact: boolean;
  hearth: ReturnType<typeof themedHearth>;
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
  controls: EmberMotion,
  compact = false,
): Paint {
  const unit = 139 / Math.max(0.2, fitScale);
  const lightStage = isLightColour(theme.page);
  const hearth = themedHearth(theme);
  // A pale role is not automatically invisible: cream flames read
  // clearly on Tomato red, while the same cream vanishes on Paper.
  // Judge candidates against the page, not luminance alone, and
  // deepen pale roles toward the contour instead of collapsing
  // every Tomato flame and coal to black.
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
      .sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const deep = (role: string) => (relativeLuminance(role) > 0.45
    ? mixHex(role, theme.contour, 0.58) : role);
  // Tomato's cream flower on red read as pale candle decals.
  // A pale flower on a saturated light page burns orange-red
  // from the palette's own contour role; cream stays
  // only as the hot core. Paper and Butter flowers are already
  // saturated, so they keep their colour.
  const flame = lightStage && relativeLuminance(theme.flower) > 0.45
    ? (contrast(theme.flower, theme.page) < 2.5
      ? deep(theme.flowerDeep)
      : mixHex(theme.contour, '#ffb056', 0.22))
    : theme.flower;
  const amberBase = lightStage ? mixHex(theme.flower, theme.contour, 0.45)
    : mixHex(theme.flower, theme.contour, 0.35);
  const amber = contrast(amberBase, theme.page) < 2
    ? mixHex(theme.contour, '#ffb056', 0.38) : amberBase;
  const smokeBase = lightStage ? mixHex(theme.flowerDeep, theme.page, 0.18)
    : mixHex(theme.vine, theme.leaf, 0.35);
  const smoke = contrast(smokeBase, theme.page) < 2
    ? mixHex(smokeBase, theme.text, 0.38) : smokeBase;
  return {
    mode, uid,
    page: theme.page,
    text: theme.text,
    smoke,
    smokeDeep: lightStage ? deep(theme.flower) : theme.leaf,
    flame,
    // Cream Tomato flames need the palette's dark outline: the
    // deepened contour sits at about 1.3 contrast on red and
    // the flame reads as a pale decal instead of fire.
    flameDeep: contrast(deep(theme.flowerDeep), theme.page) < 1.5
      ? mixHex(theme.text, theme.contour, 0.3) : deep(theme.flowerDeep),
    amber,
    amberDeep: lightStage ? deep(theme.flower) : theme.flowerDeep,
    // Coals are dark rocks with hot cracks in every palette.
    // Mapping them to the leaf role made brown mounds on Ember
    // Night and green mounds on Butter.
    coal: lightStage ? theme.text : hearth.ash,
    coalDeep: lightStage ? deep(theme.flowerDeep) : hearth.deep,
    ivory: lightStage ? (contrast(theme.page, flame) < 1.8 ? mixHex(theme.flower, '#ffffff', 0.55) : theme.page) : (relativeLuminance(theme.contour) > 0.3 ? theme.contour : '#ffffff'),
    crayonW: params.crw * unit * 1.1,
    // Smooth factor: a step at fitScale 0.6 re-gridded every
    // stitch on one keystroke.
    stitchCell: (X_HEIGHT / params.spx) * 1.9
      * Math.min(1.45, Math.max(1, 0.87 / Math.max(0.2, fitScale))),
    lightStage,
    signatureHearth: Boolean(theme.hearth),
    backgroundMode,
    quality,
    controls,
    compact,
    hearth,
  };
}

const f = (n: number) => n.toFixed(1);
const FONT = "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif";

function wispColours(form: EmberWisp, paint: Paint) {
  if (form.kind === 'flame') return { main: paint.flame, deep: paint.flameDeep, light: paint.amber };
  if (form.kind === 'coal') return { main: paint.coalDeep, deep: paint.coal, light: paint.amber };
  return { main: paint.smoke, deep: paint.coalDeep, light: paint.ivory };
}

/**
 * Hero wisp rooted at a glyph edge. Layered flame tongues,
 * glowing coal clusters and burning twigs are drawn at
 * rose/planet scale with a deep underlay and a hot edge,
 * never as a pasted icon.
 */
const WispForm = memo(function WispForm({ form, paint, mode, wind, birthStartIndex = 0 }: {
  form: EmberWisp;
  paint: Paint;
  mode: 'grow' | 'still' | 'ungrow';
  wind: Point | null;
  birthStartIndex?: number;
}) {
  const colours = wispColours(form, paint);
  const s = form.size / 112;
  const direction = 1;
  const pull = windPull(form.root, wind, 0.42 + form.depth * 0.25);
  const stitch = paint.mode === 'cross-stitch';
  const fill = stitch
    ? `url(#${paint.uid}-stitch-${form.kind})`
    : colours.main;
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp
    ? `url(#${paint.uid}-rough)` : undefined;
  const bend = form.bend * 12;
  // Seeded silhouette variance: one fixed twin-tongue path made
  // every flame the same stamp. Tongue heights and lean now
  // follow the wisp phase, so no two flames share an outline.
  const lean = Math.sin(form.phase) * 14;
  const tall = 112 + Math.cos(form.phase * 1.7) * 26;
  const short = 88 + Math.sin(form.phase * 2.3) * 34;
  return (
    <g
      aria-hidden="true"
      data-growth-id={form.id}
      data-ember-wisp-form={form.kind}
      data-ember-layer={form.layer}
      transform={`translate(${f(form.root.x + pull.x)} ${f(form.root.y + pull.y)}) rotate(${f(form.rotation + pull.x * 0.035)}) scale(${f(s * (0.64 + 0.14 * Math.abs(form.bend)))} ${f(s * direction * (1.04 - 0.14 * Math.abs(form.bend)))})`}
      opacity={0.8 + form.depth * 0.16}
      style={{
        transition: wind
          ? 'none'
          : `transform ${motionDuration(700, paint.controls.windSpring)}ms cubic-bezier(0.22, 1.12, 0.36, 1)`,
      }}
    >
      <g
        className={mode === 'grow' ? 'ember-wisp-birth'
          : mode === 'ungrow' ? 'ember-ash-pop'
            : paint.quality.tier !== 'low' ? 'ember-wisp-sway' : undefined}
        style={mode === 'grow'
          ? {
            animationDelay: `${motionDelay(140 + Math.min(12, Math.max(0, form.characterIndex - birthStartIndex)) * 60, paint.controls.birthSpeed)}ms`,
            animationDuration: `${motionDuration(840, paint.controls.birthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(560, paint.controls.ashSpeed)}ms` }
            : paint.quality.tier !== 'low'
              ? {
                animationDelay: `${-form.phase * 100 / paint.controls.smokeSpeed}s`,
                animationDuration: `${(2.6 + form.depth * 1.8) * 100 / paint.controls.smokeSpeed}s`,
              }
              : undefined}
        filter={rough}
      >
        {/* Ash mound ties the wisp to the smoke and glyph edge. */}
        <ellipse cx="0" cy="8" rx="42" ry="13" fill={colours.deep}
          opacity={paint.lightStage ? 0.2 : 0.34} />
        <path d={`M-42 8 C-20 -2 18 -3 42 8 C20 15 -20 15 -42 8 Z`}
          fill={paint.smoke} opacity={paint.lightStage ? 0.16 : 0.24} />
        {form.kind === 'flame' && (
          <g>
            <ellipse cx="0" cy="-52" rx="52" ry="62" fill={paint.amber}
              opacity={paint.lightStage ? 0.08 : 0.1} />
            {/* Outer tongue, deep underlay offset like Bloom roses. */}
            <path d={`M-40 12 C-52 -34 -30 ${f(-tall * 0.62)} ${f(bend + lean - 6)} ${f(-tall)} C-2 ${f(-tall * 0.7)} 14 -70 22 -38 C34 ${f(-short * 0.55)} 40 ${f(-short * 0.78)} 34 ${f(-short)} C58 -76 58 -28 38 12 C16 26 -22 26 -40 12 Z`}
              fill={colours.deep} opacity="0.28" transform="translate(3 3)" />
            <path d={`M-40 12 C-52 -34 -30 ${f(-tall * 0.62)} ${f(bend + lean - 6)} ${f(-tall)} C-2 ${f(-tall * 0.7)} 14 -70 22 -38 C34 ${f(-short * 0.55)} 40 ${f(-short * 0.78)} 34 ${f(-short)} C58 -76 58 -28 38 12 C16 26 -22 26 -40 12 Z`}
              fill={fill} fillOpacity={paint.lightStage ? 0.88 : 0.92}
              stroke={colours.deep} strokeWidth={2.4} strokeLinejoin="round" />
            {/* Mid tongue in amber, hot core in ivory. */}
            <path d={`M-24 12 C-30 -24 -16 ${f(-tall * 0.44)} ${f(bend + lean * 0.6)} ${f(-tall * 0.7)} C2 -58 12 -44 16 -20 C24 -40 28 ${f(-short * 0.5)} 25 ${f(-short * 0.66)} C40 -46 38 -12 24 12 C8 20 -12 20 -24 12 Z`}
              fill={paint.amber} opacity={paint.lightStage ? 0.66 : 0.65} />
            <path d={`M-11 12 C-14 -12 -6 ${f(-tall * 0.26)} ${f(bend + lean * 0.4 + 2)} ${f(-tall * 0.44)} C6 -34 12 -22 12 -6 C18 -20 20 ${f(-short * 0.28)} 18 ${f(-short * 0.38)} C28 -22 24 2 13 12 C4 17 -6 17 -11 12 Z`}
              fill={paint.ivory} opacity={paint.lightStage ? 0.42 : 0.35} />
            <g fill={colours.light}>
              <circle cx={f(bend + lean - 18)} cy={f(-tall - 8)} r="4.6" />
              <circle cx="42" cy={f(-short - 6)} r="3.8" />
              <circle cx="-46" cy="-86" r="3.2" />
            </g>
          </g>
        )}
        {form.kind === 'coal' && (
          <g>
            {/* Glowing coal cluster: dark rocks, hot cracks. */}
            {[
              { x: -34, y: -6, rx: 30, ry: 24, o: 0.9 },
              { x: 4, y: -26, rx: 36, ry: 30, o: 1 },
              { x: 38, y: -4, rx: 27, ry: 21, o: 0.86 },
              { x: -8, y: -58, rx: 24, ry: 19, o: 0.94 },
              { x: 26, y: -48, rx: 19, ry: 15, o: 0.8 },
            ].map((rock, i) => (
              <g key={i} opacity={rock.o}>
                <ellipse cx={rock.x + 4} cy={rock.y + 5} rx={rock.rx} ry={rock.ry}
                  fill={colours.deep} opacity="0.6" />
                <path d={`M${rock.x - rock.rx} ${rock.y + rock.ry * 0.4} C${rock.x - rock.rx} ${rock.y - rock.ry}, ${rock.x + bend} ${rock.y - rock.ry * 1.15}, ${rock.x + rock.rx * 0.7} ${rock.y - rock.ry * 0.6} C${rock.x + rock.rx} ${rock.y}, ${rock.x + rock.rx * 0.6} ${rock.y + rock.ry}, ${rock.x} ${rock.y + rock.ry} C${rock.x - rock.rx * 0.7} ${rock.y + rock.ry}, ${rock.x - rock.rx} ${rock.y + rock.ry * 0.8}, ${rock.x - rock.rx} ${rock.y + rock.ry * 0.4} Z`}
                  fill={i % 2 ? fill : colours.deep} fillOpacity={paint.lightStage ? 0.8 : 0.95}
                  stroke={colours.deep} strokeWidth="3.4" strokeLinejoin="round" />
                <path d={`M${rock.x - rock.rx * 0.55} ${rock.y + 2} C${rock.x - rock.rx * 0.15} ${rock.y - rock.ry * 0.3}, ${rock.x + rock.rx * 0.2} ${rock.y + rock.ry * 0.18}, ${rock.x + rock.rx * 0.58} ${rock.y - rock.ry * 0.22}`}
                  fill="none" stroke={paint.flame} strokeWidth="5" strokeLinecap="round"
                  opacity={paint.lightStage ? 0.75 : 0.95} />
                <path d={`M${rock.x - rock.rx * 0.3} ${rock.y + 3} C${rock.x} ${rock.y - rock.ry * 0.18}, ${rock.x + rock.rx * 0.28} ${rock.y + rock.ry * 0.08}, ${rock.x + rock.rx * 0.44} ${rock.y - rock.ry * 0.14}`}
                  fill="none" stroke={paint.ivory} strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
              </g>
            ))}
            <g fill={paint.amber}>
              <circle cx="-16" cy="-92" r="4.4" />
              <circle cx="18" cy="-104" r="3.6" />
              <circle cx="44" cy="-70" r="3" />
            </g>
          </g>
        )}
        {form.kind === 'twig' && (
          <g fill="none" strokeLinecap="round">
            {/* Burning twig: dark branches, ember tips, small flames. */}
            <g stroke={colours.deep} opacity="0.72" transform="translate(4 4)">
              <path d={`M0 12 C${f(-4 + bend)} -30 ${f(5 + bend)} -68 ${f(bend)} -112`} strokeWidth="8" />
              <path d="M-2 -38 C-30 -52 -44 -74 -50 -102" strokeWidth="8" />
              <path d="M3 -56 C30 -68 42 -88 46 -116" strokeWidth="7.5" />
            </g>
            {/* Amber-deep branches: coal-black strokes read as a
                bare stick figure on dark stages. */}
            <g stroke={stitch ? colours.main : paint.amberDeep}>
              <path d={`M0 12 C${f(-4 + bend)} -30 ${f(5 + bend)} -68 ${f(bend)} -112`} strokeWidth="7" />
              <path d="M-2 -38 C-30 -52 -44 -74 -50 -102" strokeWidth="5.5" />
              <path d="M3 -56 C30 -68 42 -88 46 -116" strokeWidth="5" />
              <path d="M-28 -70 C-44 -76 -54 -88 -58 -104" strokeWidth="4.5" />
              <path d="M24 -82 C38 -92 50 -96 62 -96" strokeWidth="4" />
            </g>
            <g stroke={paint.flame} strokeWidth="2.6" opacity="0.9">
              <path d={`M-4 4 C${f(-7 + bend)} -32 ${f(1 + bend)} -68 ${f(bend - 3)} -106`} />
              <path d="M-6 -42 C-28 -56 -40 -76 -45 -98" />
              <path d="M0 -60 C24 -72 36 -90 41 -112" />
            </g>
            <g fill={paint.amber} stroke="none">
              <circle cx={f(bend)} cy="-116" r="7" />
              <circle cx="-51" cy="-106" r="6" />
              <circle cx="47" cy="-120" r="6" />
              <circle cx="-59" cy="-108" r="4.5" />
              <circle cx="65" cy="-96" r="4.5" />
            </g>
            <g fill={paint.ivory} stroke="none" opacity="0.9">
              <circle cx={f(bend - 2)} cy="-118" r="2.6" />
              <circle cx="-53" cy="-108" r="2.2" />
              <circle cx="45" cy="-122" r="2.2" />
            </g>
          </g>
        )}
      </g>
    </g>
  );
});

const LetterLayer = memo(function LetterLayer({ letter, paint, fit, mode, wind, birthStartIndex, tapNonce = 0 }: {
  letter: EmberLetter;
  paint: Paint;
  fit: SceneFit;
  mode: 'grow' | 'still' | 'ungrow';
  wind: Point | null;
  birthStartIndex: number;
  tapNonce?: number;
}) {
  const pull = windPull(letter.centre, wind, 0.72 + letter.depth * 0.3);
  const isCap = /[\p{Lu}0-9]/u.test(letter.char);
  const glyphY = isCap ? fit.capSquash : 1;
  const delay = Math.min(14, Math.max(0, letter.characterIndex - birthStartIndex)) * 70;
  const shimmer = mode === 'still' && paint.quality.tier !== 'low';
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp
    ? `url(#${paint.uid}-rough)` : undefined;
  const common = {
    className: 'scene-text',
    fontFamily: FONT,
    fontSize: 220,
    fontWeight: 500,
    textAnchor: 'middle' as const,
    direction: letter.direction,
    ...(letter.direction === 'rtl' && [...letter.char].length > 1
      ? {
          textLength: letter.width / Math.max(0.1, fit.condense),
          lengthAdjust: 'spacingAndGlyphs' as const,
        }
      : {}),
  };
  return (
    <g data-growth-id={letter.id} data-ember-letter="true"
      style={{ transform: `translate(${f(letter.anchor.x)}px, ${f(letter.anchor.y + letter.lift)}px)` }}>
      {/* Wind pull springs; the anchor itself lands with the
          wisps, so wrap reflow never detaches letter from smoke. */}
      <g style={{
        transform: `translate(${f(pull.x)}px, ${f(pull.y)}px) rotate(${f(letter.tilt + pull.x * 0.025)}deg) scale(${fit.condense}, ${glyphY})`,
        transition: wind
          ? 'none'
          : `transform ${motionDuration(680, paint.controls.windSpring)}ms cubic-bezier(0.22, 1.15, 0.36, 1)`,
      }}>
      <g
        key={tapNonce || undefined}
        data-tap-flare={tapNonce || undefined}
        className={mode === 'grow' ? 'ember-kindle'
          : mode === 'ungrow' ? 'ember-ash-pop'
            : tapNonce ? 'ember-tap-flare'
              : shimmer ? 'ember-shimmer' : undefined}
        style={mode === 'grow'
          ? {
            animationDelay: `${motionDelay(delay, paint.controls.birthSpeed)}ms`,
            animationDuration: `${motionDuration(620, paint.controls.birthSpeed)}ms`,
          }
          : mode === 'ungrow'
            ? { animationDuration: `${motionDuration(560, paint.controls.ashSpeed)}ms` }
            : shimmer
              ? {
                animationDelay: `${-letter.phase * 100 / paint.controls.smokeSpeed}s`,
                animationDuration: `${(7 - letter.depth * 1.4) * 100 / paint.controls.smokeSpeed}s`,
              }
              : undefined}
        filter={rough}
      >
        {paint.mode === 'original' && (<>
          <text {...common} x="2" y="5"
            fill={paint.smokeDeep} opacity={paint.lightStage ? 0.1 : 0.13}>{letter.char}</text>
          <text {...common} fill={paint.text} stroke={paint.smoke}
            strokeWidth="1.1" strokeLinejoin="round">{letter.char}</text>
          <text {...common} x="-1.2" y="-1.2" fill="none" stroke={paint.ivory}
            strokeWidth="1" opacity={paint.lightStage ? 0.24 : 0.34}>{letter.char}</text>
        </>)}
        {paint.mode === 'cross-stitch' && (
          <text {...common}
            fill={`url(#${paint.uid}-stitch-ivory)`}
            stroke={`url(#${paint.uid}-stitch-ivory)`}
            strokeWidth={paint.stitchCell * 0.55} strokeLinejoin="round">{letter.char}</text>
        )}
        {paint.mode === 'crayon' && (<>
          <text {...common} x={-1.4} y={1} fill={paint.smoke} stroke={paint.smoke}
            strokeWidth={paint.crayonW * 1.5} opacity="0.45" strokeLinejoin="round">{letter.char}</text>
          <text {...common} fill={paint.text} stroke={paint.smoke}
            strokeWidth={paint.crayonW * 0.8} strokeLinejoin="round">{letter.char}</text>
        </>)}
      </g>
      </g>
    </g>
  );
});

/**
 * Connected smoke. Back layer carries the full ribbon and the
 * ember bed; front layer redraws alternating segments over
 * glyph edges, so smoke visibly weaves through the word.
 */
const SmokeLayer = memo(function SmokeLayer({ ribbon, paint, mode, layer }: {
  ribbon: EmberRibbon;
  paint: Paint;
  mode: 'grow' | 'still' | 'ungrow';
  layer: 'back' | 'front';
}) {
  const stitch = paint.mode === 'cross-stitch';
  const stroke = stitch ? `url(#${paint.uid}-stitch-smoke)` : paint.smoke;
  const mainWidth = stitch ? paint.stitchCell * 0.58
    : paint.mode === 'crayon' ? paint.crayonW : paint.compact ? 3.2 : 3.6;
  if (layer === 'front') {
    return (
      <g aria-hidden="true" data-ember-smoke-front="true">
        {ribbon.segments.filter((segment) => segment.layer === 'front').map((segment, i) => (
          <g key={i}>
            <path d={segment.path} fill="none" stroke={stroke}
              strokeWidth={mainWidth * 0.72} strokeLinecap="round"
              opacity={paint.lightStage ? 0.42 : 0.5} />
          </g>
        ))}
        {ribbon.sparks.filter((_, i) => i % 2 === 1).map((node, i) => (
          <circle key={i} cx={f(node.x)} cy={f(node.y)} r={f(node.r)}
            fill={paint.amber} opacity={paint.lightStage ? 0.45 : 0.6}
            className={paint.quality.tier !== 'low' ? 'ember-spark-node' : undefined}
            style={{ animationDelay: `${-node.phase}s` }} />
        ))}
      </g>
    );
  }
  return (
    <g data-growth-id={ribbon.id} data-ember-ribbon="true" data-ember-smoke="true"
      className={mode === 'ungrow' ? 'ember-ash-pop' : undefined}
      style={mode === 'ungrow'
        ? { animationDuration: `${motionDuration(560, paint.controls.ashSpeed)}ms` }
        : undefined}>
      <path d={ribbon.bedPath} fill={paint.flame}
        opacity={paint.lightStage ? 0.09 : 0.11} />
      {paint.mode === 'original' && (
        // Layered soft body around the bright core. One solid
        // wide stroke read as a brown pipe zigzagging through
        // the letters; two faint widths read as smoke.
        <g fill="none" stroke={paint.smoke} strokeLinecap="round">
          <path d={ribbon.path} strokeWidth={paint.compact ? 32 : 38}
            opacity={paint.lightStage ? 0.11 : 0.15} />
          <path d={ribbon.path} strokeWidth={paint.compact ? 18 : 21}
            opacity={paint.lightStage ? 0.14 : 0.18} />
        </g>
      )}
      <path d={ribbon.path} fill="none" stroke={stroke}
        strokeWidth={mainWidth} strokeLinecap="round" opacity={paint.lightStage ? 0.52 : 0.62}
        className={mode === 'grow' ? 'ember-smoke-draw' : undefined}
        pathLength={1}
        style={mode === 'grow' ? {
          animationDuration: `${motionDuration(760, paint.controls.birthSpeed)}ms`,
        } : undefined} />
      {ribbon.sparks.filter((_, i) => i % 2 === 0).map((node, i) => (
        <circle key={i} cx={f(node.x)} cy={f(node.y)} r={f(node.r)}
          fill={paint.amber} opacity={paint.lightStage ? 0.55 : 0.7}
          className={paint.quality.tier !== 'low' ? 'ember-spark-node' : undefined}
          style={{ animationDelay: `${-node.phase}s` }} />
      ))}
      {ribbon.calmGap && ribbon.gapAt && (
        <g fill={paint.amber}
          className={paint.quality.tier !== 'low' ? 'ember-gap-sparks' : undefined}>
          <circle cx={f(ribbon.gapAt.x)} cy={f(ribbon.gapAt.y)} r="6" opacity="0.9" />
          <circle cx={f(ribbon.gapAt.x + ribbon.gapSide * 24)} cy={f(ribbon.gapAt.y - 20)} r="4.4" opacity="0.75" />
          <circle cx={f(ribbon.gapAt.x + ribbon.gapSide * 9)} cy={f(ribbon.gapAt.y - 38)} r="3" opacity="0.6" />
        </g>
      )}
    </g>
  );
});

const EmberBackdrop = memo(function EmberBackdrop({ paint, viewBox, band }: {
  paint: Paint;
  viewBox: StageViewBox;
  band: boolean;
}) {
  const { x, y, width: w, height: h } = viewBox;
  if (paint.backgroundMode === 'minimal') {
    return (
      <rect x={x} y={y} width={w} height={h} fill={paint.page}
        data-background-mode="minimal" data-layer="backdrop" />
    );
  }
  const strength = (paint.signatureHearth ? 0.88 : 0.5)
    * (paint.lightStage ? 0.38 : 1)
    * (paint.mode === 'cross-stitch' ? 0.45 : paint.mode === 'crayon' ? 0.75 : 1);
  return (
    <g aria-hidden="true" data-background-mode="themed" data-layer="backdrop" data-ember-hearth={paint.signatureHearth ? 'ember-night' : 'derived'}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-hearth-base)`} opacity={band ? 0.5 : 1} />
      <ellipse cx={x + w * 0.24} cy={y + h * 0.4} rx={w * 0.42} ry={h * 0.4}
        fill={`url(#${paint.uid}-hearth-glow-a)`} opacity={0.42 * strength} />
      <ellipse cx={x + w * 0.8} cy={y + h * 0.46} rx={w * 0.4} ry={h * 0.38}
        fill={`url(#${paint.uid}-hearth-glow-b)`} opacity={0.48 * strength} />
      {!band && (<>
        <g fill="none" stroke={paint.hearth.spark} strokeLinecap="round"
          opacity={0.014 * strength} strokeWidth={Math.max(5, w * 0.009)}>
          <path d={`M${x + w * 0.16} ${y + h} C${x + w * 0.1} ${y + h * 0.66}, ${x + w * 0.24} ${y + h * 0.4}, ${x + w * 0.17} ${y + h * 0.08}`} />
          <path d={`M${x + w * 0.84} ${y + h} C${x + w * 0.9} ${y + h * 0.62}, ${x + w * 0.76} ${y + h * 0.38}, ${x + w * 0.83} ${y + h * 0.1}`} />
        </g>
        <g fill="none" stroke={paint.hearth.spark} strokeLinecap="round"
          opacity={0.045 * strength} strokeWidth={Math.max(1.4, w * 0.0016)}>
          <path d={`M${x + w * 0.08} ${y + h * 0.08} C${x + w * 0.24} ${y + h * 0.05}, ${x + w * 0.38} ${y + h * 0.11}, ${x + w * 0.54} ${y + h * 0.08}`} />
          <path d={`M${x + w * 0.48} ${y + h * 0.14} C${x + w * 0.64} ${y + h * 0.11}, ${x + w * 0.78} ${y + h * 0.17}, ${x + w * 0.94} ${y + h * 0.13}`} />
        </g>
      </>)}
      <path
        d={`M${x} ${y + h * 0.94} C${x + w * 0.18} ${y + h * 0.88}, ${x + w * 0.34} ${y + h * 0.97}, ${x + w * 0.52} ${y + h * 0.92} C${x + w * 0.7} ${y + h * 0.87}, ${x + w * 0.86} ${y + h * 0.96}, ${x + w} ${y + h * 0.91} L${x + w} ${y + h} L${x} ${y + h} Z`}
        fill={paint.hearth.ash} opacity={0.34 * strength}
      />
      <ellipse cx={x + w / 2} cy={y + h * 1.06} rx={w * 0.7} ry={h * 0.3}
        fill={`url(#${paint.uid}-hearth-ash)`} opacity={0.6 * strength} />
      <rect x={x} y={y} width={w} height={h}
        fill={`url(#${paint.uid}-hearth-vignette)`} opacity={band ? 0.55 : 1} />
      {paint.quality.filters && paint.quality.tier === 'high' && (
        <rect x={x} y={y} width={w} height={h} fill="#ffffff"
          opacity={paint.lightStage ? 0.008 : 0.013}
          filter={`url(#${paint.uid}-hearth-grain)`} />
      )}
    </g>
  );
});

const EmberClickBursts = memo(function EmberClickBursts({ bursts, paint }: { bursts: ClickBurst[]; paint: Paint }) {
  return (
    <>
      {bursts.map((burst) => (
        <g key={burst.id} aria-hidden="true" data-export-ignore="true" data-click-burst="ember"
          transform={`translate(${f(burst.fit.tx)} ${f(burst.fit.ty)}) scale(${burst.fit.scale})`}>
          <g transform={`translate(${f(burst.x)} ${f(burst.y)})`}
            style={{ '--tap-energy': String(burst.energy) } as React.CSSProperties}>
            <circle className="click-burst-ring" r={f(burst.radius * 0.55)} fill="none"
              stroke={paint.smoke} strokeWidth="3" />
            <circle className="click-burst-ring" r={f(burst.radius * 0.34)} fill="none"
              stroke={paint.ivory} strokeWidth="2" opacity="0.7" />
            {[0, 72, 144, 216, 288].map((angle, i) => (
              <circle key={angle} className="click-burst-spark"
                style={{ '--burst-angle': `${angle}deg`, animationDelay: `${i * 26}ms` } as React.CSSProperties}
                cx="0" cy={f(-burst.radius * 0.95)} r={f(3.6 + (i % 3) * 1.8)}
                fill={i % 2 ? paint.flame : paint.amber} />
            ))}
          </g>
        </g>
      ))}
    </>
  );
});

function FireflyBody({ paint, companion = false }: { paint: Paint; companion?: boolean }) {
  const glow = companion ? paint.flame : paint.amber;
  return (
    <g data-ember-firefly={companion ? 'companion' : 'visitor'}>
      <circle r="34" fill={glow} opacity={paint.lightStage ? 0.42 : 0.55} />
      <circle r="20" fill={glow} opacity={paint.lightStage ? 0.2 : 0.32} />
      <g className="ember-firefly-wing">
        <ellipse cx="-13" cy="-13" rx="17" ry="8" fill={paint.ivory}
          opacity="0.55" transform="rotate(-32 -13 -13)" />
        <ellipse cx="13" cy="-13" rx="17" ry="8" fill={paint.ivory}
          opacity="0.45" transform="rotate(32 13 -13)" />
      </g>
      <ellipse cx="0" cy="2" rx="10" ry="15" fill={paint.coalDeep} />
      <ellipse cx="0" cy="9" rx="7.5" ry="9" fill={glow} />
      <ellipse cx="0" cy="7" rx="3.6" ry="5" fill={paint.ivory} opacity="0.95" />
      <circle cx="0" cy="-14" r="6.5" fill={paint.coalDeep} />
      <path d="M-3 -19 C-9 -27 -15 -29 -20 -28 M3 -19 C9 -27 15 -29 20 -28"
        fill="none" stroke={paint.coalDeep} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="-20" cy="-28" r="2.4" fill={glow} />
      <circle cx="20" cy="-28" r="2.4" fill={glow} />
    </g>
  );
}

export const EmberScene = memo(forwardRef<SVGSVGElement, Props>(function EmberScene(
  {
    scene, theme, stillIds, ghosts, displayText, viewBox, fit, exportFit,
    caretStill, hideCaret, showCaret, caretDim, styleMode = 'original',
    styleParams = DEFAULT_STYLE_PARAMS, popDrops = [], windTrail = [],
    fireflies = false, birthStartIndex = 0, backdrop = 'full', artwork = true, decorative = false, backdropFrame,
    backgroundMode = 'themed', quality = QUALITY_PROFILES.high,
    clickBursts = [], tappedLetter = null, fireflyKey = 0, fireflySummoned = false,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const controls = EMBER_MOTION;
  const bucketScale = paintScale(fit.scale);
  const compactStage = viewBox.width < 700;
  const paint = useMemo(
    () => resolvePaint(theme, styleMode, styleParams, uid, bucketScale, quality, backgroundMode, controls, compactStage),
    [theme, styleMode, styleParams, uid, bucketScale, quality, backgroundMode, controls, compactStage],
  );
  const backdropViewBox = useMemo(
    () => (backdrop === 'frame' && backdropFrame
      ? { x: viewBox.x, y: -backdropFrame.top, width: viewBox.width, height: backdropFrame.height }
      : viewBox),
    [backdrop, backdropFrame?.top, backdropFrame?.height, viewBox],
  );
  const caretAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = caretAnchor ? caretAnchor.x + (caretAnchor.direction === 'rtl' ? -caretAnchor.width / 2 - 12 : caretAnchor.width / 2 + 12) : 0;
  const caretY = caretAnchor?.y ?? 0;
  const wind = windTrail.length > 0 ? windTrail[windTrail.length - 1] : null;
  const stitch = (color: string) => (
    <path d={`M ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.88)} M ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.88)}`}
      stroke={color} strokeWidth={Math.max(0.9, paint.stitchCell * 0.34)} strokeLinecap="round" fill="none" />
  );
  const modeFor = (id: string) => (stillIds.has(id) ? 'still' as const : 'grow' as const);
  const sparks = useMemo(
    () => thinParticles(scene.sparks, quality.particleScale),
    [scene.sparks, quality.particleScale],
  );
  // RTL runs reshape into one display letter. Building that
  // object inline defeated LetterLayer memo on every frame.
  const displayLetters = useMemo(() => glyphRuns(scene.anchors).flatMap((run) => {
    const letter = scene.letters.find(
      (item) => item.characterIndex === run.startIndex,
    );
    if (!letter) return [];
    const displayLetter = run.direction === 'rtl' && run.endIndex > run.startIndex
      ? {
          ...letter,
          char: run.text,
          anchor: { x: run.x, y: run.y },
          width: run.width,
          centre: { x: run.x, y: run.y - 70 },
        }
      : letter;
    return [{ letter, displayLetter }];
  }), [scene.anchors, scene.letters]);
  const pairFireflies = fireflySummoned || (scene.seed + fireflyKey) % 2 === 0;

  const sparkLayer = (front: boolean) => (
    <g aria-hidden="true" data-ember-sparks={front ? 'front' : 'back'}>
      {sparks.filter((spark) => front ? spark.depth > 0.82 : spark.depth <= 0.82).map((spark, i) => (
        <g key={i}
          className={quality.tier !== 'low' ? 'ember-spark-rise' : undefined}
          style={quality.tier !== 'low' ? {
            animationDelay: `${-spark.phase * 7 * 100 / controls.sparkSpeed}s`,
            animationDuration: `${(8.6 - spark.depth * 3.4) * 100 / controls.sparkSpeed}s`,
          } : undefined}>
          <circle cx={f(spark.x)} cy={f(spark.y)} r={f(spark.radius)}
            fill={paint.amber} opacity={0.3 + spark.depth * 0.48} />
          <circle cx={f(spark.x)} cy={f(spark.y)} r={f(Math.max(0.9, spark.radius * (paint.lightStage ? 0.3 : 0.45)))}
            fill={paint.ivory} opacity={paint.lightStage ? 0.35 : 0.4 + spark.depth * 0.35} />
        </g>
      ))}
    </g>
  );

  return (
    <svg
      ref={ref}
      className="bloom-svg ember-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role={artwork && !decorative ? "img" : "presentation"}
      aria-label={artwork && !decorative ? (displayText ? `Ember smoke spelling ${displayText}` : 'Cold hearth, type a word') : undefined}
      xmlns="http://www.w3.org/2000/svg"
      style={paint.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' as const } : undefined}
    >
      <defs>
        {paint.mode === 'cross-stitch' && (<>
          <pattern id={`${uid}-stitch-ivory`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.text)}
          </pattern>
          <pattern id={`${uid}-stitch-smoke`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.smoke)}
          </pattern>
          <pattern id={`${uid}-stitch-flame`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.flame)}
          </pattern>
          <pattern id={`${uid}-stitch-coal`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.amber)}
          </pattern>
          <pattern id={`${uid}-stitch-twig`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            {stitch(paint.smoke)}
          </pattern>
          <pattern id={`${uid}-aida`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
            <circle cx={paint.stitchCell / 2} cy={paint.stitchCell / 2} r={Math.max(0.55, paint.stitchCell * 0.07)} fill={paint.text} opacity="0.28" />
          </pattern>
        </>)}
        {backgroundMode === 'themed' && (<>
          <linearGradient id={`${uid}-hearth-base`} x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0%" stopColor={paint.hearth.smoke} />
            <stop offset="46%" stopColor={paint.page} />
            <stop offset="100%" stopColor={paint.hearth.deep} />
          </linearGradient>
          <radialGradient id={`${uid}-hearth-glow-a`}>
            <stop offset="0%" stopColor={paint.hearth.glowA} stopOpacity={paint.lightStage ? 0.26 : 0.4} />
            <stop offset="100%" stopColor={paint.hearth.glowA} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-hearth-glow-b`}>
            <stop offset="0%" stopColor={paint.hearth.glowB} stopOpacity={paint.lightStage ? 0.28 : 0.44} />
            <stop offset="100%" stopColor={paint.hearth.glowB} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-hearth-ash`}>
            <stop offset="0%" stopColor={paint.hearth.ash} stopOpacity={paint.lightStage ? 0.4 : 0.7} />
            <stop offset="100%" stopColor={paint.hearth.ash} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-hearth-vignette`} cx="50%" cy="46%" r="78%">
            <stop offset="56%" stopColor={paint.hearth.deep} stopOpacity="0" />
            <stop offset="100%" stopColor={paint.hearth.deep} stopOpacity={paint.lightStage ? 0.12 : 0.42} />
          </radialGradient>
        </>)}
        {quality.filters && quality.tier === 'high' && backgroundMode === 'themed' && (
          <filter id={`${uid}-hearth-grain`}>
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
      {backdrop !== 'none' && (
        <EmberBackdrop paint={paint} viewBox={backdropViewBox} band={backdrop === 'band'} />
      )}
      {paint.mode === 'cross-stitch' && backdrop !== 'none' && (
        <rect x={viewBox.x} y={backdrop === 'frame' && backdropFrame ? -backdropFrame.top : viewBox.y} width={viewBox.width} height={backdrop === 'frame' && backdropFrame ? backdropFrame.height : viewBox.height} fill={`url(#${uid}-aida)`} data-layer="backdrop" />
      )}
      {artwork && (<>
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        {sparkLayer(false)}
        <g aria-hidden="true" data-ember-glow="true">
          {thinParticles(scene.glowPools, quality.particleScale).map((pool, i) => (
            <g key={i}
              className={quality.tier !== 'low' ? 'ember-glow-pool' : undefined}
              style={{ animationDelay: `${-pool.phase}s` }}>
              <ellipse cx={f(pool.x)} cy={f(pool.y)} rx={f(pool.rx)} ry={f(pool.rx * 0.09)}
                fill={paint.hearth.glowB} opacity={paint.lightStage ? 0.035 : 0.04} />
              {pool.paths.map((path, j) => (
                <path key={j} d={path} fill="none" stroke={paint.hearth.spark}
                  strokeWidth={j === 1 ? 2.4 : 1.5} strokeLinecap="round"
                  opacity={paint.lightStage ? 0.065 : 0.09} />
              ))}
            </g>
          ))}
        </g>
        {scene.wisps.filter((form) => form.layer === 'back').map((form) => (
          <WispForm key={form.id} form={form} paint={paint}
            mode={modeFor(form.id)} wind={wind} birthStartIndex={birthStartIndex} />
        ))}
        {scene.ribbons.map((ribbon) => (
          <SmokeLayer key={ribbon.id} ribbon={ribbon} paint={paint}
            mode={modeFor(ribbon.id)} layer="back" />
        ))}
        {displayLetters.map(({ letter, displayLetter }) => (
          <LetterLayer key={letter.id} letter={displayLetter} paint={paint} fit={fit}
            mode={modeFor(letter.id)} wind={wind} birthStartIndex={birthStartIndex}
            tapNonce={tappedLetter?.id === letter.id ? tappedLetter.nonce : 0} />
        ))}
        {scene.ribbons.map((ribbon) => (
          <SmokeLayer key={`front-${ribbon.id}`} ribbon={ribbon} paint={paint}
            mode={modeFor(ribbon.id)} layer="front" />
        ))}
        {scene.wisps.filter((form) => form.layer === 'front').map((form) => (
          <WispForm key={form.id} form={form} paint={paint}
            mode={modeFor(form.id)} wind={wind} birthStartIndex={birthStartIndex} />
        ))}
        {sparkLayer(true)}
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
          {ghost.scene.wisps.filter((form) => ghost.ids.has(form.id)).map((form) => (
            <WispForm key={form.id} form={form} paint={paint} mode="ungrow" wind={null} />
          ))}
          {ghost.scene.ribbons.filter((ribbon) => ghost.ids.has(ribbon.id)).map((ribbon) => (
            <SmokeLayer key={ribbon.id} ribbon={ribbon} paint={paint} mode="ungrow" layer="back" />
          ))}
          {ghost.scene.letters.filter((letter) => ghost.ids.has(letter.id)).map((letter) => (
            <LetterLayer key={letter.id} letter={letter} paint={paint} fit={ghost.fit}
              mode="ungrow" wind={null} birthStartIndex={0} />
          ))}
        </g>
      ))}
      {popDrops.map((drop) => (
        <g key={drop.id} aria-hidden="true" data-export-ignore="true" data-ash="true"
          opacity={popDropOpacity(drop)}
          transform={drop.fit
            ? `translate(${f(drop.fit.tx)} ${f(drop.fit.ty)}) scale(${drop.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <g transform={`translate(${f(drop.x)} ${f(drop.y)}) scale(${f(popDropScale(drop))})`}>
            <circle r={f(drop.size * 1.9)} fill={paint.flame} opacity="0.16" />
            <circle r={f(drop.size * 0.85)} fill={paint.amber} opacity="0.92" />
            <circle r={f(Math.max(1.2, drop.size * 0.36))} fill={paint.ivory} opacity="0.95" />
          </g>
        </g>
      ))}
      {windTrail.length > 1 && (
        <g aria-hidden="true" data-export-ignore="true" data-wind="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <polyline points={windTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.smoke} strokeOpacity="0.26"
            strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={windTrail.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
            fill="none" stroke={paint.ivory} strokeOpacity="0.9"
            strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray="2 14" className="ember-wind-flow" />
          {windTrail.filter((_, i) => i % 4 === 0).map((point, i) => (
            <circle key={i} cx={f(point.x)} cy={f(point.y - 12 - (i % 3) * 7)}
              r={f(2.6 + (i % 3) * 1.4)} fill={paint.amber} opacity="0.9" />
          ))}
        </g>
      )}
      {fireflies && (
        <g key={fireflyKey} aria-hidden="true" data-export-ignore="true" data-firefly-visitor="true"
          data-firefly-pair={pairFireflies || undefined}
          data-firefly-summoned={fireflySummoned || undefined} className="ember-firefly"
          style={{
            animationDuration: `${(fireflySummoned
              ? 25
              : 4.5 + 19.5 * 100 / Math.max(10, controls.visitorCall)) * 100 / controls.visitorSpeed}s`,
            animationDelay: fireflySummoned
              ? '0s'
              : `${1.2 * 100 / Math.max(10, controls.visitorCall) * 100 / controls.visitorSpeed}s`,
          }}>
          <g className="ember-firefly-body">
            <FireflyBody paint={paint} />
          </g>
          {pairFireflies && (
            <g className="ember-firefly-companion" transform="translate(-150 58) scale(0.62)">
              <FireflyBody paint={paint} companion />
            </g>
          )}
        </g>
      )}
      <EmberClickBursts bursts={clickBursts} paint={paint} />
      {!hideCaret && (showCaret ?? displayText.length === 0) && (
        <g aria-hidden="true" data-export-ignore="true" className="scene-fit"
          style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}>
          <rect
            className={caretDim ? 'stage-caret caret-dim' : caretStill ? 'stage-caret still' : 'stage-caret'}
            x={f(caretX)}
            y={f(caretY - ASCENDER * 0.62)}
            width="3"
            height={f(ASCENDER * 0.62)}
            fill={paint.smoke}
          />
        </g>
      )}
      </>)}
    </svg>
  );
}));
