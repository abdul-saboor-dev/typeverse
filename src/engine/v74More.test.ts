import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { CosmicScene } from '../components/CosmicScene';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { generateBloomScene, growthIds } from './scene';
import { decodeSharedState, encodeSharedState } from './urlState';
import { BACKGROUNDS } from '../themes/backgrounds';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

describe('v74 more', () => {
  it('shares heavily pruned gardens as compact cut tokens', () => {
    const text = 'bloom garden orbit ember cosmic typeverse word';
    const scene = generateBloomScene(text, 4294967295);
    const prunedIds = growthIds(scene);
    const shared = encodeSharedState(
      { text, background: 'rose-noir', seed: 4294967295, prunedIds },
      'https://example.test/typeverse',
    );
    const cut = new URL(shared).searchParams.get('cut') ?? '';
    // Every growth cut, yet the cut parameter stays short:
    // seed and character are not repeated per snip.
    expect(cut.split('.')).toHaveLength(prunedIds.length);
    expect(cut.length).toBeLessThan(prunedIds.length * 5);
    expect(cut).not.toContain('plant-');
    expect(decodeSharedState(new URL(shared).search).prunedIds)
      .toEqual(prunedIds);
  });

  it('still decodes long-form cut links and mismatched seeds', () => {
    const legacy = decodeSharedState(
      '?t=a.b&seed=7&cut=plant-7-1-%252E.runner-7-0.tail-7-2--1',
    );
    expect(legacy.prunedIds).toEqual(['plant-7-1-.', 'runner-7-0', 'tail-7-2--1']);
    // An id from another seed keeps its exact long form.
    const shared = encodeSharedState(
      { text: 'bloom', background: 'paper', seed: 7, prunedIds: ['plant-9-0-b', 'plant-7-1-l'] },
      'https://example.test/',
    );
    expect(new URL(shared).searchParams.get('cut')).toBe('plant-9-0-b.p1');
    expect(decodeSharedState(new URL(shared).search).prunedIds)
      .toEqual(['plant-9-0-b', 'plant-7-1-l']);
    // Compact tokens without a seed or text plant nothing.
    expect(decodeSharedState('?cut=p1.r2.t3l').prunedIds).toEqual([]);
  });

  it('reuses unchanged plants and systems when appending', () => {
    const before = generateBloomScene('bloom garden', 7);
    const after = generateBloomScene('bloom gardens', 7);
    for (let i = 0; i < before.plants.length; i += 1) {
      expect(after.plants[i]).toBe(before.plants[i]);
    }
    // Runner stem width is scaled once at generation, never
    // multiplied again by a later scene build.
    const again = generateBloomScene('bloom garden', 7);
    expect(again.runners.map((runner) => runner.stemWidth))
      .toEqual(before.runners.map((runner) => runner.stemWidth));
    expect(again.tails.map((tail) => tail.stemWidth))
      .toEqual(before.tails.map((tail) => tail.stemWidth));

    const cosmicBefore = generateCosmicScene('orbit', 7);
    const cosmicAfter = generateCosmicScene('orbits', 7);
    for (let i = 0; i < cosmicBefore.systems.length; i += 1) {
      expect(cosmicAfter.systems[i].body).toBe(cosmicBefore.systems[i].body);
      expect(cosmicAfter.systems[i].radius).toBe(cosmicBefore.systems[i].radius);
    }
    // De-collision clones, so a shrunk radius never sticks in
    // the cache and shrinks the next scene further.
    const crowded = generateCosmicScene('mmmmmmmmmm', 7);
    const crowdedAgain = generateCosmicScene('mmmmmmmmmm', 7);
    expect(crowdedAgain.systems.map((system) => system.radius))
      .toEqual(crowded.systems.map((system) => system.radius));
  });

  it('un-grows ghost tails and links with the removed plant', () => {
    const previous = generateBloomScene('bloom', 7);
    const tail = previous.tails[previous.tails.length - 1];
    const html = renderToStaticMarkup(createElement(BloomScene, {
      scene: generateBloomScene('bloo', 7),
      theme: BACKGROUNDS['rose-noir'],
      prunedIds: new Set<string>(),
      stillIds: new Set<string>(),
      ghosts: [{ key: 1, scene: previous, ids: new Set([tail.id]), fit }],
      displayText: 'bloo',
      viewBox: { x: 0, y: 0, width: 1280, height: 720 },
      fit,
      exportFit: fit,
      caretStill: true,
      hideCaret: true,
      ambientPhase: 'idle',
      ambientCycle: 0,
      perchIndex: 0,
    }));
    const ghost = html.slice(html.indexOf('data-ghost="true"'));
    expect(ghost).toContain(`data-growth-id="${tail.id}"`);
    expect(ghost).toContain('stem-retract');
  });

  it('retracts Cosmic ghost links and tails with their system', () => {
    const previous = generateCosmicScene('orbit', 7);
    const ids = new Set([
      ...previous.links.map((link) => link.id),
      ...previous.tails.map((tail) => tail.id),
    ]);
    const html = renderToStaticMarkup(createElement(CosmicScene, {
      scene: generateCosmicScene('orbi', 7),
      theme: BACKGROUNDS['void-nebula'],
      stillIds: new Set<string>(),
      ghosts: [{ key: 1, scene: previous, ids, fit }],
      displayText: 'orbi',
      viewBox: { x: 0, y: 0, width: 1280, height: 720 },
      fit,
      exportFit: fit,
      caretStill: true,
      hideCaret: true,
    }));
    const ghost = html.slice(html.indexOf('data-ghost="true"'));
    for (const id of ids) expect(ghost).toContain(`data-growth-id="${id}"`);
    expect(ghost).toContain('cosmic-orbit-retract');
    expect(ghost).toContain('cosmic-ghost-head');
  });

  it('guarantees Ember kind variety in every six slots', () => {
    for (const seed of [1, 7, 42, 20261216]) {
      const scene = generateEmberScene('ember garden orbit cosmic', seed);
      const kinds = scene.wisps.map((wisp) => wisp.kind);
      expect(kinds[0]).toBe('flame');
      expect(kinds).toContain('coal');
      expect(kinds).toContain('twig');
      const flames = kinds.filter((kind) => kind === 'flame').length;
      expect(flames / kinds.length).toBeGreaterThan(0.55);
      // Appending never changes an earlier wisp kind.
      const grown = generateEmberScene('ember garden orbit cosmics', seed);
      expect(grown.wisps.slice(0, kinds.length).map((wisp) => wisp.kind))
        .toEqual(kinds);
    }
  });

  it('keeps Poster preview at device quality under full export', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('quality: options.exportSource ? quality : deviceQuality');
    expect(poster).toContain('1000 / deviceQuality.previewFps');
    const exporter = read('../components/ExportPanel.tsx');
    expect(exporter).toContain('1000 / deviceQuality.previewFps');
  });

  it('travels moons along their elliptical guide', () => {
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain("'--moon-d'");
    const styles = read('../styles.css');
    expect(styles).toContain('translate(calc(var(--moon-d) * 0.707), calc(var(--moon-d) * 0.255))');
    expect(styles).not.toContain('@keyframes cosmic-moon-orbit {\n  from { transform: rotate(0deg); }');
  });
});
