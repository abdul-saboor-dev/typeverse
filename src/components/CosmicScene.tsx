import { forwardRef, memo, useEffect, useId, useMemo, useRef } from 'react';
import { X_HEIGHT, glyphRuns, type Point } from '../engine/scene';
import {
  constellationPath,
  gravityPull,
  revolveDirection,
  revolvePeriod,
  type CosmicScene as Scene,
  type CosmicSystem,
  type SolarBodyId,
} from '../engine/cosmic';
import { isLightColour, relativeLuminance, themedSky, type BackgroundMode, type BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, crayonSaturate, crayonWidth, paintScale, type StyleMode, type StyleParams } from '../engine/styleModes';
import { TYPEFACES, type TypefaceId } from '../engine/typefaces';
import { range, rngFor } from '../engine/rng';
import { QUALITY_PROFILES, thinParticles, type QualityProfile } from '../engine/quality';
import {
  COSMIC_MOTION, motionDelay, motionDuration, type CosmicMotion,
} from '../engine/authoredMotion';
import type { SceneFit, StageViewBox } from './BloomScene';
import type { TapRipple } from '../engine/clickMotion';
import { shootingStarSchedule, shootingStarsAt } from '../engine/shootingStars';

/** Removed Cosmic system lingering while it settles back to its anchor. */
export interface CosmicGhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  stillIds: ReadonlySet<string>;
  ghosts: CosmicGhostLayer[];
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  caretStill: boolean;
  hideCaret?: boolean;
  showCaret?: boolean;
  caretDim?: boolean;
  styleMode?: StyleMode;
  typeface?: TypefaceId;
  styleParams?: StyleParams;
  /** Active gravity well in local scene coordinates, while dragging. */
  gravityWell?: Point | null;
  /** Summoned spaceship flyby. Stage and Poster preview only;
   * the saved Poster loop draws it on canvas instead. */
  craftVisitor?: boolean;
  birthStartIndex?: number;
  /** Full stage sky, or one band of a stacked export/poster frame. */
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
   * Milky Way, nebula, aurora and stars in palette roles. */
  backgroundMode?: BackgroundMode;
  quality?: QualityProfile;
  tapRipples?: TapRipple[];
  craftKey?: number;
  craftSummoned?: boolean;
  /** Ambient shooting stars. Stage only: Poster and Export
   * never enable them, so saved loops stay seamless. */
  shootingStars?: boolean;
}

interface Paint {
  mode: StyleMode;
  uid: string;
  page: string;
  text: string;
  orbit: string;
  moon: string;
  planet: string;
  planetDeep: string;
  contour: string;
  tones: string[];
  deepTones: string[];
  crayonW: number;
  stitchCell: number;
  lightStage: boolean;
  star: string;
  signatureSky: boolean;
  backgroundMode: BackgroundMode;
  quality: QualityProfile;
  controls: CosmicMotion;
  compact: boolean;
  sky: {
    deep: string;
    horizon: string;
    nebulaA: string;
    nebulaB: string;
    dust: string;
    aurora: string;
    star: string;
  };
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
  controls: CosmicMotion,
  compact = false,
): Paint {
  const lightStage = isLightColour(theme.page);
  return {
    mode, uid,
    page: theme.page,
    text: mode === 'crayon' && relativeLuminance(theme.page) < 0.1 ? '#ffffff' : theme.text,
    orbit: mode === 'crayon' ? crayonSaturate(theme.vine) : theme.vine,
    moon: mode === 'crayon' ? crayonSaturate(theme.leaf) : theme.leaf,
    planet: mode === 'crayon' ? crayonSaturate(theme.flower) : theme.flower,
    planetDeep: mode === 'crayon' ? crayonSaturate(theme.flowerDeep, 0.22) : theme.flowerDeep,
    contour: theme.contour,
    // Four body variants from the palette roles only, so every
    // background remaps planets without inventing off-palette hues.
    // Light stages soften toy-primary planets toward the page;
    // the dark signature sky keeps full saturation.
    tones: [
      theme.flower,
      mixHex(theme.leaf, theme.vine, 0.3),
      mixHex(theme.flower, theme.flowerDeep, 0.22),
      mixHex(theme.leaf, theme.flower, 0.28),
    ].map((tone) => (mode === 'crayon' ? crayonSaturate(tone)
      : lightStage ? mixHex(tone, theme.page, 0.07) : tone)),
    deepTones: [
      theme.flowerDeep,
      theme.leaf,
      mixHex(theme.flowerDeep, theme.leaf, 0.45),
      theme.flowerDeep,
    ].map((tone) => (mode === 'crayon' ? crayonSaturate(tone, 0.22)
      : lightStage ? mixHex(tone, theme.page, 0.04) : tone)),
    crayonW: crayonWidth(params.crw, fitScale),
    // Smooth factor: a step at fitScale 0.6 re-gridded every
    // stitch on one keystroke.
    stitchCell: (X_HEIGHT / params.spx) * 1.9
      * Math.min(1.45, Math.max(1, 0.87 / Math.max(0.2, fitScale))),
    lightStage,
    star: lightStage ? mixHex(theme.vine, theme.page, 0.35) : theme.contour,
    signatureSky: Boolean(theme.sky),
    backgroundMode,
    quality,
    controls,
    compact,
    // Void Nebula carries the authored deep-space sky. Themed
    // mode derives the same structure from every other palette's
    // roles; Minimal mode never renders this sky at all.
    sky: themedSky(theme),
  };
}

const f = (n: number) => n.toFixed(1);

/** Four-point sparkle star, concave sides, never a plain dot. */
function sparklePath(size: number): string {
  const s = size;
  const w = size * 0.16;
  return `M 0 ${f(-s)} Q ${f(w)} ${f(-w)} ${f(s)} 0 Q ${f(w)} ${f(w)} 0 ${f(s)} Q ${f(-w)} ${f(w)} ${f(-s)} 0 Q ${f(-w)} ${f(-w)} 0 ${f(-s)} Z`;
}

function Sparkle({ x, y, size, fill, phase = 0, still = false, twinkle = 100 }: {
  x: number; y: number; size: number; fill: string; phase?: number; still?: boolean; twinkle?: number;
}) {
  const active = !still && twinkle > 0;
  return (
    <path
      d={sparklePath(size)}
      transform={`translate(${f(x)} ${f(y)})`}
      fill={fill}
      className={active ? 'cosmic-twinkle' : undefined}
      style={active ? {
        animationDelay: `${-phase * 100 / twinkle}s`,
        animationDuration: `${4.6 * 100 / twinkle}s`,
      } : undefined}
    />
  );
}

function orbitMotionStyle(
  controls: CosmicMotion,
  mode: 'grow' | 'still' | 'ungrow',
  delayMs = 0,
): React.CSSProperties | undefined {
  if (mode === 'grow') {
    return {
      animationDelay: `${motionDelay(delayMs, controls.birthSpeed)}ms`,
      animationDuration: `${motionDuration(850, controls.birthSpeed)}ms`,
    };
  }
  if (mode === 'ungrow') {
    return { animationDuration: `${motionDuration(520, controls.collapseSpeed)}ms` };
  }
  return undefined;
}

function bodyFill(paint: Paint, system?: CosmicSystem): string {
  if (paint.mode === 'cross-stitch') return `url(#${paint.uid}-stitch-planet)`;
  return `url(#${paint.uid}-planet-${system?.tone ?? 0})`;
}

function bodyStroke(paint: Paint): { stroke: string; strokeWidth: number } {
  if (paint.mode === 'cross-stitch') {
    return { stroke: `url(#${paint.uid}-stitch-planet)`, strokeWidth: paint.stitchCell * 0.66 };
  }
  if (paint.mode === 'crayon') return { stroke: paint.planet, strokeWidth: paint.crayonW * 0.6 };
  return { stroke: 'none', strokeWidth: 0 };
}

/** Natural planet colours, held across every Cosmic
 * palette: Earth stays blue and green on Dawn and on Void
 * Nebula alike. Palettes change the sky, not the planets. */
const PLANET_PAINT: Record<SolarBodyId, { base: string; deep: string; light: string; accent: string }> = {
  mercury: { base: '#9a8f85', deep: '#5d554e', light: '#c9beb2', accent: '#776c61' },
  venus: { base: '#e3c493', deep: '#b98d55', light: '#f6e3bb', accent: '#d9b078' },
  earth: { base: '#2e6fb7', deep: '#173f6e', light: '#7db8e8', accent: '#4d9a5f' },
  mars: { base: '#c1663e', deep: '#7e3a22', light: '#e59a6d', accent: '#8f4a2c' },
  jupiter: { base: '#d8b48f', deep: '#9a6b48', light: '#f2ddba', accent: '#c2543a' },
  saturn: { base: '#e0c99a', deep: '#a98a58', light: '#f6e8c4', accent: '#c9ab72' },
  uranus: { base: '#9fd4d6', deep: '#5d9aa3', light: '#d8f2f0', accent: '#7fbfc4' },
  neptune: { base: '#3a5fc0', deep: '#1d2f6e', light: '#7d9be0', accent: '#2c4a9e' },
  pluto: { base: '#c8a582', deep: '#86644a', light: '#ecd9bd', accent: '#f4ead2' },
  ceres: { base: '#8d857c', deep: '#57504a', light: '#bab0a4', accent: '#6e665e' },
  eris: { base: '#cfc4b8', deep: '#8a7d70', light: '#efe7da', accent: '#a99a8a' },
  haumea: { base: '#d8cbb8', deep: '#97836c', light: '#f2e9d8', accent: '#b3a086' },
  makemake: { base: '#b98a68', deep: '#75503a', light: '#dec0a2', accent: '#966e4e' },
  titan: { base: '#d9a94e', deep: '#96692a', light: '#f2d189', accent: '#bd8a38' },
  europa: { base: '#ddd3c2', deep: '#9a8a74', light: '#f6efe0', accent: '#b06a4a' },
  ganymede: { base: '#a99c8c', deep: '#6b5f52', light: '#d3c8b8', accent: '#847768' },
  callisto: { base: '#8a7d6e', deep: '#554a3e', light: '#bcb09e', accent: '#6e6152' },
  enceladus: { base: '#e8f0f2', deep: '#a8bcc2', light: '#ffffff', accent: '#7fb6c4' },
  triton: { base: '#d8c8bc', deep: '#96806e', light: '#f4eadf', accent: '#b08a72' },
  charon: { base: '#a08a78', deep: '#665444', light: '#cdb9a6', accent: '#84705e' },
  io: { base: '#e6c85a', deep: '#a8842e', light: '#f8e49a', accent: '#c47a34' },
  rhea: { base: '#c9c2b4', deep: '#8a8272', light: '#ece6d8', accent: '#a39a88' },
  iapetus: { base: '#b8a894', deep: '#6e5c48', light: '#e2d6c2', accent: '#4e4034' },
  oberon: { base: '#a89a8c', deep: '#6e6052', light: '#d0c4b4', accent: '#877768' },
  titania: { base: '#b4a89c', deep: '#786a5c', light: '#ddd2c4', accent: '#948678' },
};

