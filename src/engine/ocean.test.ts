import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OceanScene } from '../components/OceanScene';
import { currentPull, generateOceanScene, oceanGrowthIds } from './ocean';
import { BACKGROUNDS, backgroundForWorldSwitch } from '../themes/backgrounds';
import { decodeSharedState, encodeSharedState } from './urlState';
import { hintForWorldStyle } from './world';
import { nearestOceanTap } from './clickMotion';
import { exportMotionFrame, exportMotionLabel } from './exportPanel';
import { posterFrame } from './poster';
import type { StyleMode } from './styleModes';

const fit = { scale: 0.62, tx: 90, ty: 330, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1280, height: 720 };

function markup(
  styleMode: StyleMode = 'original',
  backgroundMode: 'minimal' | 'themed' = 'themed',
  theme = BACKGROUNDS['deep-reef'],
  extra: Record<string, unknown> = {},
): string {
  return renderToStaticMarkup(createElement(OceanScene, {
    scene: generateOceanScene('ABDUL SABOOR', 42),
    theme,
    stillIds: new Set<string>(),
    ghosts: [],
    displayText: 'ABDUL SABOOR',
    viewBox,
    fit,
    exportFit: fit,
    caretStill: true,
    hideCaret: true,
    styleMode,
    backgroundMode,
    ...extra,
  }));
}

