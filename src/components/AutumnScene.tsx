import { forwardRef, memo, useEffect, useId, useMemo, useRef } from 'react';
import { glyphRuns } from '../engine/scene';
import {
  ambientSquirrelAt, fallingLeafPose, squirrelPlan, squirrelPoseAt,
  type AutumnCluster, type AutumnLeaf, type AutumnProp,
  type AutumnScene as Scene, type FallingLeaf, type LeafKind,
} from '../engine/autumn';
import {
  isLightColour, relativeLuminance, themedForest,
  type BackgroundMode, type BackgroundTheme, type ThemedForest,
} from '../themes/backgrounds';
import {
  DEFAULT_STYLE_PARAMS, crayonSaturate, crayonWidth, paintScale,
  type StyleMode, type StyleParams,
} from '../engine/styleModes';
import { TYPEFACES, type TypefaceId } from '../engine/typefaces';
import { rngFor } from '../engine/rng';
import { QUALITY_PROFILES, thinParticles, type QualityProfile } from '../engine/quality';
import type { SceneFit, StageViewBox } from './BloomScene';

/** Removed Autumn cluster lingering while its leaves crumble
 * and fall. Stage only, excluded from exports. */
export interface AutumnGhostLayer {
  key: number;
  scene: Scene;
  ids: ReadonlySet<string>;
  fit: SceneFit;
}

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  stillIds: ReadonlySet<string>;
  ghosts: AutumnGhostLayer[];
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
  /** Summoned squirrel. Stage and Poster preview only; the
   * saved Poster loop draws it on canvas instead. */
  visitor?: boolean;
  visitorKey?: number;
  birthStartIndex?: number;
  backdrop?: 'full' | 'band' | 'frame' | 'none';
  artwork?: boolean;
  decorative?: boolean;
  backdropFrame?: { top: number; height: number };
  backdropIndex?: number;
  backgroundMode?: BackgroundMode;
  quality?: QualityProfile;
  /** Ambient falling leaves and squirrel. Stage only, so
   * Poster and Export loops stay seamless; Poster preview
   * enables falling leaves through its own motion instead. */
  ambient?: boolean;
}

interface Paint {
  uid: string;
  page: string;
  text: string;
  branch: string;
  contour: string;
  /** Rust, amber, gold, crimson, ochre, held across palettes
   * with a palette tint so every stage stays pleasant. */
  tones: string[];
  deepTones: string[];
  crayonW: number;
  lightStage: boolean;
  backgroundMode: BackgroundMode;
  quality: QualityProfile;
  forest: ThemedForest;
}

const LEAF_TONES = ['#c6531d', '#e89a1e', '#e3b83a', '#b02a1c', '#c98a2e'];
const LEAF_DEEP = ['#8c3a12', '#a86a0d', '#a37f1e', '#7c1c10', '#8f5f1a'];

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
  theme: BackgroundTheme, params: StyleParams, uid: string,
  fitScale: number, quality: QualityProfile, backgroundMode: BackgroundMode,
): Paint {
  const lightStage = isLightColour(theme.page);
  return {
    uid,
    page: theme.page,
    text: relativeLuminance(theme.page) < 0.1 ? '#fff6e8' : theme.text,
    branch: crayonSaturate(mixHex(theme.leaf, '#8a5a33', 0.4)),
    contour: theme.contour,
    tones: LEAF_TONES.map((tone, i) => crayonSaturate(
      mixHex(tone, i % 2 ? theme.flower : theme.contour, lightStage ? 0.08 : 0.12),
    )),
    deepTones: LEAF_DEEP.map((tone) => crayonSaturate(tone, 0.2)),
    crayonW: crayonWidth(params.crw, fitScale),
    lightStage,
    backgroundMode,
    quality,
    forest: themedForest(theme),
  };
}

const f = (n: number) => n.toFixed(1);

/** Detailed leaf silhouettes, drawn pointing up from the stem
 * at the origin. Maple: five pointed lobes. Oak: rounded
 * lobed oval. Birch: serrated triangle. Veins ride inside. */