function PlanetBody({ system, paint, mode = 'still' }: { system: CosmicSystem; paint: Paint; mode?: 'grow' | 'still' | 'ungrow' }) {
  const r = system.radius;
  const clipId = `${paint.uid}-clip-${system.characterIndex}-${mode}-${Math.round(r * 10)}-${system.planet}`;
  const rough = paint.mode === 'crayon' && paint.quality.crayonWarp ? `url(#${paint.uid}-rough)` : undefined;
  const tones = PLANET_PAINT[system.planet];
  const base = paint.mode === 'crayon' ? crayonSaturate(tones.base) : tones.base;
  const deep = paint.mode === 'crayon' ? crayonSaturate(tones.deep, 0.2) : tones.deep;
  const light = tones.light;
  const accent = tones.accent;
  if (system.kind === 'asteroid') {
    return (
      <g data-asteroid="true">
        <polygon points={`${f(-r)},${f(r * 0.2)} ${f(-r * 0.55)},${f(-r * 0.75)} ${f(r * 0.25)},${f(-r)} ${f(r)},${f(-r * 0.3)} ${f(r * 0.72)},${f(r * 0.72)} ${f(-r * 0.15)},${f(r)}`}
          fill="#8a7a68" stroke="#5d5044" strokeWidth={Math.max(1.2, r * 0.08)} filter={rough} />
        <circle cx={f(-r * 0.3)} cy={f(-r * 0.2)} r={f(r * 0.22)} fill="#6e5f4e" opacity="0.8" />
        <circle cx={f(r * 0.38)} cy={f(r * 0.3)} r={f(r * 0.16)} fill="#6e5f4e" opacity="0.7" />
      </g>
    );
  }
  if (system.kind === 'broken-star') {
    // Shattered star: irregular cracked shards of uneven length
    // around a hot ember core, detached fragments drifting off,
    // slow tumble. Never a symmetrical sparkle stamp.
    const shards: Array<[number, number, number]> = [
      [-64, 1.22, 0.13], [-28, 0.68, 0.09], [6, 1.06, 0.11],
      [44, 0.52, 0.08], [82, 1.14, 0.12], [126, 0.62, 0.08],
      [168, 0.98, 0.1], [214, 0.48, 0.07], [256, 1.12, 0.12],
      [304, 0.66, 0.08],
    ];
    return (
      <g data-broken-star="true" className={mode === 'still' ? 'cosmic-broken-drift' : undefined}>
        <circle r={f(r * 1.7)} fill={`url(#${paint.uid}-ember-glow)`} />
        {shards.map(([angle, len, wid], i) => (
          <polygon key={angle}
            points={`0,${f(-r * len)} ${f(r * wid)},${f(-r * 0.1)} ${f(r * wid * 0.3)},${f(r * 0.14)} ${f(-r * wid * 0.8)},${f(-r * 0.06)}`}
            transform={`rotate(${angle}) translate(0 ${f(-r * 0.16)})`}
            fill={i % 3 === 0 ? '#fff3cf' : i % 3 === 1 ? '#ffd98a' : '#f5b45e'}
            stroke="#c96a24" strokeWidth={Math.max(1, r * 0.045)}
            strokeLinejoin="round" opacity={0.96} />
        ))}
        {[[-1.28, -0.72, 0.16], [1.18, -0.94, 0.12], [1.34, 0.62, 0.14], [-1.08, 0.96, 0.1]].map(([x, y, fr], i) => (
          <polygon key={i}
            points={`0,${f(-r * fr * 1.6)} ${f(r * fr)},${f(r * fr * 0.7)} ${f(-r * fr)},${f(r * fr * 0.5)}`}
            transform={`translate(${f(x * r)} ${f(y * r)}) rotate(${i * 67})`}
            fill="#ffdf9e" stroke="#c96a24" strokeWidth="1" opacity="0.9" />
        ))}
        <circle r={f(r * 0.27)} fill="#ff8a2a" />
        <circle r={f(r * 0.2)} fill="#ffc46b" />
        <circle r={f(r * 0.1)} fill="#fff6dc" />
        <path d={`M ${f(-r * 0.62)} ${f(r * 0.18)} L ${f(-r * 0.2)} ${f(-r * 0.3)} L ${f(r * 0.08)} ${f(r * 0.05)} L ${f(r * 0.42)} ${f(-r * 0.34)} L ${f(r * 0.68)} ${f(-r * 0.08)}`}
          fill="none" stroke="#7a3c14" strokeWidth={Math.max(1.4, r * 0.07)} strokeLinecap="round" strokeLinejoin="round" />
        <path d={`M ${f(-r * 0.4)} ${f(-r * 0.52)} L ${f(-r * 0.08)} ${f(-r * 0.12)} L ${f(r * 0.3)} ${f(r * 0.44)}`}
          fill="none" stroke="#8a4a1c" strokeWidth={Math.max(1.1, r * 0.05)} strokeLinecap="round" opacity="0.85" />
      </g>
    );
  }
  const ring = system.planet === 'saturn' || system.planet === 'uranus';
  const ringRx = r * system.ringScale;
  const ringRy = r * (system.planet === 'saturn' ? 0.34 : 0.2);
  const ringStroke = system.planet === 'saturn' ? '#d9c08e' : '#cfe8ea';
  const drift = mode === 'still' && paint.controls.drift > 0 ? 'cosmic-surface-drift' : undefined;
  return (
    <g data-planet={system.planet}>
      {ring && (
        <g transform={`rotate(${f(system.ringTilt)})`}>
          <path d={`M ${f(-ringRx)} 0 A ${f(ringRx)} ${f(ringRy)} 0 0 1 ${f(ringRx)} 0`}
            fill="none" stroke={ringStroke} strokeOpacity={system.planet === 'saturn' ? 0.82 : 0.42}
            strokeWidth={r * (system.planet === 'saturn' ? 0.2 : 0.07)} strokeLinecap="round" />
          {system.planet === 'saturn' && [0.88, 0.76, 0.64].map((k, i) => (
            <path key={k} d={`M ${f(-ringRx * k)} 0 A ${f(ringRx * k)} ${f(ringRy * k)} 0 0 1 ${f(ringRx * k)} 0`}
              fill="none" stroke={i === 1 ? '#8a6f42' : '#e8d5a8'}
              strokeOpacity={i === 1 ? 0.85 : 0.62} strokeWidth={r * (i === 1 ? 0.035 : 0.055)} />
          ))}
        </g>
      )}
      {(system.hero || system.planet === 'earth') && (
        <circle r={f(r * 1.42)} fill={`url(#${paint.uid}-atmosphere)`}
          opacity={paint.lightStage ? 0.55 : 0.8} />
      )}
      <circle r={f(r)} fill={base} stroke={paint.mode === 'cross-stitch' ? `url(#${paint.uid}-stitch-planet)` : 'none'}
        strokeWidth={paint.stitchCell * 0.5} filter={rough} />
      <clipPath id={clipId}><circle r={f(r)} /></clipPath>
      <g clipPath={`url(#${clipId})`}>
        <g className={drift}>
          {/* Latitude bands for the gas and ice giants and Venus. */}
          {system.bands.map((band, i) => (
            <path key={i}
              d={`M ${f(-r * 1.1)} ${f(band * r)} Q 0 ${f(band * r + (i % 2 ? r * 0.1 : -r * 0.08))}, ${f(r * 1.1)} ${f(band * r)}`}
              fill="none" stroke={i % 2 ? light : deep}
              strokeOpacity={system.planet === 'venus' ? 0.44 : 0.34}
              strokeWidth={r * (i % 2 ? 0.09 : 0.14)} strokeLinecap="round" />
          ))}
          {system.planet === 'earth' && (<>
            <path d={`M ${f(-r * 0.72)} ${f(-r * 0.42)} Q ${f(-r * 0.3)} ${f(-r * 0.78)}, ${f(r * 0.08)} ${f(-r * 0.5)} Q ${f(r * 0.3)} ${f(-r * 0.2)}, ${f(-r * 0.05)} ${f(-r * 0.08)} Q ${f(-r * 0.5)} ${f(r * 0.05)}, ${f(-r * 0.72)} ${f(-r * 0.42)} Z`} fill={accent} />
            <path d={`M ${f(r * 0.18)} ${f(r * 0.12)} Q ${f(r * 0.66)} ${f(-r * 0.05)}, ${f(r * 0.74)} ${f(r * 0.38)} Q ${f(r * 0.4)} ${f(r * 0.72)}, ${f(r * 0.16)} ${f(r * 0.48)} Z`} fill="#c2a86a" />
            <path d={`M ${f(-r * 0.45)} ${f(r * 0.34)} Q ${f(-r * 0.1)} ${f(r * 0.2)}, ${f(r * 0.02)} ${f(r * 0.58)} Q ${f(-r * 0.34)} ${f(r * 0.78)}, ${f(-r * 0.45)} ${f(r * 0.34)} Z`} fill={accent} opacity="0.9" />
            {[-0.55, -0.12, 0.34].map((y, i) => (
              <path key={i} d={`M ${f(-r * 0.9)} ${f(y * r)} Q ${f(-r * 0.2)} ${f(y * r - r * 0.16)}, ${f(r * 0.45)} ${f(y * r)} Q ${f(r * 0.8)} ${f(y * r + r * 0.08)}, ${f(r * 1.02)} ${f(y * r - r * 0.05)}`}
                fill="none" stroke="#ffffff" strokeOpacity="0.78" strokeWidth={r * 0.11} strokeLinecap="round" />
            ))}
            <ellipse cy={f(-r * 0.92)} rx={f(r * 0.4)} ry={f(r * 0.16)} fill="#ffffff" opacity="0.92" />
          </>)}
          {system.planet === 'jupiter' && (
            <ellipse cx={f(r * 0.34)} cy={f(r * 0.3)} rx={f(r * 0.3)} ry={f(r * 0.17)}
              fill={accent} stroke="#f2ddba" strokeWidth={r * 0.045} />
          )}
          {system.planet === 'neptune' && (<>
            <ellipse cx={f(-r * 0.2)} cy={f(-r * 0.28)} rx={f(r * 0.34)} ry={f(r * 0.16)} fill={deep} opacity="0.85" />
            <path d={`M ${f(-r * 0.85)} ${f(r * 0.42)} Q 0 ${f(r * 0.26)}, ${f(r * 0.9)} ${f(r * 0.48)}`}
              fill="none" stroke="#ffffff" strokeOpacity="0.65" strokeWidth={r * 0.07} strokeLinecap="round" />
          </>)}
          {system.planet === 'mars' && (<>
            <ellipse cx={f(-r * 0.28)} cy={f(r * 0.3)} rx={f(r * 0.52)} ry={f(r * 0.3)} fill={accent} opacity="0.72" />
            <ellipse cy={f(-r * 0.9)} rx={f(r * 0.38)} ry={f(r * 0.18)} fill="#fff4e8" />
          </>)}
          {system.planet === 'pluto' && (
            /* Tombaugh Regio, the pale heart glacier. */
            <path d={`M 0 ${f(r * 0.52)} C ${f(-r * 0.78)} ${f(r * 0.05)}, ${f(-r * 0.62)} ${f(-r * 0.52)}, ${f(-r * 0.28)} ${f(-r * 0.5)} C ${f(-r * 0.08)} ${f(-r * 0.5)}, 0 ${f(-r * 0.34)}, 0 ${f(-r * 0.2)} C 0 ${f(-r * 0.34)}, ${f(r * 0.08)} ${f(-r * 0.5)}, ${f(r * 0.28)} ${f(-r * 0.5)} C ${f(r * 0.62)} ${f(-r * 0.52)}, ${f(r * 0.78)} ${f(r * 0.05)}, 0 ${f(r * 0.52)} Z`}
              fill={accent} opacity="0.96" />
          )}
          {system.planet === 'venus' && [-0.52, -0.18, 0.2, 0.54].map((y, i) => (
            <path key={i} d={`M ${f(-r * 1.02)} ${f(y * r)} Q ${f(-r * 0.34)} ${f(y * r - r * 0.3)}, ${f(r * 0.22)} ${f(y * r - r * 0.06)} Q ${f(r * 0.68)} ${f(y * r + r * 0.14)}, ${f(r * 1.04)} ${f(y * r - r * 0.12)}`}
              fill="none" stroke={i % 2 ? '#f8ead0' : accent} strokeOpacity="0.62"
              strokeWidth={r * 0.09} strokeLinecap="round" />
          ))}
          {system.planet === 'earth' && (<>
            <path d={`M ${f(r * 0.42)} ${f(-r * 0.66)} Q ${f(r * 0.82)} ${f(-r * 0.52)}, ${f(r * 0.78)} ${f(-r * 0.18)} Q ${f(r * 0.56)} ${f(-r * 0.34)}, ${f(r * 0.42)} ${f(-r * 0.66)} Z`} fill={accent} opacity="0.92" />
            {[-0.3, 0.08, 0.52].map((y, i) => (
              <path key={i} d={`M ${f(-r * 0.72)} ${f(y * r)} Q ${f(-r * 0.2)} ${f(y * r - r * 0.24)}, ${f(r * 0.3)} ${f(y * r - r * 0.04)} Q ${f(r * 0.62)} ${f(y * r + r * 0.1)}, ${f(r * 0.88)} ${f(y * r - r * 0.02)}`}
                fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth={r * 0.06} strokeLinecap="round" />
            ))}
          </>)}
          {system.planet === 'jupiter' && (<>
            {[-0.58, -0.24, 0.08, 0.56].map((y, i) => (
              <path key={i} d={`M ${f(-r * 1.05)} ${f(y * r)} ${Array.from({ length: 6 }, (_, k) => `Q ${f(-r * 0.86 + k * r * 0.34)} ${f(y * r + (k % 2 ? -r * 0.075 : r * 0.075))}, ${f(-r * 0.68 + k * r * 0.34)} ${f(y * r)}`).join(' ')}`}
                fill="none" stroke={i % 2 ? '#fff0d4' : '#8a5a38'} strokeOpacity="0.5"
                strokeWidth={r * 0.055} strokeLinecap="round" />
            ))}
            <ellipse cx={f(-r * 0.44)} cy={f(-r * 0.36)} rx={f(r * 0.17)} ry={f(r * 0.1)} fill="#f4e4c4" opacity="0.9" />
            <ellipse cx={f(r * 0.58)} cy={f(-r * 0.12)} rx={f(r * 0.14)} ry={f(r * 0.085)} fill="#e8cba0" opacity="0.9" />
            <ellipse cx={f(r * 0.34)} cy={f(r * 0.3)} rx={f(r * 0.19)} ry={f(r * 0.1)} fill="none" stroke="#8a3a26" strokeOpacity="0.65" strokeWidth={r * 0.04} />
          </>)}
          {system.planet === 'mars' && (<>
            <path d={`M ${f(-r * 0.9)} ${f(r * 0.08)} Q ${f(-r * 0.3)} ${f(-r * 0.08)}, ${f(r * 0.34)} ${f(r * 0.04)} Q ${f(r * 0.72)} ${f(r * 0.1)}, ${f(r * 0.96)} ${f(-r * 0.02)}`}
              fill="none" stroke="#5d2a18" strokeOpacity="0.62" strokeWidth={r * 0.075} strokeLinecap="round" />
            <ellipse cx={f(r * 0.44)} cy={f(-r * 0.42)} rx={f(r * 0.34)} ry={f(r * 0.2)} fill={light} opacity="0.42" />
            <ellipse cy={f(r * 0.93)} rx={f(r * 0.3)} ry={f(r * 0.13)} fill="#ffe9d6" opacity="0.9" />
          </>)}
          {system.planet === 'uranus' && (<>
            <ellipse cy={f(-r * 0.78)} rx={f(r * 0.58)} ry={f(r * 0.24)} fill={light} opacity="0.55" />
            {[-0.2, 0.24, 0.62].map((y, i) => (
              <path key={i} d={`M ${f(-r)} ${f(y * r)} Q 0 ${f(y * r - r * 0.07)}, ${f(r)} ${f(y * r)}`}
                fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth={r * 0.05} strokeLinecap="round" />
            ))}
          </>)}
          {system.planet === 'neptune' && [-0.58, 0.02, 0.66].map((y, i) => (
            <path key={i} d={`M ${f(-r * 0.94)} ${f(y * r)} Q ${f(-r * 0.24)} ${f(y * r - r * 0.16)}, ${f(r * 0.42)} ${f(y * r - r * 0.02)} Q ${f(r * 0.76)} ${f(y * r + r * 0.06)}, ${f(r * 1.02)} ${f(y * r - r * 0.08)}`}
              fill="none" stroke="#dbe8ff" strokeOpacity="0.58" strokeWidth={r * 0.055} strokeLinecap="round" />
          ))}
          {system.planet === 'pluto' && (<>
            <path d={`M ${f(-r * 0.96)} ${f(r * 0.44)} Q ${f(-r * 0.4)} ${f(r * 0.2)}, ${f(r * 0.1)} ${f(r * 0.62)} Q ${f(r * 0.6)} ${f(r * 0.96)}, ${f(r * 0.98)} ${f(r * 0.5)} L ${f(r)} ${f(r)} L ${f(-r)} ${f(r)} Z`}
              fill={deep} opacity="0.5" />
            <path d={`M 0 ${f(r * 0.52)} C ${f(-r * 0.78)} ${f(r * 0.05)}, ${f(-r * 0.62)} ${f(-r * 0.52)}, ${f(-r * 0.28)} ${f(-r * 0.5)} C ${f(-r * 0.08)} ${f(-r * 0.5)}, 0 ${f(-r * 0.34)}, 0 ${f(-r * 0.2)} C 0 ${f(-r * 0.34)}, ${f(r * 0.08)} ${f(-r * 0.5)}, ${f(r * 0.28)} ${f(-r * 0.5)} C ${f(r * 0.62)} ${f(-r * 0.52)}, ${f(r * 0.78)} ${f(r * 0.05)}, 0 ${f(r * 0.52)} Z`}
              fill="none" stroke="#a97e56" strokeOpacity="0.8" strokeWidth={r * 0.045} />
          </>)}
          {system.planet === 'io' && [[-0.4, -0.3], [0.3, -0.44], [0.46, 0.34], [-0.18, 0.48]].map(([x, y], i) => (
            <circle key={i} cx={f(x * r)} cy={f(y * r)} r={f(r * 0.13)} fill={accent} opacity="0.85" />
          ))}
          {system.planet === 'titan' && [-0.44, -0.08, 0.34].map((y, i) => (
            <path key={i} d={`M ${f(-r)} ${f(y * r)} Q 0 ${f(y * r - r * 0.12)}, ${f(r)} ${f(y * r)}`}
              fill="none" stroke={light} strokeOpacity="0.5" strokeWidth={r * 0.1} strokeLinecap="round" />
          ))}
          {system.craters.map((crater, i) => (
            <circle key={i} cx={f(crater.x * r)} cy={f(crater.y * r)} r={f(crater.r * r)}
              fill={deep} fillOpacity="0.36" stroke={light} strokeOpacity="0.55"
              strokeWidth={Math.max(1.1, r * 0.035)} />
          ))}
          {system.planet === 'europa' && [-0.4, 0.05, 0.45].map((y, i) => (
            <path key={i} d={`M ${f(-r)} ${f(y * r)} L ${f(-r * 0.2)} ${f(y * r + r * 0.18)} L ${f(r * 0.5)} ${f(y * r - r * 0.12)} L ${f(r)} ${f(y * r + r * 0.1)}`}
              fill="none" stroke={accent} strokeOpacity="0.65" strokeWidth={r * 0.045} />
          ))}
        </g>
        {/* Terminator: the Sun glimpse sits off the left edge,
            so light falls from the left on every world. */}
        <rect x={f(-r)} y={f(-r)} width={f(r * 2)} height={f(r * 2)}
          fill={`url(#${paint.uid}-terminator)`}
          opacity={paint.lightStage ? 0.62 : 1} />
        <ellipse cx={f(-r * 0.52)} cy={f(-r * 0.42)} rx={f(r * 0.34)} ry={f(r * 0.15)}
          transform={`rotate(-30 ${f(-r * 0.52)} ${f(-r * 0.42)})`}
          fill={light} opacity="0.5" />
      </g>
      {paint.mode === 'crayon' && <circle r={f(r)} fill={`url(#${paint.uid}-crayon-grain)`} />}
      {(system.hero || system.planet === 'earth' || system.planet === 'venus') && (
        <circle r={f(r * 1.045)} fill="none" stroke={light}
          strokeOpacity={paint.lightStage ? 0.34 : 0.42}
          strokeWidth={Math.max(1.4, r * 0.05)} />
      )}
      {/* Lit limb on the sunward side only. */}
      <path d={`M ${f(-r * 0.72)} ${f(-r * 0.68)} A ${f(r)} ${f(r)} 0 0 0 ${f(-r * 0.72)} ${f(r * 0.68)}`}
        fill="none" stroke={light} strokeOpacity="0.75"
        strokeWidth={Math.max(1.6, r * 0.055)} strokeLinecap="round" />
      {ring && (
        <g transform={`rotate(${f(system.ringTilt)})`}>
          <path d={`M ${f(-ringRx)} 0 A ${f(ringRx)} ${f(ringRy)} 0 0 0 ${f(ringRx)} 0`}
            fill="none" stroke={ringStroke} strokeOpacity={system.planet === 'saturn' ? 0.98 : 0.55}
            strokeWidth={r * (system.planet === 'saturn' ? 0.2 : 0.07)} strokeLinecap="round" />
          {system.planet === 'saturn' && [0.88, 0.76, 0.64].map((k, i) => (
            <path key={k} d={`M ${f(-ringRx * k)} ${f(ringRy * k * 0.36)} A ${f(ringRx * k)} ${f(ringRy * k)} 0 0 0 ${f(ringRx * k)} ${f(ringRy * k * 0.36)}`}
              fill="none" stroke={i === 1 ? '#7a5f36' : '#d9c08e'}
              strokeOpacity={i === 1 ? 0.95 : 0.8} strokeWidth={r * (i === 1 ? 0.04 : 0.06)} />
          ))}
        </g>
      )}
    </g>
  );
}

