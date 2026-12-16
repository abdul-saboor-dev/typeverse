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

export interface PetalBurst {
  id: string;
  x: number;
  y: number;
  rotation: number;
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
  /** Pointer position normalised to -1..1, for a subtle garden lean. */
  lean: { x: number; y: number };
  pulsedPlantId: string | null;
  petalBursts: PetalBurst[];
  /** The stage caret is the visible face of the hidden typing input. */
  caretFocused: boolean;
  /** Reduced motion: caret stays steady instead of blinking. */
  caretStill: boolean;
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
          {/* Five petal folds around the centre, so the head reads as a
              rose opening rather than a scalloped disc. */}
          <g fill={shadeFill} opacity="0.34">
            {[0, 1, 2, 3, 4].map((i) => {
              const angle = (i / 5) * Math.PI * 2 + 0.5;
              const px = Math.cos(angle) * radius * 0.44;
              const py = Math.sin(angle) * radius * 0.44;
              return (
                <path
                  key={i}
                  d={`M ${f(px)} ${f(py)} q ${f(radius * 0.3)} ${f(-radius * 0.34)} ${f(radius * 0.52)} ${f(radius * 0.02)} q ${f(-radius * 0.3)} ${f(radius * 0.3)} ${f(-radius * 0.52)} ${f(-radius * 0.02)} Z`}
                  transform={`rotate(${f((angle * 180) / Math.PI + 90)} ${f(px)} ${f(py)})`}
                />
              );
            })}
          </g>
          <g fill="none" stroke={theme.flowerInner} strokeLinecap="round">
            <path d={innerArc(radius * 0.62, -48, 190, -radius * 0.08, radius * 0.06)} strokeWidth={Math.max(1.9, radius * 0.06)} opacity="0.62" />
            <path d={innerArc(radius * 0.42, 118, 178, radius * 0.06, -radius * 0.05)} strokeWidth={Math.max(1.7, radius * 0.052)} opacity="0.55" />
            <path d={innerArc(radius * 0.22, -142, 205, -radius * 0.03, radius * 0.02)} strokeWidth={Math.max(1.5, radius * 0.046)} opacity="0.6" />
            <path d={innerArc(radius * 0.1, 20, 240, radius * 0.02, -radius * 0.01)} strokeWidth={Math.max(1.3, radius * 0.04)} opacity="0.5" />
          </g>
          <circle cx={f(radius * 0.02)} cy={f(-radius * 0.01)} r={f(Math.max(2.2, radius * 0.07))} fill={theme.flowerInner} opacity="0.55" />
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
        <path d={`M ${f(l * 0.006)} ${f(-l * 0.18)} C ${f(-w * 0.3)} ${f(-l * 0.24)}, ${f(-w * 0.5)} ${f(-l * 0.34)}, ${f(-w * 0.6)} ${f(-l * 0.46)}`} />
        <path d={`M ${f(l * 0.032)} ${f(-l * 0.72)} C ${f(w * 0.26)} ${f(-l * 0.76)}, ${f(w * 0.38)} ${f(-l * 0.84)}, ${f(w * 0.42)} ${f(-l * 0.92)}`} />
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

function SeedPod({ plant, theme, animate }: { plant: PlantSystem; theme: BackgroundTheme; animate: boolean }) {
  if (!plant.seedPod) return null;
  const pod = plant.seedPod;
  const l = pod.length;
  return (
    <g transform={`translate(${f(pod.x)} ${f(pod.y)}) rotate(${f(pod.rotation)})`}>
      <g className={animate ? 'flower-grow' : undefined} style={animate ? { animationDelay: `${pod.delay}ms`, transformOrigin: '50% 0%' } : undefined}>
        <path
          d={`M 0 ${f(-l * 0.5)} C ${f(l * 0.3)} ${f(-l * 0.28)}, ${f(l * 0.34)} ${f(l * 0.22)}, 0 ${f(l * 0.52)} C ${f(-l * 0.34)} ${f(l * 0.22)}, ${f(-l * 0.3)} ${f(-l * 0.28)}, 0 ${f(-l * 0.5)} Z`}
          fill={theme.leafShade}
        />
        <path d={`M 0 ${f(-l * 0.44)} C ${f(l * 0.05)} ${f(-l * 0.1)}, ${f(l * 0.05)} ${f(l * 0.18)}, 0 ${f(l * 0.46)}`} fill="none" stroke={theme.leaf} strokeWidth={Math.max(1.4, l * 0.04)} strokeLinecap="round" opacity="0.8" />
        {[-0.22, 0, 0.22].map((t) => (
          <circle key={t} cx={f(l * 0.13)} cy={f(l * t)} r={f(Math.max(1.8, l * 0.045))} fill={theme.flowerInner} opacity="0.75" />
        ))}
      </g>
    </g>
  );
}

function PlantLayer({ plant, theme, layer, mode, pulsed = false }: {
  plant: PlantSystem;
  theme: BackgroundTheme;
  layer: 'back' | 'front' | 'all';
  mode: PlantMode;
  pulsed?: boolean;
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
              <g className={pulsed ? 'flower-pulse' : undefined} style={pulsed ? { transformOrigin: `${plant.flower.x}px ${plant.flower.y}px` } : undefined}>
                <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} phase={plant.phase} swayDuration={plant.swayDuration} />
              </g>
            )}
            {plant.bud && <Bud bud={plant.bud} theme={theme} direction={plant.direction} animate={animate} />}
            {plant.companionBud?.layer === 'back' && (
              <Bud bud={plant.companionBud} theme={theme} direction={plant.direction} animate={animate} />
            )}
            {plant.seedPodStemPath && (
              <path d={plant.seedPodStemPath} pathLength={1} className={animate ? 'companion-draw' : undefined} fill="none" stroke={theme.stem} strokeWidth={plant.stemWidth * 0.66} strokeLinecap="round" opacity={plant.stemOpacity * 0.9} />
            )}
            <SeedPod plant={plant} theme={theme} animate={animate} />
            {plant.dew.map((drop, i) => (
              <g key={i} className={animate ? 'dew-in' : undefined} style={animate ? { animationDelay: `${drop.delay}ms` } : undefined}>
                <circle cx={f(drop.x)} cy={f(drop.y)} r={f(drop.radius)} fill={theme.dew} opacity="0.5" />
                <circle cx={f(drop.x - drop.radius * 0.34)} cy={f(drop.y - drop.radius * 0.38)} r={f(drop.radius * 0.34)} fill="#ffffff" opacity="0.85" />
              </g>
            ))}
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
              <g className={pulsed ? 'flower-pulse' : undefined} style={pulsed ? { transformOrigin: `${plant.flower.x}px ${plant.flower.y}px` } : undefined}>
                <Flower flower={plant.flower} theme={theme} direction={plant.direction} animate={animate} phase={plant.phase} swayDuration={plant.swayDuration} />
              </g>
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