describe('Ocean scene', () => {
  it('weaves one connected tide through each word with hero reef forms', () => {
    const scene = generateOceanScene('ABDUL SABOOR', 42);
    expect(scene.letters).toHaveLength(11);
    expect(scene.waves).toHaveLength(2);
    expect(scene.waves[0].fromIndex).toBe(0);
    expect(scene.waves[1].fromIndex).toBe(6);
    expect(scene.bubbles.length).toBeLessThanOrEqual(54);
    expect(scene.caustics.length).toBeLessThanOrEqual(7);
    const kinds = new Set(scene.reef.map((form) => form.kind));
    expect(kinds).toEqual(new Set(['coral', 'shell', 'seaweed']));
    expect(scene.reef.length).toBeGreaterThanOrEqual(5);
    expect(scene.reef.length).toBeLessThan(scene.letters.length);
    expect(Math.max(...scene.reef.map((form) => form.size))).toBeGreaterThan(100);
    expect(new Set(scene.reef.map((form) => form.layer))).toEqual(new Set(['back', 'front']));
    for (const wave of scene.waves) {
      expect(wave.segments.some((segment) => segment.layer === 'front')).toBe(true);
      expect(wave.segments.some((segment) => segment.layer === 'back')).toBe(true);
      expect(wave.nodes.length).toBeGreaterThan(4);
      expect(wave.foam.length).toBeGreaterThan(3);
      expect(wave.ribbonPath).toContain('Z');
    }
    for (const letter of scene.letters) {
      expect(Math.abs(letter.tilt)).toBeLessThanOrEqual(0.9);
      expect(Math.abs(letter.lift)).toBeLessThanOrEqual(3);
    }
  });

  it('is deterministic and appending lowercase never reshuffles letters', () => {
    const a = generateOceanScene('ocean', 7);
    const b = generateOceanScene('ocean', 7);
    expect(oceanGrowthIds(a)).toEqual(oceanGrowthIds(b));
    const before = generateOceanScene('ABDULSABOO', 99);
    const after = generateOceanScene('ABDULSABOOr', 99);
    expect(after.letters.slice(0, before.letters.length)).toEqual(before.letters);
    expect(after.reef.slice(0, before.reef.length)).toEqual(before.reef);
    expect(after.waves[0].path).not.toBe(before.waves[0].path);
  });

  it('space leaves a calm gap and only a trailing space waits with bubbles', () => {
    const scene = generateOceanScene('AB CD', 5);
    expect(scene.waves).toHaveLength(2);
    expect(scene.waves.every((wave) => !wave.calmGap)).toBe(true);
    const trailing = generateOceanScene('bloom ', 5);
    expect(trailing.waves).toHaveLength(1);
    expect(trailing.waves[0].calmGap).toBe(true);
    expect(trailing.waves[0].gapAt).not.toBeNull();
    const bridged = generateOceanScene('bloom g', 5);
    expect(bridged.waves).toHaveLength(2);
    expect(bridged.waves[0].calmGap).toBe(false);
  });

  it('wraps on mobile with one wave per line and no squash', () => {
    const scene = generateOceanScene('ABDUL SABOOR OCEAN REEF', 11, undefined, 980);
    expect(scene.lineCount).toBeGreaterThan(1);
    const lineYs = new Set(scene.letters.map((letter) => letter.anchor.y));
    expect(lineYs.size).toBe(scene.lineCount);
    for (const wave of scene.waves) {
      const letters = scene.letters.filter(
        (letter) => letter.characterIndex >= wave.fromIndex
          && letter.characterIndex <= wave.toIndex,
      );
      expect(new Set(letters.map((letter) => letter.anchor.y)).size).toBe(1);
    }
  });

  it('drag current drifts near letters gently and tap finds a letter', () => {
    const near = currentPull({ x: 100, y: 100 }, { x: 180, y: 100 });
    const far = currentPull({ x: 100, y: 100 }, { x: 1100, y: 100 });
    expect(near.x).toBeGreaterThan(20);
    expect(Math.abs(far.x)).toBeLessThan(6);
    expect(currentPull({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });

    const scene = generateOceanScene('ocean', 42);
    const target = nearestOceanTap(scene, {
      x: scene.letters[1].centre.x + 8,
      y: scene.letters[1].centre.y,
    });
    expect(target?.letterId).toBe(scene.letters[1].id);
    expect(nearestOceanTap(scene, { x: -99999, y: -99999 })).toBeNull();
  });
});

describe('Ocean world state', () => {
  it('round-trips w=ocean and keeps Bloom unmarked', () => {
    const url = encodeSharedState(
      { text: 'reef', background: 'deep-reef', seed: 12, world: 'ocean' },
      'https://example.test/typeverse/',
    );
    expect(url).toContain('w=ocean');
    expect(url).toContain('p=deep-reef');
    expect(decodeSharedState(new URL(url).search).world).toBe('ocean');
    const bloom = encodeSharedState(
      { text: 'reef', background: 'rose-noir', seed: 12, world: 'bloom' },
      'https://example.test/typeverse/?w=ocean',
    );
    expect(new URL(bloom).searchParams.has('w')).toBe(false);
  });

  it('deleted Neon links land in Ocean on Deep Reef with words intact', () => {
    const legacy = decodeSharedState('?w=neon-rain&p=neon-alley&t=ABDUL%20SABOOR&seed=42');
    expect(legacy.world).toBe('ocean');
    expect(legacy.background).toBe('deep-reef');
    expect(legacy.text).toBe('ABDUL SABOOR');
    expect(legacy.seed).toBe(42);
    expect(decodeSharedState('?w=neon').world).toBe('ocean');
    const rewritten = encodeSharedState(
      { text: legacy.text ?? '', background: legacy.background ?? 'deep-reef', seed: legacy.seed ?? 1, world: legacy.world },
      'https://example.test/typeverse/?w=neon-rain&p=neon-alley',
    );
    expect(rewritten).toContain('w=ocean');
    expect(rewritten).toContain('p=deep-reef');
    expect(rewritten).not.toContain('neon');
  });

  it('uses Deep Reef only until a background is explicitly chosen', () => {
    expect(backgroundForWorldSwitch('rose-noir', 'ocean', false)).toBe('deep-reef');
    expect(backgroundForWorldSwitch('deep-reef', 'bloom', false)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('deep-reef', 'cosmic', false)).toBe('void-nebula');
    expect(backgroundForWorldSwitch('paper', 'ocean', true)).toBe('paper');
    expect(BACKGROUNDS['deep-reef'].reef?.glowB).toBe('#2dd4bf');
  });

  it('names Ocean verbs in the hint', () => {
    expect(hintForWorldStyle('ocean', 'original')).toContain('tap a letter');
    expect(hintForWorldStyle('ocean', 'original')).toContain('space calms');
    expect(hintForWorldStyle('ocean', 'original')).toContain('backspace pops');
    expect(hintForWorldStyle('ocean', 'crayon')).toContain('backspace rubs out');
    expect(hintForWorldStyle('ocean', 'original', true)).toContain('drag current');
  });

  it('poster and export motion are tide-flavoured at authored durations', () => {
    expect(exportMotionLabel('sway', 'ocean')).toBe('Tide sway');
    expect(exportMotionLabel('grow', 'ocean')).toBe('Surface');
    const frame = posterFrame('breathe', 0.25, 1, 'ocean');
    expect(Math.abs(frame.translateX)).toBeGreaterThan(0);
    const loop = exportMotionFrame('sway', 0.25, 1, 'ocean');
    expect(loop.reveal).toBe(1);
    expect(posterFrame('visitor', 0.5, 1, 'ocean').perchStep).toBe(1);
  });
});

describe('Ocean rendering', () => {
  it('renders pearl letters, woven tide, hero reef and Deep Reef themed', () => {
    const html = markup();
    expect(html).toContain('data-ocean-reef="deep-reef"');
    expect(html).toContain('Ocean reef spelling ABDUL SABOOR');
    expect(html).toContain('data-ocean-letter="true"');
    expect(html).toContain('data-ocean-wave="true"');
    expect(html).toContain('data-ocean-current="true"');
    expect(html).toContain('data-ocean-current-front="true"');
    expect(html).toContain('data-ocean-reef-form="coral"');
    expect(html).toContain('data-ocean-reef-form="shell"');
    expect(html).toContain('data-ocean-reef-form="seaweed"');
    expect(html).toContain('data-ocean-layer="front"');
    expect(html).toContain('data-ocean-bubbles="back"');
    expect(html).toContain(BACKGROUNDS['deep-reef'].vine);
    expect(html).toContain(BACKGROUNDS['deep-reef'].flower);
  });

  it('Minimal is flat palette with no reef nodes', () => {
    const html = markup('original', 'minimal');
    expect(html).toContain('data-background-mode="minimal"');
    expect(html).not.toContain('data-ocean-reef=');
    expect(html).not.toContain('reef-base');
    expect(html).toContain(`fill="${BACKGROUNDS['deep-reef'].page}"`);
  });

  it('Themed derives reef motifs from any palette, light included', () => {
    const html = markup('original', 'themed', BACKGROUNDS.butter);
    expect(html).toContain('data-ocean-reef="derived"');
    expect(html).toContain(BACKGROUNDS.butter.leaf);
    expect(html).toContain(BACKGROUNDS.butter.flowerDeep);
  });

  it('all three styles redraw the reef', () => {
    expect(markup('cross-stitch')).toContain('stitch-pearl');
    expect(markup('cross-stitch')).toContain('stitch-wave');
    expect(markup('crayon')).toContain('data-ocean-wave="true"');
    expect(markup('original')).toContain('data-ocean-letter="true"');
  });

  it('fish, current and bursts are export-ignored', () => {
    const html = markup('original', 'themed', BACKGROUNDS['deep-reef'], {
      fish: true,
      fishSummoned: true,
      currentTrail: [{ x: 0, y: 0 }, { x: 120, y: 40 }],
      clickBursts: [{
        id: 1, world: 'ocean', x: 100, y: -60, radius: 54, energy: 1,
        fit: { scale: fit.scale, tx: fit.tx, ty: fit.ty },
      }],
    });
    expect(html).toContain('data-fish-visitor="true"');
    expect(html).toContain('data-fish-pair="true"');
    expect(html).toContain('data-ocean-fish="companion"');
    expect(html).toContain('data-current="true"');
    expect(html).toContain('data-click-burst="ocean"');
    expect(html).toContain('data-export-ignore="true"');
  });

  it('stage, Poster and Export wire Ocean with no Tune and no Neon code', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const poster = readFileSync('src/components/Poster.tsx', 'utf8');
    const exporter = readFileSync('src/components/ExportPanel.tsx', 'utf8');
    expect(app).toContain("changeWorld('ocean')");
    expect(app).toContain('Alt+O');
    expect(app).not.toContain('NeonScene');
    expect(app).not.toContain('neon-rain');
    expect(poster).toContain("onWorldChange?.('ocean')");
    expect(poster).toContain('typeverse-ocean');
    expect(exporter).toContain('typeverse-ocean');
    expect(exporter).toContain('<OceanScene');
    expect(app).not.toContain('ThemePanel');
  });
});