function orbitArcPath(system: CosmicSystem, from: number, to: number): string {
  const steps = 26;
  const tilt = (system.orbitTilt * Math.PI) / 180;
  let path = '';
  for (let i = 0; i <= steps; i += 1) {
    const angle = from + ((to - from) * i) / steps;
    const ex = Math.cos(angle) * system.orbitRx;
    const ey = Math.sin(angle) * system.orbitRy;
    const x = system.anchor.x + ex * Math.cos(tilt) - ey * Math.sin(tilt);
    const y = system.anchor.y + ex * Math.sin(tilt) + ey * Math.cos(tilt);
    path += `${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)} `;
  }
  return path.trim();
}

const SystemLayer = memo(function SystemLayer({ system, paint, part, mode, gravityWell, birthStartIndex, tapRipple = null }: {
  system: CosmicSystem;
  paint: Paint;
  part: 'back' | 'front';
  mode: 'grow' | 'still' | 'ungrow';
  gravityWell: Point | null;
  birthStartIndex: number;
  tapRipple?: TapRipple | null;
}) {
  const pull = gravityPull(
    system.body, gravityWell,
    0.55 + system.depth * 0.85,
  );
  const pullDistance = Math.hypot(pull.x, pull.y);
  const gravityScale = 1 + Math.min(0.045, pullDistance / 2600);
  const gravityTilt = gravityWell
    ? Math.max(-3, Math.min(3, (pull.x * 0.018) + (pull.y * 0.008)))
    : 0;
  const delay = Math.min(12, Math.max(0, system.characterIndex - birthStartIndex)) * 75;
  const orbitPaint = paint.mode === 'cross-stitch'
    ? { stroke: `url(#${paint.uid}-stitch-orbit)`, strokeWidth: Math.max(2.4, paint.stitchCell * 0.55) }
    : paint.mode === 'crayon'
        ? { stroke: paint.orbit, strokeWidth: paint.crayonW * 0.6 }
        : { stroke: paint.orbit, strokeWidth: 3.3 * (0.35 + 100 / 154) };
  const showBody = (part === 'front') === (system.layer === 'front');
  return (
    <g
      data-growth-id={system.id}
      style={{
        transform: `translate(${f(pull.x)}px, ${f(pull.y)}px) rotate(${f(gravityTilt)}deg) scale(${gravityScale})`,
        transformOrigin: `${f(system.body.x)}px ${f(system.body.y)}px`,
        transition: gravityWell
          ? 'none'
          : `transform ${motionDuration(650, paint.controls.gravitySpring)}ms cubic-bezier(0.22, ${0.7 + paint.controls.gravitySpring / 200}, 0.36, 1)`,
      }}
    >
      {part === 'back' && (
        <>
          {system.orbitStyle === 'full' && (
          <ellipse
            cx={f(system.anchor.x)} cy={f(system.anchor.y)}
            rx={f(system.orbitRx)} ry={f(system.orbitRy)}
            transform={`rotate(${f(system.orbitTilt)} ${f(system.anchor.x)} ${f(system.anchor.y)})`}
            fill="none" {...orbitPaint} strokeOpacity={paint.lightStage ? 0.42 : 0.4}
            className={mode === 'grow' ? 'cosmic-orbit-draw' : mode === 'ungrow' ? 'cosmic-orbit-retract' : undefined}
            pathLength={1}
            style={orbitMotionStyle(paint.controls, mode, delay)}
          />
          )}
          {system.orbitStyle === 'arc' && system.layer !== 'front' && (
          <path
            data-orbit-arc={system.characterIndex}
            data-anchor-x={f(system.anchor.x)} data-anchor-y={f(system.anchor.y)}
            data-orbit-rx={f(system.orbitRx)} data-orbit-ry={f(system.orbitRy)}
            data-orbit-tilt={f(system.orbitTilt)}
            d={orbitArcPath(system, system.bodyAngle - 1.05, system.bodyAngle + 0.36)}
            fill="none" {...orbitPaint} strokeOpacity={paint.lightStage ? 0.4 : 0.38}
            strokeLinecap="round"
            className={mode === 'grow' ? 'cosmic-orbit-draw' : mode === 'ungrow' ? 'cosmic-orbit-retract' : undefined}
            pathLength={1}
            style={orbitMotionStyle(paint.controls, mode, delay)}
          />
          )}
          {thinParticles(system.sparks, paint.quality.particleScale).map((spark, i) => (
            <Sparkle key={i} x={spark.x} y={spark.y} size={spark.size}
              fill={paint.contour} phase={spark.phase} twinkle={paint.controls.twinkle}
              still={mode !== 'grow' || paint.quality.tier === 'low'} />
          ))}
        </>
      )}
      {part === 'front' && system.orbitStyle !== 'none'
        && (system.layer === 'front' || system.orbitStyle === 'full') && (
        <path
          data-orbit-arc={system.characterIndex}
            data-anchor-x={f(system.anchor.x)} data-anchor-y={f(system.anchor.y)}
            data-orbit-rx={f(system.orbitRx)} data-orbit-ry={f(system.orbitRy)}
            data-orbit-tilt={f(system.orbitTilt)}
          d={orbitArcPath(system, system.bodyAngle - 1.05, system.bodyAngle + 0.36)}
          fill="none" {...orbitPaint} strokeOpacity={Math.min(1, (paint.lightStage ? 0.55 : 0.62) + system.depth * 0.06)} strokeLinecap="round"
          className={mode === 'grow' ? 'cosmic-orbit-draw' : mode === 'ungrow' ? 'cosmic-orbit-retract' : undefined}
          pathLength={1}
          style={orbitMotionStyle(paint.controls, mode, delay + 180)}
        />
      )}
      {showBody && (
        <g
          data-revolve={mode === 'still' ? system.id : undefined}
          data-char-index={system.characterIndex}
          data-anchor-x={f(system.anchor.x)} data-anchor-y={f(system.anchor.y)}
          data-orbit-rx={f(system.orbitRx)} data-orbit-ry={f(system.orbitRy)}
          data-orbit-tilt={f(system.orbitTilt)} data-body-angle={system.bodyAngle}
          data-revolve-period={revolvePeriod(system)}
          data-revolve-dir={revolveDirection(system)}
          data-compact-scale={paint.compact ? (system.hero ? 1.3 : 1.14) : (system.hero ? 1.08 : 1)}
          transform={`translate(${f(system.body.x)} ${f(system.body.y)}) scale(${paint.compact ? (system.hero ? 1.3 : 1.14) : (system.hero ? 1.08 : 1)})`}>
          <g
            className={mode === 'grow' ? 'cosmic-form' : mode === 'ungrow' ? 'cosmic-collapse' : undefined}
            style={mode === 'grow'
              ? {
                animationDelay: `${motionDelay(delay + 220, paint.controls.birthSpeed)}ms`,
                animationDuration: `${motionDuration(780, paint.controls.birthSpeed)}ms`,
              }
              : mode === 'ungrow'
                ? { animationDuration: `${motionDuration(620, paint.controls.collapseSpeed)}ms` }
                : undefined}
          >
            <g key={tapRipple && mode === 'still' ? tapRipple.id : undefined}
              className={mode === 'still' && tapRipple ? 'cosmic-planet-lean' : undefined}
              style={{
                ...(tapRipple && mode === 'still' ? {
                  '--lean-x': `${Math.max(-12, Math.min(12, (tapRipple.x - system.body.x) * 0.03))}px`,
                  '--lean-y': `${Math.max(-8, Math.min(8, (tapRipple.y - system.body.y) * 0.02))}px`,
                  animationDelay: `${Math.round(Math.hypot(system.body.x - tapRipple.x, system.body.y - tapRipple.y) * 0.5)}ms`,
                } as React.CSSProperties : {}),
                animationDelay: !tapRipple && paint.controls.drift > 0
                  ? `${-system.phase * 100 / paint.controls.drift}s`
                  : undefined,
                animationDuration: !tapRipple && paint.controls.drift > 0
                  ? `${(4.6 + (1 - system.depth) * 4.2) * 100 / paint.controls.drift}s`
                  : undefined,
                opacity: (paint.lightStage ? 0.93 : 0.96) + system.depth * 0.04,
              }}>
              <PlanetBody system={system} paint={paint} mode={mode} />
              {thinParticles(system.moons, Math.max(0.5, paint.quality.particleScale)).map((moon, i) => (
                <g key={i}>
                  <ellipse rx={f(moon.distance)} ry={f(moon.distance * 0.36)}
                    transform={`rotate(${f(system.ringTilt + 14)})`}
                    fill="none" stroke={paint.orbit} strokeOpacity="0.1"
                    strokeWidth="1.4" strokeDasharray="2 8" />
                  {/* The moon travels the same tilted ellipse its
                      guide draws. Rigid rotation traced a circle
                      that left the guide and crossed the disc. */}
                  <g transform={`rotate(${f(system.ringTilt + 14)})`}>
                    <g className={mode === 'still' && paint.controls.orbitSpeed > 0 ? 'cosmic-moon-orbit' : undefined}
                      style={paint.controls.orbitSpeed > 0 ? {
                        transform: `translate(${f(Math.cos(moon.angle) * moon.distance)}px, ${f(Math.sin(moon.angle) * moon.distance * 0.36)}px)`,
                        '--moon-d': `${f(moon.distance)}px`,
                        animationDelay: `${-(moon.phase / (Math.PI * 2)) * (5.5 + i * 3 + (1 - system.depth) * 3.5) * 100 / paint.controls.orbitSpeed}s`,
                        animationDuration: `${(5.5 + i * 3 + (1 - system.depth) * 3.5) * 100 / paint.controls.orbitSpeed}s`,
                      } as React.CSSProperties : {
                        transform: `translate(${f(Math.cos(moon.angle) * moon.distance)}px, ${f(Math.sin(moon.angle) * moon.distance * 0.36)}px)`,
                      }}>
                      <circle
                        r={f(moon.radius)}
                        fill="#cfc8bc"
                        stroke="#8a8074" strokeWidth="1.6" opacity="0.96" />
                      <circle cx={f(moon.radius * 0.34)} cy={f(-moon.radius * 0.2)}
                        r={f(moon.radius * 0.3)} fill={paint.moon} opacity="0.4" />
                      <circle cx={f(-moon.radius * 0.3)} cy={f(moon.radius * 0.28)}
                        r={f(moon.radius * 0.2)} fill={paint.moon} opacity="0.32" />
                    </g>
                  </g>
                </g>
              ))}
              {/* Companion bodies on the opposite shelf, revolving
                  with the system: Cosmic density over the text
                  at Bloom's cluster level. */}
              {system.companions.map((companion, i) => (
                <g key={i} data-companion={companion.kind}
                  transform={`translate(${f(companion.dx)} ${f(companion.dy)})`}>
                  <PlanetBody
                    system={{
                      ...system,
                      characterIndex: 1000 + system.characterIndex * 4 + i,
                      kind: companion.kind,
                      planet: companion.planet ?? system.planet,
                      radius: companion.radius,
                      tone: companion.tone,
                      ringTilt: companion.ringTilt,
                      ringScale: 1.68,
                      phase: companion.phase,
                      bands: [-0.48, -0.02, 0.44],
                      craters: [
                        { x: -0.3, y: -0.18, r: 0.2 },
                        { x: 0.28, y: 0.24, r: 0.15 },
                      ],
                    }}
                    paint={paint} mode={mode} />
                </g>
              ))}
            </g>
          </g>
        </g>
      )}
    </g>
  );
});


