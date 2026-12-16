import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EmberScene } from '../components/EmberScene';
import { windPull, generateEmberScene, emberGrowthIds } from './ember';
import { BACKGROUNDS, backgroundForWorldSwitch } from '../themes/backgrounds';
import { decodeSharedState, encodeSharedState } from './urlState';
import { hintForWorldStyle } from './world';
import { nearestEmberTap } from './clickMotion';
import { exportMotionFrame, exportMotionLabel } from './exportPanel';
import { posterFrame } from './poster';
import type { StyleMode } from './styleModes';

const fit = { scale: 0.62, tx: 90, ty: 330, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1280, height: 720 };

function markup(
  styleMode: StyleMode = 'original',
  backgroundMode: 'minimal' | 'themed' = 'themed',
  theme = BACKGROUNDS['ember-night'],
  extra: Record<string, unknown> = {},
): string {
  return renderToStaticMarkup(createElement(EmberScene, {
    scene: generateEmberScene('ABDUL SABOOR', 42),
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

describe('Ember scene', () => {
  it('weaves one connected smoke ribbon through each word with hero wisps', () => {
    const scene = generateEmberScene('ABDUL SABOOR', 42);
    expect(scene.letters).toHaveLength(11);
    expect(scene.ribbons).toHaveLength(2);
    expect(scene.ribbons[0].fromIndex).toBe(0);
    expect(scene.ribbons[1].fromIndex).toBe(6);
    expect(scene.sparks.length).toBeLessThanOrEqual(54);
    expect(scene.glowPools.length).toBeLessThanOrEqual(7);
    const kinds = new Set(scene.wisps.map((form) => form.kind));
    expect(kinds).toEqual(new Set(['flame', 'coal', 'twig']));
    expect(scene.wisps.length).toBeGreaterThanOrEqual(5);
    expect(scene.wisps.length).toBeLessThan(scene.letters.length);
    expect(Math.max(...scene.wisps.map((form) => form.size))).toBeGreaterThan(100);
    expect(new Set(scene.wisps.map((form) => form.layer))).toEqual(new Set(['back', 'front']));
    for (const ribbon of scene.ribbons) {
      expect(ribbon.segments.some((segment) => segment.layer === 'front')).toBe(true);
      expect(ribbon.segments.some((segment) => segment.layer === 'back')).toBe(true);
      expect(ribbon.nodes.length).toBeGreaterThan(4);
      expect(ribbon.sparks.length).toBeGreaterThan(3);
      expect(ribbon.bedPath).toContain('Z');
    }
    for (const letter of scene.letters) {
      expect(Math.abs(letter.tilt)).toBeLessThanOrEqual(0.9);
      expect(Math.abs(letter.lift)).toBeLessThanOrEqual(3);
    }
  });

  it('is deterministic and appending lowercase never reshuffles letters', () => {
    const a = generateEmberScene('ember', 7);
    const b = generateEmberScene('ember', 7);
    expect(emberGrowthIds(a)).toEqual(emberGrowthIds(b));
    const before = generateEmberScene('ABDULSABOO', 99);
    const after = generateEmberScene('ABDULSABOOr', 99);
    expect(after.letters.slice(0, before.letters.length)).toEqual(before.letters);
    expect(after.wisps.slice(0, before.wisps.length)).toEqual(before.wisps);
    expect(after.ribbons[0].path).not.toBe(before.ribbons[0].path);
  });

  it('space leaves a calm gap and only a trailing space waits with sparks', () => {
    const scene = generateEmberScene('AB CD', 5);
    expect(scene.ribbons).toHaveLength(2);
    expect(scene.ribbons.every((ribbon) => !ribbon.calmGap)).toBe(true);
    const trailing = generateEmberScene('bloom ', 5);
    expect(trailing.ribbons).toHaveLength(1);
    expect(trailing.ribbons[0].calmGap).toBe(true);
    expect(trailing.ribbons[0].gapAt).not.toBeNull();
    const bridged = generateEmberScene('bloom g', 5);
    expect(bridged.ribbons).toHaveLength(2);
    expect(bridged.ribbons[0].calmGap).toBe(false);
  });

  it('wraps on mobile with one ribbon per line and no squash', () => {
    const scene = generateEmberScene('ABDUL SABOOR EMBER SMOKE', 11, undefined, 980);
    expect(scene.lineCount).toBeGreaterThan(1);
    const lineYs = new Set(scene.letters.map((letter) => letter.anchor.y));
    expect(lineYs.size).toBe(scene.lineCount);
    for (const ribbon of scene.ribbons) {
      const letters = scene.letters.filter(
        (letter) => letter.characterIndex >= ribbon.fromIndex
          && letter.characterIndex <= ribbon.toIndex,
      );
      expect(new Set(letters.map((letter) => letter.anchor.y)).size).toBe(1);
    }
  });

  it('drag wind drifts near letters gently and tap finds a letter', () => {
    const near = windPull({ x: 100, y: 100 }, { x: 180, y: 100 });
    const far = windPull({ x: 100, y: 100 }, { x: 1100, y: 100 });
    expect(near.x).toBeGreaterThan(20);
    expect(Math.abs(far.x)).toBeLessThan(6);
    expect(windPull({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });

    const scene = generateEmberScene('ember', 42);
    const target = nearestEmberTap(scene, {
      x: scene.letters[1].centre.x + 8,
      y: scene.letters[1].centre.y,
    });
    expect(target?.letterId).toBe(scene.letters[1].id);
    expect(nearestEmberTap(scene, { x: -99999, y: -99999 })).toBeNull();
  });
});

describe('Ember world state', () => {
  it('round-trips w=ember and keeps Bloom unmarked', () => {
    const url = encodeSharedState(
      { text: 'ember', background: 'ember-night', seed: 12, world: 'ember' },
      'https://example.test/typeverse/',
    );
    expect(url).toContain('w=ember');
    expect(url).toContain('p=ember-night');
    expect(decodeSharedState(new URL(url).search).world).toBe('ember');
    const bloom = encodeSharedState(
      { text: 'ember', background: 'rose-noir', seed: 12, world: 'bloom' },
      'https://example.test/typeverse/?w=ember',
    );
    expect(new URL(bloom).searchParams.has('w')).toBe(false);
  });

  it('deleted Neon and Ocean links land in Ember on Ember Night with words intact', () => {
    const legacy = decodeSharedState('?w=neon-rain&p=neon-alley&t=ABDUL%20SABOOR&seed=42');
    expect(legacy.world).toBe('ember');
    expect(legacy.background).toBe('ember-night');
    expect(legacy.text).toBe('ABDUL SABOOR');
    expect(legacy.seed).toBe(42);
    expect(decodeSharedState('?w=neon').world).toBe('ember');
    const oceanLegacy = decodeSharedState('?w=ocean&p=deep-reef&t=ABDUL%20SABOOR&seed=42');
    expect(oceanLegacy.world).toBe('ember');
    expect(oceanLegacy.background).toBe('ember-night');
    expect(oceanLegacy.text).toBe('ABDUL SABOOR');
    expect(oceanLegacy.seed).toBe(42);
    const oceanRewritten = encodeSharedState(
      { text: oceanLegacy.text ?? '', background: oceanLegacy.background ?? 'ember-night', seed: oceanLegacy.seed ?? 1, world: oceanLegacy.world },
      'https://example.test/typeverse/?w=ocean&p=deep-reef',
    );
    expect(oceanRewritten).toContain('w=ember');
    expect(oceanRewritten).not.toContain('ocean');
    expect(oceanRewritten).not.toContain('deep-reef');
    const rewritten = encodeSharedState(
      { text: legacy.text ?? '', background: legacy.background ?? 'ember-night', seed: legacy.seed ?? 1, world: legacy.world },
      'https://example.test/typeverse/?w=neon-rain&p=neon-alley',
    );
    expect(rewritten).toContain('w=ember');
    expect(rewritten).toContain('p=ember-night');
    expect(rewritten).not.toContain('neon');
  });

  it('uses Ember Night only until a background is explicitly chosen', () => {
    expect(backgroundForWorldSwitch('rose-noir', 'ember', false)).toBe('ember-night');
    expect(backgroundForWorldSwitch('ember-night', 'bloom', false)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('ember-night', 'cosmic', false)).toBe('void-nebula');
    expect(backgroundForWorldSwitch('paper', 'ember', true)).toBe('paper');
    expect(BACKGROUNDS['ember-night'].hearth?.glowB).toBe('#ffb056');
  });

  it('names Ember verbs in the hint', () => {
    expect(hintForWorldStyle('ember', 'original')).toContain('tap a letter');
    expect(hintForWorldStyle('ember', 'original')).toContain('drag wind');
    expect(hintForWorldStyle('ember', 'original')).toContain('backspace ashes');
    expect(hintForWorldStyle('ember', 'crayon')).toContain('backspace rubs out');
    expect(hintForWorldStyle('ember', 'original', true)).toContain('drag wind');
  });

  it('poster and export motion are smoke-flavoured at authored durations', () => {
    expect(exportMotionLabel('sway', 'ember')).toBe('Ember sway');
    expect(exportMotionLabel('grow', 'ember')).toBe('Kindle');
    const frame = posterFrame('breathe', 0.25, 1, 'ember');
    expect(Math.abs(frame.translateX)).toBeGreaterThan(0);
    const loop = exportMotionFrame('sway', 0.25, 1, 'ember');
    expect(loop.reveal).toBe(1);
    expect(posterFrame('visitor', 0.5, 1, 'ember').perchStep).toBe(1);
  });
});

describe('Ember rendering', () => {
  it('renders warm letters, woven smoke, hero wisps and Ember Night themed', () => {
    const html = markup();
    expect(html).toContain('data-ember-hearth="ember-night"');
    expect(html).toContain('Ember smoke spelling ABDUL SABOOR');
    expect(html).toContain('data-ember-letter="true"');
    expect(html).toContain('data-ember-ribbon="true"');
    expect(html).toContain('data-ember-smoke="true"');
    expect(html).toContain('data-ember-smoke-front="true"');
    expect(html).toContain('data-ember-wisp-form="flame"');
    expect(html).toContain('data-ember-wisp-form="coal"');
    expect(html).toContain('data-ember-wisp-form="twig"');
    expect(html).toContain('data-ember-layer="front"');
    expect(html).toContain('data-ember-sparks="back"');
    expect(html).toContain(BACKGROUNDS['ember-night'].vine);
    expect(html).toContain(BACKGROUNDS['ember-night'].flower);
  });

  it('Minimal is flat palette with no hearth nodes', () => {
    const html = markup('original', 'minimal');
    expect(html).toContain('data-background-mode="minimal"');
    expect(html).not.toContain('data-ember-hearth=');
    expect(html).not.toContain('hearth-base');
    expect(html).toContain(`fill="${BACKGROUNDS['ember-night'].page}"`);
  });

  it('Themed derives hearth motifs from any palette, light included', () => {
    const html = markup('original', 'themed', BACKGROUNDS.butter);
    expect(html).toContain('data-ember-hearth="derived"');
    expect(html).toContain(BACKGROUNDS.butter.flower);
    expect(html).toContain(BACKGROUNDS.butter.flowerDeep);
  });

  it('all three styles redraw the hearth', () => {
    expect(markup('cross-stitch')).toContain('stitch-ivory');
    expect(markup('cross-stitch')).toContain('stitch-smoke');
    expect(markup('crayon')).toContain('data-ember-ribbon="true"');
    expect(markup('original')).toContain('data-ember-letter="true"');
  });

  it('fireflies, wind and bursts are export-ignored', () => {
    const html = markup('original', 'themed', BACKGROUNDS['ember-night'], {
      fireflies: true,
      fireflySummoned: true,
      windTrail: [{ x: 0, y: 0 }, { x: 120, y: 40 }],
      clickBursts: [{
        id: 1, world: 'ember', x: 100, y: -60, radius: 54, energy: 1,
        fit: { scale: fit.scale, tx: fit.tx, ty: fit.ty },
      }],
    });
    expect(html).toContain('data-firefly-visitor="true"');
    expect(html).toContain('data-firefly-pair="true"');
    expect(html).toContain('data-ember-firefly="companion"');
    expect(html).toContain('data-wind="true"');
    expect(html).toContain('data-click-burst="ember"');
    expect(html).toContain('data-export-ignore="true"');
  });

  it('stage, Poster and Export wire Ember with no Tune and no Neon or Ocean code', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const poster = readFileSync('src/components/Poster.tsx', 'utf8');
    const exporter = readFileSync('src/components/ExportPanel.tsx', 'utf8');
    expect(app).toContain("changeWorld('ember')");
    expect(app).toContain('Alt+F');
    expect(app).not.toContain('NeonScene');
    expect(app).not.toContain('neon-rain');
    expect(app).not.toContain('OceanScene');
    expect(poster).not.toContain('ocean');
    expect(poster).toContain("onWorldChange?.('ember')");
    expect(poster).toContain('exportFileStem(world, text)');
    expect(exporter).toContain('exportFileStem(world, text, frameId)');
    expect(exporter).toContain('<EmberScene');
    expect(app).not.toContain('ThemePanel');
  });
});
