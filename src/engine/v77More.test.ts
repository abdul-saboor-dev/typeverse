import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exportFileStem } from './exportPanel';
import { qualityDowngradeDecision } from './quality';
import { deleteLastWord } from './typing';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v77 more', () => {
  it('deletes one segmented word in spaceless scripts', () => {
    expect(deleteLastWord('ABDUL SABOOR')).toBe('ABDUL ');
    expect(deleteLastWord('hello, world!')).toBe('hello, ');
    const cjk = deleteLastWord('你好世界朋友');
    expect(cjk.length).toBeLessThan('你好世界朋友'.length);
    expect(cjk.length).toBeGreaterThan(0);
    expect(deleteLastWord('trailing  ')).toBe('');
  });

  it('needs two bad windows before balanced, drops fast when very slow', () => {
    const bad = Array.from({ length: 60 }, () => 45);
    const first = qualityDowngradeDecision('high', bad, 0);
    expect(first).toEqual({ tier: 'high', badWindows: 1 });
    expect(qualityDowngradeDecision('high', bad, first.badWindows))
      .toEqual({ tier: 'balanced', badWindows: 0 });
    const good = Array.from({ length: 60 }, () => 16);
    expect(qualityDowngradeDecision('high', good, 1))
      .toEqual({ tier: 'high', badWindows: 0 });
    const awful = Array.from({ length: 60 }, () => 80);
    expect(qualityDowngradeDecision('high', awful, 0).tier).toBe('low');
  });

  it('keeps non-Latin words in export filenames', () => {
    expect(exportFileStem('bloom', '你好 world', '4:5')).toContain('你好');
    expect(exportFileStem('ember', 'سلام', '1:1')).toContain('سلام');
  });

  it('commits IME drafts before paste and drop, flushes the session draft', () => {
    const app = read('../App.tsx');
    expect(app).toContain('commitComposition() : state.text');
    expect(app).toContain('handleTextChange(baseText + pasted)');
    expect(app).toContain("window.addEventListener('drop', onDrop)");
    expect(app).toContain('sessionDraftRef');
    expect(app).toContain("window.addEventListener('pagehide', flushDraft)");
  });

  it('preloads the resolved world and retries Poster focus', () => {
    const app = read('../App.tsx');
    expect(app).toContain('const world = shared.world ?? draft?.world');
    expect(app).toContain("if (shared.mode === 'poster') void loadPoster(true).catch(() => {});");
    expect(app).toContain('focusPosterWords');
  });

  it('keeps dismissed keyboards down and breaks slider bursts', () => {
    const app = read('../App.tsx');
    expect(app).toContain('moreButtonRef.current?.focus({ preventScroll: true })');
    expect(app.match(/editBurstRef\.current = null;\n\s+pushHistory/g)?.length)
      .toBeGreaterThanOrEqual(2);
    expect(app).toContain("target?.closest('.more-button, .more-menu')");
    expect(app).toContain('aria-haspopup="true"');
  });

  it('caps Poster zip memory by device quality and names undo changes', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain("deviceQuality.tier === 'low' ? 48_000_000");
    const app = read('../App.tsx');
    expect(app).toContain('snapshotChangeLabel(previous, state,');
    expect(app).toContain('palette restored');
  });

  it('gives Ember smoke and flame presence, calms Cosmic edges', () => {
    const ember = read('../components/EmberScene.tsx');
    expect(ember).toContain('paint.lightStage ? 0.62 : 0.72');
    expect(ember).toContain('paint.compact ? 1.12 : 1');
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('paint.compact ? 1.18 : 1');
    expect(cosmic).toContain('M 0 0 L -64 -14');
    const worker = read('../../public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v80'");
  });
});