/**
 * Deep-space backdrop, rendered inside the SVG so the stage,
 * Poster and every export carry the same sky. The recipe follows
 * real galactic structure rather than a generic purple wash:
 * a blue-black void, a diagonal Milky Way band of unresolved
 * starlight, a dark dust lane cutting through it, two quiet
 * nebula washes at the edges, one faint aurora arc, two distant
 * galaxies, sparse star magnitudes, a vignette that keeps the
 * corners quiet for chrome, and fine grain so the
 * dark gradient never bands. Light palettes get the same
 * structure at paper strength from their own colour roles.
 */
// Seeded sky points are pure geometry. Cache them so gravity
// drags and preview ticks do not regenerate the whole sky.
const cosmicSkyCache = new Map<string, {
  stars: Array<{ x: number; y: number; r: number; opacity: number; warm: boolean; twinkle: boolean; phase: number }>;
  galaxies: Array<{ x: number; y: number; rx: number; tilt: number; opacity: number }>;
}>();

/** A glimpse of the Sun: only the limb and corona enter
 * from the left edge, the same side planet light falls
 * from. Never a full ball over the type. Palette-aware:
 * warm gold on deep skies, soft apricot on light stages,
 * a quiet arc in Minimal. Poster and Export carry it. */
function SunGlimpse({ paint, viewBox }: { paint: Paint; viewBox: StageViewBox }) {
  const { x, y, width: w, height: h } = viewBox;
  const r = Math.min(h * 0.3, w * 0.36);
  const cx = x - r * 0.62;
  const cy = y + h * 0.2;
  const minimal = paint.backgroundMode === 'minimal';
  const granules = Array.from({ length: paint.quality.tier === 'low' ? 14 : 34 }, (_, i) => {
    const rng = rngFor(['sun-granule', i]);
    const angle = range(rng, -1.15, 1.15);
    const dist = r * range(rng, 0.62, 0.97);
    return { x: cx + Math.cos(angle) * dist, y: cy + Math.sin(angle) * dist, r: range(rng, 2.2, 6.5), o: range(rng, 0.14, 0.4) };
  });
  return (
    <g aria-hidden="true" data-sun-glimpse="true" opacity={minimal ? 0.55 : 0.97}>
      <circle cx={f(cx)} cy={f(cy)} r={f(r * 1.85)} fill={`url(#${paint.uid}-sun-corona)`} />
      {!minimal && [-52, -38, -24, -11, 2, 15, 28, 42].map((angle, i) => {
        const rad = angle * Math.PI / 180;
        const len = r * (1.42 + (i % 3) * 0.3);
        const wid = r * 0.045;
        const px = -Math.sin(rad) * wid; const py = Math.cos(rad) * wid;
        return (
          <polygon key={angle}
            points={`${f(cx + Math.cos(rad) * r * 0.9 + px)},${f(cy + Math.sin(rad) * r * 0.9 + py)} ${f(cx + Math.cos(rad) * len)},${f(cy + Math.sin(rad) * len)} ${f(cx + Math.cos(rad) * r * 0.9 - px)},${f(cy + Math.sin(rad) * r * 0.9 - py)}`}
            fill={paint.lightStage ? '#e8a34e' : '#ffd98a'} opacity="0.3"
            className="cosmic-corona-ray" style={{ animationDelay: `${-i * 0.9}s` }} />
        );
      })}
      <circle cx={f(cx)} cy={f(cy)} r={f(r)} fill={`url(#${paint.uid}-sun-limb)`} />
      <clipPath id={`${paint.uid}-sun-clip`}><circle cx={f(cx)} cy={f(cy)} r={f(r)} /></clipPath>
      <g clipPath={`url(#${paint.uid}-sun-clip)`}>
        {granules.map((g, i) => (
          <circle key={i} cx={f(g.x)} cy={f(g.y)} r={f(g.r)}
            fill={i % 2 ? '#fff0c0' : '#e88f3a'} opacity={g.o} />
        ))}
        <ellipse cx={f(cx + r * 0.86)} cy={f(cy - r * 0.34)} rx={f(r * 0.2)} ry={f(r * 0.1)}
          fill="#c96a24" opacity="0.35" transform={`rotate(-24 ${f(cx + r * 0.86)} ${f(cy - r * 0.34)})`} />
      </g>
      {!minimal && (
        <path d={`M ${f(cx + r * 0.78)} ${f(cy - r * 0.62)} Q ${f(cx + r * 1.18)} ${f(cy - r * 0.86)}, ${f(cx + r * 0.94)} ${f(cy - r * 0.34)}`}
          fill="none" stroke="#ffb35c" strokeOpacity="0.72"
          strokeWidth={Math.max(2.4, h * 0.007)} strokeLinecap="round"
          className="cosmic-corona-ray" />
      )}
      <circle cx={f(cx)} cy={f(cy)} r={f(r)} fill="none"
        stroke={paint.lightStage ? '#e8a34e' : '#ffe6ae'} strokeOpacity="0.9"
        strokeWidth={Math.max(2, h * 0.005)} />
      <path d={`M ${f(cx + r * 0.72)} ${f(cy - r * 0.68)} A ${f(r)} ${f(r)} 0 0 1 ${f(cx + r * 0.72)} ${f(cy + r * 0.68)}`}
        fill="none" stroke="#fff6d8" strokeOpacity="0.95"
        strokeWidth={Math.max(2.6, h * 0.007)} strokeLinecap="round" />
    </g>
  );
}

/** Faint real constellation patterns in the far background:
 * Cassiopeia W, Orion hourglass, Ursa Major dipper. Chart
 * ink only, never lines tying planets across the type. */
