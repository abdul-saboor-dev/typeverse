import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POSTER_PRESETS, SETTLED_POSTER_FRAME, resolvePosterPresetId } from './poster';
import { shouldRunPreloader } from './preloader';
import { decodeSharedState, encodeSharedState } from './urlState';
import { revealInset } from './textUnits';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Poster } from '../components/Poster';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
const exporter = readFileSync(new URL('../components/ExportPanel.tsx', import.meta.url), 'utf8');
const bloom = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
const cosmic = readFileSync(new URL('../components/CosmicScene.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

describe('live polish v65', () => {
  it('poster share links round-trip studio and every motion', () => {
    for (const preset of POSTER_PRESETS) {
      const shared = encodeSharedState(
        {
          text: 'bloom', background: 'rose-noir', seed: 7,
          world: 'cosmic', mode: 'poster', posterPreset: preset.id,
        },
        'https://example.test/typeverse/?utm_source=x',
      );
      const params = new URL(shared).searchParams;
      expect(params.has('mode')).toBe(false);
      expect(params.has('utm_source')).toBe(false);
      expect(new URL(shared).pathname).toBe(
        preset.id === 'breathe'
          ? '/cosmic/rose-noir/poster'
          : `/cosmic/rose-noir/poster/${preset.id}`,
      );
      expect(params.has('motion')).toBe(false);
      const decoded = decodeSharedState(shared);
      expect(decoded.mode).toBe('poster');
      expect(decoded.posterPreset ?? 'breathe').toBe(preset.id);
      expect(resolvePosterPresetId(preset.id)).toBe(preset.id);
    }
    const type = encodeSharedState(
      {
        text: 'bloom', background: 'rose-noir', seed: 7,
        mode: 'type', posterPreset: 'gust',
      },
      'https://example.test/typeverse/?mode=poster&motion=gust',
    );
    expect(new URL(type).searchParams.has('mode')).toBe(false);
    expect(new URL(type).searchParams.has('motion')).toBe(false);
    expect(decodeSharedState('?motion=gust&t=bloom').posterPreset).toBeUndefined();
    expect(decodeSharedState('?mode=bogus&motion=gust&t=bloom').mode).toBeUndefined();
    expect(decodeSharedState('?mode=poster&motion=bogus&t=bloom').posterPreset)
      .toBeUndefined();
    expect(app).toContain('presetId={posterPreset}');
    expect(app).toContain('onPresetChange={changePosterPreset}');
    expect(poster).not.toContain('savedPresetId');
  });

  it('poster links skip the intro and address sync keeps the studio', () => {
    expect(shouldRunPreloader('?mode=poster', false)).toBe(false);
    expect(shouldRunPreloader('?mode=poster&motion=gust', false)).toBe(false);
    expect(shouldRunPreloader('?mode=type', false)).toBe(true);
    expect(shouldRunPreloader('?mode=bogus', false)).toBe(true);
    expect(app).toContain("if (shared.mode === 'poster') void loadPoster(true).catch(() => {});");
    expect(app).toContain('mode, posterPreset, typeface: state.typeface, typefaceChosen: state.typefaceChosen }');
    expect(app).toContain('sharedSync, mode, posterPreset]');
  });

  it('settled preview is the identity artwork in both panels', () => {
    expect(SETTLED_POSTER_FRAME).toEqual({
      scale: 1, scaleY: 1, rotateDeg: 0, skewXDeg: 0,
      translateX: 0, translateY: 0, opacity: 1, reveal: 1, perchStep: 0,
    });
    expect(poster).toContain('const effectiveSettled = settledPreview || reducedMotion;');
    expect(poster).toContain('SETTLED_POSTER_FRAME');
    expect(poster).toContain('data-settled={effectiveSettled || undefined}');
    expect(poster).not.toContain('0.72');
    expect(exporter).not.toContain('0.72');
    expect(exporter).toContain("saveMode === 'loop' && !reducedMotion");
    expect(styles).toContain('.poster-square[data-settled] *');
    expect(styles).toContain('animation: none !important;');
  });

  it('preview life and saved element motion are named plainly', () => {
    expect(poster).toContain(
      'Every motion moves the growth itself, in preview and in the saved loop. The visitor crosses the saved file too.',
    );
    expect(exporter).toContain(
      'Preview matches the saved loop: elements move themselves over a still backdrop, and every loop returns seamlessly to its first frame.',
    );
    expect(exporter).toContain('Preview is still, exactly as saved.');
    expect(exporter).toContain("data-settled={saveMode !== 'loop' || reducedMotion || undefined}");
    expect(styles).toContain('.export-frame[data-settled] *');
  });

  it('stacked lines share one continuous frame backdrop', () => {
    for (const source of [bloom, cosmic]) {
      expect(source).toContain("'frame' | 'none'");
      expect(source).toContain('backdropFrame');
      expect(source).toContain("backdrop !== 'none'");
      expect(source).toContain('-backdropFrame.top');
    }
    expect(exporter).toContain("index === 0 ? 'frame' as const : 'none' as const");
    expect(poster).toContain("index === 0 ? 'frame' as const : 'none' as const");
    expect(exporter).not.toContain('backdrop="band"');
    expect(poster).not.toContain('backdrop="band"');
    expect(exporter).toContain('no repeated band seam');
    expect(poster).toContain('no repeated band seam');
  });

  it('full quality is an export choice, never a stage trap', () => {
    for (const source of [poster, exporter]) {
      expect(source).toContain('Full quality export');
      expect(source).toContain('deviceQuality.tier !== \'high\'');
      expect(source).toContain('fullQuality ? QUALITY_PROFILES.high : deviceQuality');
      expect(source).toContain('stay adaptive');
    }
    expect(app).toContain("posterExporting || mode === 'poster'");
    expect(worker).toContain("const CACHE = 'typeverse-v105'");
    expect(poster).toContain('controlledFullQuality');
    expect(exporter).toContain('controlledFullQuality');
    expect(app).toContain('fullQualityExport');
  });

  it('reveal follows reading direction and geometry stays exact', () => {
    expect(revealInset('bloom', 0.25)).toBe('inset(0 75% 0 0)');
    expect(revealInset('سلام', 0.25)).toBe('inset(0 0 0 75%)');
    expect(revealInset('שלום', 1)).toBe('inset(0 0 0 0%)');
    for (const source of [poster, exporter]) {
      expect(source).not.toContain('Math.round(bandHeight)');
      expect(source).not.toContain('Math.round(item.bandHeight)');
      expect(source).not.toContain('Math.round(-bandTop)');
      expect(source).toContain('revealInset(text, frame.reveal)');
      expect(source).toContain('isRtlRun(text)');
    }
  });

  it('stacked poster renders one backdrop and one aida field', () => {
    const noop = () => {};
    for (const world of ['bloom', 'cosmic'] as const) {
      const html = renderToStaticMarkup(React.createElement(Poster, {
        text: 'quick brown fox', seed: 42,
        background: world === 'cosmic' ? 'void-nebula' : 'rose-noir',
        backgroundMode: 'themed', reducedMotion: false, glyphVersion: 0,
        styleMode: 'cross-stitch', onTextChange: noop, onRegrow: noop,
        onBackgroundChange: noop, announce: noop, world,
      }));
      const preview = html.split('poster-export-source')[0];
      expect(preview.match(/data-background-mode=/g)).toHaveLength(1);
      expect(preview.match(/fill="url\(#[^"]*-aida\)"/g)).toHaveLength(1);
      expect(preview.match(/class="poster-line"/g)).toHaveLength(3);
    }
  });
});
