import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EXPORT_FRAMES, exportDuration, exportFileStem, exportMotionFrame,
  exportMotionLabel, exportSaveButtonLabel, exportSaveLabel, mapPrunedIdsForLine,
  exportSpecLine, wrapForFrame,
} from './exportPanel';
import { POSTER_PRESETS, crc32, posterFrame, zipStore } from './poster';
import { posterExportSummary } from './panel';
import { decodeSharedState, encodeSharedState } from './urlState';
import { resolveBackgroundId } from '../themes/backgrounds';
import { loopCanvasSize, stillPngScale, QUALITY_PROFILES } from './quality';
import { fontEmbedCovers, needsLatinExt } from './fontEmbed';
import { loopExtension } from './recordLoop';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
const exporter = readFileSync(new URL('../components/ExportPanel.tsx', import.meta.url), 'utf8');

describe('export and poster trust v61', () => {
  it('prototype names in a share link cannot become a palette', () => {
    for (const bad of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
      expect(resolveBackgroundId(bad)).toBeNull();
      expect(decodeSharedState(`?p=${bad}&t=bloom`).background).toBeUndefined();
    }
    expect(resolveBackgroundId('neon-alley')).toBe('void-nebula');
    expect(resolveBackgroundId('deep-reef')).toBe('void-nebula');
    expect(resolveBackgroundId('noir')).toBe('rose-noir');
  });

  it('share links strip legacy aliases and land centred', () => {
    const shared = encodeSharedState(
      {
        text: 'ABDUL SABOOR ', background: 'midnight', backgroundMode: 'minimal',
        seed: 42, style: 'crayon', styleParams: { spx: 20, crw: 0.03 },
        world: 'cosmic',
      },
      'https://example.test/typeverse/?s=ink&tw=0.02&pw=0.01&pen=1&bg=paper&bmo=50#old',
    );
    const params = new URL(shared).searchParams;
    for (const legacy of ['s', 'tw', 'pw', 'pen', 'bg', 'bmo']) {
      expect(params.has(legacy)).toBe(false);
    }
    expect(new URL(shared).hash).toBe('');
    const decoded = decodeSharedState(new URL(shared).search);
    expect(decoded.text).toBe('ABDUL SABOOR ');
    expect(decoded.world).toBe('cosmic');
    expect(decoded.background).toBe('midnight');
    expect(decoded.backgroundMode).toBe('minimal');
    expect(decoded.style).toBe('crayon');
    expect(decodeSharedState('?t=%20%20bloom%20').text).toBe('bloom ');
    for (const world of ['neon-rain', 'neon', 'ocean'] as const) {
      expect(decodeSharedState(`?w=${world}&t=bloom`).world).toBe('cosmic');
    }
    expect(decodeSharedState('?style=thread&t=bloom').style).toBe('original');
    expect(decodeSharedState('?style=ink&t=bloom').style).toBe('original');
  });

  it('saved filenames name world, words and frame safely', () => {
    expect(exportFileStem('bloom', 'ABDUL SABOOR', '4:5'))
      .toBe('typeverse-bloom-abdul-saboor-4x5');
    expect(exportFileStem('cosmic', 'Café 42!', '9:16'))
      .toBe('typeverse-cosmic-cafe-42-9x16');
    expect(exportFileStem('bloom', '!!!')).toBe('typeverse-bloom');
    expect(exportFileStem('cosmic', 'a'.repeat(48), 'screen').length)
      .toBeLessThanOrEqual(48);
    expect(exporter).toContain('exportFileStem(world, text, frameId)');
    expect(poster).toContain('`${exportFileStem(world, text)}-poster`');
  });

  it('recorder labels never promise a format the browser cannot make', () => {
    expect(exportSaveLabel('loop', false, false)).toBe('Loop video');
    expect(exportSaveButtonLabel('loop', false, false)).toBe('Save video');
    expect(exportSaveLabel('loop', false, true)).toBe('Loop video');
    expect(exportSaveLabel('loop', true, true)).toBe('Loop video');
    expect(exporter).toContain('loopUnsupported');
    expect(exporter).toContain('Video recording is not supported in this browser');
    expect(posterExportSummary(1080, 7, 30, 10))
      .toContain('video at 30 fps target and frames zip 70 PNGs at 10 fps');
  });

  it('poster carries the style slider its announcement promises', () => {
    expect(poster).toContain('poster-style-slider');
    expect(poster).toContain('onStyleParamsChange');
    expect(app).toContain('onStyleParamsChange={(next) => handleStyleParamsChange(next)}');
    expect(app).toContain('Adjust its slider under the style choices');
  });

  it('esc cancels poster exports and alt shortcuts cannot bypass them', () => {
    expect(poster).toContain("event.key === 'Escape' && exportingRef.current");
    expect(poster).toContain('cancelRef.current?.focus()');
    expect(app).toContain('if (posterExporting) {');
    expect(app).toContain('Wait for the poster export to finish');
  });

  it('reduced motion restart is explained, not a dead click', () => {
    for (const source of [poster, exporter]) {
      expect(source).toContain('disabled={Boolean(exporting) || reducedMotion}');
      expect(source).toContain('Reduced motion holds the preview still');
    }
  });

  it('every frame, motion and world wraps and loops without truncation', () => {
    const text = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuv';
    for (const frame of EXPORT_FRAMES) {
      const lines = wrapForFrame(text, frame.id);
      expect(lines.join('')).toBe(text);
      expect(lines.length).toBeGreaterThan(0);
    }
    for (const world of ['bloom', 'cosmic'] as const) {
      for (const motion of ['sway', 'grow', 'typed'] as const) {
        expect(exportMotionLabel(motion, world).length).toBeGreaterThan(3);
        const start = exportMotionFrame(motion, 0, 1, world);
        const nearEnd = exportMotionFrame(motion, 0.999, 1, world);
        expect(Number.isFinite(nearEnd.scale)).toBe(true);
        if (motion === 'sway') {
          expect(Math.abs(nearEnd.translateX - start.translateX)).toBeLessThan(1);
        }
        expect(exportDuration(motion, 'ABDUL SABOOR')).toBeGreaterThan(0);
      }
      for (const preset of POSTER_PRESETS) {
        const start = posterFrame(preset.id, 0, 1, world);
        const end = posterFrame(preset.id, 1, 1, world);
        expect(end.scale).toBeCloseTo(start.scale, 5);
        expect(end.opacity).toBeCloseTo(start.opacity, 5);
      }
    }
    expect(POSTER_PRESETS.map((preset) => preset.durationSeconds))
      .toEqual([3, 6, 5, 4, 6, 6, 7]);
  });

  it('quality caps keep announced export sizes exact and even', () => {
    for (const profile of Object.values(QUALITY_PROFILES)) {
      for (const frame of EXPORT_FRAMES) {
        const loop = loopCanvasSize(frame.width, frame.height, profile);
        expect(loop.width % 2).toBe(0);
        expect(loop.height % 2).toBe(0);
        expect(Math.max(loop.width, loop.height))
          .toBeLessThanOrEqual(profile.loopMaxEdge);
        const scale = stillPngScale(frame.width, frame.height, profile);
        expect(scale).toBeGreaterThanOrEqual(1);
        expect(scale).toBeLessThanOrEqual(2);
      }
    }
  });

  it('zip store writes a readable stored archive', async () => {
    const first = new TextEncoder().encode('frame one');
    const second = new TextEncoder().encode('frame two');
    const blob = zipStore([
      { name: 'frame-001.png', data: first, crc: crc32(first) },
      { name: 'frame-002.png', data: second },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 12, true)).toBe(2);
    expect(blob.type).toBe('application/zip');
  });
});