function edgeLeaf(x: number, y: number, length: number, rotation: number, fill: string, opacity: number, key: string) {
  const w = length * 0.3;
  return (
    <path
      key={key}
      d={`M 0 0 C ${f(-w)} ${f(-length * 0.3)}, ${f(-w * 0.7)} ${f(-length * 0.72)}, 0 ${f(-length)} C ${f(w * 0.7)} ${f(-length * 0.72)}, ${f(w)} ${f(-length * 0.3)}, 0 0 Z`}
      fill={fill}
      opacity={opacity}
      transform={`translate(${f(x)} ${f(y)}) rotate(${f(rotation)})`}
    />
  );
}

/** Each background is a place: forest edge, printed paper, lit stage. */
function Environment({ theme, viewBox }: { theme: BackgroundTheme; viewBox: StageViewBox }) {
  const { x, y, width, height } = viewBox;
  if (theme.environment === 'forest-edge') {
    const leaves = [];
    for (let i = 0; i < 7; i += 1) {
      leaves.push(edgeLeaf(x - width * 0.02 + i * width * 0.035, y + height * 1.02, height * (0.22 + (i % 3) * 0.06), -38 + i * 13, theme.silhouette, 0.34, `fl-${i}`));
      leaves.push(edgeLeaf(x + width * 1.02 - i * width * 0.035, y + height * 1.02, height * (0.21 + ((i + 1) % 3) * 0.065), 38 - i * 13, theme.silhouette, 0.34, `fr-${i}`));
      leaves.push(edgeLeaf(x + i * width * 0.16, y - height * 0.03, height * (0.13 + (i % 2) * 0.045), 168 - i * 9, theme.silhouette, 0.22, `ft-${i}`));
    }
    return <g aria-hidden="true">{leaves}</g>;
  }
  if (theme.environment === 'paper-print') {
    const inset = Math.min(width, height) * 0.026;
    return (
      <g aria-hidden="true" fill="none" stroke={theme.frame}>
        <rect x={x + inset} y={y + inset} width={width - inset * 2} height={height - inset * 2} strokeWidth="1.6" />
        <rect x={x + inset + 7} y={y + inset + 7} width={width - inset * 2 - 14} height={height - inset * 2 - 14} strokeWidth="0.8" opacity="0.7" />
        {[
          [x + inset + 26, y + inset + 58, -24],
          [x + width - inset - 26, y + inset + 58, 24],
          [x + inset + 26, y + height - inset - 58, 204],
          [x + width - inset - 26, y + height - inset - 58, 156],
        ].map(([cx, cy, rot], i) => (
          <g key={i} transform={`translate(${f(cx)} ${f(cy)}) rotate(${rot})`} stroke={theme.leafShade} opacity="0.38">
            <path d="M 0 34 C 2 10, 2 -14, 0 -38" strokeWidth="2" />
            <path d="M 0 8 C -16 2, -24 -8, -26 -22 C -12 -20, -3 -10, 0 8 Z" fill={theme.leaf} stroke="none" opacity="0.5" />
            <path d="M 0 -8 C 16 -14, 24 -24, 26 -38 C 12 -36, 3 -26, 0 -8 Z" fill={theme.leaf} stroke="none" opacity="0.5" />
            <circle cx="0" cy="-46" r="7" fill={theme.flower} stroke="none" opacity="0.65" />
          </g>
        ))}
      </g>
    );
  }
  return (
    <g aria-hidden="true">
      <polygon
        points={`${f(x + width * 0.42)},${f(y - height * 0.05)} ${f(x + width * 0.58)},${f(y - height * 0.05)} ${f(x + width * 0.86)},${f(y + height * 0.92)} ${f(x + width * 0.14)},${f(y + height * 0.92)}`}
        fill="url(#typeverse-spotlight)"
      />
      <ellipse cx={f(x + width / 2)} cy={f(y + height * 0.9)} rx={f(width * 0.36)} ry={f(height * 0.055)} fill={theme.glow} opacity="0.5" />
    </g>
  );
}

