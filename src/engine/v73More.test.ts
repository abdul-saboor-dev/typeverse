import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CosmicScene } from '../components/CosmicScene';
import { EmberScene } from '../components/EmberScene';
import { BACKGROUNDS } from '../themes/backgrounds';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { X_HEIGHT } from './scene';
import { decodeSessionDraft, encodeSessionDraft } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

describe('v73 more', () => {
  it('keeps plain typing in a same-tab draft only', () => {
    const draft = encodeSessionDraft({
      text: 'ember garden', background: 'paper', backgroundChosen: true,
      backgroundMode: 'minimal', seed: 42, world: 'ember',
      style: 'crayon', styleParams: { spx: 17.1, crw: 0.03 },
      prunedIds: ['plant-1-e'],
    });
    expect(draft).toContain('t=ember+garden');
    expect(decodeSessionDraft(draft)).toMatchObject({
      text: 'ember garden', background: 'paper', backgroundMode: 'minimal',
      seed: 42, world: 'ember', style: 'crayon',
    });
    expect(encodeSessionDraft({
      text: ' ', background: 'paper', seed: 1,
    })).toBeNull();
    expect(decodeSessionDraft('?t=%20%20')).toBeNull();
    expect(decodeSessionDraft('not a draft')).toBeNull();

    const app = read('../App.tsx');
    expect(app).toContain('Words restored from this tab');
    expect(app).toContain('window.sessionStorage.setItem(SESSION_DRAFT_KEY, draft)');
    expect(app).toContain('window.sessionStorage.removeItem(SESSION_DRAFT_KEY)');
    expect(app).not.toContain('localStorage.setItem(SESSION_DRAFT_KEY');
  });

  it('gives Ember more readable flames without eating glyphs', () => {
    let flames = 0;
    let wisps = 0;
    for (const seed of [1, 7, 42, 99, 20261216]) {
      const scene = generateEmberScene('ember garden orbit', seed);
      flames += scene.wisps.filter((wisp) => wisp.kind === 'flame').length;
      wisps += scene.wisps.length;
      expect(scene.wisps.filter((wisp) => wisp.above && wisp.kind === 'flame' && wisp.layer === 'front').length)
        .toBeLessThanOrEqual(7);
    }
    expect(flames / wisps).toBeGreaterThan(0.6);

    const tomato = renderToStaticMarkup(createElement(EmberScene, {
      scene: generateEmberScene('ember garden', 7),
      theme: BACKGROUNDS.tomato,
      stillIds: new Set<string>(), ghosts: [], displayText: 'ember garden',
      viewBox: { x: 0, y: 0, width: 1280, height: 720 },
      fit, exportFit: fit, caretStill: true, hideCaret: true,
    }));
    // Orange-red flame on red, soft wide smoke, stronger core.
    expect(tomato).toContain(`fill="${BACKGROUNDS.tomato.flower}"`);
    expect(tomato).toContain('stroke-width="38"');
    expect(tomato).toContain('stroke-width="3.6"');
    expect(read('../components/EmberScene.tsx')).not.toContain('echoPath');
    expect(read('./ember.ts')).not.toContain('echoPath');
  });

  it('breaks Cosmic shelf regularity and calms birth motion', () => {
    const radii: number[] = [];
    for (const seed of [1, 3, 7, 11, 42, 99]) {
      const scene = generateCosmicScene('cosmic orbit garden', seed);
      for (const system of scene.systems) {
        radii.push(system.radius);
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.551);
      }
      const before = generateCosmicScene('orbit', seed);
      const after = generateCosmicScene('orbits', seed);
      for (const system of before.systems) {
        const kept = after.systems.find((next) => next.id === system.id);
        expect(kept?.body).toEqual(system.body);
        expect(kept?.radius).toBe(system.radius);
      }
    }
    expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(1.7);

    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('motionDuration(850, controls.birthSpeed)');
    expect(cosmic).toContain('delay + 220');
    expect(cosmic).toContain('fill={paint.star}');
    const styles = read('../styles.css');
    expect(styles).toContain('scale(1.07)');
    expect(styles).toContain('ember-wisp-sway 3.8s');
    expect(styles).not.toContain('background-status');
  });

  it('spares 3G connections and bumps the offline cache', () => {
    const app = read('../App.tsx');
    expect(app).toContain("connection?.effectiveType === '3g'");
    const worker = read('../../public/sw.js');
    expect(worker).toContain("connection.effectiveType === '3g'");
    expect(worker).toContain('typeverse-v87');
  });
});

describe('v73 audit follow-up', () => {
  const app = read('../App.tsx');
  it('coalesces rapid look exploration into one undo step', async () => {
    const { shouldCoalesceLook } = await import('./typing');
    const burst = { kind: 'background' as const, at: 1000, startedAt: 1000 };
    expect(shouldCoalesceLook(burst, 'background', 1800)).toBe(true);
    expect(shouldCoalesceLook(burst, 'world', 1800)).toBe(false);
    expect(shouldCoalesceLook(burst, 'background', 2300)).toBe(false);
    expect(shouldCoalesceLook(
      { kind: 'background', at: 4900, startedAt: 1000 }, 'background', 5100,
    )).toBe(false);
    expect(app).toContain("}, 'world');");
    expect(app).toContain("updateWithHistory({ ...state, background, backgroundChosen: true }, 'background')");
  });

  it('types AltGr characters and guards undo during poster export', async () => {
    const { isAltGrPrintable } = await import('./typing');
    expect(isAltGrPrintable({ ctrlKey: true, altKey: true, key: '@' })).toBe(true);
    expect(isAltGrPrintable({ ctrlKey: true, altKey: true, key: '€' })).toBe(true);
    expect(isAltGrPrintable({ ctrlKey: true, altKey: true, key: 'Backspace' })).toBe(false);
    expect(isAltGrPrintable({ ctrlKey: true, key: 'z' })).toBe(false);
    expect(isAltGrPrintable({ altKey: true, key: 'b' })).toBe(false);
    expect(app).toContain('isAltGrPrintable(event)');
    expect(app).toContain('if (posterExporting) {\n      announce(\'Wait for the poster export');
  });

  it('closes the More menu with Back instead of leaving', async () => {
    const { overlayLayers } = await import('./navigation');
    expect(overlayLayers('type', false, false, 'type', true)).toEqual(['more']);
    expect(overlayLayers('poster', false, false, 'type', true)).toEqual(['poster', 'more']);
    expect(overlayLayers('type', false, true, 'type', true)).toEqual(['help']);
    expect(app).toContain("top.layer === 'more'");
    expect(app).toContain("layer === 'more'");
  });

  it('error boundary reload carries the exact recovery URL', () => {
    const main = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
    expect(main).toContain('window.__typeverseRecoveryUrl');
    expect(main).toContain('Your words come back with it');
  });
});
