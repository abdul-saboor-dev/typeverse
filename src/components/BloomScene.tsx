import { forwardRef } from 'react';
import {
  type BloomScene as Scene,
  type BudSpec,
  type FlowerSpec,
  type LeafSpec,
  type PlantSystem,
  type RunnerNode,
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

function Flower({ flower, theme, direction, animate, phase = 0, swayDuration = 4.4 }: {
  flower: FlowerSpec;
  theme: BackgroundTheme;
  direction: -1 | 1;
  animate: boolean;
  phase?: number;
  swayDuration?: number;
}) {
  const radius = flower.diameter / 2;
  const baseFill = flower.shade ? theme.flowerShade : theme.flower;
  const shadeFill = flower.shade ? theme.flower : theme.flowerShade;
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)})`}>
      <g
        className={animate ? 'flower-grow' : undefined}
        style={animate ? {
          animationDelay: `${flower.delay}ms`,
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
        } : undefined}
      >
        <g
          className={animate ? 'flower-idle' : undefined}
          style={animate ? {
            animationDuration: `${swayDuration * 0.92}s`,
            animationDelay: `${-phase - 0.7}s`,
          } : undefined}
        >
          <path d={flowerPath(flower)} fill={baseFill} />
          {/* Offset inner silhouette: illustrated shading inside the same hue. */}
          <g transform={`translate(${f(radius * 0.1)} ${f(radius * 0.13)}) scale(0.76) rotate(14)`} opacity="0.3">
            <path d={flowerPath(flower)} fill={shadeFill} />
          </g>
          <g transform={`translate(${f(-radius * 0.16)} ${f(-radius * 0.18)}) scale(0.5) rotate(-10)`} opacity="0.2">
            <path d={flowerPath(flower)} fill={theme.flowerInner} />
          </g>
          <g fill="none" stroke={theme.flowerInner} strokeLinecap="round">
            <path d={innerArc(radius * 0.62, -48, 190, -radius * 0.08, radius * 0.06)} strokeWidth={Math.max(1.9, radius * 0.06)} opacity="0.62" />
            <path d={innerArc(radius * 0.42, 118, 178, radius * 0.06, -radius * 0.05)} strokeWidth={Math.max(1.7, radius * 0.052)} opacity="0.55" />
            <path d={innerArc(radius * 0.22, -142, 205, -radius * 0.03, radius * 0.02)} strokeWidth={Math.max(1.5, radius * 0.046)} opacity="0.6" />
            <path d={innerArc(radius * 0.1, 20, 240, radius * 0.02, -radius * 0.01)} strokeWidth={Math.max(1.3, radius * 0.04)} opacity="0.5" />
          </g>
        </g>
      </g>
    </g>
  );
}

function LeafShape({ length, width, theme, shade }: {
  length: number;
  width: number;
  theme: BackgroundTheme;
  shade: 0 | 1;
}) {
  const l = length;
  const w = l * width;
  const fill = shade ? theme.leafShade : theme.leaf;
  const vein = shade ? theme.leaf : theme.leafShade;
  return (
    <>
      <path
        d={`M 0 0 C ${f(-w * 1.08)} ${f(-l * 0.24)}, ${f(-w * 0.82)} ${f(-l * 0.68)}, ${f(l * 0.04)} ${f(-l)} C ${f(w * 0.72)} ${f(-l * 0.74)}, ${f(w * 1.02)} ${f(-l * 0.3)}, 0 0 Z`}
        fill={fill}
      />
      {/* Lit half of the blade, same hue family. */}
      <path
        d={`M 0 0 C ${f(w * 0.34)} ${f(-l * 0.3)}, ${f(w * 0.42)} ${f(-l * 0.66)}, ${f(l * 0.04)} ${f(-l)} C ${f(w * 0.72)} ${f(-l * 0.74)}, ${f(w * 1.02)} ${f(-l * 0.3)}, 0 0 Z`}
        fill={theme.leaf}
        opacity={shade ? 0.34 : 0.2}
      />
      <path
        d={`M 0 ${f(-l * 0.05)} C ${f(l * 0.015)} ${f(-l * 0.38)}, ${f(l * 0.03)} ${f(-l * 0.68)}, ${f(l * 0.04)} ${f(-l * 0.94)}`}
        fill="none"
        stroke={vein}
        strokeWidth={Math.max(1.5, l * 0.042)}
        strokeLinecap="round"
        opacity="0.75"
      />
      <g fill="none" stroke={vein} strokeWidth={Math.max(1, l * 0.026)} strokeLinecap="round" opacity="0.42">
        <path d={`M ${f(l * 0.01)} ${f(-l * 0.34)} C ${f(-w * 0.34)} ${f(-l * 0.42)}, ${f(-w * 0.52)} ${f(-l * 0.52)}, ${f(-w * 0.62)} ${f(-l * 0.64)}`} />
        <path d={`M ${f(l * 0.025)} ${f(-l * 0.56)} C ${f(w * 0.3)} ${f(-l * 0.62)}, ${f(w * 0.46)} ${f(-l * 0.7)}, ${f(w * 0.54)} ${f(-l * 0.8)}`} />
      </g>
    </>
  );
}

function Leaf({ leaf, theme, animate }: { leaf: LeafSpec; theme: BackgroundTheme; animate: boolean }) {
  return (
    <g transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation)})`}>
      <g className={animate ? 'leaf-grow' : undefined} style={animate ? { animationDelay: `${leaf.delay}ms` } : undefined}>
        <g
          className={animate ? 'leaf-flutter' : undefined}
          style={animate ? {
            animationDuration: `${leaf.flutterDuration}s`,
            animationDelay: `${-leaf.phase}s`,
          } : undefined}
        >
          <LeafShape length={leaf.length} width={leaf.width} theme={theme} shade={leaf.shade} />
        </g>
      </g>
    </g>
  );
}

