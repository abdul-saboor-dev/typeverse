import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { BACKGROUNDS } from '../themes/backgrounds';
import { QUALITY_PROFILES } from './quality';
import { generateBloomScene } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function bloomMarkup(tier: 'high' | 'low'): string {
  return renderToStaticMarkup(createElement(BloomScene, {
    scene: generateBloomScene('bloom garden roses grow here now please', 7),
    theme: BACKGROUNDS['rose-noir'],
    prunedIds: new Set<string>(), stillIds: new Set<string>(), ghosts: [],
    displayText: 'bloom garden roses grow here now please',
    viewBox, fit, exportFit: fit, caretStill: true, hideCaret: true,
    ambientPhase: 'idle' as const, ambientCycle: 0, perchIndex: 0,
    quality: QUALITY_PROFILES[tier],
  }));
}

describe('v69 more', () => {
  it('keeps optional chunk loads from reloading away unshared words', () => {
    const app = read('../App.tsx');
    expect(app).toContain('if (quiet || cancelled() || !navigator.onLine) throw error;');
    expect(app).toContain('loadBloomScene(true).catch');
    expect(app).toContain('loadPoster(true).catch');
    expect(app).not.toContain('onMouseEnter={() => { void loadPoster(); }}');
  });

  it('persists Poster work and restores drag keyboard only if it was open', () => {
    const app = read('../App.tsx');
    expect(app).toContain("params.get('mode') === 'poster'");
    expect(app).toContain('setSharedSync(true);');
    expect(app).toContain('inputWasActive: document.activeElement === inputRef.current');
    expect(app).toContain('else if (drag.inputWasActive)');
    expect(app).toContain("event.key === 'Dead'");
    expect(app).toContain("matches(':focus-visible')");
  });

  it('rasterises Export at file size and keeps backdrop preview still', () => {
    const exporter = read('../components/ExportPanel.tsx');
    const styles = read('../styles.css');
    expect(exporter).toContain('target?.width ?? spec.width * 2');
    expect(exporter).toContain("loadFrameImage('backdrop', controller.signal, loopSize)");
    expect(exporter).toContain("loadFrameImage('composite', controller.signal, target)");
    expect(styles).toContain('.export-backdrop-line *,');
    expect(styles).toContain('animation: none !important;');
  });

  it('shows page colour in palette dots and hides tiny keyboard dots', () => {
    const app = read('../App.tsx');
    const poster = read('../components/Poster.tsx');
    const styles = read('../styles.css');
    expect(app).toContain('135deg, ${option.page} 0 54%');
    expect(poster).toContain('135deg, ${option.page} 0 54%');
    expect(styles).toContain('.app[data-keyboard-open="true"] .dock .theme-dots { display: none; }');
    expect(styles).not.toContain('[data-keyboard-open="true"] .theme-dot { min-width: 15px;');
  });

  it('thins Bloom detail on low quality without changing the word', () => {
    const high = bloomMarkup('high');
    const low = bloomMarkup('low');
    const tags = (markup: string) => (markup.match(/</g) ?? []).length;
    expect(low).toContain('bloom garden roses grow here now please');
    expect(tags(low)).toBeLessThan(tags(high) * 0.9);
  });

  it('expires ghost suppression and bumps the offline cache', () => {
    const app = read('../App.tsx');
    const worker = read('../../public/sw.js');
    expect(app).toContain('const suppressGhostOnce = useCallback');
    expect(app).toContain('window.setTimeout(() => { suppressGhostRef.current = false; }, 0);');
    expect(worker).toContain("const CACHE = 'typeverse-v97'");
  });
});
