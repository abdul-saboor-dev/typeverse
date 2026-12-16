import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { generateEmberScene } from './ember';
import { wrapForFrame } from './exportPanel';
import { crc32, zipStore } from './poster';
import { resizeSvgMarkup, withSvgMetadata } from './svgExport';
import { decodeSharedState, encodeSharedState } from './urlState';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
const exporter = readFileSync(new URL('../components/ExportPanel.tsx', import.meta.url), 'utf8');
const emberScene = readFileSync(new URL('../components/EmberScene.tsx', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const brandScript = readFileSync(
  new URL('../../scripts/generate_brand_assets.py', import.meta.url), 'utf8',
);

describe('keep going v67', () => {
  it('cosmic bodies weave in front of glyphs again', () => {
    let front = 0;
    let total = 0;
    for (let seed = 0; seed < 100; seed += 1) {
      const scene = generateCosmicScene('quick brown fox jumps', seed);
      front += scene.systems.filter((system) => system.layer === 'front').length;
      total += scene.systems.length;
    }
    expect(front / total).toBeGreaterThan(0.1);
    expect(front / total).toBeLessThan(0.35);
  });

  it('wrapped lines keep their cosmic field and ember sparks', () => {
    const text = 'quick brown fox jumps over';
    const cosmic = generateCosmicScene(text, 42, undefined, 650);
    expect(cosmic.lineCount).toBeGreaterThanOrEqual(3);
    expect(cosmic.field.some((star) => star.y > 460)).toBe(true);
    expect(cosmic.field.some((star) => star.y > 920)).toBe(true);

    const ember = generateEmberScene(text, 42, undefined, 650);
    expect(ember.lineCount).toBeGreaterThanOrEqual(3);
    expect(ember.sparks.some((spark) => spark.y > 460)).toBe(true);
    expect(ember.sparks.some((spark) => spark.y > 920)).toBe(true);
    expect(ember.glowPools.some((pool) => pool.y > 460)).toBe(true);
    expect(ember.glowPools.some((pool) => pool.y > 920)).toBe(true);
  });

  it('poster wrapping balances long phrases instead of stacking a column', () => {
    const phrase = 'the quick brown fox jumps over the lazy dog';
    const square = wrapForFrame(phrase, '1:1');
    expect(square.length).toBeLessThanOrEqual(5);
    expect(Math.max(...square.map((line) => line.length))).toBeLessThanOrEqual(13);
    expect(Math.min(...square.map((line) => line.length))).toBeGreaterThanOrEqual(3);
    expect(wrapForFrame('hello beautiful world', '1:1'))
      .toEqual(['hello', 'beautiful', 'world']);
    const single = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuv';
    const chunked = wrapForFrame(single, '1:1');
    expect(chunked.join('')).toBe(single);
    expect(chunked.length).toBeLessThanOrEqual(6);
    expect(wrapForFrame('ABDUL SABOOR', '1:1')).toEqual(['ABDUL', 'SABOOR']);
  });

  it('share links omit default and inactive style parameters', () => {
    const original = encodeSharedState(
      {
        text: 'hi', background: 'rose-noir', seed: 42,
        style: 'original', styleParams: { spx: 20, crw: 0.018 },
      },
      'https://example.test/typeverse/?style=crayon&spx=9&crw=0.03',
    );
    const originalParams = new URL(original).searchParams;
    expect(originalParams.has('style')).toBe(false);
    expect(originalParams.has('spx')).toBe(false);
    expect(originalParams.has('crw')).toBe(false);
    expect(decodeSharedState(new URL(original).search).style).toBe('original');

    const stitch = encodeSharedState(
      {
        text: 'hi', background: 'rose-noir', seed: 42,
        style: 'cross-stitch', styleParams: { spx: 12.5, crw: 0.03 },
      },
      'https://example.test/typeverse/',
    );
    const stitchParams = new URL(stitch).searchParams;
    expect(stitchParams.get('style')).toBe('cross-stitch');
    expect(stitchParams.get('spx')).toBe('12.5');
    expect(stitchParams.has('crw')).toBe(false);
    expect(decodeSharedState(new URL(stitch).search).styleParams?.spx).toBe(12.5);
  });

  it('svg exports carry metadata and rasterise at target size', () => {
    const markup = withSvgMetadata(
      '<svg width="100" height="50"><rect/></svg>',
      'a & b <c>',
      'Typeverse artwork',
    );
    expect(markup).toContain('<title>a &amp; b &lt;c&gt;</title>');
    expect(markup).toContain('<desc>Typeverse artwork</desc>');
    expect(resizeSvgMarkup(markup, 2160, 1080))
      .toContain('width="2160" height="1080"');
    for (const source of [poster, exporter]) {
      expect(source).toContain('withSvgMetadata');
      expect(source).toContain('stripDeadSvgStyles(clone)');
      expect(source).toContain('resizeSvgMarkup');
    }
  });

  it('zip packing trusts capture-time crc and still computes fallback', async () => {
    const data = new TextEncoder().encode('frame');
    for (const entry of [
      { name: 'frame-001.png', data, crc: crc32(data) },
      { name: 'frame-001.png', data },
    ]) {
      const bytes = new Uint8Array(await zipStore([entry]).arrayBuffer());
      expect(new DataView(bytes.buffer).getUint32(14, true)).toBe(crc32(data));
    }
    expect(poster).toContain('crc: crc32(data)');
  });

  it('typing focus and pointer rules stay calm', () => {
    expect(app).toContain("mode === 'poster' || exportOpen || helpOpen");
    expect(app).toContain('event.button !== 0');
    expect(app).toContain('shareBusyRef.current');
    expect(app).toContain("event.key === 'Backspace' || event.key === 'Delete'");
    expect(app).toContain('event.currentTarget,\n                ...event.currentTarget.querySelectorAll');
    expect(app).toContain('<div className="style-slider">');
    expect(poster).toContain('<div className="style-slider poster-style-slider">');
    expect(app).toContain('graphemeLength(before)');
    expect(app).toContain("document.querySelector('meta[name=\"theme-color\"]')");
    expect(app).toContain('fullQualityExport');
    expect(app).toContain('Native paste, dictation and IME commits');
    expect(poster).not.toContain('<h1 className="poster-title">');
    for (const source of [poster, exporter]) {
      expect(source).toContain("exportingRef.current = 'busy'");
      expect(source).toContain('controlledFullQuality');
    }
  });

  it('boot, worker, ember paint and docs tell the current truth', () => {
    expect(indexHtml).toContain('hasOwnProperty.call(palettes, key)');
    expect(indexHtml).toContain("noir: '#170a0e'");
    expect(indexHtml).toContain("forest: '#133a2a'");
    expect(worker).toContain("const CACHE = 'typeverse-v73'");
    expect(worker).toContain('matchCurrentFirst');
    expect(worker).toContain('connection.saveData');
    expect(emberScene).toContain('coal: lightStage ? theme.text : hearth.ash');
    expect(emberScene).toContain('strokeWidth={paint.compact ? 24 : 30}');
    expect(readme).toContain('Bloom, Cosmic and Ember artwork');
    expect(readme).not.toContain('un-grows over about 150ms');
    expect(brandScript).not.toContain('save_png(og, PUBLIC / "og-image.png")');
    expect(brandScript).not.toContain('your_files');
  });
});