function Bud({ bud, theme, direction, animate }: {
  bud: BudSpec;
  theme: BackgroundTheme;
  direction: -1 | 1;
  animate: boolean;
}) {
  const l = bud.length;
  return (
    <g transform={`translate(${f(bud.x)} ${f(bud.y)}) rotate(${f(bud.rotation)})`}>
      <g
        className={animate ? 'flower-grow' : undefined}
        style={animate ? {
          animationDelay: `${bud.delay}ms`,
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
        } : undefined}
      >
        <path
          d={`M 0 ${f(l * 0.32)} C ${f(-l * 0.36)} ${f(l * 0.04)}, ${f(-l * 0.27)} ${f(-l * 0.44)}, 0 ${f(-l * 0.7)} C ${f(l * 0.27)} ${f(-l * 0.44)}, ${f(l * 0.36)} ${f(l * 0.04)}, 0 ${f(l * 0.32)} Z`}
          fill={bud.shade ? theme.flowerShade : theme.flower}
        />
        <path
          d={`M ${f(-l * 0.13)} ${f(l * 0.2)} C ${f(-l * 0.2)} ${f(-l * 0.16)}, ${f(-l * 0.1)} ${f(-l * 0.42)}, 0 ${f(-l * 0.62)}`}
          fill="none"
          stroke={theme.flowerInner}
          strokeWidth={Math.max(1.2, l * 0.045)}
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d={`M ${f(-l * 0.32)} ${f(l * 0.3)} C ${f(-l * 0.12)} ${f(l * 0.1)}, ${f(l * 0.12)} ${f(l * 0.1)}, ${f(l * 0.32)} ${f(l * 0.3)} C ${f(l * 0.14)} ${f(l * 0.5)}, ${f(-l * 0.14)} ${f(l * 0.5)}, ${f(-l * 0.32)} ${f(l * 0.3)} Z`}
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
              strokeWidth={plant.stemWidth}
              strokeLinecap="round"
              opacity={plant.stemOpacity}
            />
            {plant.companionStemPath && (
              <path
                d={plant.companionStemPath}
                pathLength={1}
                className={animate ? 'companion-draw' : undefined}
                fill="none"
                stroke={theme.stem}
                strokeWidth={plant.stemWidth * 0.72}
                strokeLinecap="round"
                opacity={plant.stemOpacity * 0.92}
              />
            )}
            {plant.tendrilPaths.map((tendril, i) => (
              <path
                key={i}
                d={tendril}
                pathLength={1}
                className={animate ? 'tendril-draw' : undefined}
                style={animate ? { animationDelay: `${205 + i * 150}ms` } : undefined}
                fill="none"
                stroke={theme.stem}
                strokeWidth={i === 0 ? 2.5 : 2.1}
                strokeLinecap="round"
                opacity="0.9"
              />
            ))}
            {plant.leaves.filter((leaf) => leaf.layer === 'back').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} animate={animate} />
            ))}
            {plant.flower?.layer === 'back' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} phase={plant.phase} swayDuration={plant.swayDuration} />
            )}
            {plant.bud && <Bud bud={plant.bud} theme={theme} direction={plant.direction} animate={animate} />}
            {plant.companionBud?.layer === 'back' && (
              <Bud bud={plant.companionBud} theme={theme} direction={plant.direction} animate={animate} />
            )}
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
                strokeWidth={plant.stemWidth}
                strokeLinecap="round"
                opacity={plant.stemOpacity}
              />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'front').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} animate={animate} />
            ))}
            {plant.flower?.layer === 'front' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} phase={plant.phase} swayDuration={plant.swayDuration} />
            )}
            {plant.companionBud?.layer === 'front' && (
              <Bud bud={plant.companionBud} theme={theme} direction={plant.direction} animate={animate} />
            )}
          </>
        )}
      </g>
    </g>
  );
}

