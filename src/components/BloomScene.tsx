import { forwardRef } from 'react';
import {
  ASCENDER,
  type BloomScene as Scene,
  type BudSpec,
  type FlowerSpec,
  type LeafSpec,
  type PlantSystem,
  type RunnerNode,
  type RunnerSegment,
  type RunnerTail,
} from '../engine/scene';

/** Growth that is leaving the stage: withering after backspace or
 * enter, with an optional stagger so a whole garden goes gradually. */
export interface GhostGrowth {
  key: string;
  delay: number;
  plant?: PlantSystem;
  runner?: RunnerSegment;
  tail?: RunnerTail;
}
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
  withering: GhostGrowth[];
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  /** Reduced motion: caret stays steady instead of blinking. */
  caretStill: boolean;
  /** Hide the caret while cleared growth is still withering. */
  caretHidden?: boolean;
}

const f = (n: number) => n.toFixed(1);

/** Irregular scalloped rose silhouette from deterministic uneven lobes. */
function flowerPath(flower: FlowerSpec): string {
  const radius = flower.diameter / 2;
  const points = flower.lobes.flatMap((lobe, i) => {
    const peakAngle = (i / flower.lobes.length) * Math.PI * 2 - Math.PI / 2;
    const valleyAngle = peakAngle + Math.PI / flower.lobes.length;
    return [
      { x: Math.cos(peakAngle) * radius * lobe, y: Math.sin(peakAngle) * radius * lobe },
      { x: Math.cos(valleyAngle) * radius * lobe * 0.965, y: Math.sin(valleyAngle) * radius * lobe * 0.965 },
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

/** Incomplete inner contour arc, like a petal folding into the centre. */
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
  // Three clear pale spiral arcs winding into the centre.
  const arcs = [
    { r: 0.7, start: -58, sweep: 228, cx: -0.07, cy: 0.05 },
    { r: 0.48, start: 128, sweep: 222, cx: 0.05, cy: -0.04 },
    { r: 0.27, start: -128, sweep: 246, cx: -0.02, cy: 0.02 },
    { r: 0.11, start: 40, sweep: 260, cx: 0, cy: 0 },
  ].slice(0, flower.contours + 1);
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)}) scale(1 0.87)`}>
      <g
        className={animate ? 'flower-grow' : undefined}
        style={animate ? {
          animationDelay: `${flower.delay}ms`,
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
        } : undefined}
      >
        {/* One flat rose: opaque fill, thin contour arcs, nothing else. */}
        <path d={flowerPath(flower)} fill={theme.flower} />
        <g fill="none" stroke={theme.contour} strokeLinecap="round">
          {arcs.map((arc, i) => (
            <path
              key={i}
              className={animate ? 'contour-in' : undefined}
              style={animate ? { animationDelay: `${flower.delay + 300 + i * 110}ms` } : undefined}
              d={innerArc(radius * arc.r, arc.start, arc.sweep, radius * arc.cx, radius * arc.cy)}
              strokeWidth={Math.max(2.1, radius * 0.052)}
            />
          ))}
        </g>
      </g>
    </g>
  );
}

function LeafShape({ length, theme }: { length: number; theme: BackgroundTheme }) {
  const l = length;
  const w = l * 0.21;
  return (
    <>
      {/* Pointed lanceolate blade, flat vine colour, one dark centre vein. */}
      <path
        d={`M 0 0 C ${f(-w * 1.05)} ${f(-l * 0.26)}, ${f(-w * 0.78)} ${f(-l * 0.7)}, 0 ${f(-l)} C ${f(w * 0.78)} ${f(-l * 0.7)}, ${f(w * 1.05)} ${f(-l * 0.26)}, 0 0 Z`}
        fill={theme.vine}
      />
      <path
        d={`M 0 ${f(-l * 0.06)} C ${f(l * 0.012)} ${f(-l * 0.4)}, ${f(l * 0.008)} ${f(-l * 0.7)}, 0 ${f(-l * 0.93)}`}
        fill="none"
        stroke={theme.vein}
        strokeWidth={Math.max(1.4, l * 0.038)}
        strokeLinecap="round"
      />
    </>
  );
}

function Leaf({ leaf, theme, animate }: { leaf: LeafSpec; theme: BackgroundTheme; animate: boolean }) {
  return (
    <g transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation)})`}>
      <g className={animate ? 'leaf-grow' : undefined} style={animate ? { animationDelay: `${leaf.delay}ms` } : undefined}>
        <LeafShape length={leaf.length} theme={theme} />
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
        {/* Plain bud: flat teardrop, no contours. */}
        <path
          d={`M 0 ${f(l * 0.34)} C ${f(-l * 0.38)} ${f(l * 0.02)}, ${f(-l * 0.26)} ${f(-l * 0.46)}, 0 ${f(-l * 0.72)} C ${f(l * 0.26)} ${f(-l * 0.46)}, ${f(l * 0.38)} ${f(l * 0.02)}, 0 ${f(l * 0.34)} Z`}
          fill={theme.flower}
        />
      </g>
    </g>
  );
}

