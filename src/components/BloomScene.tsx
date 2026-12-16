import { forwardRef } from 'react';
import {
  ASCENDER,
  BIRTH_TIMING,
  caretXFor,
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
  /** Rendered glyph condense and mixed-case cap squash. */
  condense: number;
  capSquash: number;
}

/** Removed growth lingering for the fast un-grow. Rendered at the
 * fit it had when cut, excluded from exports, gone in about 150ms.
 * Each part reverses its own birth: flower to bud, leaves fold,
 * stems retract. */
export interface GhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

/** How a plant's parts move: growing in, still at final size, or
 * un-growing on removal. */
type GrowthMode = 'grow' | 'still' | 'ungrow';

interface Props {
  ghosts: GhostLayer[];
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
  /** Poster artwork carries no caret. */
  hideCaret?: boolean;
}

const f = (n: number) => n.toFixed(1);

/** Smooth scalloped rose silhouette: a quadratic spline through the
 * midpoints of uneven lobe and valley points, so every lobe is
 * rounded and no sharp point ever forms. Wider than tall, about
 * 1.2 to 1 once the flower group squashes it. */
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
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const start = mid(points[points.length - 1], points[0]);
  let path = `M ${f(start.x)} ${f(start.y)}`;
  for (let i = 0; i < points.length; i += 1) {
    const control = points[i];
    const end = mid(points[i], points[(i + 1) % points.length]);
    path += ` Q ${f(control.x)} ${f(control.y)} ${f(end.x)} ${f(end.y)}`;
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
    // Central spiral: about 1.5 turns winding out from near the
    // centre, sampled so the curve stays smooth.
    const steps = 44;
    let spiral = '';
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const angle = ((startDeg + sweepDeg * t) * Math.PI) / 180;
      const r = radius * (0.22 + 0.78 * t);
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      spiral += `${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)} `;
    }
    return spiral.trim();
  }
  const steps = 26;
  let path = '';
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = ((startDeg + sweepDeg * t) * Math.PI) / 180;
    const r = radius * (1 + 0.05 * Math.sin(angle * 5 + startDeg));
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    path += `${i === 0 ? 'M' : 'L'} ${f(x)} ${f(y)} `;
  }
  return path.trim();
}

