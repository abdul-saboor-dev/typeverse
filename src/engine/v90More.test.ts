import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isVisitorWord } from './clickMotion';
import { exportMotionLabel } from './exportPanel';
import { POSTER_PRESETS } from './poster';
import { POSTER_MOTION_COPY } from './posterMotion';
import {
  decodeSessionDraft, decodeSharedState, encodeSharedState,
} from './urlState';
import {
  WORLD_LABELS, WORLD_ORDER, guardWorldId, isRetiredWorldParam,
  isWorldId, resolveWorldId,
} from './world';
import {
  BACKGROUND_ORDER, BACKGROUNDS, WORLD_PALETTES, backgroundForWorldSwitch,
  resolveBackgroundId,
} from '../themes/backgrounds';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v90 worlds, Autumn joined in v115', () => {
  it('narrows the world type and selector to Bloom, Cosmic and Autumn', () => {
    expect(WORLD_ORDER).toEqual(['bloom', 'cosmic', 'autumn']);
    expect(WORLD_LABELS).toEqual({ bloom: 'Bloom', cosmic: 'Cosmic', autumn: 'Autumn' });
    expect(isWorldId('bloom')).toBe(true);
    expect(isWorldId('cosmic')).toBe(true);
    expect(isWorldId('ember')).toBe(false);
    const world = read('./world.ts');
    expect(world).toContain("export type WorldId = 'bloom' | 'cosmic' | 'autumn';");
    const app = read('../App.tsx');
    expect(app).toContain('>bloom</button>');
    expect(app).toContain('>cosmic</button>');
    expect(app).toContain('>autumn</button>');
    expect(app).not.toContain('Alt+F');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('>Bloom</button>');
    expect(poster).toContain('>Cosmic</button>');
    expect(poster).toContain('>Autumn</button>');
  });

  it('lands retired world links in Cosmic with words, seed and style intact', () => {
    for (const legacy of ['ember', 'neon-rain', 'neon', 'ocean']) {
      expect(resolveWorldId(legacy)).toBe('cosmic');
      expect(isRetiredWorldParam(legacy)).toBe(true);
      const decoded = decodeSharedState(
        `?w=${legacy}&t=hello+world&seed=42&style=crayon`,
      );
      expect(decoded.world).toBe('cosmic');
      expect(decoded.text).toBe('hello world');
      expect(decoded.seed).toBe(42);
      expect(decoded.style).toBe('crayon');
    }
    expect(isRetiredWorldParam('bloom')).toBe(false);
    expect(isRetiredWorldParam('cosmic')).toBe(false);
    // A rewritten or shared URL strips the legacy parameters.
    const decoded = decodeSharedState('?w=ember&p=ember-night&t=hello&seed=42');
    const rewritten = encodeSharedState(
      {
        text: decoded.text ?? '', seed: decoded.seed ?? 0,
        world: decoded.world, background: decoded.background ?? 'void-nebula',
      },
      'https://example.test/typeverse/?w=ember&p=ember-night&t=hello&seed=42',
    );
    expect(new URL(rewritten).pathname).toBe('/cosmic/void-nebula');
    expect(new URL(rewritten).searchParams.has('w')).toBe(false);
    expect(rewritten).not.toContain('ember');
  });

  it('lands retired signature palettes on Void Nebula', () => {
    for (const legacy of ['ember-night', 'neon-alley', 'deep-reef']) {
      expect(resolveBackgroundId(legacy)).toBe('void-nebula');
      expect(decodeSharedState(`?w=cosmic&p=${legacy}&t=hello`).background)
        .toBe('void-nebula');
    }
    expect(BACKGROUND_ORDER).not.toContain('ember-night');
    expect(WORLD_PALETTES.bloom[0]).toBe('rose-noir');
    expect(WORLD_PALETTES.cosmic[0]).toBe('void-nebula');
    // Signature defaults: Bloom Rose noir, Cosmic Void Nebula.
    expect(backgroundForWorldSwitch('paper', 'bloom', false)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('paper', 'cosmic', false)).toBe('void-nebula');
    expect(backgroundForWorldSwitch('orchid', 'cosmic', true)).toBe('orchid');
  });

  it('migrates same-tab drafts and guards retired undo snapshots', () => {
    for (const legacy of ['ember', 'neon-rain', 'neon', 'ocean']) {
      const draft = decodeSessionDraft(
        `?t=hello+world&seed=42&w=${legacy}&p=ember-night&style=crayon`,
      );
      expect(draft?.world).toBe('cosmic');
      expect(draft?.background).toBe('void-nebula');
      expect(draft?.text).toBe('hello world');
      expect(draft?.seed).toBe(42);
      expect(draft?.style).toBe('crayon');
    }
    expect(guardWorldId('ember')).toBe('cosmic');
    expect(guardWorldId('ocean')).toBe('cosmic');
    expect(guardWorldId('bloom')).toBe('bloom');
    expect(guardWorldId('cosmic')).toBe('cosmic');
    expect(guardWorldId(null)).toBe('bloom');
    expect(guardWorldId('bogus')).toBe('bloom');
    const app = read('../App.tsx');
    expect(app).toContain('guardWorldId(stored.world)');
    expect(app).toContain('guardWorldId(storedNext.world)');
    expect(app).toContain('That world retired. Your words opened in Cosmic');
  });

  it('keeps poster presets, visitor labels and visitor words per world', () => {
    expect(POSTER_PRESETS.map((preset) => preset.id)).toEqual([
      'breathe', 'grow-wither', 'typed', 'gust', 'reach', 'scatter', 'visitor',
    ]);
    expect(POSTER_PRESETS.map((preset) => preset.durationSeconds))
      .toEqual([3, 6, 5, 4, 6, 6, 7]);
    expect(Object.keys(POSTER_MOTION_COPY)).toEqual(['bloom', 'cosmic', 'autumn']);
    expect(POSTER_MOTION_COPY.bloom.visitor.label).toBe('Butterfly visit');
    expect(POSTER_MOTION_COPY.cosmic.visitor.label).toBe('Spaceship visit');
    expect(POSTER_MOTION_COPY.autumn.visitor.label).toBe('Squirrel visit');
    expect(exportMotionLabel('sway', 'bloom')).toBe('Garden sway');
    expect(exportMotionLabel('sway', 'cosmic')).toBe('Orbit drift');
    expect(exportMotionLabel('sway', 'autumn')).toBe('Leaf fall');
    for (const word of ['bloom', 'cosmic', 'autumn', 'typeverse', 'devjunex', 'butterfly', 'spaceship', 'squirrel']) {
      expect(isVisitorWord(word), word).toBe(true);
    }
    for (const word of ['ember', 'firefly', 'fireflies']) {
      expect(isVisitorWord(word), word).toBe(false);
    }
  });

  it('leaves no retired-world copy in app, poster, index or README', () => {
    // Legacy values may only live in migration code (world.ts,
    // backgrounds.ts), never in user-facing surfaces.
    for (const path of [
      '../App.tsx', '../components/Poster.tsx',
      '../components/ExportPanel.tsx', '../styles.css',
      '../../index.html', '../../README.md',
      '../../public/manifest.webmanifest',
    ]) {
      expect(read(path), path).not.toMatch(/ember|firefly|fireflies/i);
    }
  });

  it('bumps the service worker cache to v90', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v115'");
  });
});