function BackgroundConstellations({ paint, viewBox }: { paint: Paint; viewBox: StageViewBox }) {
  const { x, y, width: w, height: h } = viewBox;
  const patterns: Array<Array<[number, number]>> = [
    [[0.68, 0.1], [0.74, 0.16], [0.8, 0.11], [0.86, 0.17], [0.92, 0.12]],
    [[0.1, 0.72], [0.15, 0.8], [0.19, 0.78], [0.23, 0.86], [0.17, 0.92], [0.12, 0.9]],
    [[0.76, 0.78], [0.82, 0.76], [0.87, 0.8], [0.9, 0.87], [0.84, 0.9], [0.79, 0.86], [0.76, 0.78]],
  ];
  return (
    <g aria-hidden="true" data-constellations="background"
      opacity={paint.lightStage ? 0.3 : 0.42}>
      {patterns.map((pattern, i) => (
        <g key={i}>
          <path d={pattern.map(([px, py], j) => `${j ? 'L' : 'M'} ${f(x + px * w)} ${f(y + py * h)}`).join(' ')}
            fill="none" stroke={paint.sky.star} strokeOpacity="0.5"
            strokeWidth="1.3" strokeLinejoin="miter" />
          {pattern.map(([px, py], j) => (
            <circle key={j} cx={f(x + px * w)} cy={f(y + py * h)}
              r={j % 2 ? 2 : 2.8} fill={paint.sky.star} />
          ))}
        </g>
      ))}
    </g>
  );
}

/** Detailed spacecraft: an ISS-like station with truss, panel
 * grid, modules, dish and robotic arm, a tiny explorer probe
 * with dish and thruster glow, and the summoned flyby ship.
 * Blinking navigation lights, engine glow, no cartoon rocket.
 * Ambient craft are stage only; the summoned flyby also plays
 * in the Poster preview while the saved loop draws it on
 * canvas, so loops stay seamless. */
function StationCraft() {
  return (
    <g>
      <rect x="-72" y="-2.5" width="144" height="5" rx="2.5" fill="#8a97a5" />
      {[-68, -48, 34, 54].map((px) => (
        <g key={px}>
          <rect x={px} y="-21" width="17" height="42" rx="2" fill="#2e4a73" stroke="#9fc2e8" strokeWidth="1.1" />
          <path d={`M ${px} -14 L ${px + 17} -14 M ${px} -7 L ${px + 17} -7 M ${px} 0 L ${px + 17} 0 M ${px} 7 L ${px + 17} 7 M ${px} 14 L ${px + 17} 14 M ${px + 8.5} -21 L ${px + 8.5} 21`}
            stroke="#9fc2e8" strokeOpacity="0.55" strokeWidth="0.8" />
        </g>
      ))}
      <rect x="-24" y="-9" width="42" height="18" rx="8" fill="#eef2f6" stroke="#8a97a5" strokeWidth="1.2" />
      <rect x="16" y="-6.5" width="24" height="13" rx="6" fill="#c7d2dc" stroke="#8a97a5" strokeWidth="1.1" />
      <rect x="-34" y="-6" width="12" height="12" rx="5" fill="#d5dee7" stroke="#8a97a5" />
      {[-16, -6, 4].map((px) => <circle key={px} cx={px} cy="0" r="2.6" fill="#7db8e8" stroke="#5d7d99" strokeWidth="0.8" />)}
      <path d="M -4 9 L 12 24 L 28 20" fill="none" stroke="#aab8c4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="24" r="3" fill="#8a97a5" />
      <path d="M 28 -6 L 40 -18 M 34 -20 A 9 9 0 0 1 46 -12 L 40 -18" fill="#dfe6ec" stroke="#8a97a5" strokeWidth="1.1" />
      <circle cx="40" cy="0" r="3.2" fill="#ffd98a" className="cosmic-craft-light" />
      <circle cx="-72" cy="0" r="2.8" fill="#ff7a6b" className="cosmic-craft-light" style={{ animationDelay: '-0.6s' }} />
      <circle cx="72" cy="0" r="2.8" fill="#8affc1" className="cosmic-craft-light" style={{ animationDelay: '-1.2s' }} />
    </g>
  );
}

function ProbeCraft() {
  return (
    <g>
      <polygon points="-34,7 -58,13 -34,13" fill="#ffd98a" opacity="0.4" className="cosmic-engine-glow" />
      <ellipse rx="26" ry="10.5" fill="#e6edf3" stroke="#8a97a5" strokeWidth="1.2" />
      <path d="M -10 -7 L -36 -28 M -48 -30 A 15 15 0 0 1 -24 -34 L -36 -28 Z" fill="#c9d6e1" stroke="#8a97a5" strokeWidth="1.1" />
      <circle cx="-36" cy="-28" r="2.4" fill="#5d7d99" />
      <rect x="-30" y="2" width="16" height="7" rx="3" fill="#aab8c4" />
      {[-26, -21, -16].map((px) => <path key={px} d={`M ${px} 9 L ${px - 3} 17`} stroke="#8a97a5" strokeWidth="2" strokeLinecap="round" />)}
      <circle cx="9" cy="-2.5" r="5" fill="#7db8e8" stroke="#5d7d99" strokeWidth="1" />
      <circle cx="7.5" cy="-4" r="1.6" fill="#eaf6ff" />
      <circle cx="24" cy="2" r="2.8" fill="#8affc1" className="cosmic-craft-light" style={{ animationDelay: '-1.1s' }} />
      <circle cx="-24" cy="-4" r="2.4" fill="#ff7a6b" className="cosmic-craft-light" style={{ animationDelay: '-0.4s' }} />
    </g>
  );
}

function Spacecraft({ paint, viewBox, ambient, summoned, craftKey }: {
  paint: Paint; viewBox: StageViewBox; ambient: boolean; summoned: boolean; craftKey: number;
}) {
  const { x, y, width: w, height: h } = viewBox;
  const low = paint.quality.tier === 'low';
  return (
    <g aria-hidden="true" data-export-ignore="true" data-spacecraft="true">
      {ambient && (
        <g transform={`translate(${f(x)} ${f(y + h * 0.13)})`}>
          <g className="cosmic-spacecraft cosmic-spacecraft-station">
            <g transform="scale(1.25)"><StationCraft /></g>
          </g>
        </g>
      )}
      {ambient && !low && (
        <g transform={`translate(${f(x + w)} ${f(y + h * 0.84)})`}>
          <g className="cosmic-spacecraft cosmic-spacecraft-probe">
            <g transform="scale(-1.05 1.05)"><ProbeCraft /></g>
          </g>
        </g>
      )}
      {summoned && (
        <g key={craftKey} data-craft-visitor="true"
          transform={`translate(${f(x - w * 0.16)} ${f(y + h * 0.26)})`}>
          <g className="cosmic-craft-summon">
            <g transform="scale(1.65)"><StationCraft /></g>
          </g>
        </g>
      )}
    </g>
  );
}

