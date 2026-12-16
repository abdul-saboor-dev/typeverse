import { forwardRef } from 'react';
import { STAGE_HEIGHT, STAGE_WIDTH, type BloomScene as Scene, type SceneEntity } from '../engine/scene';
import type { BackgroundTheme } from '../themes/backgrounds';

export interface StageViewBox { x: number; y: number; width: number; height: number; }

interface Props {
  scene: Scene;
  theme: BackgroundTheme;
  prunedIds: ReadonlySet<string>;
  displayText: string;
  viewBox: StageViewBox;
}

function Flower({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.flowers[entity.colourIndex % theme.flowers.length];
  const centre = theme.flowerCentres[entity.centreIndex % theme.flowerCentres.length];
  const petals = 5 + entity.variant;
  return (
    <g>
      {Array.from({ length: petals }, (_, i) => (
        <ellipse
          key={i}
          cx="0"
          cy="-24"
          rx="15"
          ry="27"
          fill={colour}
          opacity="0.94"
          transform={`rotate(${(360 / petals) * i})`}
        />
      ))}
      <circle r="13" fill={centre} />
      <circle r="5" fill={colour} opacity="0.75" />
    </g>
  );
}

function Rose({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.flowers[entity.colourIndex % theme.flowers.length];
  return (
    <g>
      {[0, 72, 144, 216, 288].map((rotation) => (
        <path
          key={rotation}
          d="M0 0 C -30 -8 -34 -38 -12 -48 C 8 -56 28 -38 20 -16 C 14 0 -4 6 0 0Z"
          fill={colour}
          opacity="0.95"
          transform={`rotate(${rotation})`}
        />
      ))}
      <path d="M-18 2 C -8 -16 16 -18 20 -4 C 23 10 6 20 -5 13 C -15 7 -10 -8 2 -7" fill="none" stroke="#fff8e1" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
      <circle r="6" fill={theme.flowerCentres[entity.centreIndex % theme.flowerCentres.length]} />
    </g>
  );
}

function Tulip({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.flowers[entity.colourIndex % theme.flowers.length];
  const leaf = theme.leaves[entity.colourIndex % theme.leaves.length];
  return (
    <g>
      <path d="M0 34 C -2 12 0 -4 0 -22" fill="none" stroke={leaf} strokeWidth="6" strokeLinecap="round" />
      <path d="M0 24 C -28 16 -36 -2 -34 -24 C -14 -14 -4 2 0 24Z" fill={leaf} opacity="0.92" />
      <path d="M-24 -48 C -18 -28 -10 -34 0 -52 C 10 -34 18 -28 24 -48 C 28 -18 16 2 0 2 C -16 2 -28 -18 -24 -48Z" fill={colour} />
      <path d="M0 -48 C -5 -30 -5 -14 0 0" fill="none" stroke="#ffffff" strokeWidth="3" opacity="0.45" />
    </g>
  );
}

function Leaf({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.leaves[entity.colourIndex % theme.leaves.length];
  return (
    <g>
      <path d="M0 38 C -34 10 -36 -28 0 -52 C 36 -28 34 10 0 38Z" fill={colour} opacity="0.95" />
      <path d="M0 34 C 0 8 0 -20 0 -46" fill="none" stroke="#ffffff" strokeWidth="3" opacity="0.42" strokeLinecap="round" />
      <path d="M0 8 C -12 2 -20 -6 -25 -16 M0 -10 C 12 -16 19 -24 24 -34" fill="none" stroke="#ffffff" strokeWidth="2.5" opacity="0.3" strokeLinecap="round" />
    </g>
  );
}

function Fern({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.leaves[entity.colourIndex % theme.leaves.length];
  return (
    <g fill="none" stroke={colour} strokeLinecap="round">
      <path d="M0 46 C -2 10 2 -24 14 -54" strokeWidth="5" />
      {[-34, -16, 2, 20].map((y, i) => (
        <g key={y} strokeWidth={4 - i * 0.35}>
          <path d={`M${i * 2} ${y + 18} C -18 ${y + 8} -30 ${y - 2} -40 ${y - 16}`} />
          <path d={`M${i * 2 + 3} ${y + 16} C 20 ${y + 6} 31 ${y - 4} 42 ${y - 18}`} />
        </g>
      ))}
    </g>
  );
}

function Bud({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.flowers[entity.colourIndex % theme.flowers.length];
  const leaf = theme.leaves[entity.colourIndex % theme.leaves.length];
  return (
    <g>
      <path d="M0 36 C 0 16 0 2 0 -12" stroke={leaf} strokeWidth="5" strokeLinecap="round" />
      <path d="M0 -46 C 20 -28 22 -4 0 8 C -22 -4 -20 -28 0 -46Z" fill={colour} />
      <path d="M-16 4 C -4 -4 4 -4 16 4 C 8 16 -8 16 -16 4Z" fill={leaf} />
    </g>
  );
}

function Butterfly({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  const colour = theme.flowers[entity.colourIndex % theme.flowers.length];
  return (
    <g className="butterfly-wings">
      <ellipse cx="-24" cy="-12" rx="27" ry="17" fill={colour} opacity="0.92" transform="rotate(-28 -24 -12)" />
      <ellipse cx="24" cy="-12" rx="27" ry="17" fill={colour} opacity="0.92" transform="rotate(28 24 -12)" />
      <ellipse cx="-19" cy="16" rx="20" ry="13" fill={theme.accent} opacity="0.88" transform="rotate(24 -19 16)" />
      <ellipse cx="19" cy="16" rx="20" ry="13" fill={theme.accent} opacity="0.88" transform="rotate(-24 19 16)" />
      <ellipse cx="0" cy="2" rx="6" ry="27" fill={theme.text} opacity="0.9" />
      <path d="M-3 -24 C -14 -38 -24 -42 -34 -44 M3 -24 C 14 -38 24 -42 34 -44" fill="none" stroke={theme.text} strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

function Motif({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  switch (entity.type) {
    case 'rose': return <Rose entity={entity} theme={theme} />;
    case 'tulip': return <Tulip entity={entity} theme={theme} />;
    case 'leaf': return <Leaf entity={entity} theme={theme} />;
    case 'fern': return <Fern entity={entity} theme={theme} />;
    case 'bud': return <Bud entity={entity} theme={theme} />;
    case 'butterfly': return <Butterfly entity={entity} theme={theme} />;
    default: return <Flower entity={entity} theme={theme} />;
  }
}

function EntityNode({ entity, theme }: { entity: SceneEntity; theme: BackgroundTheme }) {
  return (
    <g
      className="scene-entity"
      style={{
        transform: `translate(${entity.x}px, ${entity.y}px) rotate(${entity.rotation}deg) scale(${entity.scale})`,
      }}
    >
      <g className="entity-grow" style={{ animationDelay: `${entity.delay}ms` }}>
        <g className="entity-sway" style={{ animationDelay: `${-entity.phase}s` }}>
          <Motif entity={entity} theme={theme} />
        </g>
      </g>
    </g>
  );
}

export const BloomScene = forwardRef<SVGSVGElement, Props>(function BloomScene(
  { scene, theme, prunedIds, displayText, viewBox },
  ref,
) {
  const visible = scene.entities.filter((entity) => !prunedIds.has(entity.id));
  const back = visible.filter((entity) => entity.layer === 'back');
  const front = visible.filter((entity) => entity.layer === 'front');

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
        <radialGradient id="typeverse-bg" cx="50%" cy="38%" r="78%">
          <stop offset="0%" stopColor={theme.gradient[0]} />
          <stop offset="52%" stopColor={theme.gradient[1]} />
          <stop offset="100%" stopColor={theme.gradient[2]} />
        </radialGradient>
        <radialGradient id="typeverse-vignette" cx="50%" cy="46%" r="72%">
          <stop offset="58%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.24" />
        </radialGradient>
      </defs>
      <rect x="-900" y="-1400" width="3400" height="3400" fill="url(#typeverse-bg)" />
      <circle cx="800" cy="430" r="330" fill={theme.accent} opacity="0.055" />
      <g aria-hidden="true">
        {back.map((entity) => <EntityNode key={entity.id} entity={entity} theme={theme} />)}
        {scene.vines.map((vine) => (
          <g key={vine.id} className="vine">
            <path d={vine.path} fill="none" stroke={theme.vine} strokeWidth="5" strokeLinecap="round" opacity="0.78" />
            {vine.leafPoints.map((leaf, i) => (
              <path
                key={i}
                d="M0 18 C -17 4 -18 -14 0 -26 C 18 -14 17 4 0 18Z"
                fill={theme.leaves[i % theme.leaves.length]}
                opacity="0.9"
                style={{ transform: `translate(${leaf.x}px, ${leaf.y}px) rotate(${leaf.rotation}deg) scale(${leaf.scale})` }}
              />
            ))}
          </g>
        ))}
      </g>
      <text
        className="scene-text"
        fill={theme.text}
        fontFamily="Fraunces, Georgia, 'Times New Roman', serif"
        fontSize={scene.fontSize}
        fontWeight="620"
        letterSpacing="-0.015em"
        style={{ textShadow: `0 10px 34px ${theme.shadow}` }}
      >
        {scene.anchors.map((anchor) => (
          <tspan key={`${anchor.index}-${anchor.char}`} x={anchor.x} y={anchor.y} textAnchor="middle">
            {anchor.char === ' ' ? '\u00A0' : anchor.char}
          </tspan>
        ))}
      </text>
      <g aria-hidden="true">
        {front.map((entity) => <EntityNode key={entity.id} entity={entity} theme={theme} />)}
      </g>
      <rect x="-900" y="-1400" width="3400" height="3400" fill="url(#typeverse-vignette)" pointerEvents="none" />
    </svg>
  );
});
