import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CosmicScene } from '../components/CosmicScene';
import { EmberScene } from '../components/EmberScene';
import { BACKGROUNDS } from '../themes/backgrounds';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { fontEmbedCovers, needsLatinExt } from './fontEmbed';
import { X_HEIGHT } from './scene';
import { sanitiseText } from './urlState';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

describe('v72 more', () => {
  it('keeps Ember flames off glyph counters and sparks small', () => {
    for (const seed of [1, 7, 42, 20261216]) {
      const scene = generateEmberScene('ember garden', seed);
      // Only hero above-baseline flames weave in front of type.
      expect(scene.wisps.filter((wisp) => wisp.above && wisp.layer === 'front').length)
        .toBeLessThanOrEqual(3);
      // Front weave still exists below the baseline.
      expect(scene.wisps.some((wisp) => !wisp.above && wisp.layer === 'front'))
        .toBe(true);
      const maxSize = Math.max(...scene.wisps.map((wisp) => wisp.size));
      expect(maxSize).toBeGreaterThan(72);
      // Hero wisps lead the hierarchy, capped near x-height.
      expect(maxSize).toBeLessThan(135);
      expect(Math.max(...scene.sparks.map((spark) => spark.radius)))
        .toBeLessThanOrEqual(5.5);
      for (const ribbon of scene.ribbons) {
        expect(Math.max(...ribbon.sparks.map((spark) => spark.r)))
          .toBeLessThanOrEqual(4.2);
      }
    }
  });

  it('caps Cosmic bodies, keeps the front weave and append stability', () => {
    let front = 0;
    let total = 0;
    for (const seed of [1, 3, 7, 11, 42, 99, 20261216]) {
      const scene = generateCosmicScene('ABDUL SABOOR orbit', seed);
      for (const system of scene.systems) {
        total += 1;
        if (system.layer === 'front') {
          front += 1;
          expect(system.radius).toBeLessThan(X_HEIGHT * 0.461);
        }
        expect(system.radius).toBeLessThanOrEqual(X_HEIGHT * 0.521);
      }
      // De-collision only shrinks later bodies, so appending a
      // letter never moves or resizes an existing planet.
      const before = generateCosmicScene('orbit', seed);
      const after = generateCosmicScene('orbits', seed);
      for (const system of before.systems) {
        const kept = after.systems.find((next) => next.id === system.id);
        expect(kept?.body).toEqual(system.body);
        expect(kept?.radius).toBe(system.radius);
      }
    }
    expect(front / total).toBeGreaterThan(0.05);
    expect(front / total).toBeLessThan(0.48);
  });

  it('renders compact motifs only on narrow stages', () => {
    const cosmic = (width: number) => renderToStaticMarkup(createElement(CosmicScene, {
      scene: generateCosmicScene('orbit', 7),
      theme: BACKGROUNDS['void-nebula'],
      stillIds: new Set<string>(),
      ghosts: [],
      displayText: 'orbit',
      viewBox: { x: 0, y: 0, width, height: 600 },
      fit,
      exportFit: fit,
      caretStill: true,
      hideCaret: true,
    }));
    // Compact stages keep full-size bodies: shrinking them
    // further collapsed detail at phone size.
    expect(cosmic(390)).not.toContain('scale(0.94)');
    expect(cosmic(1280)).not.toContain('scale(0.94)');

    const ember = (width: number, theme = BACKGROUNDS.paper) => renderToStaticMarkup(
      createElement(EmberScene, {
        scene: generateEmberScene('ember', 7),
        theme,
        stillIds: new Set<string>(),
        ghosts: [],
        displayText: 'ember',
        viewBox: { x: 0, y: 0, width, height: 600 },
        fit,
        exportFit: fit,
        caretStill: true,
        hideCaret: true,
      }),
    );
    expect(ember(390)).toContain('stroke-width="30"');
    expect(ember(1280)).toContain('stroke-width="36"');
    // Light palettes separate flame tones instead of one flat red.
    // Tomato flames are cream on red, never collapsed to black.
    const paper = ember(1280);
    expect(paper).toContain(BACKGROUNDS.paper.flower);
    const tomato = ember(1280, BACKGROUNDS.tomato);
    expect(tomato).toContain(`fill="${BACKGROUNDS.tomato.flower}"`);
  });

  it('commits IME drafts on blur and mode switch', () => {
    const app = read('../App.tsx');
    expect(app).toContain('const commitComposition');
    expect(app).toContain('onBlur={() => { commitComposition(); }}');
    expect(app).toContain('commitComposition();\n    flushPendingStyle();');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('wordsComposingRef.current || wordsDraft !== text');
    expect(poster).toContain('commitWords(wordsDraft, event.currentTarget)');
  });

  it('shares the Poster pending slider value with App routes', () => {
    const app = read('../App.tsx');
    expect(app).toContain('pendingStyleRef={pendingStyleRef}');
    expect(app).toContain('onStyleGestureStart=');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('sharedPendingStyleRef ?? localPendingStyleRef');
    expect(poster).toContain('if (!pendingStyleRef.current) onStyleGestureStart?.()');
  });

  it('flushes the address bar before reload and revives birth drops', () => {
    const app = read('../App.tsx');
    expect(app).toContain("window.addEventListener('pagehide', flushUrl)");
    expect(app).toContain("document.addEventListener('visibilitychange', flushHidden)");
    expect(app).toContain('plant.characterIndex >= graphemeLength(before)');
    expect(app).toContain('allGrowthIds(snapshot.text, snapshot.seed)');
    const record = read('./recordLoop.ts');
    expect(record).toContain('await Promise.race([\n      stopped,\n      aborted,');
  });

  it('detects every latin-ext character the embed covers', () => {
    for (const char of ['ℓ', '₺', 'ᴁ', '˽', '†', '₹']) {
      expect(needsLatinExt(char)).toBe(true);
      expect(fontEmbedCovers(char, '@font-face{unicode-range:U+0100-02BA}'))
        .toBe(true);
      expect(fontEmbedCovers(char, '@font-face{unicode-range:U+0000-00FF}'))
        .toBe(false);
    }
    expect(needsLatinExt('bloom')).toBe(false);
  });

  it('plants nothing for invisible joiners or line separators', () => {
    expect(sanitiseText('\u200c')).toBe('');
    expect(sanitiseText('\u200cbloom\u200c')).toBe('bloom');
    expect(sanitiseText('می\u200cخواهم')).toContain('\u200c');
    expect(sanitiseText('a\u2028b\u2029c')).toBe('a b c');
  });

  it('bumps the offline cache and keeps palette dots tappable', () => {
    expect(read('../../public/sw.js')).toContain('typeverse-v79');
    const styles = read('../styles.css');
    expect(styles).toContain('@media (min-width: 464px) and (max-width: 760px)');
    expect(styles).toContain('.theme-dot { min-width: 24px; }');
  });
});
