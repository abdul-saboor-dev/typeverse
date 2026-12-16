import { forwardRef } from 'react';
import {
  type BloomScene as Scene,
  type FlowerSpec,
  type LeafSpec,
  type PlantSystem,
  type RunnerSegment,
} from '../engine/scene';
import type { BackgroundTheme } from '../themes/backgrounds';

export interface StageViewBox { x: number; y: number; width: number; height: number; }

export interface SceneFit {
  scale: number;
  tx: number;
  ty: number;
}

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  prunedIds: ReadonlySet<string>;
  fallingIds: ReadonlySet<string>;
  withering: PlantSystem[];
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
}

const f = (n: number) => n.toFixed(1);

/** Irregular scalloped rose-like silhouette, drawn from deterministic lobes. */
function flowerPath(flower: FlowerSpec): string {
  const radius = flower.diameter / 2;
  // Alternate lobe peaks with shallower valleys for a scalloped petal edge.
  const points = flower.lobes.flatMap((lobe, i) => {
    const peakAngle = (i / flower.lobes.length) * Math.PI * 2 - Math.PI / 2;
    const valleyAngle = peakAngle + Math.PI / flower.lobes.length;
    return [
      { x: Math.cos(peakAngle) * radius * lobe, y: Math.sin(peakAngle) * radius * lobe },
      { x: Math.cos(valleyAngle) * radius * lobe * 0.88, y: Math.sin(valleyAngle) * radius * lobe * 0.88 },
    ];
  });
  let path = `M ${f(points[0].x)} ${f(points[0].y)}`;
  for (let i = 0; i < points.length; i += 1) {
    const p0 = points[(i - 1 + points.length) % points.length];
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const p3 = points[(i + 2) % points.length];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    path += ` C ${f(c1.x)} ${f(c1.y)}, ${f(c2.x)} ${f(c2.y)}, ${f(p2.x)} ${f(p2.y)}`;
  }
  return `${path} Z`;
}

/** Incomplete inner contour arcs, like petals folding into the centre. */
function innerArc(radius: number, startDeg: number, sweepDeg: number, cx = 0, cy = 0): string {
  const start = (startDeg * Math.PI) / 180;
  const end = ((startDeg + sweepDeg) * Math.PI) / 180;
  const x0 = cx + Math.cos(start) * radius;
  const y0 = cy + Math.sin(start) * radius;
  const x1 = cx + Math.cos(end) * radius;
  const y1 = cy + Math.sin(end) * radius;
  return `M ${f(x0)} ${f(y0)} A ${f(radius)} ${f(radius)} 0 ${sweepDeg > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
}

function Flower({ flower, theme, direction, animate }: {
  flower: FlowerSpec;
  theme: BackgroundTheme;
  direction: -1 | 1;
  animate: boolean;
}) {
  const radius = flower.diameter / 2;
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)})`}>
      <g
        className={animate ? 'flower-grow' : undefined}
        style={animate ? {
          animationDelay: `${flower.delay}ms`,
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
        } : undefined}
      >
        <path d={flowerPath(flower)} fill={flower.shade ? theme.flowerShade : theme.flower} />
        <g fill="none" stroke={theme.flowerInner} strokeWidth={Math.max(1.8, radius * 0.055)} strokeLinecap="round" opacity="0.58">
          <path d={innerArc(radius * 0.56, -35, 175, -radius * 0.07, radius * 0.05)} />
          <path d={innerArc(radius * 0.35, 125, 165, radius * 0.05, -radius * 0.04)} />
          <path d={innerArc(radius * 0.16, -135, 150, -radius * 0.03, radius * 0.02)} />
        </g>
      </g>
    </g>
  );
}

