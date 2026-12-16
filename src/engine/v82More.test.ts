import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { initialButterflyDuo, stepButterflyDuo } from './life';
import { glyphRuns, layoutText, X_HEIGHT } from './scene';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v82 more', () => {
  it('lays out spaceless mixed-direction words as direction segments', () => {
    const ltrFirst = layoutText('abcسلام');
    // Latin keeps logical order on the left.
    expect(ltrFirst[0].x).toBeLessThan(ltrFirst[1].x);
    expect(ltrFirst[1].x).toBeLessThan(ltrFirst[2].x);
    expect(ltrFirst.slice(0, 3).every((a) => a.direction === 'ltr')).toBe(true);
    // Arabic segment sits right of Latin, first letter rightmost,
    // and joins as one shaped run.
    const arabic = ltrFirst.slice(3);
    expect(arabic.every((a) => a.direction === 'rtl')).toBe(true);
    expect(Math.min(...arabic.map((a) => a.x))).toBeGreaterThan(ltrFirst[2].x);
    expect(arabic[0].x).toBeGreaterThan(arabic[arabic.length - 1].x);
    const runs = glyphRuns(ltrFirst);
    expect(runs.some((run) => run.direction === 'rtl' && run.text === 'سلام')).toBe(true);

    const rtlFirst = layoutText('سلامabc');
    // RTL line: Arabic on the right, Latin segment to its left
    // with internal order intact, never reversed.
    const latin = rtlFirst.slice(4);
    expect(latin[0].x).toBeLessThan(latin[1].x);
    expect(latin[1].x).toBeLessThan(latin[2].x);
    expect(Math.max(...latin.map((a) => a.x)))
      .toBeLessThan(Math.min(...rtlFirst.slice(0, 4).map((a) => a.x)));
    expect(glyphRuns(rtlFirst).some((run) => run.text === 'سلام')).toBe(true);
  });

  it('keeps mixed phrases readable in both base directions', () => {
    for (const text of ['abc سلام def', 'سلام abc سلام', 'bloom123سلام']) {
      const anchors = layoutText(text);
      const xs = anchors.map((a) => a.x);
      expect(new Set(xs.map((x) => Math.round(x))).size).toBe(xs.length);
      for (const run of glyphRuns(anchors)) {
        if (run.direction === 'rtl') expect(run.text).not.toMatch(/[a-z]/);
      }
    }
    const digits = layoutText('سلام123');
    const latin = digits.slice(4);
    expect(latin[0].x).toBeLessThan(latin[2].x);
  });

  it('keeps paragraph direction across wrapped lines and neutrals out of shaping', () => {
    const anchors = layoutText('سلام hello عالم', undefined, 1100);
    const hello = anchors.slice(5, 10);
    const last = anchors.slice(11);
    // RTL paragraph: second line still reads right to left, so
    // hello (typed first on that line) sits right of عالم.
    if (hello[0].y === last[0].y) {
      expect(Math.min(...hello.map((a) => a.x)))
        .toBeGreaterThan(Math.max(...last.map((a) => a.x)));
    }
    const punct = glyphRuns(layoutText('سلام!'));
    expect(punct.some((run) => run.text === 'سلام')).toBe(true);
    expect(punct.some((run) => run.text === '!')).toBe(true);
    const app = read('../App.tsx');
    expect(app).toContain('tail-${seed}-${letter.index}--1');
  });

  it('glides the perched butterfly to a moved perch, never teleports', () => {
    const bounds = { minX: -700, maxX: 700, minY: -420, maxY: 420 };
    let duo = initialButterflyDuo([{ x: 0, y: -120 }], bounds, 7);
    for (let i = 0; i < 600 && duo.lonely.pose.mode !== 'perch'; i += 1) {
      duo = stepButterflyDuo(duo, [{ x: 0, y: -120 }], bounds, 1 / 60, i / 60, () => 0.5);
    }
    expect(duo.lonely.pose.mode).toBe('perch');
    const before = { ...duo.lonely.pose };
    // Garden recentres: perch jumps 420 units in one frame.
    duo = stepButterflyDuo(duo, [{ x: 420, y: -120 }], bounds, 1 / 60, 20, () => 0.5);
    const moved = Math.hypot(duo.lonely.pose.x - before.x, duo.lonely.pose.y - before.y);
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(30);
    // And it arrives within a couple of seconds.
    for (let i = 0; i < 180; i += 1) {
      duo = stepButterflyDuo(duo, [{ x: 420, y: -120 }], bounds, 1 / 60, 20 + i / 60, () => 0.5);
    }
    expect(Math.abs(duo.lonely.pose.x - 420)).toBeLessThan(2);
  });

  it('lands glyphs with growth: only condense and wind spring glide', () => {
    for (const file of ['../components/BloomScene.tsx', '../components/CosmicScene.tsx']) {
      const scene = read(file);
      expect(scene).toContain('const glyphScale');
      expect(scene).not.toContain("style={{ transform, transition:");
    }
    const ember = read('../components/EmberScene.tsx');
    expect(ember).toContain('translate(${f(letter.anchor.x)}px');
    expect(ember).toContain('translate(${f(pull.x)}px');
  });

  it('pauses transient timers under Help instead of expiring unseen', () => {
    const app = read('../App.tsx');
    expect(app).toContain('toastRemainingRef');
    expect(app).toContain('exportOpen || helpOpen || isCosmic');
    expect(app).toContain('setGhosts([]);');
    expect(app).toContain('window.clearTimeout(cometSummonTimerRef.current);');
  });

  it('keeps Cosmic heroes behind type and discs under the cap', () => {
    let front = 0;
    let total = 0;
    for (const seed of [1, 7, 42, 99]) {
      const scene = generateCosmicScene('gravity holds the quiet light', seed);
      for (const system of scene.systems) {
        total += 1;
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.471);
        if (system.layer === 'front') {
          front += 1;
          expect(system.radius).toBeLessThan(X_HEIGHT * 0.4);
          expect(system.characterIndex % 7).not.toBe(3);
        }
      }
    }
    expect(front / total).toBeGreaterThan(0.05);
    expect(front / total).toBeLessThan(0.35);
  });

  it('roots Ember flames higher, smaller, mostly behind type', () => {
    let front = 0;
    let above = 0;
    for (const seed of [1, 7, 42, 99]) {
      const scene = generateEmberScene('ember garden kindle quiet', seed);
      for (const wisp of scene.wisps) {
        expect(wisp.size).toBeLessThanOrEqual(X_HEIGHT * 0.861);
        if (wisp.above) {
          above += 1;
          if (wisp.layer === 'front') front += 1;
          expect(wisp.root.y).toBeLessThan(-X_HEIGHT * 0.28);
        }
      }
    }
    expect(front / above).toBeLessThan(0.25);
    const emberScene = read('../components/EmberScene.tsx');
    expect(emberScene).toContain('paint.compact ? 30 : 36');
    expect(emberScene).toContain('paint.compact ? 3.2 : 3.6');
  });

  it('bumps the service worker cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v82'");
  });
});
