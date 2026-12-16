import { forwardRef, useId } from 'react';
import { ASCENDER, X_HEIGHT, type Point } from '../engine/scene';
import {
  gravityPull,
  type CosmicScene as Scene,
  type CosmicSystem,
} from '../engine/cosmic';
import type { BackgroundTheme } from '../themes/backgrounds';
import { DEFAULT_STYLE_PARAMS, type StyleMode, type StyleParams } from '../engine/styleModes';
import {
  popDropOpacity, popDropScale, type PopDrop,
} from '../engine/life';
import type { SceneFit, StageViewBox } from './BloomScene';

/** Removed Cosmic system lingering while it collapses to stardust. */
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
  styleMode?: StyleMode;
  styleParams?: StyleParams;
  /** Stardust shards from a collapsed system. Never exported. */
  popDrops?: PopDrop[];
  /** Active gravity well in local scene coordinates, while dragging. */
  gravityWell?: Point | null;
  /** Comet visitor crossing the stage. Stage only, never exported. */
  comet?: boolean;
  birthStartIndex?: number;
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
  penW: number;
  crayonW: number;
  stitchCell: number;
  lightStage: boolean;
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
): Paint {
  const unit = 139 / Math.max(0.2, fitScale);
  return {
    mode, uid,
    page: theme.page,
    text: mode === 'crayon' && luminance(theme.page) < 110 ? '#ffffff' : theme.text,
    orbit: theme.vine,
    moon: theme.leaf,
    planet: theme.flower,
    planetDeep: theme.flowerDeep,
    contour: theme.contour,
    penW: params.pw * unit * 1.35,
    crayonW: params.crw * unit * 1.1,
    stitchCell: (X_HEIGHT / params.spx) * 1.9 * (fitScale < 0.6 ? 1.45 : 1),
    lightStage: luminance(theme.page) > 150,
  };
}

const f = (n: number) => n.toFixed(1);

/** Four-point sparkle star, concave sides, never a plain dot. */
function sparklePath(size: number): string {
  const s = size;
  const w = size * 0.16;
  return `M 0 ${f(-s)} Q ${f(w)} ${f(-w)} ${f(s)} 0 Q ${f(w)} ${f(w)} 0 ${f(s)} Q ${f(-w)} ${f(w)} ${f(-s)} 0 Q ${f(-w)} ${f(-w)} 0 ${f(-s)} Z`;
}

function Sparkle({ x, y, size, fill, phase = 0, still = false }: {
  x: number; y: number; size: number; fill: string; phase?: number; still?: boolean;
}) {
  return (
    <path
      d={sparklePath(size)}
      transform={`translate(${f(x)} ${f(y)})`}
      fill={fill}
      className={still ? undefined : 'cosmic-twinkle'}
      style={still ? undefined : { animationDelay: `${-phase}s` }}
    />
  );
}

function bodyFill(paint: Paint): string {
  if (paint.mode === 'cross-stitch') return `url(#${paint.uid}-stitch-planet)`;
  if (paint.mode === 'ink') return 'none';
  return paint.planet;
}

function bodyStroke(paint: Paint): { stroke: string; strokeWidth: number } {
  if (paint.mode === 'cross-stitch') {
    return { stroke: `url(#${paint.uid}-stitch-planet)`, strokeWidth: paint.stitchCell * 0.66 };
  }
  if (paint.mode === 'ink') return { stroke: paint.planet, strokeWidth: paint.penW };
  if (paint.mode === 'crayon') return { stroke: paint.planet, strokeWidth: paint.crayonW * 0.6 };
  return { stroke: 'none', strokeWidth: 0 };
}

