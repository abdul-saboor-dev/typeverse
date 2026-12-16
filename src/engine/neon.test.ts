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
  it('lights the word itself: one tube letter per character, one tone per word', () => {
    const scene = generateNeonScene('ABDUL SABOOR', 42);
    expect(scene.letters).toHaveLength(11);
    // First word pink tone, second word cyan tone, never a rainbow.
    expect(new Set(scene.letters.slice(0, 5).map((l) => l.tone))).toEqual(new Set([0]));
    expect(new Set(scene.letters.slice(5).map((l) => l.tone))).toEqual(new Set([1]));
    expect(scene.rails).toHaveLength(2);
    expect(scene.boards).toHaveLength(1);
    expect(scene.boards[0].cables).toHaveLength(2);
    // Sparse rain, not the old scratchy curtain.
    expect(scene.rain.length).toBeGreaterThan(30);
    expect(scene.rain.length).toBeLessThan(90);
    expect(scene.ripples.length).toBeLessThanOrEqual(10);
    // Buzzing is rare.
    expect(scene.letters.filter((l) => l.flicker === 'buzz').length).toBeLessThanOrEqual(3);
  });

  it('is deterministic and appending lowercase never reshuffles letters', () => {
    const a = generateNeonScene('neon', 7);
    const b = generateNeonScene('neon', 7);
    expect(neonGrowthIds(a)).toEqual(neonGrowthIds(b));
    const before = generateNeonScene('ABDULSABOO', 99);
    const after = generateNeonScene('ABDULSABOOr', 99);
    expect(after.letters.slice(0, before.letters.length)).toEqual(before.letters);
  });

  it('space ends the underline tube and trailing space cuts it', () => {
    const scene = generateNeonScene('AB CD', 5);
    expect(scene.rails.map((rail) => [rail.fromIndex, rail.toIndex, rail.tone]))
      .toEqual([[0, 1, 0], [3, 4, 1]]);
    const trailing = generateNeonScene('bloom ', 5);
    expect(trailing.rails.some((rail) => rail.cutBySpace)).toBe(true);
    const bridged = generateNeonScene('bloom g', 5);
    expect(bridged.rails).toHaveLength(2);
    expect(bridged.letters[5].tone).toBe(1);
  });

  it('wraps on mobile with one board per line and no rail crossing lines', () => {
    const scene = generateNeonScene('ABDUL SABOOR NEON RAIN', 11, undefined, 980);
    expect(scene.lineCount).toBeGreaterThan(1);
    expect(scene.boards.length).toBe(scene.lineCount);
    const byIndex = new Map(scene.anchors.map((anchor) => [anchor.index, anchor]));
    for (const rail of scene.rails) {
      expect(byIndex.get(rail.fromIndex)?.y).toBe(byIndex.get(rail.toIndex)?.y);
    }
  });

  it('slash pull is strongest near the drag and zero without one', () => {
    expect(slashPull({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });
    const near = slashPull({ x: 0, y: 0 }, { x: 120, y: 0 });
    const far = slashPull({ x: 0, y: 0 }, { x: 900, y: 0 });
    expect(Math.hypot(near.x, near.y)).toBeGreaterThan(Math.hypot(far.x, far.y));
    expect(Math.hypot(near.x, near.y)).toBeLessThan(70);
  });

  it('finds the nearest letter for tap spark', () => {
    const scene = generateNeonScene('neon', 42);
    const target = nearestNeonTap(scene, {
      x: scene.letters[1].centre.x + 4,
      y: scene.letters[1].centre.y - 3,
    });
    expect(target?.signId).toBe(scene.letters[1].id);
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
    expect(hintForWorldStyle('neon-rain', 'original')).toContain('tap a letter');
    expect(hintForWorldStyle('neon-rain', 'original')).toContain('space ends the tube');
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
  it('renders tube letters, board, rain, streaks and the signature alley', () => {
    const html = markup();
    expect(html).toContain('data-neon-alley="neon-alley"');
    expect(html).toContain('Neon Rain sign spelling ABDUL SABOOR');
    expect(html).toContain('data-neon-board="true"');
    expect(html).toContain('data-neon-letter="true"');
    expect(html).toContain('data-neon-rail="true"');
    expect(html).not.toContain('bolt');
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

  it('all three styles redraw the tube letters', () => {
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