function RunnerNodeMark({ node, theme, animate }: { node: RunnerNode; theme: BackgroundTheme; animate: boolean }) {
  if (node.kind === 'bud') {
    return (
      <Bud
        bud={{
          x: node.x,
          y: node.y - node.length * 0.28,
          length: node.length,
          rotation: node.rotation,
          delay: node.delay,
          shade: node.shade,
          layer: 'back',
        }}
        theme={theme}
        direction={-1}
        animate={animate}
      />
    );
  }
  return (
    <Leaf
      leaf={{
        id: node.id,
        x: node.x,
        y: node.y,
        length: node.length,
        width: node.width,
        rotation: node.rotation,
        delay: node.delay,
        layer: 'back',
        shade: node.shade,
        phase: node.phase,
        flutterDuration: node.flutterDuration,
      }}
      theme={theme}
      animate={animate}
    />
  );
}

function Runner({ runner, theme, animate, part }: {
  runner: RunnerSegment;
  theme: BackgroundTheme;
  animate: boolean;
  part: 'main' | 'front' | 'all';
}) {
  const showMain = part === 'main' || part === 'all';
  const showFront = part === 'front' || part === 'all';
  return (
    <g>
      {showMain && (
        <path
          d={runner.path}
          pathLength={1}
          className={animate ? 'runner-draw' : undefined}
          fill="none"
          stroke={theme.stem}
          strokeWidth={runner.stemWidth}
          strokeLinecap="round"
          opacity={runner.opacity}
        />
      )}
      {showMain && runner.nodes.map((node) => (
        <RunnerNodeMark key={node.id} node={node} theme={theme} animate={animate} />
      ))}
      {showFront && (
        <path
          d={runner.frontPath}
          pathLength={1}
          className={animate ? 'runner-front-draw' : undefined}
          fill="none"
          stroke={theme.stem}
          strokeWidth={runner.stemWidth}
          strokeLinecap="round"
          opacity={runner.opacity}
        />
      )}
    </g>
  );
}

/** Deterministic tiny motes for atmosphere; opacity stays very low. */
function motes(seed: number, viewBox: StageViewBox) {
  return Array.from({ length: 20 }, (_, i) => {
    const a = Math.sin(seed * 0.001 + i * 127.1) * 43758.5453;
    const b = Math.sin(seed * 0.002 + i * 311.7) * 12543.123;
    const fx = a - Math.floor(a);
    const fy = b - Math.floor(b);
    return {
      id: i,
      x: viewBox.x + fx * viewBox.width,
      y: viewBox.y + fy * viewBox.height,
      r: 1.1 + fx * 1.7,
      delay: -fy * 14,
      duration: 11 + fx * 9,
      opacity: 0.05 + fy * 0.11,
    };
  });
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
        <radialGradient id="typeverse-bg" cx="50%" cy="40%" r="82%">
          <stop offset="0%" stopColor={theme.gradient[0]} />
          <stop offset="52%" stopColor={theme.gradient[1]} />
          <stop offset="100%" stopColor={theme.gradient[2]} />
        </radialGradient>
        <radialGradient id="typeverse-glow" cx="50%" cy="46%" r="54%">
          <stop offset="0%" stopColor={theme.glow} stopOpacity="0.72" />
          <stop offset="46%" stopColor={theme.glow} stopOpacity="0.28" />
          <stop offset="100%" stopColor={theme.glow} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="typeverse-vignette" cx="50%" cy="46%" r="76%">
          <stop offset="58%" stopColor={theme.vignette} stopOpacity="0" />
          <stop offset="100%" stopColor={theme.vignette} />
        </radialGradient>
        <filter id="typeverse-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="2" seed="17" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <rect x="-1600" y="-1600" width="4800" height="4200" fill="url(#typeverse-bg)" />
      <rect
        x={viewBox.x}
        y={viewBox.y}
        width={viewBox.width}
        height={viewBox.height}
        fill="url(#typeverse-glow)"
      />
      <g aria-hidden="true" fill={theme.mote} data-export-ignore="true">
        {motes(scene.seed, viewBox).map((mote) => (
          <circle
            key={mote.id}
            className="mote"
            cx={mote.x}
            cy={mote.y}
            r={mote.r}
            opacity={mote.opacity}
            style={{ animationDuration: `${mote.duration}s`, animationDelay: `${mote.delay}s` }}
          />
        ))}
      </g>
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-main`} runner={runner} theme={theme} animate part="main" />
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
            <tspan key={`${anchor.index}-${anchor.char}`} className="glyph-enter" x={anchor.x} y={anchor.y} textAnchor="middle">
              {anchor.char === ' ' ? '\u00A0' : anchor.char}
            </tspan>
          ))}
        </text>
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-front`} runner={runner} theme={theme} animate part="front" />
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
              <Runner runner={runner} theme={theme} animate={false} part="all" />
            </g>
          ))}
        </g>
      </g>
      <rect x="-1600" y="-1600" width="4800" height="4200" fill="url(#typeverse-vignette)" pointerEvents="none" />
      <rect
        x={viewBox.x}
        y={viewBox.y}
        width={viewBox.width}
        height={viewBox.height}
        filter="url(#typeverse-grain)"
        opacity="0.045"
        data-export-ignore="true"
        pointerEvents="none"
      />
    </svg>
  );
});