function leafPath(kind: LeafKind, size: number): string {
  const s = size;
  if (kind === 'maple') {
    const pts: Array<[number, number]> = [
      [0, -1], [0.14, -0.62], [0.42, -0.86], [0.4, -0.48],
      [0.78, -0.58], [0.58, -0.2], [0.86, -0.08], [0.5, 0.14],
      [0.56, 0.44], [0.2, 0.3], [0.1, 0.62], [0, 0.42],
      [-0.1, 0.62], [-0.2, 0.3], [-0.56, 0.44], [-0.5, 0.14],
      [-0.86, -0.08], [-0.58, -0.2], [-0.78, -0.58], [-0.4, -0.48],
      [-0.42, -0.86], [-0.14, -0.62],
    ];
    return `${pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${f(x * s * 0.62)} ${f(y * s * 0.62)}`).join(' ')} Z`;
  }
  if (kind === 'oak') {
    const lobes = 5;
    let path = `M 0 ${f(-s * 0.62)}`;
    for (let i = 0; i < lobes; i += 1) {
      const y0 = -s * 0.62 + (i / lobes) * s * 1.24;
      const y1 = -s * 0.62 + ((i + 1) / lobes) * s * 1.24;
      const bulge = s * (0.3 + 0.1 * Math.sin((i / lobes) * Math.PI));
      path += ` C ${f(bulge)} ${f(y0 + s * 0.04)}, ${f(bulge)} ${f(y1 - s * 0.1)}, ${f(s * 0.1)} ${f(y1)}`;
    }
    for (let i = lobes - 1; i >= 0; i -= 1) {
      const y0 = -s * 0.62 + (i / lobes) * s * 1.24;
      const y1 = -s * 0.62 + ((i + 1) / lobes) * s * 1.24;
      const bulge = s * (0.3 + 0.1 * Math.sin((i / lobes) * Math.PI));
      path += ` C ${f(-bulge)} ${f(y1 - s * 0.1)}, ${f(-bulge)} ${f(y0 + s * 0.04)}, ${f(i === 0 ? 0 : -s * 0.1)} ${f(y0)}`;
    }
    return `${path} Z`;
  }
  // Birch: serrated pointed oval.
  const teeth = 7;
  let path = `M 0 ${f(-s * 0.66)}`;
  for (let i = 1; i <= teeth; i += 1) {
    const t = i / teeth;
    const y = -s * 0.66 + t * s * 1.3;
    const half = s * 0.44 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.82);
    path += ` L ${f(half)} ${f(y - s * 0.05)} L ${f(half * 0.78)} ${f(y)}`;
  }
  for (let i = teeth; i >= 1; i -= 1) {
    const t = i / teeth;
    const y = -s * 0.66 + t * s * 1.3;
    const half = s * 0.44 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.82);
    path += ` L ${f(-half * 0.78)} ${f(y)} L ${f(-half)} ${f(y - s * 0.05)}`;
  }
  return `${path} Z`;
}

function LeafShape({ kind, size, tone, paint }: {
  kind: LeafKind; size: number; tone: number; paint: Paint;
}) {
  const fill = paint.tones[tone];
  const deep = paint.deepTones[tone];
  return (
    <g data-leaf-kind={kind}>
      <path d={leafPath(kind, size)} fill={fill}
        stroke={deep} strokeWidth={Math.max(1.4, paint.crayonW * 0.34)}
        strokeLinejoin="round" />
      <path d={leafPath(kind, size)} fill={`url(#${paint.uid}-grain)`} />
      {/* Centre vein and side veins, stem below. */}
      <path d={`M 0 ${f(size * 0.78)} L 0 ${f(-size * 0.52)}`}
        stroke={deep} strokeWidth={Math.max(1.2, paint.crayonW * 0.3)}
        strokeLinecap="round" fill="none" opacity="0.85" />
      {[-0.34, -0.12, 0.12, 0.34].map((t) => (
        <path key={t}
          d={`M 0 ${f(t * size)} L ${f(size * 0.3)} ${f(t * size - size * 0.2)} M 0 ${f(t * size)} L ${f(-size * 0.3)} ${f(t * size - size * 0.2)}`}
          stroke={deep} strokeWidth={Math.max(0.9, paint.crayonW * 0.2)}
          strokeLinecap="round" fill="none" opacity="0.6" />
      ))}
      <path d={`M 0 ${f(size * 0.62)} Q ${f(size * 0.06)} ${f(size * 0.86)} ${f(size * 0.16)} ${f(size * 1.02)}`}
        stroke={paint.branch} strokeWidth={Math.max(1.4, paint.crayonW * 0.34)}
        strokeLinecap="round" fill="none" />
    </g>
  );
}