type PlantMode = 'normal' | 'falling' | 'withering';

function PlantLayer({ plant, theme, layer, mode, delay = 0 }: {
  plant: PlantSystem;
  theme: BackgroundTheme;
  layer: 'back' | 'front' | 'all';
  mode: PlantMode;
  delay?: number;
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
        } : delay ? { animationDelay: `${delay}ms` } : undefined}
      >
        {showBack && (
          <>
            <path
              d={plant.stemPath}
              pathLength={1}
              className={animate ? 'stem-draw' : undefined}
              fill="none"
              stroke={theme.vine}
              strokeWidth={plant.stemWidth}
              strokeLinecap="round"
            />
            {plant.tendrilPaths.map((tendril, i) => (
              <path
                key={i}
                d={tendril}
                pathLength={1}
                className={animate ? 'tendril-draw' : undefined}
                style={animate ? { animationDelay: `${140 + i * 130}ms` } : undefined}
                fill="none"
                stroke={theme.vine}
                strokeWidth={2.6}
                strokeLinecap="round"
              />
            ))}
            {plant.tipDot && (
              <circle cx={f(plant.tipDot.x)} cy={f(plant.tipDot.y)} r="4.2" fill={theme.vine} />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'back').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} animate={animate} />
            ))}
            {plant.flower?.layer === 'back' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} />
            )}
            {plant.bud?.layer === 'back' && <Bud bud={plant.bud} theme={theme} direction={plant.direction} animate={animate} />}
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
                stroke={theme.vine}
                strokeWidth={plant.stemWidth}
                strokeLinecap="round"
              />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'front').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} animate={animate} />
            ))}
            {plant.flower?.layer === 'front' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} />
            )}
            {plant.bud?.layer === 'front' && (
              <Bud bud={plant.bud} theme={theme} direction={plant.direction} animate={animate} />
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
        rotation: node.rotation,
        delay: node.delay,
        layer: 'back',
        phase: node.phase,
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
          stroke={theme.vine}
          strokeWidth={runner.stemWidth}
          strokeLinecap="round"
        />
      )}
      {showMain && runner.nodes.map((node) => (
        <RunnerNodeMark key={node.id} node={node} theme={theme} animate={animate} />
      ))}
      {showFront && runner.frontPath && (
        <path
          d={runner.frontPath}
          pathLength={1}
          className={animate ? 'runner-front-draw' : undefined}
          fill="none"
          stroke={theme.vine}
          strokeWidth={runner.stemWidth}
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

/** Tiny white butterfly that occasionally crosses the garden. */
function Butterfly({ scene, theme }: { scene: Scene; theme: BackgroundTheme }) {
  if (!scene.butterfly) return null;
  const b = scene.butterfly;
  const wing = theme.id === 'paper' ? '#141414' : '#ffffff';
  return (
    <g aria-hidden="true" data-export-ignore="true" opacity="0">
      <animate attributeName="opacity" values="0;0;0.95;0.95;0" keyTimes="0;0.06;0.14;0.86;1" dur={`${b.duration}s`} begin={`${b.delay}s`} repeatCount="indefinite" />
      <g>
        <animateMotion dur={`${b.duration}s`} begin={`${b.delay}s`} repeatCount="indefinite" path={b.path} rotate="auto" />
        <g transform={`scale(${b.scale})`}>
          <g className="butterfly-wing-left">
            <path d="M 0 0 C -16 -18, -34 -16, -32 -2 C -30 10, -14 10, 0 2 Z" fill={wing} />
            <path d="M 0 3 C -12 6, -20 16, -14 22 C -7 27, -1 14, 0 5 Z" fill={wing} />
          </g>
          <g className="butterfly-wing-right">
            <path d="M 0 0 C 16 -18, 34 -16, 32 -2 C 30 10, 14 10, 0 2 Z" fill={wing} />
            <path d="M 0 3 C 12 6, 20 16, 14 22 C 7 27, 1 14, 0 5 Z" fill={wing} />
          </g>
          <ellipse cx="0" cy="4" rx="3" ry="13" fill={wing} />
        </g>
      </g>
    </g>
  );
}

export const BloomScene = forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, fallingIds, withering, displayText, viewBox, fit, exportFit, caretStill, caretHidden },
  ref,
) {
  const livePlants = scene.plants.filter((plant) => !prunedIds.has(plant.id));
  const fallingPlants = scene.plants.filter((plant) => fallingIds.has(plant.id));
  const liveRunners = scene.runners.filter((runner) => !prunedIds.has(runner.id));
  const fallingRunners = scene.runners.filter((runner) => fallingIds.has(runner.id));
  const liveTails = scene.tails.filter((tail) => !prunedIds.has(tail.id));
  const fallingTails = scene.tails.filter((tail) => fallingIds.has(tail.id));
  const lastAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = lastAnchor ? lastAnchor.x + lastAnchor.width / 2 + 16 : 0;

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
      {/* Flat stage. No gradient, vignette, texture or decoration. */}
      <rect x="-2400" y="-2400" width="7200" height="6000" fill={theme.page} />
      <g
        className="scene-fit"
        data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <g aria-hidden="true">
          {liveTails.map((tail) => (
            <path
              key={tail.id}
              d={tail.path}
              pathLength={1}
              className="runner-draw"
              fill="none"
              stroke={theme.vine}
              strokeWidth={tail.stemWidth}
              strokeLinecap="round"
            />
          ))}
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
          fontFamily="'Playfair Display', Didot, 'Bodoni MT', Georgia, serif"
          fontSize={scene.fontSize}
          fontWeight="400"
        >
          {scene.anchors.map((anchor) => (
            <tspan key={`${anchor.index}-${anchor.char}`} x={anchor.x} y={anchor.y} textAnchor="middle">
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
        {/* Tall white caret after the last letter, dead centre when empty.
            Hard blink, steady under reduced motion, never exported. */}
        {!caretHidden && (
        <rect
          aria-hidden="true"
          data-export-ignore="true"
          className={caretStill ? 'stage-caret still' : 'stage-caret'}
          x={f(caretX)}
          y={f(-ASCENDER)}
          width="4"
          height={f(ASCENDER)}
          fill={theme.text}
        />
        )}
        <g aria-hidden="true" data-export-ignore="true">
          {withering.map((ghost) => ghost.plant ? (
            <PlantLayer key={ghost.key} plant={ghost.plant} theme={theme} layer="all" mode="withering" delay={ghost.delay} />
          ) : ghost.runner ? (
            <g key={ghost.key} className="runner-withering" style={ghost.delay ? { animationDelay: `${ghost.delay}ms` } : undefined}>
              <Runner runner={ghost.runner} theme={theme} animate={false} part="all" />
            </g>
          ) : ghost.tail ? (
            <path
              key={ghost.key}
              className="runner-withering"
              style={ghost.delay ? { animationDelay: `${ghost.delay}ms` } : undefined}
              d={ghost.tail.path}
              fill="none"
              stroke={theme.vine}
              strokeWidth={ghost.tail.stemWidth}
              strokeLinecap="round"
            />
          ) : null)}
          {fallingPlants.map((plant) => (
            <PlantLayer key={`falling-${plant.id}`} plant={plant} theme={theme} layer="all" mode="falling" />
          ))}
          {fallingRunners.map((runner) => (
            <g key={`falling-${runner.id}`} className="runner-falling">
              <Runner runner={runner} theme={theme} animate={false} part="all" />
            </g>
          ))}
          {fallingTails.map((tail) => (
            <path
              key={`falling-${tail.id}`}
              className="runner-falling"
              d={tail.path}
              fill="none"
              stroke={theme.vine}
              strokeWidth={tail.stemWidth}
              strokeLinecap="round"
            />
          ))}
        </g>
        <Butterfly scene={scene} theme={theme} />
      </g>
    </svg>
  );
});
