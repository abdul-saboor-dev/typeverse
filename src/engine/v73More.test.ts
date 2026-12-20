import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { X_HEIGHT } from './scene';
import { decodeSessionDraft, encodeSessionDraft } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v73 more', () => {
  it('keeps plain typing in a same-tab draft only', () => {
    const draft = encodeSessionDraft({
      text: 'cosmic garden', background: 'dawn', backgroundChosen: true,
      backgroundMode: 'minimal', seed: 42, world: 'cosmic',
      style: 'crayon', styleParams: { crw: 0.03 },
      prunedIds: ['plant-1-e'],
    });
    expect(draft).toContain('t=cosmic+garden');
    expect(decodeSessionDraft(draft)).toMatchObject({
      text: 'cosmic garden', background: 'dawn', backgroundMode: 'minimal',
      seed: 42, world: 'cosmic', style: 'crayon',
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

  it('breaks Cosmic shelf regularity and calms birth motion', () => {
    const radii: number[] = [];
    for (const seed of [1, 3, 7, 11, 42, 99]) {
      const scene = generateCosmicScene('cosmic orbit garden', seed);
      for (const system of scene.systems) {
        radii.push(system.radius);
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.7);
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
    expect(cosmic).toContain('motionDuration(780, paint.controls.birthSpeed)'); // orbit draw gone since v112
    expect(cosmic).toContain('delay + 220');
    expect(cosmic).toContain('fill={paint.star}');
    const styles = read('../styles.css');
    expect(styles).not.toContain('background-status');
  });

  it('spares 3G connections and bumps the offline cache', () => {
    const app = read('../App.tsx');
    expect(app).toContain("connection?.effectiveType === '3g'");
    const worker = read('../../public/sw.js');
    expect(worker).toContain("connection.effectiveType === '3g'");
    expect(worker).toContain('typeverse-v113');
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