function PropShape({ prop, paint }: { prop: AutumnProp; paint: Paint }) {
  const s = prop.size;
  if (prop.kind === 'acorn') {
    return (
      <g data-prop="acorn">
        <path d={`M ${f(-s * 0.42)} ${f(-s * 0.1)} Q 0 ${f(s * 0.95)} ${f(s * 0.42)} ${f(-s * 0.1)} Q 0 ${f(s * 0.16)} ${f(-s * 0.42)} ${f(-s * 0.1)} Z`}
          fill="#a86a35" stroke="#6e421c" strokeWidth={Math.max(1.2, paint.crayonW * 0.3)} strokeLinejoin="round" />
        <path d={`M ${f(-s * 0.5)} ${f(-s * 0.12)} Q 0 ${f(-s * 0.62)} ${f(s * 0.5)} ${f(-s * 0.12)} Q 0 ${f(s * 0.08)} ${f(-s * 0.5)} ${f(-s * 0.12)} Z`}
          fill="#5d3a1e" stroke="#3d2510" strokeWidth={Math.max(1.1, paint.crayonW * 0.26)} strokeLinejoin="round" />
        {[-0.3, -0.12, 0.08, 0.28].map((t) => (
          <path key={t} d={`M ${f(t * s)} ${f(-s * 0.34)} L ${f(t * s + s * 0.08)} ${f(-s * 0.1)}`}
            stroke="#8a5a33" strokeWidth={Math.max(0.9, paint.crayonW * 0.2)} strokeLinecap="round" />
        ))}
        <path d={`M 0 ${f(-s * 0.44)} Q ${f(s * 0.14)} ${f(-s * 0.72)} ${f(s * 0.3)} ${f(-s * 0.8)}`}
          fill="none" stroke={paint.branch} strokeWidth={Math.max(1.3, paint.crayonW * 0.32)} strokeLinecap="round" />
      </g>
    );
  }
  if (prop.kind === 'pinecone') {
    const rows = [0.34, 0.5, 0.58, 0.5, 0.34];
    return (
      <g data-prop="pinecone">
        {rows.map((half, row) => {
          const y = -s * 0.55 + row * s * 0.27;
          const count = row === 0 || row === 4 ? 3 : 4;
          return Array.from({ length: count }, (_, i) => {
            const x = -half * s + (i / (count - 1)) * half * 2 * s;
            return (
              <path key={`${row}-${i}`}
                d={`M ${f(x - s * 0.17)} ${f(y)} Q ${f(x)} ${f(y + s * 0.34)} ${f(x + s * 0.17)} ${f(y)} Q ${f(x)} ${f(y - s * 0.12)} ${f(x - s * 0.17)} ${f(y)} Z`}
                fill={row % 2 ? '#6e421c' : '#8a5a33'}
                stroke="#3d2510" strokeWidth={Math.max(1, paint.crayonW * 0.24)} strokeLinejoin="round" />
            );
          });
        })}
      </g>
    );
  }
  return (
    <g data-prop="mushroom">
      <path d={`M ${f(-s * 0.16)} ${f(s * 0.55)} L ${f(-s * 0.1)} ${f(-s * 0.05)} L ${f(s * 0.1)} ${f(-s * 0.05)} L ${f(s * 0.16)} ${f(s * 0.55)} Q 0 ${f(s * 0.68)} ${f(-s * 0.16)} ${f(s * 0.55)} Z`}
        fill="#f0e2cc" stroke="#b89a72" strokeWidth={Math.max(1.1, paint.crayonW * 0.26)} strokeLinejoin="round" />
      <path d={`M ${f(-s * 0.62)} ${f(-s * 0.02)} Q 0 ${f(-s * 0.95)} ${f(s * 0.62)} ${f(-s * 0.02)} Q 0 ${f(s * 0.2)} ${f(-s * 0.62)} ${f(-s * 0.02)} Z`}
        fill="#b83a1c" stroke="#7c2410" strokeWidth={Math.max(1.2, paint.crayonW * 0.3)} strokeLinejoin="round" />
      {[[-0.3, -0.3, 0.11], [0.08, -0.48, 0.13], [0.34, -0.22, 0.09], [-0.05, -0.18, 0.08]].map(([x, y, r], i) => (
        <circle key={i} cx={f(x * s)} cy={f(y * s)} r={f(r * s)} fill="#f6ead2" opacity="0.92" />
      ))}
    </g>
  );
}