describe('export audit follow-ups v61', () => {
  it('cut ids on a full-stop character round-trip', () => {
    const shared = encodeSharedState(
      {
        text: 'a.b', background: 'paper', seed: 7,
        prunedIds: ['plant-7-1-.', 'runner-7-0'],
      },
      'https://example.test/?utm_source=x&unknown=1',
    );
    const params = new URL(shared).searchParams;
    expect(params.has('utm_source')).toBe(false);
    expect(params.has('unknown')).toBe(false);
    expect(decodeSharedState(new URL(shared).search).prunedIds)
      .toEqual(['plant-7-1-.', 'runner-7-0']);
  });

  it('pruned mapping survives collapsed double spaces', () => {
    const lines = wrapForFrame('ABDUL  SABOOR', '1:1');
    const mapped = mapPrunedIdsForLine(
      ['plant-99-7-S'], 'ABDUL  SABOOR', lines, 1, 99,
    );
    expect([...mapped]).toEqual([`plant-${99 + 7919}-0-S`]);
  });

  it('serialisation shows the full frame and pause freezes inside', () => {
    expect(exporter).toContain('Full frame height, offset by the band top');
    expect(poster).toContain('Full square, offset by the band top');
    expect(exporter).toContain('data-preview-paused');
    expect(poster).toContain('data-preview-paused');
    expect(exporter).not.toContain("rect.setAttribute('height', '4000')");
    expect(poster).not.toContain("rect.setAttribute('height', '4000')");
  });

  it('choices, recorder probe and retry are wired', () => {
    expect(exporter).toContain('savedFrameId');
    expect(poster).toContain('presetId = \'breathe\'');
    expect(poster).not.toContain('savedPresetId');
    expect(exporter).toContain('loopRecordingSupported()');
    expect(poster).toContain('loopRecordingSupported()');
    expect(exporter).toContain('retrying as');
    expect(poster).toContain('retrying as');
    expect(poster).not.toContain('-poster-poster');
    expect(poster).toContain('${fileStem}-${presetId}.mp4');
  });
});