function Flower({ flower, theme, direction, mode, ambientPhase = 'idle', ambientExtra = false }: {
  flower: FlowerSpec;
  theme: BackgroundTheme;
  direction: -1 | 1;
  mode: GrowthMode;
  ambientPhase?: AmbientPhase;
  /** Extra ambient rose: grows from nothing, shrinks away in place. */
  ambientExtra?: boolean;
}) {
  const ambientOn = ambientPhase === 'bloom' || ambientPhase === 'hold';
  const ambientScale = ambientExtra ? (ambientOn ? 1 : 0.01) : ambientOn ? 1.16 : 1;
  const ambientMs = ambientPhase === 'bloom' ? 5500 : ambientPhase === 'wither' ? 6000 : 900;
  const radius = flower.diameter / 2;
  // Broken uneven arcs only: a wavy scallop line near the edge and
  // partial spiral arcs winding in. Never complete rings.
  const arcs = flower.contours;
  return (
    <g transform={`translate(${f(flower.x)} ${f(flower.y)}) rotate(${f(flower.rotation)}) scale(1 ${f(flower.squash)})`}>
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
      {/* The rose is the only slow element: it blooms from a bud dot
          at the stem tip with a spring overshoot, no fade or
          rotation. On removal it shrinks back to that bud. */}
      <g
        className={mode === 'grow' ? 'flower-grow' : mode === 'ungrow' ? 'flower-ungrow' : undefined}
        style={{
          transformOrigin: direction === -1 ? '50% 100%' : '50% 0%',
          animationDelay: mode === 'grow' && flower.delay ? `${flower.delay}ms` : undefined,
        }}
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
              className={mode === 'grow' ? 'contour-in' : mode === 'ungrow' ? 'contour-out' : undefined}
              style={mode === 'grow' ? { animationDelay: `${flower.delay + BIRTH_TIMING.contourDelayMs + i * BIRTH_TIMING.contourStaggerMs}ms` } : undefined}
              d={innerArc(radius * arc.r, arc.start, arc.sweep, radius * arc.cx, radius * arc.cy, arc.wavy)}
              strokeWidth={Math.max(1.05, radius * 0.032)}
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
  // Slender lanceolate blade, about a third as wide as long,
  // widest below the middle with a pointed curved tip. The broad
  // tulip blade covered counters; this one stays in negative space.
  const w = l * 0.15;
  return (
    <>
      {/* Flat vine colour with one hairline centre vein cut in the
          stage colour, so no extra navy hue enters the palette. */}
      <path
        d={`M 0 0 C ${f(-w * 0.95)} ${f(-l * 0.16)}, ${f(-w * 1.05)} ${f(-l * 0.42)}, ${f(-w * 0.55)} ${f(-l * 0.76)} C ${f(-w * 0.3)} ${f(-l * 0.92)}, ${f(-w * 0.08)} ${f(-l * 0.97)}, ${f(w * 0.22)} ${f(-l)} C ${f(w * 0.34)} ${f(-l * 0.9)}, ${f(w * 0.55)} ${f(-l * 0.74)}, ${f(w * 0.92)} ${f(-l * 0.44)} C ${f(w * 1.0)} ${f(-l * 0.2)}, ${f(w * 0.8)} ${f(-l * 0.06)}, 0 0 Z`}
        fill={theme.vine}
      />
      <path
        d={`M 0 ${f(-l * 0.08)} C ${f(l * 0.02)} ${f(-l * 0.38)}, ${f(l * 0.045)} ${f(-l * 0.68)}, ${f(l * 0.055)} ${f(-l * 0.92)}`}
        fill="none"
        stroke={theme.page}
        strokeWidth={Math.max(0.5, l * 0.009)}
        strokeLinecap="round"
      />
    </>
  );
}

function Leaf({ leaf, theme, mode = 'still' }: {
  leaf: LeafSpec;
  theme: BackgroundTheme;
  mode?: GrowthMode;
}) {
  // Leaves unfold from their attachment on the stem with a small
  // stagger, complete within about 250ms of the keystroke, and
  // fold back to the attachment when the plant is removed.
  return (
    <g transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.rotation)})`}>
      <g
        className={mode === 'grow' ? 'leaf-grow' : mode === 'ungrow' ? 'leaf-ungrow' : undefined}
        style={mode === 'grow' ? { animationDelay: `${leaf.delay}ms` } : undefined}
      >
        <LeafShape length={leaf.length} theme={theme} />
      </g>
    </g>
  );
}

function Bud({ bud, theme, direction, mode }: {
  bud: BudSpec;
  theme: BackgroundTheme;
  direction: -1 | 1;
  mode: GrowthMode;
}) {
  const l = bud.length;
  return (
    <g transform={`translate(${f(bud.x)} ${f(bud.y)}) rotate(${f(bud.rotation)})`}>
      <g
        className={mode === 'grow' ? 'flower-grow' : mode === 'ungrow' ? 'flower-ungrow' : undefined}
        style={{ transformOrigin: direction === -1 ? '50% 100%' : '50% 0%' }}
      >
        {/* Plain bud: small scalloped teardrop, no contours. */}
        <path
          d={`M ${f(l * 0.04)} ${f(l * 0.36)} C ${f(-l * 0.46)} ${f(l * 0.12)}, ${f(-l * 0.48)} ${f(-l * 0.14)}, ${f(-l * 0.34)} ${f(-l * 0.36)} C ${f(-l * 0.26)} ${f(-l * 0.55)}, ${f(-l * 0.08)} ${f(-l * 0.42)}, ${f(l * 0.07)} ${f(-l * 0.64)} C ${f(l * 0.14)} ${f(-l * 0.46)}, ${f(l * 0.24)} ${f(-l * 0.5)}, ${f(l * 0.29)} ${f(-l * 0.3)} C ${f(l * 0.36)} ${f(-l * 0.1)}, ${f(l * 0.32)} ${f(l * 0.16)}, ${f(l * 0.04)} ${f(l * 0.36)} Z`}
          fill={theme.flower}
        />
      </g>
    </g>
  );
}

function PlantLayer({ plant, theme, layer, mode, ambientPhase }: {
  plant: PlantSystem;
  theme: BackgroundTheme;
  layer: 'back' | 'front';
  mode: GrowthMode;
  ambientPhase: AmbientPhase;
}) {
  const showBack = layer === 'back';
  const showFront = layer === 'front';
  const stemClass = mode === 'grow' ? 'stem-draw' : mode === 'ungrow' ? 'stem-retract' : undefined;
  return (
    <g data-growth-id={plant.id} transform={`translate(${f(plant.base.x)} ${f(plant.base.y)})`}>
      <g
        className="plant-sway"
        style={{
          animationDuration: `${plant.swayDuration}s`,
          animationDelay: `${-plant.phase}s`,
        }}
      >
        {showBack && (
          <>
            {/* Stems draw along their path over about 190ms, fast
                enough to look complete almost immediately, slow
                enough to feel grown rather than pasted. */}
            <path
              className={stemClass}
              pathLength={1}
              d={plant.stemPath}
              fill="none"
              stroke={theme.vine}
              strokeWidth={plant.stemWidth}
              strokeLinecap="round"
            />
            {plant.branchPaths.map((branch, i) => (
              <path
                key={`branch-${i}`}
                className={stemClass}
                pathLength={1}
                d={branch}
                fill="none"
                stroke={theme.vine}
                strokeWidth={plant.stemWidth * 0.78}
                strokeLinecap="round"
              />
            ))}
            {plant.tendrilPaths.map((tendril, i) => (
              <path
                key={i}
                className={stemClass}
                pathLength={1}
                d={tendril}
                fill="none"
                stroke={theme.vine}
                strokeWidth={plant.stemWidth * 0.78}
                strokeLinecap="round"
              />
            ))}
            {plant.tipDot && (
              <circle cx={f(plant.tipDot.x)} cy={f(plant.tipDot.y)} r="4.2" fill={theme.vine} />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'back').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} mode={mode} />
            ))}
            {plant.flower?.layer === 'back' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} />
            )}
            {plant.bud?.layer === 'back' && <Bud bud={plant.bud} theme={theme} direction={plant.direction} mode={mode} />}
            {plant.extraHeads.filter((head) => head.layer === 'back').map((head, i) => (
              <Flower key={`extra-back-${i}`} flower={head} theme={theme} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} />
            ))}
          </>
        )}
        {showFront && (
          <>
            {plant.stemFrontPath && (
              <path
                className={stemClass}
                pathLength={1}
                d={plant.stemFrontPath}
                fill="none"
                stroke={theme.vine}
                strokeWidth={plant.stemWidth}
                strokeLinecap="round"
              />
            )}
            {plant.leaves.filter((leaf) => leaf.layer === 'front').map((leaf) => (
              <Leaf key={leaf.id} leaf={leaf} theme={theme} mode={mode} />
            ))}
            {plant.flower?.layer === 'front' && (
              <Flower flower={plant.flower} theme={theme} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} />
            )}
            {plant.bud?.layer === 'front' && (
              <Bud bud={plant.bud} theme={theme} direction={plant.direction} mode={mode} />
            )}
            {plant.extraHeads.filter((head) => head.layer === 'front').map((head, i) => (
              <Flower key={`extra-front-${i}`} flower={head} theme={theme} direction={plant.direction} mode={mode} ambientPhase={ambientPhase} />
            ))}
          </>
        )}
      </g>
    </g>
  );
}

function RunnerNodeMark({ node, theme, mode }: { node: RunnerNode; theme: BackgroundTheme; mode: GrowthMode }) {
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
        mode={mode}
      />
    );
  }
  return (
    <Leaf
      mode={mode}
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

function Runner({ runner, theme, part, mode }: {
  runner: RunnerSegment;
  theme: BackgroundTheme;
  part: 'main' | 'front';
  mode: GrowthMode;
}) {
  const showMain = part === 'main';
  const showFront = part === 'front';
  const stemClass = mode === 'grow' ? 'stem-draw' : mode === 'ungrow' ? 'stem-retract' : undefined;
  return (
    <g>
      {showMain && (
        <path
          data-growth-id={runner.id}
          className={stemClass}
          pathLength={1}
          d={runner.path}
          fill="none"
          stroke={theme.vine}
          strokeWidth={runner.stemWidth}
          strokeLinecap="round"
        />
      )}
      {showMain && runner.nodes.map((node) => (
        <RunnerNodeMark key={node.id} node={node} theme={theme} mode={mode} />
      ))}
      {showFront && runner.frontPath && (
        <path
          className={stemClass}
          pathLength={1}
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
  const wing = theme.text;
  const eye = theme.page;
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
  { scene, theme, prunedIds, stillIds, ghosts, displayText, viewBox, fit, exportFit, caretStill, ambientPhase, ambientCycle, perchIndex, hideCaret },
  ref,
) {
  // The letter and recentring are instant on removal. The removed
  // plant alone lingers about 150ms un-growing: flower to bud,
  // leaves fold, stems retract. No fade, droop, fall or stagger.
  const livePlants = scene.plants.filter((plant) => !prunedIds.has(plant.id));
  const liveRunners = scene.runners.filter((runner) => !prunedIds.has(runner.id));
  const liveLinks = scene.links.filter((link) => !prunedIds.has(link.id));
  const liveTails = scene.tails.filter((tail) => !prunedIds.has(tail.id));
  const caretX = caretXFor(scene);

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
              data-growth-id={tail.id}
              className={!stillIds.has(tail.id) ? 'stem-draw' : undefined}
              pathLength={1}
              d={tail.path}
              fill="none"
              stroke={theme.vine}
              strokeWidth={tail.stemWidth}
              strokeLinecap="round"
            />
          ))}
          {liveLinks.map((link) => (
            <path
              key={link.id}
              data-growth-id={link.id}
              className={!stillIds.has(link.id) ? 'stem-draw' : undefined}
              pathLength={1}
              d={link.path}
              fill="none"
              stroke={theme.vine}
              strokeWidth={link.stemWidth}
              strokeLinecap="round"
            />
          ))}
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-main`} runner={runner} theme={theme} part="main" mode={stillIds.has(runner.id) ? 'still' : 'grow'} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-back`} plant={plant} theme={theme} layer="back" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} />
          ))}
        </g>
        {/* One text element per glyph so uppercase can squash
            vertically in mixed case while lowercase keeps the
            tall Didone x-height. Condense transitions with the
            recentring glide, never a scale jump. */}
        {scene.anchors.map((anchor) => {
          const isCap = /[A-Z0-9]/.test(anchor.char);
          const glyphY = isCap ? fit.capSquash : 1;
          return (
            <text
              key={`${anchor.index}-${anchor.char}`}
              className="scene-text"
              fill={theme.text}
              fontFamily="'Playfair Display', Didot, 'Bodoni MT', Georgia, serif"
              fontSize={scene.fontSize}
              fontWeight="400"
              textAnchor="middle"
              style={{
                transform: `translate(${f(anchor.x)}px, ${f(anchor.y)}px) scale(${fit.condense}, ${glyphY})`,
                transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)',
              }}
            >
              {anchor.char === ' ' ? '\u00A0' : anchor.char}
            </text>
          );
        })}
        <g aria-hidden="true">
          {liveRunners.map((runner) => (
            <Runner key={`${runner.id}-front`} runner={runner} theme={theme} part="front" mode={stillIds.has(runner.id) ? 'still' : 'grow'} />
          ))}
          {livePlants.map((plant) => (
            <PlantLayer key={`${plant.id}-front`} plant={plant} theme={theme} layer="front" mode={stillIds.has(plant.id) ? 'still' : 'grow'} ambientPhase={ambientPhase} />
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
              mode="still"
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
        <Butterfly scene={scene} theme={theme} perchIndex={perchIndex} />
      </g>
      {/* Un-grow ghosts: removed growth at the fit it was cut from,
          reversing its birth over about 150ms. Never exported,
          never interactive. */}
      {ghosts.map((ghost) => (
        <g
          key={ghost.key}
          aria-hidden="true"
          data-export-ignore="true"
          data-ghost="true"
          transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}
        >
          <g>
            {ghost.scene.tails.filter((tail) => ghost.ids.has(tail.id)).map((tail) => (
              <path
                key={tail.id}
                className="stem-retract"
                pathLength={1}
                d={tail.path}
                fill="none"
                stroke={theme.vine}
                strokeWidth={tail.stemWidth}
                strokeLinecap="round"
              />
            ))}
            {ghost.scene.links.filter((link) => ghost.ids.has(link.id)).map((link) => (
              <path
                key={link.id}
                className="stem-retract"
                pathLength={1}
                d={link.path}
                fill="none"
                stroke={theme.vine}
                strokeWidth={link.stemWidth}
                strokeLinecap="round"
              />
            ))}
            {ghost.scene.runners.filter((runner) => ghost.ids.has(runner.id)).map((runner) => (
              <Runner key={`${runner.id}-ghost`} runner={runner} theme={theme} part="main" mode="ungrow" />
            ))}
            {ghost.scene.plants.filter((plant) => ghost.ids.has(plant.id)).map((plant) => (
              <PlantLayer key={`${plant.id}-ghost-back`} plant={plant} theme={theme} layer="back" mode="ungrow" ambientPhase="idle" />
            ))}
            {ghost.scene.runners.filter((runner) => ghost.ids.has(runner.id)).map((runner) => (
              <Runner key={`${runner.id}-ghost-front`} runner={runner} theme={theme} part="front" mode="ungrow" />
            ))}
            {ghost.scene.plants.filter((plant) => ghost.ids.has(plant.id)).map((plant) => (
              <PlantLayer key={`${plant.id}-ghost-front`} plant={plant} theme={theme} layer="front" mode="ungrow" ambientPhase="idle" />
            ))}
          </g>
        </g>
      ))}
      {/* Tall white caret after the last letter, dead centre when
          empty. Rendered last, above artwork and un-grow ghosts, so
          it is visible in every settled frame outside its blink.
          Hard blink, steady under reduced motion, never exported. */}
      {!hideCaret && (
      <g
        aria-hidden="true"
        data-export-ignore="true"
        className="scene-fit"
        style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
      >
        <rect
          className={caretStill ? 'stage-caret still' : 'stage-caret'}
          x={f(caretX)}
          y={f(-ASCENDER)}
          width="3.5"
          height={f(ASCENDER)}
          fill={theme.text}
        />
      </g>
      )}
    </svg>
  );
});