function PlanetBody({ system, paint }: { system: CosmicSystem; paint: Paint }) {
  const r = system.radius;
  const clipId = `${paint.uid}-clip-${system.characterIndex}`;
  const rough = paint.mode === 'crayon' ? `url(#${paint.uid}-rough)` : undefined;
  if (system.kind === 'star') {
    return (
      <g>
        <path d={sparklePath(r * 1.55)} fill={paint.mode === 'ink' ? 'none' : paint.contour}
          stroke={paint.mode === 'ink' ? paint.planet : 'none'}
          strokeWidth={paint.mode === 'ink' ? paint.penW : 0} filter={rough} />
        <path d={sparklePath(r * 0.92)} fill={bodyFill(paint)} {...bodyStroke(paint)} filter={rough} />
        <circle r={f(r * 0.3)} fill={paint.text} />
      </g>
    );
  }
  if (system.kind === 'moon') {
    return (
      <g>
        <circle r={f(r)} fill={paint.mode === 'cross-stitch' ? `url(#${paint.uid}-stitch-moon)`
          : paint.mode === 'ink' ? 'none' : paint.contour}
          stroke={paint.mode === 'ink' ? paint.orbit : paint.mode === 'crayon' ? paint.contour : 'none'}
          strokeWidth={paint.mode === 'ink' ? paint.penW : paint.crayonW * 0.55}
          filter={rough} />
        <clipPath id={clipId}><circle r={f(r)} /></clipPath>
        <g clipPath={`url(#${clipId})`}>
          {/* Terminator shade so the moon reads round, not a disc. */}
          <circle cx={f(r * 0.52)} cy={f(r * 0.18)} r={f(r * 0.94)}
            fill={paint.moon} opacity={paint.mode === 'ink' ? 0.18 : 0.34} />
          {system.craters.map((crater, i) => (
            <circle key={i} cx={f(crater.x * r)} cy={f(crater.y * r)} r={f(crater.r * r)}
              fill="none" stroke={paint.moon} strokeOpacity="0.75"
              strokeWidth={Math.max(1.4, r * 0.045)} />
          ))}
        </g>
      </g>
    );
  }
  const ring = system.kind === 'ringed';
  const ringRx = r * 1.82;
  const ringRy = r * 0.44;
  const ringStroke = paint.mode === 'cross-stitch'
    ? `url(#${paint.uid}-stitch-contour)` : paint.contour;
  return (
    <g>
      {ring && (
        <g transform={`rotate(${f(system.ringTilt)})`}>
          <path d={`M ${f(-ringRx)} 0 A ${f(ringRx)} ${f(ringRy)} 0 0 1 ${f(ringRx)} 0`}
            fill="none" stroke={ringStroke} strokeOpacity="0.55"
            strokeWidth={r * 0.17} strokeLinecap="round" />
        </g>
      )}
      <circle r={f(r)} fill={bodyFill(paint)} {...bodyStroke(paint)} filter={rough} />
      <clipPath id={clipId}><circle r={f(r)} /></clipPath>
      <g clipPath={`url(#${clipId})`}>
        {/* Wavy latitude bands, clipped to the disc. */}
        {system.bands.map((band, i) => (
          <path key={i}
            d={`M ${f(-r * 1.05)} ${f(band * r)} Q ${f(-r * 0.4)} ${f(band * r - r * 0.14)}, 0 ${f(band * r + r * 0.03)} Q ${f(r * 0.45)} ${f(band * r + r * 0.16)}, ${f(r * 1.05)} ${f(band * r - r * 0.05)}`}
            fill="none"
            stroke={i % 2 === 0 ? paint.planetDeep : paint.contour}
            strokeOpacity={paint.mode === 'ink' ? 0.85 : 0.55}
            strokeWidth={r * (i % 2 === 0 ? 0.17 : 0.1)}
            strokeLinecap="round" />
        ))}
        {/* Night side and a small lit crescent. */}
        <circle cx={f(r * 0.58)} cy={f(r * 0.22)} r={f(r * 0.96)}
          fill={paint.planetDeep} opacity={paint.mode === 'ink' ? 0.16 : 0.38} />
        <ellipse cx={f(-r * 0.42)} cy={f(-r * 0.48)} rx={f(r * 0.34)} ry={f(r * 0.16)}
          transform={`rotate(-32 ${f(-r * 0.42)} ${f(-r * 0.48)})`}
          fill={paint.contour} opacity="0.55" />
      </g>
      {ring && (
        <g transform={`rotate(${f(system.ringTilt)})`}>
          <path d={`M ${f(-ringRx)} 0 A ${f(ringRx)} ${f(ringRy)} 0 0 0 ${f(ringRx)} 0`}
            fill="none" stroke={ringStroke} strokeOpacity="0.95"
            strokeWidth={r * 0.17} strokeLinecap="round" />
          <path d={`M ${f(-ringRx * 0.86)} ${f(ringRy * 0.34)} A ${f(ringRx * 0.86)} ${f(ringRy * 0.86)} 0 0 0 ${f(ringRx * 0.86)} ${f(ringRy * 0.34)}`}
            fill="none" stroke={paint.orbit} strokeOpacity="0.8"
            strokeWidth={r * 0.06} strokeLinecap="round" />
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

function SystemLayer({ system, paint, part, mode, gravityWell, birthStartIndex }: {
  system: CosmicSystem;
  paint: Paint;
  part: 'back' | 'front';
  mode: 'grow' | 'still' | 'ungrow';
  gravityWell: Point | null;
  birthStartIndex: number;
}) {
  const pull = gravityPull(system.body, gravityWell);
  const delay = Math.max(0, system.characterIndex - birthStartIndex) * 130;
  const orbitPaint = paint.mode === 'cross-stitch'
    ? { stroke: `url(#${paint.uid}-stitch-orbit)`, strokeWidth: Math.max(2.4, paint.stitchCell * 0.55) }
    : paint.mode === 'ink'
      ? { stroke: paint.orbit, strokeWidth: paint.penW * 0.8 }
      : paint.mode === 'crayon'
        ? { stroke: paint.orbit, strokeWidth: paint.crayonW * 0.6 }
        : { stroke: paint.orbit, strokeWidth: 2.6 };
  const showBody = (part === 'front') === (system.layer === 'front');
  return (
    <g
      data-growth-id={system.id}
      style={{
        transform: `translate(${f(pull.x)}px, ${f(pull.y)}px)`,
        transition: gravityWell ? 'none' : 'transform 650ms cubic-bezier(0.22, 1.2, 0.36, 1)',
      }}
    >
      {part === 'back' && (
        <>
          {/* Nebula wash behind the system, two offset gas blobs. */}
          <path d={system.nebulaPath}
            fill={system.nebulaTone === 0 ? paint.planet : paint.orbit}
            opacity={paint.mode === 'ink' ? 0.045 : paint.lightStage ? 0.13 : 0.09} />
          <path d={system.nebulaPath}
            transform={`translate(${f(system.radius * 0.5)} ${f(-system.radius * 0.34)}) scale(0.62)`}
            style={{ transformOrigin: `${f(system.body.x)}px ${f(system.body.y)}px` }}
            fill={system.nebulaTone === 0 ? paint.orbit : paint.planet}
            opacity={paint.mode === 'ink' ? 0.04 : paint.lightStage ? 0.1 : 0.07} />
          <ellipse
            cx={f(system.anchor.x)} cy={f(system.anchor.y)}
            rx={f(system.orbitRx)} ry={f(system.orbitRy)}
            transform={`rotate(${f(system.orbitTilt)} ${f(system.anchor.x)} ${f(system.anchor.y)})`}
            fill="none" {...orbitPaint} strokeOpacity="0.5"
            className={mode === 'grow' ? 'cosmic-orbit-draw' : mode === 'ungrow' ? 'cosmic-orbit-retract' : undefined}
            pathLength={1}
            style={mode === 'grow' ? { animationDelay: `${delay}ms` } : undefined}
          />
          {system.sparks.map((spark, i) => (
            <Sparkle key={i} x={spark.x} y={spark.y} size={spark.size}
              fill={paint.contour} phase={spark.phase} still={mode !== 'grow'} />
          ))}
        </>
      )}
      {part === 'front' && (
        <path
          d={orbitArcPath(system, system.bodyAngle - 2.5, system.bodyAngle + 0.7)}
          fill="none" {...orbitPaint} strokeOpacity="0.85" strokeLinecap="round"
          className={mode === 'grow' ? 'cosmic-orbit-draw' : mode === 'ungrow' ? 'cosmic-orbit-retract' : undefined}
          pathLength={1}
          style={mode === 'grow' ? { animationDelay: `${delay + 260}ms` } : undefined}
        />
      )}
      {showBody && (
        <g transform={`translate(${f(system.body.x)} ${f(system.body.y)})`}>
          <g
            className={mode === 'grow' ? 'cosmic-pop' : mode === 'ungrow' ? 'cosmic-collapse' : undefined}
            style={mode === 'grow' ? { animationDelay: `${delay + 340}ms` } : undefined}
          >
            <g className={mode === 'still' ? 'cosmic-drift' : undefined}
              style={{ animationDelay: `${-system.phase}s` }}>
              <PlanetBody system={system} paint={paint} />
              {system.moons.map((moon, i) => (
                <g key={i}>
                  <ellipse rx={f(moon.distance)} ry={f(moon.distance * 0.36)}
                    transform={`rotate(${f(system.ringTilt + 14)})`}
                    fill="none" stroke={paint.orbit} strokeOpacity="0.45"
                    strokeWidth="1.8" strokeDasharray="3 7" />
                  <g className={mode === 'still' ? 'cosmic-moon-orbit' : undefined}
                    style={{ animationDelay: `${-moon.phase * 2.2}s` }}>
                    <circle
                      cx={f(Math.cos(moon.angle) * moon.distance)}
                      cy={f(Math.sin(moon.angle) * moon.distance * 0.36)}
                      r={f(moon.radius)}
                      fill={paint.mode === 'ink' ? 'none' : paint.contour}
                      stroke={paint.moon} strokeWidth="2" />
                  </g>
                </g>
              ))}
            </g>
          </g>
        </g>
      )}
    </g>
  );
}

export const CosmicScene = forwardRef<SVGSVGElement, Props>(function CosmicScene(
  {
    scene, theme, stillIds, ghosts, displayText, viewBox, fit, exportFit,
    caretStill, hideCaret, showCaret, styleMode = 'original',
    styleParams = DEFAULT_STYLE_PARAMS, popDrops = [], gravityWell = null,
    comet = false, birthStartIndex = 0,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const paint = resolvePaint(theme, styleMode, styleParams, uid, fit.scale);
  const caretAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = caretAnchor ? caretAnchor.x + caretAnchor.width / 2 + 10 : 0;
  const caretY = caretAnchor?.y ?? 0;
  const stitch = (color: string) => (
    <path d={`M ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.88)} M ${f(paint.stitchCell * 0.88)} ${f(paint.stitchCell * 0.12)} L ${f(paint.stitchCell * 0.12)} ${f(paint.stitchCell * 0.88)}`}
      stroke={color} strokeWidth={Math.max(0.9, paint.stitchCell * 0.34)} strokeLinecap="round" fill="none" />
  );
  const modeFor = (id: string) => (stillIds.has(id) ? 'still' as const : 'grow' as const);

  return (
    <svg
      ref={ref}
      className="bloom-svg cosmic-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={displayText ? `Cosmic system spelling ${displayText}` : 'Empty orbit, type a word'}
      xmlns="http://www.w3.org/2000/svg"
      style={paint.mode === 'cross-stitch' ? { shapeRendering: 'crispEdges' } : undefined}
    >
      <defs>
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
        <pattern id={`${uid}-hatch`} width={Math.max(3.2, 6.4 - paint.penW * 0.72) * (fit.scale < 0.6 ? 2.2 : 1)} height={Math.max(3.2, 6.4 - paint.penW * 0.72) * (fit.scale < 0.6 ? 2.2 : 1)} patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <path d={`M 0 0 L 0 ${Math.max(3.2, 6.4 - paint.penW * 0.72) * (fit.scale < 0.6 ? 2.2 : 1)}`} stroke={paint.text} strokeWidth={paint.penW * 0.72} />
        </pattern>
        <filter id={`${uid}-rough`} x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="2" seed="11" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.max(1.2, paint.crayonW * 1.25)} />
        </filter>
      </defs>
      <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={paint.page} />
      {paint.mode === 'cross-stitch' && (
        <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill={`url(#${uid}-aida)`} />
      )}
      {paint.mode === 'ink' && (
        <>
          {Array.from(
            { length: Math.max(1, Math.floor(viewBox.height / 122)) },
            (_, i) => viewBox.y + 122 * (i + 1),
          ).filter((y) => y < viewBox.y + viewBox.height).map((y) => (
            <line key={y} x1={viewBox.x} y1={y} x2={viewBox.x + viewBox.width} y2={y}
              stroke={paint.text} strokeOpacity="0.16" strokeWidth="1.2" />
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
        <g aria-hidden="true">
          {/* Chart-plate star field, magnitudes and shapes varied. */}
          {scene.field.map((star, i) => {
            const pull = gravityPull(star, gravityWell, 0.35);
            const x = star.x + pull.x;
            const y = star.y + pull.y;
            if (star.shape === 1) {
              return <Sparkle key={i} x={x} y={y} size={star.size} fill={paint.contour} phase={star.phase} />;
            }
            if (star.shape === 2) {
              return (
                <path key={i}
                  d={`M ${f(x - star.size)} ${f(y)} L ${f(x + star.size)} ${f(y)} M ${f(x)} ${f(y - star.size)} L ${f(x)} ${f(y + star.size)}`}
                  stroke={paint.contour} strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
              );
            }
            return <circle key={i} cx={f(x)} cy={f(y)} r={f(star.size * 0.42)} fill={paint.contour} opacity="0.8" />;
          })}
          {/* Constellation spans between letter systems. A space
              leaves a longer span with an extra node: the gap is
              bridged by the next letter, never filled itself. */}
          {scene.links.map((link) => (
            <g key={link.id} data-growth-id={link.id}>
              <polyline
                points={link.points.map((point) => `${f(point.x)},${f(point.y)}`).join(' ')}
                fill="none" stroke={paint.orbit}
                strokeWidth={paint.mode === 'ink' ? paint.penW * 0.7 : 2.2}
                strokeOpacity="0.48" strokeLinejoin="round" strokeLinecap="round"
                className={modeFor(link.id) === 'grow' ? 'cosmic-orbit-draw' : undefined}
                pathLength={1}
              />
              {link.points.slice(1, -1).map((point, i) => (
                <Sparkle key={i} x={point.x} y={point.y} size={link.sizes[i + 1]}
                  fill={paint.contour} phase={i * 1.7} still={modeFor(link.id) !== 'grow'} />
              ))}
            </g>
          ))}
          {scene.tails.map((tail) => (
            <g key={tail.id} data-growth-id={tail.id}>
              <path d={tail.path} fill="none" stroke={paint.orbit} strokeOpacity="0.55"
                strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 9"
                className={modeFor(tail.id) === 'grow' ? 'cosmic-orbit-draw' : undefined}
                pathLength={1} />
              {tail.gapMoon ? (
                <g transform={`translate(${f(tail.gapMoon.x)} ${f(tail.gapMoon.y)})`}>
                  <circle r="17" fill={paint.mode === 'ink' ? 'none' : paint.contour}
                    stroke={paint.moon} strokeWidth="2.4" />
                  <circle cx="5" cy="-4" r="4.5" fill="none" stroke={paint.moon} strokeOpacity="0.7" strokeWidth="2" />
                </g>
              ) : (
                <g transform={`translate(${f(tail.comet.x)} ${f(tail.comet.y)}) rotate(${f(tail.cometAngle)})`}>
                  <path d="M 0 0 L -64 -9 M 0 0 L -78 2 M 0 0 L -58 12" stroke={paint.contour}
                    strokeWidth="3" strokeLinecap="round" opacity="0.75" />
                  <circle r="10" fill={paint.contour} />
                  <circle r="4.5" fill={paint.text} />
                </g>
              )}
            </g>
          ))}
          {scene.systems.map((system) => (
            <SystemLayer key={`${system.id}-back`} system={system} paint={paint} part="back"
              mode={modeFor(system.id)} gravityWell={gravityWell} birthStartIndex={birthStartIndex} />
          ))}
        </g>
        {scene.anchors.map((anchor) => {
          const isCap = /[\p{Lu}0-9]/u.test(anchor.char);
          const glyphY = isCap ? fit.capSquash : 1;
          const glyph = anchor.char === ' ' ? '\u00A0' : anchor.char;
          const common = {
            className: 'scene-text',
            fontFamily: "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif",
            fontSize: scene.fontSize,
            fontWeight: 500,
            textAnchor: 'middle' as const,
          };
          const transform = `translate(${f(anchor.x)}px, ${f(anchor.y)}px) scale(${fit.condense}, ${glyphY})`;
          if (paint.mode === 'crayon') {
            return (
              <g key={`${anchor.index}-${anchor.char}`} aria-hidden="true" style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
                <text {...common} x={-1.6} y={1.1} fill={paint.text} stroke={paint.text}
                  strokeWidth={paint.crayonW * 1.5} opacity="0.58" filter={`url(#${uid}-rough)`}>{glyph}</text>
                <text {...common} x={0.8} y={-0.6} fill={paint.text} stroke={paint.text}
                  strokeWidth={paint.crayonW * 0.9} opacity="1" filter={`url(#${uid}-rough)`}>{glyph}</text>
              </g>
            );
          }
          if (paint.mode === 'ink') {
            return (
              <text key={`${anchor.index}-${anchor.char}`} aria-hidden="true" {...common}
                fill={`url(#${uid}-hatch)`} stroke={paint.text} strokeWidth={paint.penW * 0.72}
                style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>{glyph}</text>
            );
          }
          const textPaint = paint.mode === 'cross-stitch'
            ? { fill: `url(#${uid}-stitch-text)`, stroke: `url(#${uid}-stitch-text)`, strokeWidth: paint.stitchCell * 0.58 }
            : { fill: paint.text, stroke: 'none', strokeWidth: 0 };
          return (
            <text key={`${anchor.index}-${anchor.char}`} aria-hidden="true" {...common} {...textPaint}
              style={{ transform, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
              {glyph}
            </text>
          );
        })}
        <g aria-hidden="true">
          {scene.systems.map((system) => (
            <SystemLayer key={`${system.id}-front`} system={system} paint={paint} part="front"
              mode={modeFor(system.id)} gravityWell={gravityWell} birthStartIndex={birthStartIndex} />
          ))}
        </g>
      </g>
      {ghosts.map((ghost) => (
        <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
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
      {/* Stardust: a collapsed system bursts into shards, never a fade. */}
      {popDrops.map((drop) => (
        <g key={drop.id} aria-hidden="true" data-export-ignore="true" data-stardust="true"
          opacity={popDropOpacity(drop)}
          transform={drop.fit
            ? `translate(${f(drop.fit.tx)} ${f(drop.fit.ty)}) scale(${drop.fit.scale})`
            : `translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          <g transform={`translate(${f(drop.x)} ${f(drop.y)}) rotate(${f(drop.rotation)}) scale(${f(popDropScale(drop))})`}>
            <path d={sparklePath(drop.size * 1.35)} fill={paint.contour} />
            <circle r={f(drop.size * 0.28)} fill={paint.planet} />
          </g>
        </g>
      ))}
      {/* Gravity well marker while dragging: concentric falloff
          rings around the pointer, gone on release. */}
      {gravityWell && (
        <g aria-hidden="true" data-export-ignore="true" data-gravity-well="true"
          transform={`translate(${f(fit.tx)} ${f(fit.ty)}) scale(${fit.scale})`}>
          {[150, 96, 52].map((radius, i) => (
            <circle key={radius} cx={f(gravityWell.x)} cy={f(gravityWell.y)} r={radius}
              fill="none" stroke={paint.contour} strokeOpacity={0.28 + i * 0.2}
              strokeWidth="2.4" strokeDasharray="4 10" className="cosmic-well-ring" />
          ))}
          <Sparkle x={gravityWell.x} y={gravityWell.y} size={17} fill={paint.contour} still />
        </g>
      )}
      {/* Comet visitor in place of the butterfly: enters from one
          edge, crosses high over the words, leaves the other edge. */}
      {comet && (
        <g aria-hidden="true" data-export-ignore="true" data-comet-visitor="true" className="cosmic-comet">
          <path d="M 0 0 L -150 -26 M 0 0 L -190 -4 M 0 0 L -138 20" stroke={paint.contour}
            strokeWidth="4" strokeLinecap="round" opacity="0.7" />
          <circle r="13" fill={paint.contour} />
          <circle r="5.5" fill={paint.text} />
        </g>
      )}
      {!hideCaret && (showCaret ?? displayText.length === 0) && (
        <g aria-hidden="true" data-export-ignore="true" className="scene-fit"
          style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}>
          <rect
            className={caretStill ? 'stage-caret still' : 'stage-caret'}
            x={f(caretX)}
            y={f(caretY - ASCENDER * 0.62)}
            width="2.2"
            height={f(ASCENDER * 0.62)}
            fill={paint.text}
          />
        </g>
      )}
    </svg>
  );
});