const ClusterLayer = memo(function ClusterLayer({ cluster, paint, part, mode, birthStartIndex }: {
  cluster: AutumnCluster;
  paint: Paint;
  part: 'back' | 'front';
  mode: 'grow' | 'still' | 'ungrow';
  birthStartIndex: number;
}) {
  const delay = Math.min(12, Math.max(0, cluster.characterIndex - birthStartIndex)) * 70;
  const leaves = cluster.leaves.filter((leaf) => leaf.layer === part);
  const props = cluster.props.filter((prop) => prop.layer === part);
  return (
    <g data-growth-id={cluster.id}>
      {part === 'back' && cluster.branchPaths.map((path, i) => (
        <path key={i} d={path} fill="none" stroke={paint.branch}
          strokeWidth={cluster.branchWidth * (i === 0 ? 1 : 0.62)}
          strokeLinecap="round" opacity="0.92"
          className={mode === 'grow' ? 'autumn-branch-in' : mode === 'ungrow' ? 'autumn-branch-out' : undefined}
          style={mode === 'grow' ? { animationDelay: `${delay}ms` } : undefined} />
      ))}
      {part === 'front' && cluster.branchFrontPath && (
        <path d={cluster.branchFrontPath} fill="none" stroke={paint.branch}
          strokeWidth={cluster.branchWidth * 0.72} strokeLinecap="round" opacity="0.95" />
      )}
      {leaves.map((leaf, i) => (
        <g key={i}
          transform={`translate(${f(cluster.anchor.x + leaf.x)} ${f(cluster.anchor.y + leaf.y)}) rotate(${f(leaf.rotation)})`}>
          <g className={mode === 'grow' ? 'autumn-leaf-in' : mode === 'ungrow' ? 'autumn-leaf-crumble' : 'autumn-leaf-sway'}
            style={{
              animationDelay: mode === 'grow'
                ? `${delay + leaf.delay}ms`
                : mode === 'ungrow'
                  ? `${leaf.delay * 0.4}ms`
                  : `${-leaf.phase * 5.2}s`,
              animationDuration: mode === 'still' ? `${4.6 + leaf.phase * 2.4}s` : undefined,
            }}>
            <LeafShape kind={leaf.kind} size={leaf.size} tone={leaf.tone} paint={paint} />
          </g>
        </g>
      ))}
      {props.map((prop, i) => (
        <g key={i} transform={`translate(${f(cluster.anchor.x + prop.x)} ${f(cluster.anchor.y + prop.y)}) rotate(${f(prop.rotation)})`}>
          <PropShape prop={prop} paint={paint} />
        </g>
      ))}
    </g>
  );
});

/** Squirrel: russet body, cream belly, huge curled tail,
 * ear tufts, holding an acorn when sitting. Scampers along
 * the branch line and exits the far edge. */
function SquirrelShape({ sitting }: { sitting: number }) {
  return (
    <g data-squirrel="true">
      {/* Tail curls up behind, the silhouette that reads first. */}
      <path d="M -34 18 C -78 6, -92 -52, -58 -86 C -30 -112, 8 -96, 2 -62 C -2 -38, -30 -34, -38 -14 C -42 -2, -38 10, -34 18 Z"
        fill="#a8542a" stroke="#6e3418" strokeWidth="3" strokeLinejoin="round" />
      <path d="M -52 -70 C -34 -88, -8 -84, -8 -62" fill="none" stroke="#d98a4e"
        strokeWidth="7" strokeLinecap="round" opacity="0.8" />
      {/* Hind leg and foot. */}
      <ellipse cx="-18" cy="26" rx="24" ry="15" fill="#8c4422" stroke="#6e3418" strokeWidth="2.6" />
      <path d="M -34 38 L 2 38" stroke="#6e3418" strokeWidth="7" strokeLinecap="round" />
      {/* Body, rearing up as it sits. */}
      <g transform={`rotate(${f(-26 * sitting)} 0 20)`}>
        <path d="M -30 30 C -38 -6, -22 -38, 8 -46 C 34 -52, 48 -30, 42 -2 C 38 22, 18 36, -6 36 C -18 36, -27 34, -30 30 Z"
          fill="#c46a34" stroke="#6e3418" strokeWidth="3" strokeLinejoin="round" />
        <ellipse cx="14" cy="2" rx="17" ry="27" fill="#f2ddc0" opacity="0.95" />
        {/* Head, ear tufts, muzzle, eye. */}
        <circle cx="34" cy="-52" r="23" fill="#c46a34" stroke="#6e3418" strokeWidth="3" />
        <path d="M 20 -70 L 14 -94 L 30 -76 Z M 42 -72 L 44 -96 L 54 -74 Z"
          fill="#a8542a" stroke="#6e3418" strokeWidth="2.4" strokeLinejoin="round" />
        <ellipse cx="52" cy="-44" rx="13" ry="10" fill="#e8c9a0" />
        <circle cx="63" cy="-47" r="3.4" fill="#33200f" />
        <circle cx="40" cy="-58" r="4.6" fill="#241207" />
        <circle cx="41.6" cy="-59.6" r="1.5" fill="#fff6e8" />
        {/* Forepaws hold an acorn when seated. */}
        <path d="M 30 -22 Q 46 -14 44 2" fill="none" stroke="#8c4422"
          strokeWidth="9" strokeLinecap="round" />
        <g transform="translate(46 8)" opacity={sitting}>
          <path d="M -9 -2 Q 0 16 9 -2 Q 0 3 -9 -2 Z" fill="#a86a35" stroke="#6e421c" strokeWidth="2" />
          <path d="M -11 -3 Q 0 -14 11 -3 Q 0 1 -11 -3 Z" fill="#5d3a1e" stroke="#3d2510" strokeWidth="2" />
        </g>
      </g>
    </g>
  );
}