describe('second audit follow-ups v61', () => {
  it('wrap keeps graphemes and words together (v93)', () => {
    expect(wrapForFrame('abcdefg\u0301hijk', '1:1').join('')).toContain('g\u0301');
    // Breaks land on the space, never inside the long word.
    expect(wrapForFrame('abcdefgh ij', '1:1')).toEqual(['abcdefgh', 'ij']);
  });

  it('stale-seed prunes cannot prune an export', () => {
    const lines = wrapForFrame('bloom garden', '1:1');
    expect(mapPrunedIdsForLine(['plant-999-0-b'], 'bloom garden', lines, 0, 7).size).toBe(0);
    expect(mapPrunedIdsForLine(['plant-7-0-b'], 'bloom garden', lines, 0, 7).size).toBe(1);
  });

  it('implicit signature palette stays implicit in share links', () => {
    const implicit = encodeSharedState(
      {
        text: 'bloom', background: 'void-nebula', backgroundChosen: false,
        seed: 7, style: 'crayon', styleParams: { spx: 20, crw: 0.03 }, world: 'cosmic',
      },
      'https://example.test/?p=paper',
    );
    expect(new URL(implicit).searchParams.has('p')).toBe(false);
    expect(decodeSharedState(new URL(implicit).search).background).toBeUndefined();
    const explicit = encodeSharedState(
      { text: 'bloom', background: 'void-nebula', backgroundChosen: true, seed: 7, world: 'cosmic' },
      'https://example.test/',
    );
    expect(new URL(explicit).searchParams.get('p')).toBe('void-nebula');
    expect(decodeSharedState('?style=bogus&s=crayon&t=bloom').style).toBe('crayon');
  });

  it('font embed knows ext-only glyphs and partial embeds', () => {
    expect(needsLatinExt('\u2020')).toBe(true);
    expect(needsLatinExt('\u20B9')).toBe(true);
    expect(fontEmbedCovers('\u2020', "@font-face{unicode-range:U+0000-00FF}")).toBe(false);
    expect(fontEmbedCovers('bloom', "@font-face{unicode-range:U+0000-00FF}")).toBe(true);
    expect(fontEmbedCovers('bloom', '')).toBe(false);
  });

  it('recorder extension, spec helper and zip crc stay honest', async () => {
    expect(loopExtension('video/mp4;codecs=avc1')).toBe('mp4');
    expect(loopExtension('video/webm;codecs=vp9')).toBe('webm');
    expect(loopExtension('video/x-matroska')).toBeNull();
    expect(exportSpecLine('loop', '4:5', 'sway', 'ABDUL SABOOR', { fps: 24 }))
      .toContain('24fps target');
    expect(exportSpecLine('still', '4:5', 'sway', 'bloom', { pngScale: 1.75 }))
      .toContain('1890');
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const data = new TextEncoder().encode('frame');
    const blob = zipStore([{ name: 'frame-001.png', data, crc: crc32(data) }]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(14, true)).toBe(crc32(data));
    expect(poster).toContain("name: 'README.txt'");
    expect(poster).toContain('error.message.includes');
  });
});
