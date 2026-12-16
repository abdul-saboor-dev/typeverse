import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NeonScene } from '../components/NeonScene';
import { generateNeonScene, neonGrowthIds, slashPull } from './neon';
import { decodeSharedState, encodeSharedState } from './urlState';
import { hintForWorldStyle } from './world';
import { backgroundForWorldSwitch, BACKGROUNDS } from '../themes/backgrounds';
import { exportMotionFrame, exportMotionLabel } from './exportPanel';
import { posterFrame } from './poster';
import { nearestNeonTap } from './clickMotion';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function markup(props: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(createElement(NeonScene, {
    scene: generateNeonScene('ABDUL SABOOR', 42),
    theme: BACKGROUNDS['neon-alley'],
    stillIds: new Set<string>(),
    ghosts: [],
    displayText: 'ABDUL SABOOR',
    viewBox,
    fit,
    exportFit: fit,
    caretStill: true,
    hideCaret: true,
    ...props,
  } as never));
}

describe('Neon Rain scene', () => {
  it('hangs one sign per letter with motifs, frames and rain', () => {
    const scene = generateNeonScene('ABDUL SABOOR', 42);
    expect(scene.signs).toHaveLength(11);
    expect(new Set(scene.signs.map((sign) => sign.motif)).size).toBeGreaterThan(2);
    expect(new Set(scene.signs.map((sign) => sign.frame)).size).toBeGreaterThan(2);
    expect(new Set(scene.signs.map((sign) => sign.tone)).size).toBeGreaterThan(2);
    expect(scene.rain.length).toBeGreaterThan(40);
    expect(scene.ripples.length).toBeGreaterThan(4);
    for (const sign of scene.signs) {
      expect(sign.bulbs.length).toBeGreaterThan(3);
      expect(sign.drips.length).toBeGreaterThan(0);
      expect(sign.reflection.width).toBeGreaterThan(0);
    }
  });

  it('is deterministic and appending lowercase never reshuffles signs', () => {
    const a = generateNeonScene('neon', 7);
    const b = generateNeonScene('neon', 7);
    expect(neonGrowthIds(a)).toEqual(neonGrowthIds(b));
    const before = generateNeonScene('ABDULSABOO', 99);
    const after = generateNeonScene('ABDULSABOOr', 99);
    expect(after.signs.slice(0, before.signs.length)).toEqual(before.signs);
  });

  it('space breaks the wire and trailing space leaves a cut stub', () => {
    const scene = generateNeonScene('AB CD', 5);
    // Links only inside each word, never across the space.
    expect(scene.links.map((link) => [link.fromIndex, link.toIndex]))
      .toEqual([[0, 1], [3, 4]]);
    const trailing = generateNeonScene('bloom ', 5);
    expect(trailing.stubs.some((stub) => stub.cutBySpace)).toBe(true);
    const bridged = generateNeonScene('bloom g', 5);
    expect(bridged.links.some((link) => link.toIndex - link.fromIndex > 1)).toBe(false);
  });

  it('wraps on mobile without crossing lines', () => {
    const scene = generateNeonScene('ABDUL SABOOR NEON RAIN', 11, undefined, 980);
    expect(scene.lineCount).toBeGreaterThan(1);
    const byIndex = new Map(scene.anchors.map((anchor) => [anchor.index, anchor]));
    for (const link of scene.links) {
      expect(byIndex.get(link.fromIndex)?.y).toBe(byIndex.get(link.toIndex)?.y);
    }
  });

  it('slash pull is strongest near the drag and zero without one', () => {
    expect(slashPull({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });
    const near = slashPull({ x: 0, y: 0 }, { x: 120, y: 0 });
    const far = slashPull({ x: 0, y: 0 }, { x: 900, y: 0 });
    expect(Math.hypot(near.x, near.y)).toBeGreaterThan(Math.hypot(far.x, far.y));
  });

  it('finds the nearest sign for tap spark', () => {
    const scene = generateNeonScene('neon', 42);
    const target = nearestNeonTap(scene, {
      x: scene.signs[1].centre.x + 4,
      y: scene.signs[1].centre.y - 3,
    });
    expect(target?.signId).toBe(scene.signs[1].id);
    expect(nearestNeonTap(scene, { x: -99999, y: -99999 })).toBeNull();
  });
});

describe('Neon Rain world state', () => {
  it('round-trips w=neon-rain and keeps Bloom unmarked', () => {
    const url = encodeSharedState(
      { text: 'rain', background: 'neon-alley', seed: 12, world: 'neon-rain' },
      'https://example.test/typeverse/',
    );
    expect(url).toContain('w=neon-rain');
    expect(decodeSharedState(new URL(url).search).world).toBe('neon-rain');
    const bloom = encodeSharedState(
      { text: 'rain', background: 'rose-noir', seed: 12, world: 'bloom' },
      'https://example.test/typeverse/?w=neon-rain',
    );
    expect(new URL(bloom).searchParams.has('w')).toBe(false);
    expect(decodeSharedState('?w=banana').world).toBeUndefined();
  });

  it('uses Neon Alley only until a background is explicitly chosen', () => {
    expect(backgroundForWorldSwitch('rose-noir', 'neon-rain', false)).toBe('neon-alley');
    expect(backgroundForWorldSwitch('neon-alley', 'bloom', false)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('paper', 'neon-rain', true)).toBe('paper');
    expect(BACKGROUNDS['neon-alley'].alley?.glowA).toBe('#ff2e88');
  });

  it('names Neon verbs in the hint', () => {
    expect(hintForWorldStyle('neon-rain', 'original')).toContain('tap a sign');
    expect(hintForWorldStyle('neon-rain', 'original')).toContain('space breaks the wire');
    expect(hintForWorldStyle('neon-rain', 'original')).toContain('backspace short-circuits');
    expect(hintForWorldStyle('neon-rain', 'crayon')).toContain('backspace rubs out');
    expect(hintForWorldStyle('neon-rain', 'original', true)).toContain('drag slash');
  });

  it('poster and export motion are Neon-flavoured at authored durations', () => {
    expect(exportMotionLabel('sway', 'neon-rain')).toBe('Rain sway');
    expect(exportMotionLabel('grow', 'neon-rain')).toBe('Light up');
    const frame = posterFrame('breathe', 0.25, 1, 'neon-rain');
    expect(Number.isFinite(frame.translateX)).toBe(true);
    const loop = exportMotionFrame('sway', 0.25, 1, 'neon-rain');
    expect(Number.isFinite(loop.translateX)).toBe(true);
    expect(posterFrame('visitor', 0.5, 1, 'neon-rain').perchStep).toBe(1);
  });
});

describe('Neon Rain rendering', () => {
  it('renders signs, rain, reflections and the signature alley', () => {
    const html = markup();
    expect(html).toContain('data-neon-alley="neon-alley"');
    expect(html).toContain('Neon Rain signs spelling ABDUL SABOOR');
    expect(html).toContain(BACKGROUNDS['neon-alley'].flower);
    expect(html).toContain(BACKGROUNDS['neon-alley'].vine);
    expect(html.length).toBeGreaterThan(20000);
  });

  it('Minimal is flat palette with no alley nodes', () => {
    const html = markup({ backgroundMode: 'minimal', theme: BACKGROUNDS.paper });
    expect(html).toContain('data-background-mode="minimal"');
    expect(html).toContain(`fill="${BACKGROUNDS.paper.page}"`);
    expect(html).not.toContain('data-neon-alley');
    expect(html).not.toContain('alley-base');
  });

  it('Themed derives the alley from any palette', () => {
    const html = markup({ theme: BACKGROUNDS.butter });
    expect(html).toContain('data-neon-alley="derived"');
    expect(html).toContain(BACKGROUNDS.butter.flower);
    expect(html).toContain(BACKGROUNDS.butter.vine);
  });

  it('all three styles redraw the signs', () => {
    expect(markup({ styleMode: 'original' })).not.toContain('stitch-tube');
    expect(markup({ styleMode: 'cross-stitch' })).toContain('stitch-tube');
    expect(markup({ styleMode: 'cross-stitch' })).toContain('aida');
    const crayon = markup({ styleMode: 'crayon' });
    expect(crayon.length).toBeGreaterThan(10000);
  });

  it('storm visitor and slash are stage-only export-ignore', () => {
    const html = markup({
      storm: true,
      stormSummoned: true,
      slashTrail: [{ x: 0, y: 0 }, { x: 120, y: 40 }, { x: 260, y: 10 }],
    });
    expect(html).toContain('data-storm-visitor="true"');
    expect(html).toContain('data-electric-slash="true"');
    expect(html).toContain('data-export-ignore="true"');
  });

  it('wires stage, Poster and Export with no Tune returning', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const poster = readFileSync('src/components/Poster.tsx', 'utf8');
    const exporter = readFileSync('src/components/ExportPanel.tsx', 'utf8');
    expect(app).toContain("changeWorld('neon-rain')");
    expect(app).toContain('Call storm visitor');
    expect(app).not.toContain('ThemePanel');
    expect(poster).toContain("onWorldChange?.('neon-rain')");
    expect(poster).toContain('typeverse-neon-rain');
    expect(exporter).toContain('typeverse-neon-rain');
    expect(exporter).toContain('<NeonScene');
  });
});