const AutumnBackdrop = memo(function AutumnBackdrop({ paint, viewBox, seed, band, index }: {
  paint: Paint;
  viewBox: StageViewBox;
  seed: number;
  band: boolean;
  index: number;
}) {
  const { x, y, width: w, height: h } = viewBox;
  const forest = paint.forest;
  const minimal = paint.backgroundMode === 'minimal';
  const trees = useMemo(() => {
    const rng = rngFor(['autumn-forest', seed, index]);
    const far = Array.from({ length: 16 }, (_, i) => ({
      x: (i / 15) * 1.1 - 0.05 + (rng() - 0.5) * 0.04,
      height: 0.5 + rng() * 0.3,
      crown: 0.032 + rng() * 0.034,
      tone: Math.floor(rng() * 5),
    }));
    const litter = Array.from({ length: 46 }, () => ({
      x: rng(), y: 0.9 + rng() * 0.09, size: 0.008 + rng() * 0.014,
      tone: Math.floor(rng() * 5), rotation: rng() * 360,
    }));
    return { far, litter };
  }, [seed, index]);
  if (minimal) {
    return (
      <g aria-hidden="true" data-background-mode="minimal" data-layer="backdrop">
        <rect x={x} y={y} width={w} height={h} fill={paint.page} />
      </g>
    );
  }
  const groundY = y + h * 0.9;
  return (
    <g aria-hidden="true" data-background-mode="themed" data-layer="backdrop" data-autumn-forest="true">
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-forest-base)`} />
      {/* Low sun glow through the trees. */}
      <circle cx={f(x + w * 0.8)} cy={f(y + h * 0.3)} r={f(Math.min(w, h) * 0.42)}
        fill={`url(#${paint.uid}-forest-sun)`} opacity="0.85" />
      <circle cx={f(x + w * 0.8)} cy={f(y + h * 0.3)} r={f(Math.min(w, h) * 0.05)}
        fill={forest.sun} opacity="0.45" />
      {/* Far tree line: trunks and autumn crowns, softened. */}
      <g opacity={paint.lightStage ? 0.42 : 0.58}
        filter={paint.quality.filters ? `url(#${paint.uid}-forest-blur)` : undefined}>
        {trees.far.map((tree, i) => {
          const tx = x + tree.x * w;
          const top = groundY - tree.height * h;
          return (
            <g key={i}>
              <path d={`M ${f(tx)} ${f(groundY)} L ${f(tx + w * 0.006)} ${f(top + h * 0.1)} L ${f(tx - w * 0.006)} ${f(top + h * 0.1)} Z`}
                fill={forest.treeFar} />
              <ellipse cx={f(tx)} cy={f(top)} rx={f(tree.crown * w)} ry={f(tree.crown * w * 0.8)}
                fill={mixHex(forest.treeFar, paint.tones[tree.tone], 0.3)} />
              <circle cx={f(tx - tree.crown * w * 0.55)} cy={f(top + tree.crown * w * 0.4)}
                r={f(tree.crown * w * 0.62)} fill={mixHex(forest.treeFar, paint.tones[(tree.tone + 2) % 5], 0.26)} />
              <circle cx={f(tx + tree.crown * w * 0.55)} cy={f(top + tree.crown * w * 0.42)}
                r={f(tree.crown * w * 0.58)} fill={mixHex(forest.treeFar, paint.tones[(tree.tone + 1) % 5], 0.28)} />
            </g>
          );
        })}
      </g>
      {/* Mist bands between the tree layers. */}
      {[0.58, 0.74].map((at, i) => (
        <ellipse key={at} cx={f(x + w * (0.42 + i * 0.18))} cy={f(y + h * at)}
          rx={f(w * 0.62)} ry={f(h * 0.055)} fill={forest.mist}
          opacity={paint.lightStage ? 0.16 : 0.12}
          filter={paint.quality.filters ? `url(#${paint.uid}-forest-blur)` : undefined}
          className="autumn-mist-drift"
          style={{ animationDelay: `${-i * 9}s` }} />
      ))}
      {/* Near trunks framing the edges, never the word. */}
      {([0.015, 0.985] as const).map((at) => (
        <g key={at} opacity={paint.lightStage ? 0.55 : 0.8}>
          <path d={`M ${f(x + w * at)} ${f(y + h)} L ${f(x + w * (at + (at < 0.5 ? 0.012 : -0.012)))} ${f(y - h * 0.05)} L ${f(x + w * (at + (at < 0.5 ? 0.045 : -0.045)))} ${f(y - h * 0.05)} L ${f(x + w * (at + (at < 0.5 ? 0.035 : -0.035)))} ${f(y + h)} Z`}
            fill={forest.treeNear} />
          <path d={`M ${f(x + w * at)} ${f(y + h * 0.22)} Q ${f(x + w * (at + (at < 0.5 ? 0.09 : -0.09)))} ${f(y + h * 0.14)} ${f(x + w * (at + (at < 0.5 ? 0.16 : -0.16)))} ${f(y + h * 0.16)}`}
            fill="none" stroke={forest.treeNear} strokeWidth={Math.max(3, h * 0.012)} strokeLinecap="round" />
        </g>
      ))}
      {/* Leaf litter ground. */}
      <path d={`M ${f(x)} ${f(groundY)} Q ${f(x + w * 0.3)} ${f(groundY - h * 0.018)} ${f(x + w * 0.55)} ${f(groundY + h * 0.008)} Q ${f(x + w * 0.8)} ${f(groundY - h * 0.014)} ${f(x + w)} ${f(groundY)} L ${f(x + w)} ${f(y + h)} L ${f(x)} ${f(y + h)} Z`}
        fill={forest.litter} opacity={band ? 0.92 : 1} />
      {thinParticles(trees.litter, paint.quality.particleScale).map((leaf, i) => (
        <g key={i} transform={`translate(${f(x + leaf.x * w)} ${f(y + leaf.y * h)}) rotate(${f(leaf.rotation)})`}
          opacity="0.75">
          <path d={leafPath(['maple', 'oak', 'birch'][i % 3] as LeafKind, leaf.size * w)}
            fill={paint.tones[leaf.tone]} />
        </g>
      ))}
      <rect x={x} y={y} width={w} height={h} fill={`url(#${paint.uid}-forest-vignette)`} />
      {paint.quality.heavyFilters && (
        <rect x={x} y={y} width={w} height={h} fill="#ffffff"
          opacity={paint.lightStage ? 0.014 : 0.022}
          filter={`url(#${paint.uid}-forest-grain)`} />
      )}
    </g>
  );
});