const CosmicBackdrop = memo(function CosmicBackdrop({ paint, viewBox, seed, band, index }: {
  paint: Paint;
  viewBox: StageViewBox;
  seed: number;
  band: boolean;
  index: number;
}) {
  const { x, y, width: w, height: h } = viewBox;
  if (paint.backgroundMode === 'minimal') {
    return (
      <g data-background-mode="minimal" data-layer="backdrop">
        <rect x={x} y={y} width={w} height={h} fill={paint.page} />
        <SunGlimpse paint={paint} viewBox={viewBox} />
      </g>
    );
  }
  const skyKey = [seed, index, x, y, w, h, paint.quality.tier].join(':');
  let sky = cosmicSkyCache.get(skyKey);
  if (!sky) {
    const rng = rngFor(['cosmic-sky', seed, index]);
    const areaScale = Math.max(0.75, Math.min(1.8, Math.sqrt((w * h) / 900000)));
    const starCount = Math.round(
      Math.max(18, Math.min(118, (w * h) / 9800))
      * paint.quality.particleScale,
    );
    sky = {
      stars: Array.from({ length: starCount }, (_, i) => ({
        x: x + rng() * w,
        y: y + rng() * h,
        r: range(rng, 0.55, 1.9) * areaScale,
        opacity: range(rng, 0.14, 0.68),
        warm: rng() < 0.24,
        twinkle: paint.quality.tier !== 'low' && i % 12 === 0,
        phase: range(rng, 0, 6),
      })),
      galaxies: Array.from({ length: paint.quality.tier === 'low' ? 0 : paint.quality.tier === 'balanced' ? 1 : 2 }, () => ({
        x: x + range(rng, 0.08, 0.92) * w,
        y: y + range(rng, 0.1, 0.9) * h,
        rx: range(rng, 0.018, 0.042) * w,
        tilt: range(rng, -42, 42),
        opacity: range(rng, 0.1, 0.22),
      })),
    };
    if (cosmicSkyCache.size > 24) cosmicSkyCache.clear();
    cosmicSkyCache.set(skyKey, sky);
  }
  const { stars, galaxies } = sky;
  const styleFactor = paint.mode === 'cross-stitch' ? 0.38
      : paint.mode === 'crayon' ? 0.72 : 0.86;
  const strength = (paint.signatureSky ? 0.5 : 0.36)
    * (paint.lightStage ? 0.58 : 1) * styleFactor
    * (0.25 + 100 / 133);
  // Balanced quality caps sky pace instead of overriding the
  // user's nebula drift with a fixed duration.
  const nebulaPace = paint.quality.tier === 'balanced'
    ? Math.min(paint.controls.nebulaDrift, 70)
    : paint.controls.nebulaDrift;
  const centreX = x + w / 2;
  const centreY = y + h * (band ? 0.5 + (index % 3 - 1) * 0.18 : 0.46);
  const bandAngle = -17 + (index % 3) * 4;
  const milky = (paint.quality.tier === 'low' ? [-0.3, 0.02, 0.34] : [-0.42, -0.2, 0.02, 0.24, 0.46]).map((offset, i) => ({
    cx: centreX + offset * w,
    cy: centreY + Math.sin(i * 1.35) * h * 0.035,
    rx: w * (0.16 + (i % 3) * 0.035),
    ry: h * (0.045 + (i % 2) * 0.018),
    tone: i % 3,
  }));
  return (
    <g aria-hidden="true" data-background-mode="themed" data-layer="backdrop" data-cosmic-sky={paint.signatureSky ? 'void-nebula' : 'derived'}>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-sky-base)`} opacity={band ? 0.5 : 1} />
      <SunGlimpse paint={paint} viewBox={viewBox} />
      <BackgroundConstellations paint={paint} viewBox={viewBox} />
      {/* Horizon glow low in the frame, the one lit direction. */}
      <ellipse cx={centreX} cy={y + h * 1.04} rx={w * 0.72} ry={h * 0.34}
        fill={`url(#${paint.uid}-sky-nebula-a)`} opacity={0.24 * strength} />
      {/* Nebula washes parked at the edges, never behind glyphs. */}
      <ellipse cx={x + w * 0.08} cy={y + h * 0.16} rx={w * 0.34} ry={h * 0.3}
        fill={`url(#${paint.uid}-sky-nebula-a)`} opacity={0.3 * strength} />
      <ellipse cx={x + w * 0.94} cy={y + h * 0.24} rx={w * 0.3} ry={h * 0.34}
        fill={`url(#${paint.uid}-sky-nebula-b)`} opacity={0.26 * strength} />
      <ellipse cx={x + w * 0.82} cy={y + h * 0.9} rx={w * 0.36} ry={h * 0.28}
        fill={`url(#${paint.uid}-sky-dust)`} opacity={0.2 * strength} />
      {/* Milky Way: unresolved starlight along a diagonal band,
          drifting almost imperceptibly, with a dark dust lane. */}
      <g className="cosmic-sky-drift"
        style={nebulaPace > 0
          ? { animationDuration: `${42 * 100 / nebulaPace}s` }
          : { animationName: 'none' }}>
        <g transform={`rotate(${bandAngle} ${f(centreX)} ${f(centreY)})`}>
          {milky.map((cloud, i) => (
            <ellipse key={i} cx={f(cloud.cx)} cy={f(cloud.cy)}
              rx={f(cloud.rx)} ry={f(cloud.ry)}
              fill={`url(#${paint.uid}-sky-${cloud.tone === 0 ? 'nebula-a' : cloud.tone === 1 ? 'dust' : 'nebula-b'})`}
              opacity={(cloud.tone === 1 ? 0.09 : 0.15) * strength}
              filter={paint.quality.heavyFilters ? `url(#${paint.uid}-sky-blur-lg)` : paint.quality.filters ? `url(#${paint.uid}-sky-blur-md)` : undefined} />
          ))}
          {paint.quality.tier !== 'low' && [0.16, 0.42, 0.68].map((at, i) => (
            <ellipse key={i} cx={f(x + w * at)} cy={f(centreY + (i - 1) * h * 0.035)}
              rx={f(w * 0.13)} ry={f(h * 0.038)}
              fill={i === 1 ? '#7fd4c9' : '#d98ab8'} opacity={paint.lightStage ? 0.05 : 0.1}
              filter={paint.quality.filters ? `url(#${paint.uid}-sky-blur-md)` : undefined} />
          ))}
          <g className="cosmic-milky-near">
          {Array.from({ length: paint.quality.tier === 'low' ? 90 : 300 }, (_, i) => {
            const rng = rngFor(['milky-band', seed, index, i]);
            const bx = x - w * 0.08 + rng() * w * 1.16;
            const spread = (rng() + rng() + rng()) / 3 - 0.5;
            const by = centreY + spread * h * 0.34;
            const roll = rng();
            const colour = roll < 0.42 ? paint.sky.star
              : roll < 0.68 ? '#ffe2b0' : roll < 0.86 ? '#a9c8ff' : '#ffb59a';
            const bright = rng() < 0.06;
            return <circle key={i} cx={f(bx)} cy={f(by)}
              r={f(bright ? 1.9 + rng() * 1.5 : 0.5 + rng() * 1.3)}
              fill={colour}
              opacity={(bright ? 0.85 : 0.22 + rng() * 0.62) * (paint.lightStage ? 0.45 : 1)} />;
          })}
          </g>
          <ellipse cx={f(x + w * 0.3)} cy={f(centreY)} rx={f(w * 0.22)} ry={f(h * 0.12)}
            fill={`url(#${paint.uid}-sun-corona)`} opacity={paint.lightStage ? 0.28 : 0.62} />
          {Array.from({ length: paint.quality.tier === 'low' ? 12 : 36 }, (_, i) => {
            const rng = rngFor(['galactic-core', seed, index, i]);
            return <circle key={i}
              cx={f(x + w * 0.3 + (rng() + rng() - 1) * w * 0.13)}
              cy={f(centreY + (rng() + rng() - 1) * h * 0.055)}
              r={f(0.8 + rng() * 1.7)} fill="#ffe9c4"
              opacity={(0.4 + rng() * 0.55) * (paint.lightStage ? 0.4 : 1)} />;
          })}
          <path
            d={`M ${f(x - w * 0.12)} ${f(centreY + h * 0.018)} C ${f(x + w * 0.24)} ${f(centreY - h * 0.045)}, ${f(x + w * 0.58)} ${f(centreY + h * 0.052)}, ${f(x + w * 1.12)} ${f(centreY - h * 0.02)}`}
            fill="none" stroke={paint.sky.deep}
            strokeWidth={Math.max(10, h * 0.035)} strokeLinecap="round"
            opacity={paint.lightStage ? 0.05 : 0.2}
            filter={paint.quality.filters ? `url(#${paint.uid}-sky-blur-md)` : undefined} />
          {[-0.028, 0.012, 0.048].map((off, i) => (
            <path key={i}
              d={`M ${f(x - w * 0.1)} ${f(centreY + h * off)} C ${f(x + w * 0.26)} ${f(centreY + h * (off - 0.05))}, ${f(x + w * 0.6)} ${f(centreY + h * (off + 0.04))}, ${f(x + w * 1.1)} ${f(centreY + h * (off - 0.02))}`}
              fill="none" stroke={paint.sky.deep}
              strokeWidth={Math.max(4, h * (0.012 + i * 0.005))} strokeLinecap="round"
              strokeDasharray={`${Math.max(18, w * 0.05)} ${Math.max(10, w * 0.028)}`}
              opacity={paint.lightStage ? 0.04 : 0.16}
              filter={paint.quality.filters ? `url(#${paint.uid}-sky-blur-sm)` : undefined} />
          ))}
          <path
            d={`M ${f(x - w * 0.08)} ${f(centreY - h * 0.055)} C ${f(x + w * 0.3)} ${f(centreY - h * 0.1)}, ${f(x + w * 0.66)} ${f(centreY - h * 0.018)}, ${f(x + w * 1.08)} ${f(centreY - h * 0.075)}`}
            fill="none" stroke={paint.sky.star}
            strokeWidth={Math.max(5, h * 0.016)} strokeLinecap="round"
            opacity={0.1 * strength}
            filter={paint.quality.filters ? `url(#${paint.uid}-sky-blur-md)` : undefined} />
        </g>
      </g>
      {/* Aurora arc high in the frame, breathing slowly. */}
      {paint.quality.tier !== 'low' && (<g className="cosmic-aurora" opacity={0.1 * strength}
        style={nebulaPace > 0
          ? { animationDuration: `${11 * 100 / nebulaPace}s` }
          : { animationName: 'none' }}>
        <path
          d={`M ${f(x - w * 0.06)} ${f(y + h * 0.2)} C ${f(x + w * 0.24)} ${f(y + h * 0.04)}, ${f(x + w * 0.52)} ${f(y + h * 0.24)}, ${f(x + w * 0.78)} ${f(y + h * 0.08)} C ${f(x + w * 0.9)} ${f(y + h * 0.02)}, ${f(x + w * 1.02)} ${f(y + h * 0.1)}, ${f(x + w * 1.08)} ${f(y + h * 0.16)}`}
          fill="none" stroke={paint.sky.aurora}
          strokeWidth={Math.max(5, h * 0.014)} strokeLinecap="round"
          filter={paint.quality.filters ? `url(#${paint.uid}-sky-blur-md)` : undefined} />
      </g>)}
      {/* Distant galaxies: tilted discs with a bright core. */}
      {galaxies.map((galaxy, i) => (
        <g key={i} transform={`translate(${f(galaxy.x)} ${f(galaxy.y)}) rotate(${f(galaxy.tilt)})`}
          opacity={galaxy.opacity * 0.55 * (paint.lightStage ? 0.4 : 1)}>
          <ellipse rx={f(galaxy.rx)} ry={f(galaxy.rx * 0.34)}
            fill="none" stroke={paint.sky.star} strokeWidth={Math.max(0.8, galaxy.rx * 0.04)} strokeDasharray="2 5" />
          <ellipse rx={f(galaxy.rx * 0.62)} ry={f(galaxy.rx * 0.2)}
            fill={paint.sky.dust} opacity="0.35" filter={paint.quality.filters ? `url(#${paint.uid}-sky-blur-sm)` : undefined} />
          <circle r={f(Math.max(1.6, galaxy.rx * 0.1))} fill={paint.sky.star} />
        </g>
      ))}
      {/* Layered star magnitudes across the whole frame. */}
      {stars.map((star, i) => (
        <circle key={i} cx={f(star.x)} cy={f(star.y)} r={f(star.r)}
          fill={star.warm ? paint.sky.dust : paint.sky.star}
          opacity={star.opacity * (paint.lightStage ? 0.5 : 1)}
          className={star.twinkle && paint.controls.twinkle > 0 ? 'cosmic-twinkle' : undefined}
          style={star.twinkle && paint.controls.twinkle > 0 ? {
            animationDelay: `${-star.phase * 100 / paint.controls.twinkle}s`,
            animationDuration: `${4.2 * 100 / paint.controls.twinkle}s`,
          } : undefined} />
      ))}
      <rect x={x} y={y} width={w} height={h}
        fill={`url(#${paint.uid}-sky-vignette)`}
        opacity={band ? 0.55 : 1} />
      {/* Fine grain breaks up dark-gradient banding. */}
      {paint.quality.heavyFilters && (
        <rect x={x} y={y} width={w} height={h} fill="#ffffff"
          opacity={paint.lightStage ? 0.014 : 0.022}
          filter={`url(#${paint.uid}-sky-grain)`} />
      )}
    </g>
  );
});

const CosmicTapRipples = memo(function CosmicTapRipples({ ripples, paint }: { ripples: TapRipple[]; paint: Paint }) {
  return (
    <>
      {ripples.map((ripple) => (
        <g
          key={ripple.id}
          aria-hidden="true"
          data-export-ignore="true"
          data-tap-ripple="cosmic"
          transform={`translate(${f(ripple.fit.tx)} ${f(ripple.fit.ty)}) scale(${ripple.fit.scale})`}
        >
          <g transform={`translate(${f(ripple.x)} ${f(ripple.y)})`}>
            {[0, 1, 2].map((i) => (
              <ellipse key={i} className="tap-ripple-wave"
                style={{ animationDelay: `${i * 210}ms` }}
                rx={f(ripple.radius * 1.7)} ry={f(ripple.radius * 0.72)}
                transform="rotate(-12)"
                fill="none" stroke={i === 1 ? paint.contour : paint.orbit}
                strokeWidth={i === 1 ? 2 : 2.6} />
            ))}
            {[[-120, -54, 9], [-64, -92, 7], [28, -104, 10], [104, -62, 8], [132, 18, 7], [-138, 26, 8]].map(([x, y, size], i) => (
              <path key={i} className="tap-ripple-star"
                style={{ animationDelay: `${120 + i * 110}ms` }}
                d={sparklePath(size)}
                transform={`translate(${x} ${y})`}
                fill={paint.contour} />
            ))}
          </g>
        </g>
      ))}
    </>
  );
});