function Butterfly({ scene, theme }: { scene: Scene; theme: BackgroundTheme }) {
  if (!scene.butterfly) return null;
  const b = scene.butterfly;
  return (
    <g aria-hidden="true" data-export-ignore="true" opacity="0">
      <animate attributeName="opacity" values="0;0;0.95;0.95;0" keyTimes="0;0.06;0.14;0.86;1" dur={`${b.duration}s`} begin={`${b.delay}s`} repeatCount="indefinite" />
      <g>
        <animateMotion dur={`${b.duration}s`} begin={`${b.delay}s`} repeatCount="indefinite" path={b.path} rotate="auto" />
        <g transform={`scale(${b.scale})`}>
          <g className="butterfly-wing-left">
            <path d="M 0 0 C -16 -18, -34 -16, -32 -2 C -30 10, -14 10, 0 2 Z" fill={theme.flower} opacity="0.92" />
            <path d="M 0 3 C -12 6, -20 16, -14 22 C -7 27, -1 14, 0 5 Z" fill={theme.flowerShade} opacity="0.9" />
          </g>
          <g className="butterfly-wing-right">
            <path d="M 0 0 C 16 -18, 34 -16, 32 -2 C 30 10, 14 10, 0 2 Z" fill={theme.flower} opacity="0.92" />
            <path d="M 0 3 C 12 6, 20 16, 14 22 C 7 27, 1 14, 0 5 Z" fill={theme.flowerShade} opacity="0.9" />
          </g>
          <ellipse cx="0" cy="4" rx="3" ry="13" fill={theme.text} opacity="0.85" />
        </g>
      </g>
    </g>
  );
}

