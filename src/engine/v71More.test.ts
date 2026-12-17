import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { overlayLayers, reconcileOverlayStack } from './navigation';
import {
  mapNormalisedSelection, shouldHoldCompositionDraft,
} from './typing';
import { normaliseTextInput, sanitiseText } from './urlState';
import { wrapForFrame } from './exportPanel';
import { typeFit } from './scene';
import { applyStyleUrl } from './styleModes';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v71 more', () => {
  it('stacks Help over Poster and Export over its origin', () => {
    expect(overlayLayers('poster', false, true)).toEqual(['poster', 'help']);
    expect(overlayLayers('type', true, false, 'poster')).toEqual(['poster', 'export']);
    expect(overlayLayers('type', true, false)).toEqual(['export']);
    expect(overlayLayers('type', false, false)).toEqual([]);
  });

  it('pushes sentinels on open and steps back on UI close', () => {
    const opened = reconcileOverlayStack([], ['poster'], 0);
    expect(opened.push).toEqual([{ layer: 'poster', sentinel: true, index: 1 }]);
    expect(opened.back).toBe(0);
    const help = reconcileOverlayStack(opened.stack, ['poster', 'help'], 1);
    expect(help.push).toEqual([{ layer: 'help', sentinel: true, index: 2 }]);
    const closedHelp = reconcileOverlayStack(help.stack, ['poster'], 2);
    expect(closedHelp.back).toBe(1);
    expect(closedHelp.stack).toEqual(opened.stack);
  });

  it('never steps back over a direct Poster link', () => {
    const direct = [{ layer: 'poster' as const, sentinel: false, index: 0 }];
    const closed = reconcileOverlayStack(direct, [], 0);
    expect(closed.back).toBe(0);
    const exportOver = reconcileOverlayStack(direct, ['poster', 'export'], 0);
    expect(exportOver.push).toEqual([{ layer: 'export', sentinel: true, index: 1 }]);
    const backToPoster = reconcileOverlayStack(exportOver.stack, ['poster'], 1);
    expect(backToPoster.back).toBe(1);
    expect(backToPoster.stack).toEqual(direct);
  });

  it('holds IME drafts and maps the Poster cursor through normalising', () => {
    expect(shouldHoldCompositionDraft({ isComposing: true })).toBe(true);
    expect(shouldHoldCompositionDraft({ inputType: 'insertCompositionText' })).toBe(true);
    expect(shouldHoldCompositionDraft({ inputType: 'insertText' })).toBe(false);
    // Leading space removed before the cursor: cursor shifts left.
    expect(mapNormalisedSelection(' bloom', 3, 3, normaliseTextInput))
      .toEqual({ start: 2, end: 2 });
    // Emoji removed before the cursor, selection range kept.
    expect(mapNormalisedSelection('ab\u{1F600}cd', 4, 6, normaliseTextInput))
      .toEqual({ start: 2, end: 4 });
    // Over-cap typing keeps the cursor where the edit happened.
    const full = 'a'.repeat(48);
    expect(mapNormalisedSelection(`${full}x`, 49, 49, normaliseTextInput))
      .toEqual({ start: 48, end: 48 });
  });

  it('wires Back, chunk recovery and composition drafts in App', () => {
    const app = read('../App.tsx');
    expect(app).toContain("window.addEventListener('popstate', onPopState)");
    expect(app).toContain('window.history.replaceState(window.history.state');
    expect(app).not.toContain('replaceState(null');
    expect(app).toContain('__typeverseRecoveryUrl');
    expect(app).toContain('onCompositionStart');
    expect(app).toContain('compositionDraft ?? state.text');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('wordsDraft ?? text');
    expect(poster).toContain('mapNormalisedSelection');
    expect(poster).toContain('isComposingEvent(event.nativeEvent)');
  });

  it('memoises sublayers without memo breakers and bumps the cache', () => {
    for (const file of ['BloomScene', 'CosmicScene', 'EmberScene']) {
      const source = read(`../components/${file}.tsx`);
      expect(source).toContain('const backdropViewBox = useMemo');
      expect(source).toContain('viewBox={backdropViewBox}');
    }
    const bloom = read('../components/BloomScene.tsx');
    expect(bloom).toContain('const PlantLayer = memo');
    expect(bloom).toContain('const Flower = memo');
    const ember = read('../components/EmberScene.tsx');
    expect(ember).toContain('const displayLetters = useMemo');
    const worker = read('../../public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v87'");
  });

  it('wraps a 48-character poster phrase fast and losslessly', () => {
    const phrase = 'blooming gardens everywhere under quiet moons';
    const lines = wrapForFrame(phrase, '1:1');
    expect(lines.join(' ')).toBe(phrase);
    const started = performance.now();
    for (let i = 0; i < 20; i += 1) {
      wrapForFrame(`${phrase.slice(0, 44)} ${String.fromCharCode(97 + i)}bc`, '1:1');
    }
    // The old search cost over 100ms per call at this length.
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('keeps fit continuous when any capital joins a lowercase phrase', () => {
    const base = typeFit('hello world', 1050, 390, 844);
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const fit = typeFit(`hello world${letter}`, 1200, 390, 844);
      expect(fit.scale).toBeLessThanOrEqual(base.scale * 1.02);
      expect(fit.scale).toBeGreaterThanOrEqual(base.scale * 0.7);
      expect(fit.condense).toBe(1);
    }
  });

  it('claims Poster busy before flushing and reuses preview lines', () => {
    const poster = read('../components/Poster.tsx');
    for (const name of ['exportPng', 'exportVideo', 'exportFrames']) {
      const body = poster.slice(poster.indexOf(`const ${name}`));
      expect(body.indexOf("exportingRef.current = 'busy'"))
        .toBeLessThan(body.indexOf('await flushPendingStyle()'));
    }
    expect(poster).toContain('serialiseExportSvg(previewLines, layer, atProgress)');
    expect(poster).toContain('decorative: true');
    expect(poster).toContain('Poster preview spelling');
  });

  it('guards pinch focus, long-press menus and preview naming', () => {
    const app = read('../App.tsx');
    expect(app).toContain('pinchAtRef.current = Date.now()');
    expect(app).toContain('onContextMenu');
    const panel = read('../components/ExportPanel.tsx');
    expect(panel).toContain('decorative: true');
    expect(panel).toContain('Export preview spelling');
    const ember = read('../components/EmberScene.tsx');
    expect(ember).toContain('paint.lightStage ? 0.2 : 0.34');
  });

  it('keeps type symbols and a clean default address bar', () => {
    expect(sanitiseText('bloom \u00a9 \u00ae \u2122')).toBe('bloom \u00a9 \u00ae \u2122');
    const url = new URL(applyStyleUrl(
      'https://example.com/?style=original&spx=20.0&crw=0.018',
      null, 'original', { spx: 20, crw: 0.018 },
    ));
    expect(url.search).toBe('');
    const html = read('../../index.html');
    expect(html).not.toContain('rel="preload" href="./fonts/plex-mono');
  });
});