export const CosmicScene = memo(forwardRef<SVGSVGElement, Props>(function CosmicScene(
  {
    scene, theme, stillIds, ghosts, displayText, viewBox, fit, exportFit,
    caretStill, hideCaret, showCaret, caretDim, styleMode = 'original', typeface = 'playfair',
    styleParams = DEFAULT_STYLE_PARAMS, gravityWell = null,
    craftVisitor = false, birthStartIndex = 0, backdrop = 'full', artwork = true, decorative = false, backdropIndex = 0, backdropFrame, backgroundMode = 'themed', quality = QUALITY_PROFILES.high,
    tapRipples = [],
    craftKey = 0, craftSummoned = false, shootingStars = false,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Constant revolving driver: bodies travel their orbits via
  // direct DOM transforms, no React re-render per frame.
  // Pauses when the tab hides, stills under reduced motion,
  // and low quality revolves slower at half frame rate.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0;
    let start = performance.now();
    let pausedAt = 0;
    let frame = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      frame += 1;
      if (quality.tier === 'low' && frame % 2 === 1) return;
      const t = (now - start) / 1000;
      const nodes = svg.querySelectorAll<SVGGElement>('[data-revolve]');
      const positions = new Map<string, { x: number; y: number }>();
      const angles = new Map<string, number>();
      nodes.forEach((node) => {
        const period = Number(node.dataset.revolvePeriod) * (quality.tier === 'low' ? 1.6 : 1);
        const angle = Number(node.dataset.bodyAngle)
          + Number(node.dataset.revolveDir) * (t / period) * Math.PI * 2;
        const tilt = Number(node.dataset.orbitTilt) * Math.PI / 180;
        const ex = Math.cos(angle) * Number(node.dataset.orbitRx);
        const ey = Math.sin(angle) * Number(node.dataset.orbitRy);
        const x = Number(node.dataset.anchorX) + ex * Math.cos(tilt) - ey * Math.sin(tilt);
        const y = Number(node.dataset.anchorY) + ex * Math.sin(tilt) + ey * Math.cos(tilt);
        const scale = Number(node.dataset.compactScale) * (1 + Math.sin(angle) * 0.11);
        node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(3)})`);
        node.style.opacity = String(0.88 + Math.sin(angle) * 0.12);
        positions.set(node.dataset.charIndex ?? '', { x, y });
        angles.set(node.dataset.charIndex ?? '', angle);
      });
      // Orbit arcs travel with their body instead of being left
      // behind at the birth angle.
      svg.querySelectorAll<SVGPathElement>('[data-orbit-arc]').forEach((path) => {
        const angle = angles.get(path.dataset.orbitArc ?? '');
        if (angle === undefined) return;
        const tilt = Number(path.dataset.orbitTilt) * Math.PI / 180;
        const ax = Number(path.dataset.anchorX);
        const ay = Number(path.dataset.anchorY);
        const rx = Number(path.dataset.orbitRx);
        const ry = Number(path.dataset.orbitRy);
        let d = '';
        for (let i = 0; i <= 18; i += 1) {
          const a = angle - 1.05 + (1.41 * i) / 18;
          const ex = Math.cos(a) * rx;
          const ey = Math.sin(a) * ry;
          const x = ax + ex * Math.cos(tilt) - ey * Math.sin(tilt);
          const y = ay + ex * Math.sin(tilt) + ey * Math.cos(tilt);
          d += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
        }
        path.setAttribute('d', d.trim());
      });
      // Chart spans stay attached to their revolving bodies, and
      // the kink nodes drift with the endpoints so the straight
      // star-chart segments keep their plotted angles.
      svg.querySelectorAll<SVGPathElement>('[data-link-from]').forEach((path) => {
        const from = positions.get(path.dataset.linkFrom ?? '');
        const to = positions.get(path.dataset.linkTo ?? '');
        if (!from || !to) return;
        const fromDx = from.x - Number(path.dataset.linkFromX ?? from.x);
        const fromDy = from.y - Number(path.dataset.linkFromY ?? from.y);
        const toDx = to.x - Number(path.dataset.linkToX ?? to.x);
        const toDy = to.y - Number(path.dataset.linkToY ?? to.y);
        const mids = (path.dataset.linkMids ?? '').split(' ').filter(Boolean)
          .map((pair) => pair.split(',').map(Number));
        const points = [from, ...mids.map(([x, y], i) => {
          const w = (i + 1) / (mids.length + 1);
          return {
            x: x + fromDx * (1 - w) + toDx * w,
            y: y + fromDy * (1 - w) + toDy * w,
          };
        }), to];
        path.setAttribute('d', points
          .map((point, i) => `${i ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
          .join(' '));
      });
    };
    const onVisibility = () => {
      if (document.hidden) { pausedAt = performance.now(); }
      else if (pausedAt) { start += performance.now() - pausedAt; pausedAt = 0; }
    };
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [quality.tier, scene]);
  // Shooting-star driver: a seeded irregular schedule driven
  // by direct DOM transforms on a two-star pool, no React
  // re-render per frame. Pauses while hidden, never runs under
  // reduced motion, and low quality gets the sparser, dimmer
  // schedule from the engine.
  const shootingRefs = useRef<Array<SVGGElement | null>>([]);
  const viewBoxRef = useRef(viewBox);
  viewBoxRef.current = viewBox;
  const shootingSchedule = useMemo(
    () => shootingStarSchedule(104, quality.tier),
    [quality.tier],
  );
  useEffect(() => {
    if (!shootingStars || typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0;
    let start = performance.now();
    let pausedAt = 0;
    let frame = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      frame += 1;
      if (quality.tier === 'low' && frame % 2 === 1) return;
      const box = viewBoxRef.current;
      const poses = shootingStarsAt(
        shootingSchedule, (now - start) / 1000,
        box.width, box.height, quality.tier,
      );
      shootingRefs.current.forEach((node, i) => {
        if (!node) return;
        const pose = poses[i];
        if (!pose) { node.style.opacity = '0'; return; }
        node.setAttribute('transform',
          `translate(${(box.x + pose.x).toFixed(1)} ${(box.y + pose.y).toFixed(1)}) rotate(${pose.angleDeg.toFixed(1)})`);
        node.style.opacity = pose.opacity.toFixed(3);
        const trail = node.querySelector<SVGGElement>('[data-shooting-trail]');
        if (trail) trail.setAttribute('transform', `scale(${(pose.trail / 100).toFixed(3)} ${(pose.head / 3).toFixed(3)})`);
        const head = node.querySelector<SVGGElement>('[data-shooting-head]');
        if (head) head.setAttribute('transform', `scale(${(pose.head / 3).toFixed(3)})`);
      });
    };
    const onVisibility = () => {
      if (document.hidden) { pausedAt = performance.now(); }
      else if (pausedAt) { start += performance.now() - pausedAt; pausedAt = 0; }
    };
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      shootingRefs.current.forEach((node) => { if (node) node.style.opacity = '0'; });
    };
  }, [shootingStars, shootingSchedule, quality.tier]);
  const controls = COSMIC_MOTION;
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
  const caretX = caretAnchor ? caretAnchor.x + (caretAnchor.direction === 'rtl' ? -caretAnchor.width / 2 - 10 : caretAnchor.width / 2 + 10) : 0;
  const caretY = caretAnchor?.y ?? 0;
  const stitch = (color: string) => (
    <path d={`M ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.88)} M ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.88)}`}
      stroke={color} strokeWidth={Math.max(0.9, paint.stitchCell * 0.34)} strokeLinecap="round" fill="none" />
  );
  const modeFor = (id: string) => (stillIds.has(id) ? 'still' as const : 'grow' as const);

  return (
    <svg
      ref={(node) => {
        svgRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) (ref as { current: SVGSVGElement | null }).current = node;
      }}
      className="bloom-svg cosmic-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role={artwork && !decorative ? "img" : "presentation"}
      aria-label={artwork && !decorative ? (displayText ? `Cosmic system spelling ${displayText}` : 'Empty orbit, type a word') : undefined}
      xmlns="http://www.w3.org/2000/svg"
      style={{
        ...(paint.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' as const } : {}),
        ['--drift-x' as string]: `${6 * controls.drift / 100}px`,
        ['--drift-y' as string]: `${7 * controls.drift / 100}px`,
        ['--drift-rot' as string]: `${0.8 * controls.drift / 100}deg`,
      } as React.CSSProperties}
    >
      <defs>
        {paint.mode === 'cross-stitch' && (<>
        <pattern id={`${uid}-stitch-planet`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(paint.planet)}
        </pattern>
        <pattern id={`${uid}-stitch-orbit`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(paint.orbit)}
        </pattern>
        <pattern id={`${uid}-stitch-text`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(paint.text)}
        </pattern>
        <pattern id={`${uid}-stitch-contour`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(paint.contour)}
        </pattern>
        <pattern id={`${uid}-stitch-moon`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
          {stitch(paint.contour)}
        </pattern>
        <pattern id={`${uid}-aida`} width={paint.stitchCell} height={paint.stitchCell} patternUnits="userSpaceOnUse">
          <circle cx={paint.stitchCell / 2} cy={paint.stitchCell / 2} r={Math.max(0.55, paint.stitchCell * 0.07)} fill={paint.text} opacity="0.3" />
        </pattern>
        </>)}
        {paint.tones.map((tone, i) => (
          <radialGradient key={tone + i} id={`${uid}-nebula-${i}`}>
            <stop offset="0%" stopColor={tone} stopOpacity={paint.lightStage ? 0.34 : 0.42} />
            <stop offset="52%" stopColor={i % 2 ? paint.orbit : tone} stopOpacity={paint.lightStage ? 0.16 : 0.2} />
            <stop offset="100%" stopColor={tone} stopOpacity="0" />
          </radialGradient>
        ))}

        {backgroundMode === 'themed' && (<>
        <linearGradient id={`${uid}-sky-base`} x1="0" y1="0" x2="0.38" y2="1">
          <stop offset="0%" stopColor={paint.sky.deep} />
          <stop offset="42%" stopColor={paint.page} />
          <stop offset="78%" stopColor={paint.sky.horizon} />
          <stop offset="100%" stopColor={paint.sky.deep} />
        </linearGradient>
        {([
          ['nebula-a', paint.sky.nebulaA],
          ['nebula-b', paint.sky.nebulaB],
          ['dust', paint.sky.dust],
        ] as const).map(([name, color]) => (
          <radialGradient key={name} id={`${uid}-sky-${name}`}>
            <stop offset="0%" stopColor={color} stopOpacity={paint.lightStage ? 0.3 : 0.5} />
            <stop offset="55%" stopColor={color} stopOpacity={paint.lightStage ? 0.13 : 0.22} />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </radialGradient>
        ))}
        <radialGradient id={`${uid}-sky-vignette`} cx="50%" cy="46%" r="78%">
          <stop offset="52%" stopColor={paint.sky.deep} stopOpacity="0" />
          <stop offset="80%" stopColor={paint.sky.deep} stopOpacity={paint.lightStage ? 0.08 : 0.2} />
          <stop offset="100%" stopColor={paint.sky.deep} stopOpacity={paint.lightStage ? 0.16 : 0.52} />
        </radialGradient>
        </>)}
        {paint.tones.map((tone, i) => (
          <radialGradient key={`planet-${i}`} id={`${uid}-planet-${i}`} cx="34%" cy="28%" r="82%">
            <stop offset="0%" stopColor={mixHex(tone, paint.contour, 0.15)} />
            <stop offset="30%" stopColor={tone} />
            <stop offset="100%" stopColor={paint.deepTones[i]} />
          </radialGradient>
        ))}
        <radialGradient id={`${uid}-moon`} cx="34%" cy="28%" r="82%">
          <stop offset="0%" stopColor={paint.contour} />
          <stop offset="58%" stopColor={mixHex(paint.contour, paint.moon, 0.34)} />
          <stop offset="100%" stopColor={paint.moon} />
        </radialGradient>
        <linearGradient id={`${uid}-terminator`} x1="0" y1="0" x2="1" y2="0.12">
          <stop offset="0%" stopColor="#060a18" stopOpacity="0" />
          <stop offset="46%" stopColor="#060a18" stopOpacity="0.06" />
          <stop offset="72%" stopColor="#060a18" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#04060f" stopOpacity="0.58" />
        </linearGradient>
        <radialGradient id={`${uid}-atmosphere`}>
          <stop offset="62%" stopColor="#dcebff" stopOpacity="0" />
          <stop offset="78%" stopColor="#dcebff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#dcebff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-ember-glow`}>
          <stop offset="0%" stopColor="#ffb35c" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#ff8a2a" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#ff8a2a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-starlight-text`} x1="0" y1="0" x2="0.24" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="58%" stopColor={paint.text} />
          <stop offset="100%" stopColor={paint.lightStage ? paint.text : '#c9d8ff'} />
        </linearGradient>
        <linearGradient id={`${uid}-gap-tail`} x1="1" y1="0.5" x2="0" y2="0.5">
          <stop offset="0%" stopColor={paint.contour} stopOpacity="0.95" />
          <stop offset="45%" stopColor={paint.orbit} stopOpacity="0.45" />
          <stop offset="100%" stopColor={paint.orbit} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${uid}-sun-limb`} cx="72%" cy="50%" r="72%">
          <stop offset="0%" stopColor="#fff6d8" />
          <stop offset="58%" stopColor="#ffd98a" />
          <stop offset="100%" stopColor="#f2a94e" />
        </radialGradient>
        <radialGradient id={`${uid}-sun-corona`}>
          <stop offset="0%" stopColor="#ffd98a" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#ffb35c" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#ffb35c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-shooting-tail`} x1="1" y1="0.5" x2="0" y2="0.5">
          <stop offset="0%" stopColor={paint.lightStage ? paint.orbit : paint.contour} stopOpacity="0.95" />
          <stop offset="38%" stopColor={paint.orbit} stopOpacity="0.5" />
          <stop offset="100%" stopColor={paint.orbit} stopOpacity="0" />
        </linearGradient>
        {quality.filters && backgroundMode === 'themed' && (<>
        {quality.heavyFilters && (
        <filter id={`${uid}-sky-blur-lg`} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="34" />
        </filter>)}
        <filter id={`${uid}-sky-blur-md`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
        <filter id={`${uid}-sky-blur-sm`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        {quality.heavyFilters && (
        <filter id={`${uid}-sky-grain`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>)}
        </>)}
        {quality.heavyFilters && (
        <filter id={`${uid}-text-glow`} x="-18%" y="-18%" width="136%" height="136%">
          <feGaussianBlur stdDeviation="7" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        )}
        {paint.mode === 'crayon' && (
        <pattern id={`${uid}-crayon-grain`} width={Math.max(7, paint.crayonW * 1.7)} height={Math.max(7, paint.crayonW * 1.7)} patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          <circle cx={paint.crayonW * 0.32} cy={paint.crayonW * 0.4} r={Math.max(1.1, paint.crayonW * 0.16)} fill={paint.page} opacity="0.55" />
          <circle cx={paint.crayonW * 1.18} cy={paint.crayonW * 0.95} r={Math.max(0.9, paint.crayonW * 0.12)} fill={paint.page} opacity="0.45" />
          <path d={`M ${f(paint.crayonW * 0.1)} ${f(paint.crayonW * 1.35)} L ${f(paint.crayonW * 0.85)} ${f(paint.crayonW * 1.2)}`} stroke={paint.page} strokeWidth={Math.max(1, paint.crayonW * 0.13)} strokeLinecap="round" opacity="0.4" />
          <circle cx={paint.crayonW * 1.45} cy={paint.crayonW * 0.25} r={Math.max(0.8, paint.crayonW * 0.1)} fill={paint.page} opacity="0.5" />
        </pattern>
        )}
        {paint.mode === 'crayon' && quality.crayonWarp && (
        <filter id={`${uid}-rough`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="11" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.min(8, Math.max(1.8, paint.crayonW * 0.55))} />
        </filter>
        )}
      </defs>
      {backdrop !== 'none' && (
        <CosmicBackdrop paint={paint} viewBox={backdropViewBox} seed={scene.seed}
          band={backdrop === 'band'} index={backdropIndex} />
      )}
      {paint.mode === 'cross-stitch' && backdrop !== 'none' && (
        <rect x={viewBox.x} y={backdrop === 'frame' && backdropFrame ? -backdropFrame.top : viewBox.y} width={viewBox.width} height={backdrop === 'frame' && backdropFrame ? backdropFrame.height : viewBox.height} fill={`url(#${uid}-aida)`} data-layer="backdrop" />
      )}
      {shootingStars && artwork && (
        <g aria-hidden="true" data-export-ignore="true" data-shooting-stars="true">
          {[0, 1].map((slot) => (
            <g key={slot} ref={(node) => { shootingRefs.current[slot] = node; }}
              className="cosmic-shooting-star" opacity="0">
              {/* Straight tapering trail behind the head, scaled
                  by the driver. No curve commands anywhere. */}
              <g data-shooting-trail="true">
                <polygon points="0,-3.2 -100,0 0,3.2" fill={`url(#${uid}-shooting-tail)`} opacity="0.7" />
                <path d="M 0 0 L -100 0" stroke={`url(#${uid}-shooting-tail)`}
                  strokeWidth="3.4" strokeLinecap="round" />
                <path d="M 0 0 L -62 0" stroke={paint.lightStage ? paint.orbit : paint.contour}
                  strokeWidth="1.1" strokeLinecap="round" opacity="0.9" />
              </g>
              <g data-shooting-head="true">
                <circle r="13" fill={paint.orbit} opacity="0.34" />
                <circle r="3" fill={paint.lightStage ? paint.orbit : paint.contour} />
                <circle r="1.4" fill={paint.lightStage ? paint.contour : paint.text} />
                <path d={sparklePath(9.5)} fill={paint.lightStage ? paint.orbit : paint.contour} opacity="0.85" />
              </g>
            </g>
          ))}
        </g>
      )}
      {artwork && (shootingStars || craftVisitor) && <Spacecraft paint={paint} viewBox={viewBox} ambient={shootingStars} summoned={craftVisitor} craftKey={craftKey} />}
      {artwork && (<>
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <g aria-hidden="true">
          {/* Chart-plate star field, magnitudes and shapes varied. */}
          {thinParticles(scene.field, quality.particleScale).map((star, i) => {
            const pull = gravityPull(star, gravityWell, 0.12 + star.depth * 0.55);
            const x = star.x + pull.x;
            const y = star.y + pull.y;
            if (star.shape === 1) {
              return <Sparkle key={i} x={x} y={y} size={star.size} fill={paint.star} phase={star.phase} twinkle={controls.twinkle} still={quality.tier === 'low' || i % 4 !== 0} />;
            }
            if (star.shape === 2) {
              return (
                <path key={i}
                  d={`M ${f(x - star.size)} ${f(y)} L ${f(x + star.size)} ${f(y)} M ${f(x)} ${f(y - star.size)} L ${f(x)} ${f(y + star.size)}`}
                  stroke={paint.star} strokeWidth="1.5" strokeLinecap="round" opacity={0.35 + star.depth * 0.6} />
              );
            }
            return (
              <circle key={i} cx={f(x)} cy={f(y)} r={f(star.size * (0.3 + star.depth * 0.28))}
                fill={paint.star} opacity={0.18 + star.depth * 0.52}
                className={quality.tier !== 'low' && i % 6 === 0 && controls.twinkle > 0 ? 'cosmic-twinkle' : undefined}
                style={quality.tier !== 'low' && i % 6 === 0 && controls.twinkle > 0 ? {
                  animationDelay: `${-star.phase * 100 / controls.twinkle}s`,
                  animationDuration: `${4.2 * 100 / controls.twinkle}s`,
                } : undefined} />
            );
          })}
          {scene.tails.filter((tail) => tail.gapMoon).map((tail) => (
            <g key={tail.id} data-growth-id={tail.id}>
              <path d={tail.path} fill="none" stroke={paint.orbit} strokeOpacity="0.07"
                strokeWidth="4" strokeLinecap="round" />
              <path d={tail.path} fill="none" stroke={paint.orbit} strokeOpacity="0.42"
                strokeWidth="2.1" strokeLinecap="round" strokeDasharray="1 9"
                className={modeFor(tail.id) === 'grow' ? 'cosmic-orbit-draw' : undefined}
                style={orbitMotionStyle(controls, modeFor(tail.id))}
                pathLength={1} />
              {tail.gapMoon ? (
                <g transform={`translate(${f(tail.gapMoon.x)} ${f(tail.gapMoon.y)})`}>
                  <circle r="17" fill={paint.contour}
                    stroke={paint.moon} strokeWidth="2.4" />
                  <circle cx="5" cy="-4" r="4.5" fill="none" stroke={paint.moon} strokeOpacity="0.7" strokeWidth="2" />
                </g>
              ) : (
                <g transform={`translate(${f(tail.head.x)} ${f(tail.head.y)}) rotate(${f(tail.headAngle)})`}>
                  <path d="M 0 0 L -64 -14 M 0 0 L -82 1 M 0 0 L -58 17" stroke={`url(#${uid}-gap-tail)`}
                    strokeWidth="3.4" strokeLinecap="round" opacity="0.8"
                    className={controls.craftSpeed > 0 ? 'cosmic-tail-trail' : undefined}
                    style={controls.craftSpeed > 0 ? { animationDuration: `${2.8 * 100 / controls.craftSpeed}s` } : undefined} />
                  {[-34, -58, -82].map((x, i) => (
                    <circle key={x} cx={x} cy={i - 1} r={5.5 - i * 1.2} fill={paint.contour} opacity={0.42 - i * 0.11} />
                  ))}
                  <circle r="15" fill={paint.orbit} opacity="0.28" />
                  <circle r="8" fill={paint.contour} />
                  <circle r="3.6" fill={paint.orbit} />
                </g>
              )}
            </g>
          ))}
          {scene.systems.map((system) => (
            <SystemLayer key={`${system.id}-back`} system={system} paint={paint} part="back"
              mode={modeFor(system.id)} gravityWell={gravityWell} birthStartIndex={birthStartIndex} tapRipple={tapRipples[tapRipples.length - 1] ?? null} />
          ))}
        </g>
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
          if (paint.mode === 'crayon') {
            return (
              <g key={anchor.index} aria-hidden="true" style={{ transform }}><g style={{ transform: glyphScale, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
                <text {...common} x={-paint.crayonW * 0.22} y={paint.crayonW * 0.15} fill={paint.text} stroke={paint.text}
                  strokeWidth={paint.crayonW * 1.15} strokeLinejoin="round" opacity="0.45" filter={quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                <text {...common} x={0} y={0} fill={paint.text} stroke={paint.text}
                  strokeWidth={paint.crayonW * 0.75} strokeLinejoin="round" opacity="1" filter={quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                <text {...common} x={0} y={0} fill={`url(#${uid}-crayon-grain)`} stroke="none" aria-hidden="true">{glyph}</text>
              </g></g>
            );
          }
          const textPaint = paint.mode === 'cross-stitch'
            ? { fill: `url(#${uid}-stitch-text)`, stroke: `url(#${uid}-stitch-text)`, strokeWidth: paint.stitchCell * 0.58 }
            : { fill: `url(#${uid}-starlight-text)`, stroke: 'none', strokeWidth: 0 };
          return (
            <g key={anchor.index} aria-hidden="true" style={{ transform }}>
              <g style={{ transform: glyphScale, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
              {paint.mode === 'original' && (
                <>
                  {/* Quiet halo lifts glyphs off the busy sky. */}
                  <text {...common} fill="none" stroke={paint.sky.deep} strokeWidth="7"
                    opacity={paint.lightStage ? 0.18 : 0.42}>{glyph}</text>
                  <text {...common} fill="none" stroke={paint.orbit} strokeWidth="2.4"
                    opacity={paint.lightStage ? 0.16 : 0.34}>{glyph}</text>
                </>
              )}
              <text {...common} {...textPaint}>{glyph}</text>
              </g>
            </g>
          );
        })}
        <g aria-hidden="true">
          {scene.systems.map((system) => (
            <SystemLayer key={`${system.id}-front`} system={system} paint={paint} part="front"
              mode={modeFor(system.id)} gravityWell={gravityWell} birthStartIndex={birthStartIndex} tapRipple={tapRipples[tapRipples.length - 1] ?? null} />
          ))}
        </g>
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
          {/* Links and tails retract with their system instead of
              popping out while the planets collapse. */}
          {ghost.scene.links.filter((link) => ghost.ids.has(link.id)).map((link) => (
            <g key={link.id} data-growth-id={link.id}>
              <path d={constellationPath(link.points)} fill="none" stroke={paint.orbit}
                strokeWidth={(paint.compact ? 2.4 : 1.9) * (0.4 + 100 / 167)}
                strokeOpacity={0.55} strokeLinejoin="miter" strokeLinecap="butt"
                className="cosmic-orbit-retract"
                style={orbitMotionStyle(controls, 'ungrow')} pathLength={1} />
              {link.points.slice(1, -1).map((point, i) => (
                <Sparkle key={i} x={point.x} y={point.y} size={link.sizes[i + 1]}
                  fill={paint.star} phase={i * 1.7} twinkle={0} still />
              ))}
            </g>
          ))}
          {ghost.scene.tails.filter((tail) => ghost.ids.has(tail.id)).map((tail) => (
            <g key={tail.id} data-growth-id={tail.id}>
              <path d={tail.path} fill="none" stroke={paint.orbit} strokeOpacity="0.42"
                strokeWidth="2.1" strokeLinecap="round" strokeDasharray="1 9"
                className="cosmic-orbit-retract"
                style={orbitMotionStyle(controls, 'ungrow')} pathLength={1} />
              <g transform={tail.gapMoon
                  ? `translate(${f(tail.gapMoon.x)} ${f(tail.gapMoon.y)})`
                  : `translate(${f(tail.head.x)} ${f(tail.head.y)})`}>
                <g className="cosmic-ghost-head">
                {tail.gapMoon ? (
                  <>
                    <circle r="17" fill={paint.contour} stroke={paint.moon} strokeWidth="2.4" />
                    <circle cx="5" cy="-4" r="4.5" fill="none" stroke={paint.moon} strokeOpacity="0.7" strokeWidth="2" />
                  </>
                ) : (
                  <>
                    <circle r="15" fill={paint.orbit} opacity="0.28" />
                    <circle r="8" fill={paint.contour} />
                    <circle r="3.6" fill={paint.orbit} />
                  </>
                )}
                </g>
              </g>
            </g>
          ))}
          {ghost.scene.systems.filter((system) => ghost.ids.has(system.id)).map((system) => (
            <g key={system.id}>
              <SystemLayer system={system} paint={paint} part="back" mode="ungrow"
                gravityWell={null} birthStartIndex={0} />
              <SystemLayer system={system} paint={paint} part="front" mode="ungrow"
                gravityWell={null} birthStartIndex={0} />
            </g>
          ))}
        </g>
      ))}
      {/* Gravity well marker while dragging: concentric falloff
          rings around the pointer, gone on release. */}
      {gravityWell && (
        <g aria-hidden="true" data-export-ignore="true" data-gravity-well="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          {[196, 128, 68].map((radius, i) => (
            <circle key={radius} cx={f(gravityWell.x)} cy={f(gravityWell.y)} r={radius}
              fill="none" stroke={paint.contour} strokeOpacity={0.2 + i * 0.17}
              strokeWidth="2.4" strokeDasharray="4 10" className="cosmic-well-ring"
              style={{ animationDuration: `${7 * 100 / controls.gravitySpring}s` }} />
          ))}
          <path d={`M ${f(gravityWell.x - 76)} ${f(gravityWell.y)} A 76 76 0 1 1 ${f(gravityWell.x + 54)} ${f(gravityWell.y + 54)} A 42 42 0 1 0 ${f(gravityWell.x - 24)} ${f(gravityWell.y + 24)}`}
            fill="none" stroke={paint.contour} strokeOpacity="0.72" strokeWidth="3"
            strokeLinecap="round" className="cosmic-well-ring"
            style={{ animationDuration: `${7 * 100 / controls.gravitySpring}s` }} />
          <circle cx={f(gravityWell.x)} cy={f(gravityWell.y)} r="30" fill={paint.orbit} opacity="0.2" />
          <Sparkle x={gravityWell.x} y={gravityWell.y} size={21} fill={paint.contour} still />
        </g>
      )}
      <CosmicTapRipples ripples={tapRipples} paint={paint} />
      {!hideCaret && (showCaret ?? displayText.length === 0) && (
        <g aria-hidden="true" data-export-ignore="true" className="scene-fit"
          style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}>
          <rect
            className={caretDim ? 'stage-caret caret-dim' : caretStill ? 'stage-caret still' : 'stage-caret'}
            x={f(caretX)}
            y={f(caretY - TYPEFACES[typeface].capHeightEm * TYPEFACES[typeface].scale * 220 * 0.95)}
            width="2.2"
            height={f(TYPEFACES[typeface].capHeightEm * TYPEFACES[typeface].scale * 220 * 0.95)}
            fill={paint.text}
          />
        </g>
      )}
      </>)}
    </svg>
  );
}));