function Leaf({ leaf, theme, animate }: { leaf: LeafSpec; theme: BackgroundTheme; animate: boolean }) {
  const l = leaf.length;
  return (
    <g transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation)})`}>
      <g className={animate ? 'leaf-grow' : undefined} style={animate ? { animationDelay: `${leaf.delay}ms` } : undefined}>
        <path
          d={`M 0 0 C ${f(-l * 0.24)} ${f(-l * 0.3)}, ${f(-l * 0.2)} ${f(-l * 0.72)}, 0 ${f(-l)} C ${f(l * 0.2)} ${f(-l * 0.72)}, ${f(l * 0.24)} ${f(-l * 0.3)}, 0 0 Z`}
          fill={theme.leaf}
        />
        <path
          d={`M 0 ${f(-l * 0.06)} L 0 ${f(-l * 0.92)}`}
          fill="none"
          stroke={theme.leafShade}
          strokeWidth={Math.max(1.6, l * 0.045)}
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

function Bud({ plant, theme, animate }: { plant: PlantSystem; theme: BackgroundTheme; animate: boolean }) {
  const bud = plant.bud;
  if (!bud) return null;
  const l = bud.length;
  return (
    <g transform={`translate(${f(bud.x)} ${f(bud.y)}) rotate(${f(bud.rotation)})`}>
      <g
        className={animate ? 'flower-grow' : undefined}
        style={animate ? {
          animationDelay: `${bud.delay}ms`,
          transformOrigin: plant.direction === -1 ? '50% 100%' : '50% 0%',
        } : undefined}
      >
        <path
          d={`M 0 ${f(l * 0.32)} C ${f(-l * 0.34)} ${f(l * 0.05)}, ${f(-l * 0.26)} ${f(-l * 0.42)}, 0 ${f(-l * 0.68)} C ${f(l * 0.26)} ${f(-l * 0.42)}, ${f(l * 0.34)} ${f(l * 0.05)}, 0 ${f(l * 0.32)} Z`}
          fill={bud.shade ? theme.flowerShade : theme.flower}
        />
        <path
          d={`M ${f(-l * 0.3)} ${f(l * 0.3)} C ${f(-l * 0.1)} ${f(l * 0.12)}, ${f(l * 0.1)} ${f(l * 0.12)}, ${f(l * 0.3)} ${f(l * 0.3)} C ${f(l * 0.12)} ${f(l * 0.48)}, ${f(-l * 0.12)} ${f(l * 0.48)}, ${f(-l * 0.3)} ${f(l * 0.3)} Z`}
          fill={theme.leafShade}
        />
      </g>
    </g>
  );
}

type PlantMode = 'normal' | 'falling' | 'withering';

function PlantLayer({ plant, theme, layer, mode }: {
  plant: PlantSystem;
  theme: BackgroundTheme;
  layer: 'back' | 'front' | 'all';
  mode: PlantMode;
}) {
  const animate = mode === 'normal';
  const showBack = layer === 'back' || layer === 'all';
  const showFront = layer === 'front' || layer === 'all';
  return (
    <g transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
      <g
        className={mode === 'normal' ? 'plant-sway' : mode === 'falling' ? 'plant-falling' : 'plant-withering'}
        style={mode === 'normal' ? {
          animationDuration: `${plant.swayDuration}s`,
          animationDelay: `${-plant.phase}s`,
        } : undefined}
      >
        {showBack && (
          <>
            <path
              d={plant.stemPath}
              pathLength={1}
              className={animate ? 'stem-draw' : undefined}
              fill="none"
              stroke={theme.stem}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d={plant.tendrilPath}
              pathLength={1}
              className={animate ? 'tendril-draw' : undefined}
              fill="none"
              stroke={theme.stem}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {plant.leaves.filter((leaf) => leaf.layer === 'back').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} animate={animate} />
            ))}
            {plant.flower?.layer === 'back' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} />
            )}
            <Bud plant={plant} theme={theme} animate={animate} />
          </>
        )}
        {showFront && (
          <>
            {plant.stemFrontPath && (
              <path
                d={plant.stemFrontPath}
                pathLength={1}
                className={animate ? 'stem-front-draw' : undefined}
                fill="none"
                stroke={theme.stem}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'front').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} animate={animate} />
            ))}
            {plant.flower?.layer === 'front' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} />
            )}
          </>
        )}
      </g>
    </g>
  );
}

function Runner({ runner, theme, animate }: { runner: RunnerSegment; theme: BackgroundTheme; animate: boolean }) {
  return (
    <path
      d={runner.path}
      pathLength={1}
      className={animate ? 'runner-draw' : undefined}
      fill="none"
      stroke={theme.stem}
      strokeWidth="2.6"
      strokeLinecap="round"
      opacity="0.82"
    />
  );
}

export const BloomScene = forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, fallingIds, withering, displayText, viewBox, fit, exportFit },
  ref,
) {
  const livePlants = scene.plants.filter((plant) => !prunedIds.has(plant.id));
  const fallingPlants = scene.plants.filter((plant) => fallingIds.has(plant.id));
  const liveRunners = scene.runners.filter((runner) => !prunedIds.has(runner.id));
  const fallingRunners = scene.runners.filter((runner) => fallingIds.has(runner.id));

  return (
    <svg
      ref={ref}
      className="bloom-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={displayText ? `The word ${displayText} surrounded by generated flowers and leaves` : 'An empty Typeverse garden waiting for a word'}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id="typeverse-bg" cx="50%" cy="42%" r="80%">
          <stop offset="0%" stopColor={theme.gradient[0]} />
          <stop offset="55%" stopColor={theme.gradient[1]} />
          <stop offset="100%" stopColor={theme.gradient[2]} />
        </radialGradient>
      </defs>
      <rect x="-1600" y="-1600" width="4800" height="4200" fill="url(#typeverse-bg)" />
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <g aria-hidden="true">
          {liveRunners.filter((runner) => runner.layer === 'back').map((runner) => (
            <Runner key={runner.id} runner={runner} theme={theme} animate />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} layer="back" mode="normal" />
          ))}
        </g>
        <text
          className="scene-text"
          fill={theme.text}
          fontFamily="Fraunces, Georgia, 'Times New Roman', serif"
          fontSize={scene.fontSize}
          fontWeight="620"
          letterSpacing="-0.01em"
        >
          {scene.anchors.map((anchor) => (
            <tspan key={`${anchor.index}-${anchor.char}`} x={anchor.x} y={anchor.y} textAnchor="middle">
              {anchor.char === ' ' ? '\u00A0' : anchor.char}
            </tspan>
          ))}
        </text>
        <g aria-hidden="true">
          {liveRunners.filter((runner) => runner.layer === 'front').map((runner) => (
            <Runner key={runner.id} runner={runner} theme={theme} animate />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-front`} plant={plant} theme={theme} layer="front" mode="normal" />
          ))}
        </g>
        <g aria-hidden="true" data-export-ignore="true">
          {withering.map((plant) => (
            <PlantLayer key={`withering-${plant.id}`} plant={plant} theme={theme} layer="all" mode="withering" />
          ))}
          {fallingPlants.map((plant) => (
            <PlantLayer key={`falling-${plant.id}`} plant={plant} theme={theme} layer="all" mode="falling" />
          ))}
          {fallingRunners.map((runner) => (
            <g key={`falling-${runner.id}`} className="runner-falling">
              <Runner runner={runner} theme={theme} animate={false} />
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
});