export const BloomScene = forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, fallingIds, withering, displayText, viewBox, fit, exportFit, lean, pulsedPlantId, petalBursts, caretFocused, caretStill },
  ref,
) {
  const livePlants = scene.plants.filter((plant) => !prunedIds.has(plant.id));
  const fallingPlants = scene.plants.filter((plant) => fallingIds.has(plant.id));
  const liveRunners = scene.runners.filter((runner) => !prunedIds.has(runner.id));
  const fallingRunners = scene.runners.filter((runner) => fallingIds.has(runner.id));
  const lastAnchor = scene.anchors[scene.anchors.length - 1];
  const caretX = lastAnchor
    ? lastAnchor.x + lastAnchor.width / 2 + 22
    : (scene.bounds.minX + scene.bounds.maxX) / 2;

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
        <linearGradient id="typeverse-spotlight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.glow} stopOpacity="0.55" />
          <stop offset="100%" stopColor={theme.glow} stopOpacity="0.02" />
        </linearGradient>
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
      <Environment theme={theme} viewBox={viewBox} />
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
       <g
          className="garden-lean"
          style={{ transform: `translate(${lean.x * 7}px, ${lean.y * 4}px) rotate(${lean.x * 0.55}deg)` }}
        >
        <g aria-hidden="true">
          {scene.distantLeaves.map((leaf) => (
            <g key={leaf.id} transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation)})`} opacity={leaf.opacity}>
              <g className="leaf-flutter" style={{ animationDuration: `${leaf.flutterDuration}s`, animationDelay: `${-leaf.phase}s` }}>
                <LeafShape length={leaf.length} width={leaf.width} theme={theme} shade={1} />
              </g>
            </g>
          ))}
        </g>
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-main`} runner={runner} theme={theme} animate part="main" />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} layer="back" mode="normal" pulsed={plant.id === pulsedPlantId} />
          ))}
        </g>
        <text
          className="scene-text"
          fill={theme.text}
          fontFamily="Fraunces, Georgia, 'Times New Roman', serif"
          fontSize={scene.fontSize}
          fontWeight="640"
          letterSpacing="-0.012em"
          style={{ fontVariationSettings: "'opsz' 144, 'SOFT' 24" }}
        >
          {scene.anchors.map((anchor) => (
            <tspan
              key={`${anchor.index}-${anchor.char}`}
              className="glyph-enter"
              x={anchor.x}
              y={anchor.y}
              textAnchor="middle"
              style={{ '--glyph-y': `${anchor.baselineOffset}px`, '--glyph-rot': `${anchor.rotation}deg` } as React.CSSProperties}
            >
              {anchor.char === ' ' ? '\u00A0' : anchor.char}
            </tspan>
          ))}
        </text>
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-front`} runner={runner} theme={theme} animate part="front" />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-front`} plant={plant} theme={theme} layer="front" mode="normal" pulsed={plant.id === pulsedPlantId} />
          ))}
        </g>
        {/* Blinking caret after the word, centred on the empty stage.
            Accent coloured so it reads as an invitation, not a glyph. */}
        <rect
          aria-hidden="true"
          data-export-ignore="true"
          className={caretStill ? 'stage-caret still' : caretFocused ? 'stage-caret focused' : 'stage-caret'}
          x={f(caretX)}
          y="-128"
          width="8"
          height="140"
          rx="4"
          fill={theme.accent}
        />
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
        {/* Clean cut stubs stay where pruning happened, until undo. */}
        <g aria-hidden="true">
          {scene.plants.filter((plant) => prunedIds.has(plant.id) && !fallingIds.has(plant.id)).map((plant) => {
            const stubY = plant.direction * 26;
            return (
              <g key={`stub-${plant.id}`} transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
                <path d={`M 0 0 C ${f(plant.direction * 3)} ${f(stubY * 0.5)}, ${f(-plant.direction * 2)} ${f(stubY * 0.8)}, 0 ${f(stubY)}`} fill="none" stroke={theme.stem} strokeWidth={plant.stemWidth} strokeLinecap="round" opacity="0.9" />
                <ellipse cx="0" cy={f(stubY)} rx={f(plant.stemWidth * 1.15)} ry={f(plant.stemWidth * 0.62)} fill={theme.dew} opacity="0.9" />
              </g>
            );
          })}
        </g>
        <g aria-hidden="true" data-export-ignore="true">
          {scene.ambientPetals.map((petal) => (
            <path
              key={petal.id}
              className="ambient-petal"
              d={`M 0 ${f(-petal.size * 0.5)} C ${f(petal.size * 0.42)} ${f(-petal.size * 0.2)}, ${f(petal.size * 0.4)} ${f(petal.size * 0.3)}, 0 ${f(petal.size * 0.55)} C ${f(-petal.size * 0.4)} ${f(petal.size * 0.3)}, ${f(-petal.size * 0.42)} ${f(-petal.size * 0.2)}, 0 ${f(-petal.size * 0.5)} Z`}
              fill={theme.flower}
              opacity="0"
              transform={`translate(${f(petal.x)} ${f(petal.y)}) rotate(${f(petal.rotation)})`}
              style={{ animationDuration: `${petal.duration}s`, animationDelay: `${petal.delay}s` }}
            />
          ))}
          {petalBursts.map((burst) => (
            <path
              key={burst.id}
              className="petal-burst"
              d="M 0 -11 C 8 -5, 8 6, 0 12 C -8 6, -8 -5, 0 -11 Z"
              fill={theme.flower}
              transform={`translate(${f(burst.x)} ${f(burst.y)}) rotate(${f(burst.rotation)})`}
            />
          ))}
        </g>
        <Butterfly scene={scene} theme={theme} />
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
