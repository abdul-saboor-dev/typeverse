import { forwardRef } from 'react';
import {
  ASCENDER,
  type AmbientPhase,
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
  /** Growth restored by undo: shown at final size instantly, with no
   * replay of the rose pop. */
  stillIds: ReadonlySet<string>;
  displayText: string;
  viewBox: StageViewBox;
  fit: SceneFit;
  exportFit: SceneFit;
  /** Reduced motion: caret stays steady instead of blinking. */
  caretStill: boolean;
  /** Idle bloom cycle phase. Roses scale up, hold, then shrink back. */
  ambientPhase: AmbientPhase;
  /** Increments each ambient cycle so falling drops replay. */
  ambientCycle: number;
  /** Which rose top the butterfly is perched on. */
  perchIndex: number;
}

const f = (n: number) => n.toFixed(1);

/** Irregular scalloped rose silhouette from deterministic uneven
 * lobes: uneven radii, uneven spacing, uneven valley depth, so the
 * outline is an organic blob and never a regular disc. */
function flowerPath(flower: FlowerSpec): string {
  const radius = flower.diameter / 2;
  const count = flower.lobes.length;
  const peakAngle = (i: number) =>
    (i / count) * Math.PI * 2 - Math.PI / 2 + flower.lobes[i].jitter;
  const points = flower.lobes.flatMap((lobe, i) => {
    const angle = peakAngle(i);
    const nextAngle = peakAngle((i + 1) % count) + (i === count - 1 ? Math.PI * 2 : 0);
    const valleyAngle = angle + (nextAngle - angle) * 0.52;
    const valleyRadius = radius * lobe.radius * lobe.valley;
    return [
      { x: Math.cos(angle) * radius * lobe.radius, y: Math.sin(angle) * radius * lobe.radius },
      { x: Math.cos(valleyAngle) * valleyRadius, y: Math.sin(valleyAngle) * valleyRadius },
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

/** Broken inner contour arc, like a petal folding into the centre.
 * Wavy arcs wobble in radius, reading as a scallop line near the
 * petal edge rather than a drawn circle. */
function innerArc(
  radius: number,
  startDeg: number,
  sweepDeg: number,
  cx = 0,
  cy = 0,
  wavy = false,
): string {
  if (!wavy) {
    const start = (startDeg * Math.PI) / 180;
    const end = ((startDeg + sweepDeg) * Math.PI) / 180;
    const x0 = cx + Math.cos(start) * radius;
    const y0 = cy + Math.sin(start) * radius;
    const x1 = cx + Math.cos(end) * radius;
    const y1 = cy + Math.sin(end) * radius;
    return `M ${f(x0)} ${f(y0)} A ${f(radius)} ${f(radius)} 0 ${sweepDeg > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
  }
  const steps = 26;
  let path = '';
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = ((startDeg + sweepDeg * t) * Math.PI) / 180;
    const r = radius * (1 + 0.085 * Math.sin(angle * 5 + startDeg));
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    path += `${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)} `;
  }
  return path.trim();
}

function Flower({ flower, theme, direction, animate, ambientPhase = 'idle', ambientExtra = false }: {
  flower: FlowerSpec;
  theme: BackgroundTheme;
  direction: -1 | 1;
  animate: boolean;
  ambientPhase?: AmbientPhase;
  /** Extra ambient rose: grows from nothing, shrinks away in place. */
  ambientExtra?: boolean;
}) {
  const ambientOn = ambientPhase === 'bloom' || ambientPhase === 'hold';
  const ambientScale = ambientExtra ? (ambientOn ? 1 : 0.01) : ambientOn ? 1.4 : 1;
  const ambientMs = ambientPhase === 'bloom' ? 5500 : ambientPhase === 'wither' ? 6000 : 900;
  const radius = flower.diameter / 2;
  // Broken uneven arcs only: a wavy scallop line near the edge and
  // partial spiral arcs winding in. Never complete rings.
  const arcs = flower.contours;
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)}) scale(1 0.8)`}>
      {/* Ambient idle bloom: roses scale up about 1.4x over 5 to 6
          seconds, hold, then shrink back. Stems and leaves stay. */}
      <g
        data-ambient="true"
        style={{
          transform: `scale(${ambientScale})`,
          transformBox: 'fill-box',
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
          transition: `transform ${ambientMs}ms ease-in-out`,
        }}
      >
      {/* The rose is the only slow element: it pops from a bud dot at
          the stem tip with a spring overshoot, no fade or rotation. */}
      <g
        className={animate ? 'flower-grow' : undefined}
        style={{ transformOrigin: direction === -1 ? '50% 100%' : '50% 0%' }}
      >
        {/* One flat rose: opaque fill, thin contour arcs, nothing else. */}
        <path d={flowerPath(flower)} fill={theme.flower} />
        {/* Contours lead the ambient bloom slightly. */}
        <g
          data-ambient="true"
          fill="none"
          stroke={theme.contour}
          strokeLinecap="round"
          style={{
            transform: `scale(${ambientOn && !ambientExtra ? 1.07 : 1})`,
            transformBox: 'fill-box',
            transformOrigin: '50% 50%',
            transition: `transform ${Math.round(ambientMs * 0.78)}ms ease-in-out`,
          }}
        >
          {arcs.map((arc, i) => (
            <path
              key={i}
              className={animate ? 'contour-in' : undefined}
              style={animate ? { animationDelay: `${500 + i * 60}ms` } : undefined}
              d={innerArc(radius * arc.r, arc.start, arc.sweep, radius * arc.cx, radius * arc.cy, arc.wavy)}
              strokeWidth={Math.max(1.7, radius * 0.042)}
            />
          ))}
        </g>
      </g>
      </g>
    </g>
  );
}

function LeafShape({ length, theme }: { length: number; theme: BackgroundTheme }) {
  const l = length;
  // Narrow lanceolate blade, about a third as wide as long.
  const w = l * 0.15;
  return (
    <>
      {/* Flat vine colour with one thin centre vein cut in the stage
          colour, so no extra navy hue enters the palette. */}
      <path
        d={`M 0 0 C ${f(-w * 1.05)} ${f(-l * 0.26)}, ${f(-w * 0.78)} ${f(-l * 0.7)}, 0 ${f(-l)} C ${f(w * 0.78)} ${f(-l * 0.7)}, ${f(w * 1.05)} ${f(-l * 0.26)}, 0 0 Z`}
        fill={theme.vine}
      />
      <path
        d={`M 0 ${f(-l * 0.06)} C ${f(l * 0.012)} ${f(-l * 0.4)}, ${f(l * 0.008)} ${f(-l * 0.7)}, 0 ${f(-l * 0.93)}`}
        fill="none"
        stroke={theme.page}
        strokeWidth={Math.max(1.1, l * 0.022)}
        strokeLinecap="round"
      />
    </>
  );
}

function Leaf({ leaf, theme }: { leaf: LeafSpec; theme: BackgroundTheme }) {
  // Leaves are formed at full size in the first frame.
  return (
    <g transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation)})`}>
      <LeafShape length={leaf.length} theme={theme} />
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
        style={{ transformOrigin: direction === -1 ? '50% 100%' : '50% 0%' }}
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

function PlantLayer({ plant, theme, layer, animate, ambientPhase }: {
  plant: PlantSystem;
  theme: BackgroundTheme;
  layer: 'back' | 'front';
  animate: boolean;
  ambientPhase: AmbientPhase;
}) {
  const showBack = layer === 'back';
  const showFront = layer === 'front';
  return (
    <g transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
      <g
        className="plant-sway"
        style={{
          animationDuration: `${plant.swayDuration}s`,
          animationDelay: `${-plant.phase}s`,
        }}
      >
        {showBack && (
          <>
            <path
              d={plant.stemPath}
              fill="none"
              stroke={theme.vine}
              strokeWidth={plant.stemWidth}
              strokeLinecap="round"
            />
            {plant.branchPaths.map((branch, i) => (
              <path
                key={`branch-${i}`}
                d={branch}
                fill="none"
                stroke={theme.vine}
                strokeWidth={plant.stemWidth * 0.82}
                strokeLinecap="round"
              />
            ))}
            {plant.tendrilPaths.map((tendril, i) => (
              <path
                key={i}
                d={tendril}
                fill="none"
                stroke={theme.vine}
                strokeWidth={3}
                strokeLinecap="round"
              />
            ))}
            {plant.tipDot && (
              <circle cx={f(plant.tipDot.x)} cy={f(plant.tipDot.y)} r="4.2" fill={theme.vine} />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'back').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} />
            ))}
            {plant.flower?.layer === 'back' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} ambientPhase={ambientPhase} />
            )}
            {plant.bud?.layer === 'back' && <Bud bud={plant.bud} theme={theme} direction={plant.direction} animate={animate} />}
            {plant.extraHeads.filter((head) => head.layer === 'back').map((head, i) => (
              <Flower key={`extra-back-${i}`} flower={head} theme={theme} direction={plant.direction} animate={animate} ambientPhase={ambientPhase} />
            ))}
          </>
        )}
        {showFront && (
          <>
            {plant.stemFrontPath && (
              <path
                d={plant.stemFrontPath}
                fill="none"
                stroke={theme.vine}
                strokeWidth={plant.stemWidth}
                strokeLinecap="round"
              />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'front').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} />
            ))}
            {plant.flower?.layer === 'front' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} ambientPhase={ambientPhase} />
            )}
            {plant.bud?.layer === 'front' && (
              <Bud bud={plant.bud} theme={theme} direction={plant.direction} animate={animate} />
            )}
            {plant.extraHeads.filter((head) => head.layer === 'front').map((head, i) => (
              <Flower key={`extra-front-${i}`} flower={head} theme={theme} direction={plant.direction} animate={animate} ambientPhase={ambientPhase} />
            ))}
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
    />
  );
}

function Runner({ runner, theme, part, animate }: {
  runner: RunnerSegment;
  theme: BackgroundTheme;
  part: 'main' | 'front';
  animate: boolean;
}) {
  const showMain = part === 'main';
  const showFront = part === 'front';
  return (
    <g>
      {showMain && (
        <path
          d={runner.path}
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
          fill="none"
          stroke={theme.vine}
          strokeWidth={runner.stemWidth}
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

/** Small white butterfly perched on top of a rose, wings upright
 * with dark eye dots. It occasionally relocates to another rose,
 * gliding over about a second. Never exported. */
function Butterfly({ scene, theme, perchIndex }: {
  scene: Scene;
  theme: BackgroundTheme;
  perchIndex: number;
}) {
  if (!scene.butterfly || scene.butterfly.perches.length === 0) return null;
  const b = scene.butterfly;
  const perch = b.perches[perchIndex % b.perches.length];
  const wing = theme.id === 'paper' ? '#141414' : '#ffffff';
  const eye = theme.id === 'paper' ? '#ffffff' : '#141414';
  return (
    <g aria-hidden="true" data-export-ignore="true">
      <g
        style={{
          transform: `translate(${f(perch.x)}px, ${f(perch.y)}px) scale(${b.scale})`,
          transition: 'transform 1400ms ease-in-out',
        }}
      >
        <g className="butterfly-perch">
          {/* Upright wings, folded up like a resting butterfly. */}
          <path d="M 0 0 C -4 -26, -20 -40, -27 -34 C -33 -28, -22 -6, -3 3 Z" fill={wing} />
          <path d="M 0 0 C 4 -26, 20 -40, 27 -34 C 33 -28, 22 -6, 3 3 Z" fill={wing} />
          <circle cx="-17" cy="-24" r="3.4" fill={eye} />
          <circle cx="17" cy="-24" r="3.4" fill={eye} />
          <ellipse cx="0" cy="-6" rx="3" ry="15" fill={wing} />
          <path d="M -1 -20 C -7 -30, -12 -34, -17 -36 M 1 -20 C 7 -30, 12 -34, 17 -36" fill="none" stroke={wing} strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}

export const BloomScene = forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, stillIds, displayText, viewBox, fit, exportFit, caretStill, ambientPhase, ambientCycle, perchIndex },
  ref,
) {
  // Removal is instant and simultaneous: pruned or deleted growth is
  // simply not rendered. There are no ghosts, falls or fades.
  const livePlants = scene.plants.filter((plant) => !prunedIds.has(plant.id));
  const liveRunners = scene.runners.filter((runner) => !prunedIds.has(runner.id));
  const liveTails = scene.tails.filter((tail) => !prunedIds.has(tail.id));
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
              fill="none"
              stroke={theme.vine}
              strokeWidth={tail.stemWidth}
              strokeLinecap="round"
            />
          ))}
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-main`} runner={runner} theme={theme} part="main" animate={!stillIds.has(runner.id)} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} layer="back" animate={!stillIds.has(plant.id)} ambientPhase={ambientPhase} />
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
            <Runner key={`${runner.id}-front`} runner={runner} theme={theme} part="front" animate={!stillIds.has(runner.id)} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-front`} plant={plant} theme={theme} layer="front" animate={!stillIds.has(plant.id)} ambientPhase={ambientPhase} />
          ))}
        </g>
        {/* Ambient extra roses and falling drops. Both are idle-only
            life and are excluded from exports. */}
        <g aria-hidden="true" data-export-ignore="true">
          {scene.ambientHeads.map((head) => (
            <Flower
              key={head.id}
              flower={head.flower}
              theme={theme}
              direction={head.direction}
              animate={false}
              ambientPhase={ambientPhase}
              ambientExtra
            />
          ))}
          {(ambientPhase === 'bloom' || ambientPhase === 'wither') && scene.ambient.map((drop) => (
            <path
              key={`${ambientCycle}-${ambientPhase}-${drop.id}`}
              className="ambient-drop"
              style={{
                animationDelay: `${drop.delay}s`,
                animationDuration: `${drop.duration}s`,
                ['--drop-drift' as string]: `${drop.drift}px`,
              }}
              d={`M ${f(drop.x)} ${f(drop.y - drop.size)} C ${f(drop.x + drop.size * 0.62)} ${f(drop.y + drop.size * 0.2)}, ${f(drop.x + drop.size * 0.4)} ${f(drop.y + drop.size)}, ${f(drop.x)} ${f(drop.y + drop.size)} C ${f(drop.x - drop.size * 0.4)} ${f(drop.y + drop.size)}, ${f(drop.x - drop.size * 0.62)} ${f(drop.y + drop.size * 0.2)}, ${f(drop.x)} ${f(drop.y - drop.size)} Z`}
              fill={theme.flower}
            />
          ))}
        </g>
        {/* Tall white caret after the last letter, dead centre when empty.
            Hard blink, steady under reduced motion, never exported. */}
        <rect
          aria-hidden="true"
          data-export-ignore="true"
          className={caretStill ? 'stage-caret still' : 'stage-caret'}
          x={f(caretX)}
          y={f(-ASCENDER * 1.06)}
          width="4.2"
          height={f(ASCENDER * 1.06)}
          fill={theme.text}
        />
        <Butterfly scene={scene} theme={theme} perchIndex={perchIndex} />
      </g>
    </svg>
  );
});