export const AutumnScene = memo(forwardRef<SVGSVGElement, Props>(function AutumnScene(
  {
    scene, theme, stillIds, ghosts, displayText, viewBox, fit, exportFit,
    caretStill, hideCaret, showCaret, caretDim, styleMode = 'crayon', typeface = 'fraunces',
    styleParams = DEFAULT_STYLE_PARAMS,
    visitor = false, visitorKey = 0, birthStartIndex = 0,
    backdrop = 'full', artwork = true, decorative = false, backdropIndex = 0,
    backdropFrame, backgroundMode = 'themed', quality = QUALITY_PROFILES.high,
    ambient = false,
  },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewBoxRef = useRef(viewBox);
  viewBoxRef.current = viewBox;
  const fitRef = useRef(fit);
  fitRef.current = fit;
  void styleMode;

  // Falling-leaf driver: constant detach, sway, spin and
  // settle by direct DOM transforms. The gust cursor stamps
  // pointer position and velocity on the stage; nearby
  // falling leaves get pushed sideways and ease back. No
  // scissors, no tap effect, touch never stamps it.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0;
    let start = performance.now();
    let pausedAt = 0;
    let frame = 0;
    const leavesById = new Map(scene.falling.map((leaf) => [leaf.id, leaf]));
    const gustPush = new Map<string, number>();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      frame += 1;
      if (quality.tier === 'low' && frame % 2 === 1) return;
      const t = (now - start) / 1000;
      const stage = svg.closest<HTMLElement>('.stage');
      const gustActive = stage?.dataset.gustActive === '1';
      const gustX = Number(stage?.dataset.gustX ?? 0);
      const gustY = Number(stage?.dataset.gustY ?? 0);
      const gustVx = Number(stage?.dataset.gustVx ?? 0);
      svg.querySelectorAll<SVGGElement>('[data-falling-leaf]').forEach((node) => {
        const leaf = leavesById.get(node.dataset.fallingLeaf ?? '');
        if (!leaf) return;
        const base = fallingLeafPose(leaf, quality.tier === 'low' ? t / 1.4 : t);
        let target = 0;
        if (gustActive) {
          const dist = Math.hypot(gustX - base.x, gustY - base.y);
          if (dist < 420) {
            target = Math.max(-1.6, Math.min(1.6, gustVx / 900))
              * (1 - dist / 420) ** 2;
          }
        }
        const current = (gustPush.get(leaf.id) ?? 0)
          + (target - (gustPush.get(leaf.id) ?? 0)) * 0.06;
        gustPush.set(leaf.id, current);
        const pose = fallingLeafPose(leaf, quality.tier === 'low' ? t / 1.4 : t, current);
        node.setAttribute('transform',
          `translate(${pose.x.toFixed(1)} ${pose.y.toFixed(1)}) rotate(${pose.rotation.toFixed(1)}) scale(${pose.scale.toFixed(3)})`);
        node.style.opacity = pose.opacity.toFixed(3);
      });
      // Squirrel: ambient on its long cycle, summoned on
      // visitorKey. Scampers in, sits up, dashes out.
      svg.querySelectorAll<SVGGElement>('[data-squirrel-drift]').forEach((node) => {
        const box = viewBoxRef.current;
        let plan = null as ReturnType<typeof squirrelPlan> | null;
        let progress = 0;
        if (node.dataset.squirrelDrift === 'ambient') {
          const found = ambientSquirrelAt(t);
          if (!found) { node.style.opacity = '0'; return; }
          plan = squirrelPlan(`ambient-${found.appearance}`);
          progress = found.progress;
        } else {
          plan = squirrelPlan(`summon-${visitorKey}`);
          const inPoster = Boolean(svg.closest('.poster-layout'));
          progress = t / (inPoster ? 7 : plan.durationSeconds);
          if (progress > 1) { node.style.opacity = '0'; return; }
        }
        const pose = squirrelPoseAt(plan, progress);
        const scale = Math.min(box.width, box.height) / 900 * 0.85;
        node.setAttribute('transform',
          `translate(${(box.x + pose.x * box.width).toFixed(1)} ${(box.y + pose.y * box.height).toFixed(1)}) rotate(${pose.angleDeg.toFixed(1)}) scale(${(plan.direction * scale).toFixed(3)} ${scale.toFixed(3)})`);
        node.style.opacity = '1';
        node.dataset.sitting = pose.sitting.toFixed(2);
      });
    };
    const onVisibility = () => {
      if (document.hidden) pausedAt = performance.now();
      else if (pausedAt) { start += performance.now() - pausedAt; pausedAt = 0; }
    };
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [quality.tier, scene, visitorKey]);

  const bucketScale = paintScale(fit.scale);
  const paint = useMemo(
    () => resolvePaint(theme, styleParams, uid, bucketScale, quality, backgroundMode),
    [theme, styleParams, uid, bucketScale, quality, backgroundMode],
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
  const modeFor = (id: string) => (stillIds.has(id) ? 'still' as const : 'grow' as const);
  const falling = thinParticles(scene.falling, quality.particleScale);

  return (
    <svg
      ref={(node) => {
        svgRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) (ref as { current: SVGSVGElement | null }).current = node;
      }}
      className="bloom-svg autumn-svg"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      role={artwork && !decorative ? 'img' : 'presentation'}
      aria-label={artwork && !decorative ? (displayText ? `Autumn leaves spelling ${displayText}` : 'Empty branch, type a word') : undefined}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {backgroundMode === 'themed' && (<>
          <linearGradient id={`${uid}-forest-base`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor={paint.forest.deep} />
            <stop offset="45%" stopColor={paint.page} />
            <stop offset="80%" stopColor={paint.forest.horizon} />
            <stop offset="100%" stopColor={paint.forest.litter} />
          </linearGradient>
          <radialGradient id={`${uid}-forest-sun`}>
            <stop offset="0%" stopColor={paint.forest.sun} stopOpacity="0.55" />
            <stop offset="55%" stopColor={paint.forest.leafGlow} stopOpacity="0.2" />
            <stop offset="100%" stopColor={paint.forest.leafGlow} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-forest-vignette`} cx="50%" cy="46%" r="78%">
            <stop offset="54%" stopColor={paint.forest.deep} stopOpacity="0" />
            <stop offset="100%" stopColor={paint.forest.deep} stopOpacity={paint.lightStage ? 0.14 : 0.48} />
          </radialGradient>
          {quality.filters && (
            <filter id={`${uid}-forest-blur`} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
          )}
          {quality.heavyFilters && (
            <filter id={`${uid}-forest-grain`}>
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" stitchTiles="stitch" />
              <feColorMatrix type="saturate" values="0" />
            </filter>
          )}
        </>)}
        <pattern id={`${uid}-grain`} width={Math.max(7, paint.crayonW * 1.7)} height={Math.max(7, paint.crayonW * 1.7)} patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          <circle cx={paint.crayonW * 0.32} cy={paint.crayonW * 0.4} r={Math.max(1.1, paint.crayonW * 0.16)} fill={paint.page} opacity="0.5" />
          <circle cx={paint.crayonW * 1.18} cy={paint.crayonW * 0.95} r={Math.max(0.9, paint.crayonW * 0.12)} fill={paint.page} opacity="0.42" />
          <path d={`M ${f(paint.crayonW * 0.1)} ${f(paint.crayonW * 1.35)} L ${f(paint.crayonW * 0.85)} ${f(paint.crayonW * 1.2)}`} stroke={paint.page} strokeWidth={Math.max(1, paint.crayonW * 0.13)} strokeLinecap="round" opacity="0.38" />
        </pattern>
        {quality.crayonWarp && (
          <filter id={`${uid}-rough`} x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="13" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale={Math.min(8, Math.max(1.8, paint.crayonW * 0.55))} />
          </filter>
        )}
      </defs>
      {backdrop !== 'none' && (
        <AutumnBackdrop paint={paint} viewBox={backdropViewBox} seed={scene.seed}
          band={backdrop === 'band'} index={backdropIndex} />
      )}
      {artwork && (ambient || visitor) && (
        <g aria-hidden="true" data-export-ignore="true">
          {ambient && (
            <g data-squirrel-drift="ambient" opacity="0"><SquirrelShape sitting={0} /></g>
          )}
          {visitor && (
            <g data-squirrel-drift="summon" opacity="0"><SquirrelShape sitting={0.6} /></g>
          )}
        </g>
      )}
      {artwork && (<>
        <g
          className="scene-fit"
          data-export-transform={`translate(${f(exportFit.tx)} ${f(exportFit.ty)}) scale(${exportFit.scale})`}
          style={{ transform: `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.scale})` }}
        >
          <g aria-hidden="true">
            {scene.clusters.map((cluster) => (
              <ClusterLayer key={`${cluster.id}-back`} cluster={cluster} paint={paint}
                part="back" mode={modeFor(cluster.id)} birthStartIndex={birthStartIndex} />
            ))}
          </g>
          {glyphRuns(scene.anchors).map((run) => {
            const isCap = /[\p{Lu}0-9]/u.test(run.text);
            const glyphY = isCap ? fit.capSquash : 1;
            const glyph = run.text === ' ' ? ' ' : run.text;
            const common = {
              className: 'scene-text',
              fontFamily: TYPEFACES[typeface].stack,
              fontSize: scene.fontSize * TYPEFACES[typeface].scale,
              fontWeight: TYPEFACES[typeface].weight,
              textAnchor: 'middle' as const,
              direction: run.direction,
              ...(run.direction === 'rtl' && run.endIndex > run.startIndex
                ? { textLength: run.width / Math.max(0.1, fit.condense), lengthAdjust: 'spacingAndGlyphs' as const }
                : {}),
            };
            const transform = `translate(${f(run.x)}px, ${f(run.y)}px)`;
            const glyphScale = `scale(${fit.condense}, ${glyphY})`;
            return (
              <g key={run.startIndex} aria-hidden="true" style={{ transform }}>
                <g style={{ transform: glyphScale, transition: 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' }}>
                  <text {...common} x={-paint.crayonW * 0.22} y={paint.crayonW * 0.15} fill={paint.text} stroke={paint.text}
                    strokeWidth={paint.crayonW * 1.15} strokeLinejoin="round" opacity="0.45"
                    filter={quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                  <text {...common} x={0} y={0} fill={paint.text} stroke={paint.text}
                    strokeWidth={paint.crayonW * 0.75} strokeLinejoin="round" opacity="1"
                    filter={quality.crayonWarp ? `url(#${uid}-rough)` : undefined}>{glyph}</text>
                  <text {...common} x={0} y={0} fill={`url(#${uid}-grain)`} stroke="none" aria-hidden="true">{glyph}</text>
                </g>
              </g>
            );
          })}
          <g aria-hidden="true">
            {scene.clusters.map((cluster) => (
              <ClusterLayer key={`${cluster.id}-front`} cluster={cluster} paint={paint}
                part="front" mode={modeFor(cluster.id)} birthStartIndex={birthStartIndex} />
            ))}
            {/* Constant falling leaves: the Autumn signature.
                Stage ambient and Poster preview drive them;
                saved loops move elements per preset instead. */}
            {(ambient || visitor) && falling.map((leaf: FallingLeaf) => (
              <g key={leaf.id} data-falling-leaf={leaf.id} data-export-ignore="true" opacity="0">
                <LeafShape kind={leaf.kind} size={leaf.size} tone={leaf.tone} paint={paint} />
              </g>
            ))}
          </g>
        </g>
        {ghosts.map((ghost) => (
          <g key={ghost.key} aria-hidden="true" data-export-ignore="true" data-ghost="true"
            transform={`translate(${f(ghost.fit.tx)} ${f(ghost.fit.ty)}) scale(${ghost.fit.scale})`}>
            {ghost.scene.clusters.filter((cluster) => ghost.ids.has(cluster.id)).map((cluster) => (
              <g key={cluster.id}>
                <ClusterLayer cluster={cluster} paint={paint} part="back" mode="ungrow" birthStartIndex={0} />
                <ClusterLayer cluster={cluster} paint={paint} part="front" mode="ungrow" birthStartIndex={0} />
              </g>
            ))}
          </g>
        ))}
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
