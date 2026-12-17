import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { mapPrunedIdsForLine } from './exportPanel';
import { initialOverlay } from './navigation';
import { generateBloomScene } from './scene';
import { livePrunedIds } from './typing';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v76 more', () => {
  it('restores the overlay a reload sentinel names', () => {
    expect(initialOverlay('type', { typeverseLayer: 'help', typeverseIndex: 1 }))
      .toMatchObject({ mode: 'type', helpOpen: true });
    expect(initialOverlay('type', { typeverseLayer: 'more', typeverseIndex: 1 }).moreOpen)
      .toBe(true);
    const directPosterExport = initialOverlay('poster', {
      typeverseLayer: 'export', typeverseIndex: 1,
    });
    expect(directPosterExport).toMatchObject({
      mode: 'type', exportOpen: true, exportOrigin: 'poster',
    });
    expect(directPosterExport.stack[0]).toEqual({
      layer: 'poster', sentinel: false, index: 0,
    });
    const openedPosterHelp = initialOverlay('poster', {
      typeverseLayer: 'help', typeverseIndex: 2,
    });
    expect(openedPosterHelp).toMatchObject({ mode: 'poster', helpOpen: true });
    expect(openedPosterHelp.stack[0].sentinel).toBe(true);
    const stacked = initialOverlay('poster', {
      typeverseLayer: 'help', typeverseIndex: 3,
      typeverseStack: [
        { layer: 'poster', sentinel: true, index: 1 },
        { layer: 'export', sentinel: true, index: 2 },
        { layer: 'help', sentinel: true, index: 3 },
      ],
    });
    expect(stacked).toMatchObject({
      mode: 'type', exportOpen: true, helpOpen: true, exportOrigin: 'poster',
    });
    const app = read('../App.tsx');
    expect(app).toContain('typeverseStack: result.stack');
    expect(app).toContain('useState(restoredOverlay.exportOpen)');
  });

  it('gates key routes on held IME drafts and bounds the commit guard', () => {
    const app = read('../App.tsx');
    expect(app).toContain('if (composingRef.current || compositionDraft !== null) return;');
    expect(app).toContain('Date.now() - compositionCommitRef.current.at < 120');
    expect(app).toContain('const shareSeed = seedForNewWord(state.text, shareText, state.seed);');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('!wordsComposingRef.current && wordsDraft === null');
    expect(poster).toContain('onTextChangeRef.current(wordsDraftRef.current)');
    expect(poster).toContain('Date.now() - wordsCommitRef.current.at < 120');
  });

  it('bounds prune drags and kills resurrecting cuts', () => {
    const app = read('../App.tsx');
    expect(app).toContain('if (event.buttons === 0)');
    expect(app).toContain('Math.min(48, Math.max(1, Math.ceil(segment / 10)))');
    expect(app).toContain('.chrome-top, .background-controls');
    // Prune runner in ab, delete endpoint, retype ac: fresh runner.
    expect(livePrunedIds(['runner-7-0'], 'ab', 'a', 7)).toEqual([]);
    expect(livePrunedIds(['runner-7-0'], 'ab', 'abc', 7)).toEqual(['runner-7-0']);
    // Edge tail cut dies when append makes it internal.
    expect(livePrunedIds(['tail-7-1-1'], 'ab', 'abc', 7)).toEqual([]);
    expect(livePrunedIds(['tail-7-1-1'], 'ab', 'ab ', 7)).toEqual(['tail-7-1-1']);
  });

  it('maps wrapped-line edge tails into poster and export lines', () => {
    const lines = ['bloom', 'garden'];
    expect([...mapPrunedIdsForLine(['tail-7-4-1'], 'bloom garden', lines, 0, 7)])
      .toEqual(['tail-7-4-1']);
    expect([...mapPrunedIdsForLine(['tail-7-6--1'], 'bloom garden', lines, 1, 7)])
      .toEqual([`tail-${7 + 7919}-0--1`]);
    // Runner before a space with no same-line endpoint maps nothing.
    expect(mapPrunedIdsForLine(['runner-7-4'], 'bloom garden', lines, 0, 7).size)
      .toBe(0);
  });

  it('reuses unchanged growth identity across appends', () => {
    const cosmicBefore = generateCosmicScene('orbit', 7);
    const cosmicAfter = generateCosmicScene('orbits', 7);
    for (const system of cosmicBefore.systems) {
      const kept = cosmicAfter.systems.find((next) => next.id === system.id);
      // De-collision may shrink a later body into a clone, but
      // unchanged systems keep object identity for memo layers.
      if (kept?.radius === system.radius) expect(kept).toBe(system);
    }
    const emberBefore = generateEmberScene('ember', 7);
    const emberAfter = generateEmberScene('embers', 7);
    for (const letter of emberBefore.letters) {
      const kept = emberAfter.letters.find((next) => next.id === letter.id);
      if (kept && kept.centre.x === letter.centre.x) expect(kept).toBe(letter);
    }
    const bloomBefore = generateBloomScene('bloom', 7);
    const bloomAfter = generateBloomScene('blooms', 7);
    for (const runner of bloomBefore.runners) {
      const kept = bloomAfter.runners.find((next) => next.id === runner.id);
      if (kept && kept.path === runner.path) expect(kept).toBe(runner);
    }
  });

  it('keeps ghost retype, phantom connectors and worker current', () => {
    const app = read('../App.tsx');
    expect(app).toContain('setGhosts(dropLive)');
    expect(app).toContain('if (ordinal < letters.length - 1)');
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v84'");
  });
});
