import { useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
import { CosmicScene } from './CosmicScene';
import { NeonScene } from './NeonScene';
import { cosmicGrowthIds, generateCosmicScene } from '../engine/cosmic';
import { generateNeonScene, neonGrowthIds } from '../engine/neon';
import type { WorldId } from '../engine/world';
import { condenseWidths, generateBloomScene, growthIds, typeFit, type TypeFit } from '../engine/scene';
import { measureGlyphs } from '../engine/glyphs';
import {
  POSTER_PRESETS,
  posterFrame,
  revealedText,
  zipStore,
  type PosterPresetId,
} from '../engine/poster';
import { mapPrunedIdsForLine, wrapForFrame } from '../engine/exportPanel';
import { MAX_TEXT_LENGTH } from '../engine/urlState';
import {
  BACKGROUND_MODE_LABELS, BACKGROUND_ORDER, BACKGROUNDS,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import { STYLE_LABELS, STYLE_ORDER, type StyleMode, type StyleParams } from '../engine/styleModes';
import { posterExportSummary } from '../engine/panel';
import { embedFontInSvg, loadFontEmbedCss } from '../engine/fontEmbed';
import { recordLoop } from '../engine/recordLoop';
import { QUALITY_PROFILES, type QualityProfile } from '../engine/quality';

const EMPTY_GHOSTS: never[] = [];
const EMPTY_POSES: never[] = [];

interface Props {
  text: string;
  seed: number;
  background: BackgroundId;
  backgroundMode?: BackgroundMode;
  onBackgroundModeChange?: (mode: BackgroundMode) => void;
  reducedMotion: boolean;
  glyphVersion: number;
  styleMode?: StyleMode;
  styleParams?: StyleParams;
  onTextChange: (value: string) => void;
  onRegrow: () => void;
  onBackgroundChange: (background: BackgroundId) => void;
  onWorldChange?: (world: WorldId) => void;
  onStyleChange?: (style: StyleMode) => void;
  onShare?: () => void;
  shareBusy?: boolean;
  onUndo?: () => void;
  onClear?: () => void;
  canUndo?: boolean;
  onExportingChange?: (exporting: boolean) => void;
  announce: (message: string) => void;
  prunedIds?: string[];
  world?: WorldId;
  quality?: QualityProfile;
}

const POSTER_SIZE = 1000;

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

interface PosterLine {
  line: string;
  scene: ReturnType<typeof generateBloomScene> | ReturnType<typeof generateCosmicScene> | ReturnType<typeof generateNeonScene>;
  fit: SceneFit;
  bandHeight: number;
  bandTop: number;
}

/** Square posters wrap long phrases into large centred lines, so
 * roses and leaves scale with the words instead of shrinking. */
function posterLines(
  value: string,
  seed: number,
  size: number,
  world: WorldId = 'bloom',
): PosterLine[] {
  const lines = wrapForFrame(value, '1:1');
  return lines.map((line, index) => {
    const glyphs = measureGlyphs(line);
    const natural = [...line].reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
    const bandHeight = size * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
    const bandTop = (size - bandHeight * lines.length) / 2 + index * bandHeight;
    const fitInfo: TypeFit = typeFit(line, natural, size, Math.max(bandHeight, size * 0.42));
    const scene = world === 'cosmic'
      ? generateCosmicScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense), Number.POSITIVE_INFINITY)
      : world === 'neon-rain'
        ? generateNeonScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense), Number.POSITIVE_INFINITY)
        : generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense), Number.POSITIVE_INFINITY);
    const lineWidth = scene.contentWidth > 0 ? scene.contentWidth + 44 : 0;
    const scale = Math.min(
      lineWidth > 0 ? (size * 0.74) / lineWidth : fitInfo.scale,
      bandHeight * 0.0051,
    );
    return {
      line,
      scene,
      bandHeight,
      bandTop,
      fit: {
        scale,
        tx: size / 2 - scale * (lineWidth / 2),
        ty: bandHeight * 0.58,
        condense: fitInfo.condense,
        capSquash: fitInfo.capSquash,
      },
    };
  });
}

/**
 * Poster studio: dark control panel beside a centred square
 * preview. Words, motion preset and palette are shared with Type
 * mode, so switching modes never loses the garden. Exports render
 * at 1080 square: still PNG, looping video, PNG frame zip.
 */
export function Poster({
  text, seed, background, backgroundMode = 'themed', onBackgroundModeChange, reducedMotion, glyphVersion, styleMode, styleParams,
  onTextChange, onRegrow, onBackgroundChange, onWorldChange, onStyleChange, onShare, shareBusy = false, onUndo, onClear, canUndo = false, onExportingChange, announce, prunedIds = [], world = 'bloom', quality = QUALITY_PROFILES.high,
}: Props) {
  const [presetId, setPresetId] = useState<PosterPresetId>('breathe');
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState('');
  const [exportPercent, setExportPercent] = useState(0);
  const [exportSourceReady, setExportSourceReady] = useState(false);
  const [exportError, setExportError] = useState('');
  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const cancelFramesRef = useRef(false);
  const exportSize = quality.posterExportEdge;
  const exportLineRefs = useRef<(SVGSVGElement | null)[]>([]);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  useEffect(() => { onExportingChange?.(Boolean(exporting)); }, [exporting, onExportingChange]);
  const theme = BACKGROUNDS[background];
  const fileStem = world === 'cosmic' ? 'typeverse-cosmic' : world === 'neon-rain' ? 'typeverse-neon-rain' : 'typeverse';
  const motionLabels = world === 'cosmic'
    ? { breathe: 'Orbit drift', 'grow-wither': 'Open and settle', typed: 'Reveal', gust: 'Solar wind', reach: 'Orbit reach', scatter: 'Drift and fade', visitor: 'Visitor sway' }
    : world === 'neon-rain'
      ? { breathe: 'Rain sway', 'grow-wither': 'Light up', typed: 'Reveal', gust: 'Storm gust', reach: 'Sign stretch', scatter: 'Spark drift', visitor: 'Visitor sway' }
      : null;
  const motionDescriptions = world === 'cosmic'
    ? { breathe: 'Whole artwork drifts and swells gently', 'grow-wither': 'Whole artwork opens, then settles back', typed: 'Artwork reveals left to right', gust: 'Whole artwork leans like solar wind', reach: 'Whole artwork stretches upward', scatter: 'Whole artwork drifts and fades', visitor: 'Comet in preview, gentle sway in saved loop' }
    : world === 'neon-rain'
      ? { breathe: 'Whole artwork sways with glitch steps', 'grow-wither': 'Whole artwork lights up, then settles back', typed: 'Artwork reveals left to right', gust: 'Whole artwork leans like a storm gust', reach: 'Whole artwork stretches upward', scatter: 'Whole artwork drifts and fades', visitor: 'Storm in preview, gentle sway in saved loop' }
      : null;
  const preset = POSTER_PRESETS.find((item) => item.id === presetId) ?? POSTER_PRESETS[0];
  const durationSeconds = preset.durationSeconds;
  const hasWords = text.trim().length > 0;

  // Looping preview clock. Reduced motion holds a still frame.
  useEffect(() => {
    if (reducedMotion || previewPaused) return;
    let raf = 0;
    let lastPaint = 0;
    let lastNow = performance.now();
    let elapsed = 0;
    const interval = 1000 / quality.previewFps;
    const tick = (now: number) => {
      if (!document.hidden) elapsed += now - lastNow;
      lastNow = now;
      if (!document.hidden && now - lastPaint >= interval) {
        lastPaint = now;
        setProgress((elapsed / 1000 / durationSeconds) % 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [durationSeconds, presetId, reducedMotion, quality.previewFps, previewPaused, previewNonce]);

  const summonBlocker = reducedMotion
    ? 'Reduced motion is on, so visitors stay still'
    : !hasWords
      ? 'Add poster words first, then call the visitor'
      : null;
  const summonVisitor = () => {
    if (exporting) return;
    if (summonBlocker) { announce(summonBlocker); return; }
    setPresetId('visitor');
    setExportError('');
    setPreviewPaused(false);
    setProgress(0);
    setPreviewNonce((n) => n + 1);
    announce(world === 'cosmic'
      ? 'Comet visitor called into the poster preview'
      : world === 'neon-rain'
        ? 'Storm visitor called into the poster preview'
        : 'Butterfly visitor called into the poster preview');
  };
  const frame = posterFrame(presetId, progress, 1, world);
  const displayText = presetId === 'typed' && !reducedMotion
    ? revealedText(text, frame.reveal)
    : text;

  const decorateLines = (lines: PosterLine[], size: number) => lines.map((item, index) => ({
    ...item,
    viewBox: { x: 0, y: 0, width: size, height: Math.round(item.bandHeight) },
    stillIds: new Set(world === 'cosmic'
      ? cosmicGrowthIds(item.scene as ReturnType<typeof generateCosmicScene>)
      : world === 'neon-rain'
        ? neonGrowthIds(item.scene as ReturnType<typeof generateNeonScene>)
        : growthIds(item.scene as ReturnType<typeof generateBloomScene>)),
    prunedLineIds: mapPrunedIdsForLine(
      prunedIds, text, lines.map((line) => line.line), index, seed,
    ),
  }));
  const previewLines = useMemo(
    () => decorateLines(posterLines(displayText, seed, POSTER_SIZE, world), POSTER_SIZE),
    // glyphVersion re-measures once the display font arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayText, seed, glyphVersion, world, prunedIds, text],
  );
  // Full-word lines for exports, so a Typed preview mid-reveal
  // never exports a partial word as the still. The hidden source
  // SVG mounts only on first export intent, halving Poster nodes
  // during preview on low-end devices.
  const exportLines = useMemo(
    () => decorateLines(posterLines(text, seed, exportSize, world), exportSize),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, seed, glyphVersion, world, prunedIds, exportSize],
  );
  const ensureExportSource = async () => {
    if (exportSourceReady) return;
    setExportSourceReady(true);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  };

  const serialiseExportSvg = (): string | null => {
    const parts: string[] = [];
    for (let i = 0; i < exportLines.length; i += 1) {
      const svg = exportLineRefs.current[i];
      if (!svg) return null;
      const clone = svg.cloneNode(true) as SVGSVGElement;
      const { bandHeight, bandTop, fit } = exportLines[i];
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('x', '0');
      clone.setAttribute('y', String(Math.round(bandTop - bandHeight * 0.3)));
      clone.setAttribute('width', String(exportSize));
      clone.setAttribute('height', String(Math.round(bandHeight * 1.6)));
      clone.setAttribute('viewBox', `0 ${Math.round(-bandHeight * 0.3)} ${exportSize} ${Math.round(bandHeight * 1.6)}`);
      clone.setAttribute('overflow', 'visible');
      clone.removeAttribute('class');
      // The outer frame rect is the ground. A per-line ground
      // rect would paint over the line above it, so only the
      // transparent pattern rect expands to cover the frame.
      clone.querySelectorAll(':scope > rect').forEach((rect) => {
        if ((rect.getAttribute('fill') ?? '').startsWith('url(')) {
          rect.setAttribute('y', String(-2000));
          rect.setAttribute('height', '4000');
        } else {
          rect.remove();
        }
      });
      clone.querySelectorAll(':scope > line').forEach((line) => {
        if (line.getAttribute('x1') === line.getAttribute('x2')) {
          line.setAttribute('y1', String(-exportSize));
          line.setAttribute('y2', String(exportSize * 2));
        }
      });
      clone.querySelectorAll('[data-export-ignore]').forEach((node) => node.remove());
      const fitGroup = clone.querySelector('.scene-fit');
      if (fitGroup) {
        fitGroup.setAttribute('transform', `translate(${fit.tx.toFixed(1)} ${fit.ty.toFixed(1)}) scale(${fit.scale})`);
        fitGroup.removeAttribute('style');
        fitGroup.removeAttribute('data-export-transform');
      }
      clone.querySelectorAll('text').forEach((node) => node.setAttribute('font-family', "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif"));
      clone.querySelectorAll('[class]').forEach((node) => node.removeAttribute('class'));
      clone.querySelectorAll('[data-ambient]').forEach((node) => node.removeAttribute('style'));
      parts.push(new XMLSerializer().serializeToString(clone));
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${exportSize} ${exportSize}" width="${exportSize}" height="${exportSize}">`
      + `<defs><clipPath id="frame-clip"><rect width="${exportSize}" height="${exportSize}"/></clipPath></defs>`
      + `<rect width="${exportSize}" height="${exportSize}" fill="${theme.page}"/>`
      + `<g clip-path="url(#frame-clip)">` + parts.join('') + '</g>'
      + '</svg>';
  };

  const loadExportImage = async (): Promise<HTMLImageElement> => {
    await ensureExportSource();
    const raw = serialiseExportSvg();
    const markup = raw ? embedFontInSvg(raw, await loadFontEmbedCss(text)) : null;
    if (!markup) throw new Error('Poster not ready');
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Could not render poster'));
        image.src = url;
      });
      return image;
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  };

  /** Draw one motion frame of the poster onto a square canvas. */
  const drawFrame = (
    context: CanvasRenderingContext2D,
    image: HTMLImageElement,
    size: number,
    atProgress: number,
  ) => {
    const motion = posterFrame(presetId, atProgress, 1, world);
    context.save();
    context.fillStyle = theme.page;
    context.fillRect(0, 0, size, size);
    context.globalAlpha = motion.opacity;
    context.translate(size / 2 + (motion.translateX / POSTER_SIZE) * size, size / 2 + (motion.translateY / POSTER_SIZE) * size);
    context.rotate((motion.rotateDeg * Math.PI) / 180);
    context.transform(1, 0, Math.tan((motion.skewXDeg * Math.PI) / 180), 1, 0, 0);
    context.scale(motion.scale, motion.scale * motion.scaleY);
    if (presetId === 'typed') {
      context.beginPath();
      context.rect(-size / 2, -size / 2, size * motion.reveal, size);
      context.clip();
    }
    context.drawImage(image, -size / 2, -size / 2, size, size);
    context.restore();
  };

  const exportPng = async () => {
    if (!hasWords || exporting) return;
    setExporting('Settled PNG');
    setExportPercent(40);
    setExportError('');
    try {
      const image = await loadExportImage();
      const canvas = document.createElement('canvas');
      canvas.width = exportSize;
      canvas.height = exportSize;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = theme.page;
      context.fillRect(0, 0, exportSize, exportSize);
      context.drawImage(image, 0, 0, exportSize, exportSize);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG export failed');
      downloadBlob(blob, `${fileStem}-poster.png`);
      announce(`Poster PNG saved, ${exportSize} by ${exportSize}`);
    } catch {
      const message = 'Poster PNG export failed. Try PNG frames zip instead';
      setExportError(message);
      announce(message);
    } finally {
      setExporting('');
      setExportPercent(0);
    }
  };

  const exportVideo = async () => {
    if (!hasWords || exporting) return;
    const canvas = document.createElement('canvas');
    canvas.width = exportSize;
    canvas.height = exportSize;
    const context = canvas.getContext('2d');
    if (!context) {
      announce('Video export is not supported in this browser. PNG frames still work');
      return;
    }
    setExporting('Loop video');
    setExportPercent(0);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const image = await loadExportImage();
      const recorded = await recordLoop({
        canvas,
        durationMs: durationSeconds * 1000,
        fps: quality.loopFps,
        isMounted: () => mountedRef.current,
        signal: controller.signal,
        onProgress: setExportPercent,
        draw: (at) => drawFrame(context, image, exportSize, at),
      });
      downloadBlob(recorded.blob, recorded.isMp4 ? `${fileStem}-poster.mp4` : `${fileStem}-poster.webm`);
      announce(recorded.isMp4
        ? 'Poster MP4 saved'
        : 'Poster WebM saved, MP4 recording is not supported here');
    } catch (error) {
      if (mountedRef.current) {
        const message = controller.signal.aborted
          ? 'Poster video cancelled. No partial file was saved'
          : error instanceof Error && error.message.includes('hidden')
            ? 'Video export stopped because the tab was hidden. Keep Typeverse in front and try again'
            : 'Video export failed. PNG frames still work';
        if (!controller.signal.aborted) setExportError(message);
        announce(message);
      }
    } finally {
      abortRef.current = null;
      if (mountedRef.current) { setExporting(''); setExportPercent(0); }
    }
  };

  const exportFrames = async () => {
    if (!hasWords || exporting) return;
    setExporting('PNG frames');
    setExportPercent(0);
    setExportError('');
    cancelFramesRef.current = false;
    try {
      const image = await loadExportImage();
      const fps = quality.posterZipFps;
      const size = exportSize;
      const frameCount = Math.round(durationSeconds * fps);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      const entries = [];
      for (let i = 0; i < frameCount; i += 1) {
        if (!mountedRef.current || cancelFramesRef.current) throw new Error('Frames cancelled');
        drawFrame(context, image, size, i / frameCount);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Frame export failed');
        entries.push({
          name: `frame-${String(i + 1).padStart(3, '0')}.png`,
          data: new Uint8Array(await blob.arrayBuffer()),
        });
        setExportPercent(Math.round(((i + 1) / frameCount) * 100));
        if (quality.tier === 'low') await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      downloadBlob(zipStore(entries), `${fileStem}-poster-frames.zip`);
      announce(`Poster frames saved, ${frameCount} PNGs at ${fps} fps, ${size} by ${size}`);
    } catch (error) {
      const message = error instanceof Error && error.message === 'Frames cancelled' ? 'Poster frames cancelled. No partial zip was saved' : 'Frame export failed. Try Settled PNG instead';
      if (!message.includes('cancelled')) setExportError(message);
      announce(message);
    } finally {
      setExporting('');
      setExportPercent(0);
    }
  };

  return (
    <div className="poster-layout">
      <aside className="poster-panel" aria-label="Poster controls">
        <h1 className="poster-title">Poster</h1>
        <p className="poster-meta">
          1:1 · {durationSeconds}s loop
        </p>

        <section className="poster-section" aria-labelledby="poster-words-heading">
          <h2 id="poster-words-heading">Words</h2>
          <label className="sr-only" htmlFor="poster-words">Poster words</label>
          <input
            id="poster-words"
            className="poster-words"
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            disabled={Boolean(exporting)}
            maxLength={MAX_TEXT_LENGTH}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Type a word"
            title="Caps and spaces are kept exactly"
          />
          <p className="poster-count" aria-hidden="true">{[...text].length} / {MAX_TEXT_LENGTH}</p>
          <div className="poster-action-row">
            <button type="button" className="pill" onClick={onRegrow} disabled={Boolean(exporting)} title={hasWords ? 'Same words, new arrangement' : 'Add a word first, then regrow it'}>
              Regrow
            </button>
            <button type="button" className="pill" onClick={onClear} disabled={Boolean(exporting) || !text} title={text ? 'Clear poster words. Undo restores them' : 'Nothing to clear yet'}>Clear</button>
            <button type="button" className="pill" onClick={onUndo} disabled={Boolean(exporting) || !canUndo} title={canUndo ? 'Undo the last change' : 'Nothing to undo yet'}>Undo</button>
            <button type="button" className="pill" onClick={onShare} disabled={Boolean(exporting) || shareBusy} aria-busy={shareBusy} title={hasWords ? 'Share this exact poster setup' : 'Add a word first, then share'}>{shareBusy ? 'Sharing' : 'Share'}</button>
          </div>
          {!hasWords && (
            <p className="poster-note">Add a word to export.</p>
          )}
        </section>

        <section className="poster-section" aria-labelledby="poster-world-heading">
          <h2 id="poster-world-heading">Look</h2>
          <div className="segmented poster-choice-row" role="group" aria-label="World">
            <button type="button" aria-pressed={world === 'bloom'} className={world === 'bloom' ? 'selected' : undefined} disabled={Boolean(exporting)} title="Bloom: roses, leaves and vines" onClick={() => onWorldChange?.('bloom')}>Bloom</button>
            <button type="button" aria-pressed={world === 'cosmic'} className={world === 'cosmic' ? 'selected' : undefined} disabled={Boolean(exporting)} title="Cosmic: planets, orbits and constellations" onClick={() => onWorldChange?.('cosmic')}>Cosmic</button>
            <button type="button" aria-pressed={world === 'neon-rain'} className={world === 'neon-rain' ? 'selected' : undefined} disabled={Boolean(exporting)} title="Neon Rain: lit letters, rain and reflections" onClick={() => onWorldChange?.('neon-rain')}>Neon</button>
          </div>
          <div className="segmented poster-choice-row" role="group" aria-label="Style">
            {STYLE_ORDER.map((id) => (
              <button key={id} type="button" aria-pressed={styleMode === id} className={styleMode === id ? 'selected' : undefined} disabled={Boolean(exporting)} title={`${STYLE_LABELS[id]} style`} onClick={() => onStyleChange?.(id)}>{id === 'cross-stitch' ? 'Stitch' : STYLE_LABELS[id]}</button>
            ))}
          </div>
        </section>

        <section className="poster-section" aria-labelledby="poster-motion-heading">
          <div className="poster-section-head">
            <h2 id="poster-motion-heading">Motion</h2>
            <button
              type="button"
              className="pill poster-visitor-button"
              disabled={Boolean(exporting)}
              aria-disabled={Boolean(summonBlocker)}
              aria-label={world === 'cosmic' ? 'Call comet visitor' : world === 'neon-rain' ? 'Call storm visitor' : 'Call butterfly visitor'}
              title={summonBlocker ?? (world === 'cosmic'
                ? 'Call the comet into the Visitor sway preview. Saved loop carries gentle sway only'
                : world === 'neon-rain'
                  ? 'Call the storm into the Visitor sway preview. Saved loop carries gentle sway only'
                  : 'Call the butterfly into the Visitor sway preview. Saved loop carries gentle sway only')}
              onClick={summonVisitor}
            >
              <span aria-hidden="true">{world === 'cosmic' ? '☄' : world === 'neon-rain' ? 'ϟ' : '✿'}</span> visitor
            </button>
          </div>
          <div className="poster-cards">
            {POSTER_PRESETS.map((item) => {
              return (
              <button
                key={item.id}
                type="button"
                className={item.id === presetId ? 'poster-card selected' : 'poster-card'}
                aria-pressed={item.id === presetId}
                disabled={Boolean(exporting)}
                title={`${motionLabels ? motionLabels[item.id] : item.label}: ${item.durationSeconds} second loop`}
                onClick={() => { setPresetId(item.id); setExportError(''); setPreviewPaused(false); setProgress(0); setPreviewNonce((n) => n + 1); }}
              >
                <span className="poster-card-label">{motionLabels ? motionLabels[item.id] : item.label}</span>
                <span className="poster-card-meta">{item.durationSeconds}s · {motionDescriptions ? motionDescriptions[item.id] : item.description}</span>
              </button>
              );
            })}
          </div>
          <div className="poster-action-row">
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion} aria-label={previewPaused ? 'Play preview' : 'Pause preview'} title={reducedMotion ? 'Reduced motion holds the preview still' : previewPaused ? 'Resume motion preview' : 'Pause motion preview'} onClick={() => setPreviewPaused((paused) => !paused)}>{previewPaused ? 'Play' : 'Pause'}</button>
            <button type="button" className="pill" disabled={Boolean(exporting)} title="Restart motion preview from the beginning" onClick={() => { setProgress(0); setPreviewPaused(false); setPreviewNonce((n) => n + 1); }}>Restart</button>
          </div>
          {reducedMotion && (
            <p className="poster-note">Reduced motion holds the preview still.</p>
          )}
        </section>

        <section className="poster-section" aria-labelledby="poster-palette-heading">
          <h2 id="poster-palette-heading">Palette · {theme.label}</h2>
          <button
            type="button"
            className="pill poster-background-mode"
            aria-pressed={backgroundMode === 'themed'}
            aria-label={`Background mode: ${BACKGROUND_MODE_LABELS[backgroundMode]}. Switch to ${backgroundMode === 'minimal' ? 'Themed' : 'Minimal'}`}
            title={backgroundMode === 'minimal'
              ? `Minimal: flat ${theme.label}. Switch to Themed`
              : `Themed: ${world === 'cosmic' ? 'Cosmic sky' : world === 'neon-rain' ? 'Neon alley' : 'Bloom garden'} in ${theme.label}. Switch to Minimal`}
            disabled={Boolean(exporting) || !onBackgroundModeChange}
            onClick={() => onBackgroundModeChange?.(backgroundMode === 'minimal' ? 'themed' : 'minimal')}
          >
            {backgroundMode}
          </button>
          <div className="poster-palette-dots" role="group" aria-label="Background palette">
            {BACKGROUND_ORDER.map((id) => {
              const option = BACKGROUNDS[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={id === background ? 'poster-palette-dot selected' : 'poster-palette-dot'}
                  aria-pressed={id === background}
                  aria-label={`${option.label} palette: ${option.description}`}
                  disabled={Boolean(exporting)}
                  title={`${option.label}: ${option.description}`}
                  onClick={() => { setExportError(''); onBackgroundChange(id); }}
                >
                  <span
                    className="poster-swatch"
                    style={{
                      background: `linear-gradient(90deg, ${option.dotFlower} 0 50%, ${option.dotVine} 50% 100%)`,
                      borderColor: 'rgba(0, 0, 0, 0.38)',
                    }}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </section>

        <section className="poster-section" aria-labelledby="poster-export-heading">
          <h2 id="poster-export-heading">Export</h2>
          <p className="poster-note">{posterExportSummary(exportSize, durationSeconds, quality.loopFps)} PNG saves the settled artwork, with no motion.</p>
          <div className="poster-export-row">
            <button type="button" className="pill pill-primary" onClick={exportPng} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save the settled artwork as one ${exportSize} by ${exportSize} PNG, with no motion`}>
              Settled PNG
            </button>
            <button type="button" className="pill" onClick={exportVideo} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save the ${preset.label} loop as video`}>
              Loop video
            </button>
            <button type="button" className="pill" onClick={exportFrames} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save ${preset.label} as a zip of PNG frames`}>
              PNG frames zip
            </button>
          </div>
          {exportError && <p className="poster-note poster-error" role="alert">{exportError}</p>}
          {exporting && (
            <div className="poster-progress">
              <span>{exporting} {exportPercent}%</span>
              <div
                className="poster-progress-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={exportPercent}
                aria-label={`${exporting} progress`}
              >
                <span style={{ width: `${exportPercent}%` }} />
              </div>
              <button type="button" className="pill poster-cancel" disabled={exporting === 'Settled PNG'} onClick={() => { abortRef.current?.abort(); cancelFramesRef.current = true; }} title={exporting === 'Settled PNG' ? 'Settled PNG finishes quickly and cannot be cancelled' : 'Stop this export and discard the partial file'}>Cancel export</button>
            </div>
          )}
        </section>
      </aside>

      <section className="poster-preview" aria-label="Poster preview">
        <div
          className="poster-square"
          style={{ background: theme.page }}
        >
          <div
            className="poster-motion"
            style={{
              transform: `translate(${frame.translateX / 10}%, ${frame.translateY / 10}%) rotate(${frame.rotateDeg}deg) skewX(${frame.skewXDeg}deg) scale(${frame.scale}, ${frame.scale * frame.scaleY})`,
              opacity: frame.opacity,
            }}
          >
            {previewLines.map(({ line, scene, fit, bandHeight, bandTop, viewBox, stillIds, prunedLineIds }, index) => (
              <div
                key={`${index}-${line}`}
                className="poster-line"
                style={{
                  height: `${(bandHeight / POSTER_SIZE) * 100}%`,
                  top: `${(bandTop / POSTER_SIZE) * 100}%`,
                }}
              >
                {world === 'neon-rain' ? (
                  <NeonScene
                    scene={scene as ReturnType<typeof generateNeonScene>}
                    theme={theme}
                    stillIds={stillIds}
                    ghosts={EMPTY_GHOSTS}
                    displayText={line}
                    viewBox={viewBox}
                    fit={fit}
                    exportFit={fit}
                    caretStill
                    styleMode={styleMode}
                    styleParams={styleParams}
                    hideCaret
                    backdrop="band"
                    backdropIndex={index}
                    backgroundMode={backgroundMode}
                    quality={quality}
                    storm={presetId === 'visitor' && !reducedMotion}
                  />
                ) : world === 'cosmic' ? (
                  <CosmicScene
                    scene={scene as ReturnType<typeof generateCosmicScene>}
                    theme={theme}
                    stillIds={stillIds}
                    ghosts={EMPTY_GHOSTS}
                    displayText={line}
                    viewBox={viewBox}
                    fit={fit}
                    exportFit={fit}
                    caretStill
                    styleMode={styleMode}
                    styleParams={styleParams}
                    hideCaret
                    backdrop="band"
                    backdropIndex={index}
                    backgroundMode={backgroundMode}
                    quality={quality}
                    comet={presetId === 'visitor' && !reducedMotion}
                  />
                ) : (
                  <BloomScene
                    scene={scene as ReturnType<typeof generateBloomScene>}
                    theme={theme}
                    prunedIds={prunedLineIds}
                    stillIds={stillIds}
                    ghosts={EMPTY_GHOSTS}
                    displayText={line}
                    viewBox={viewBox}
                    fit={fit}
                    exportFit={fit}
                    caretStill
                    ambientPhase="idle"
                    ambientCycle={0}
                    perchIndex={frame.perchStep}
                    butterflyPoses={presetId === 'visitor' ? undefined : EMPTY_POSES}
                    styleMode={styleMode}
                    styleParams={styleParams}
                    hideCaret
                    backdrop="band"
                    backdropIndex={index}
                    backgroundMode={backgroundMode}
                    quality={quality}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        {/* Full-word artwork kept offscreen for export serialisation. */}
        {exportSourceReady && (
        <div className="poster-export-source" aria-hidden="true">
          {exportLines.map(({ line, scene, fit, viewBox, stillIds, prunedLineIds }, index) => (
            world === 'neon-rain' ? (
              <NeonScene
                key={`${index}-${line}`}
                ref={(node) => { exportLineRefs.current[index] = node; }}
                scene={scene as ReturnType<typeof generateNeonScene>}
                theme={theme}
                stillIds={stillIds}
                ghosts={EMPTY_GHOSTS}
                displayText={line}
                viewBox={viewBox}
                fit={fit}
                exportFit={fit}
                caretStill
                styleMode={styleMode}
                styleParams={styleParams}
                hideCaret
                backdrop="band"
                backdropIndex={index}
                backgroundMode={backgroundMode}
                quality={quality}
              />
            ) : world === 'cosmic' ? (
              <CosmicScene
                key={`${index}-${line}`}
                ref={(node) => { exportLineRefs.current[index] = node; }}
                scene={scene as ReturnType<typeof generateCosmicScene>}
                theme={theme}
                stillIds={stillIds}
                ghosts={EMPTY_GHOSTS}
                displayText={line}
                viewBox={viewBox}
                fit={fit}
                exportFit={fit}
                caretStill
                styleMode={styleMode}
                styleParams={styleParams}
                hideCaret
                backdrop="band"
                backdropIndex={index}
                backgroundMode={backgroundMode}
                quality={quality}
              />
            ) : (
              <BloomScene
                key={`${index}-${line}`}
                ref={(node) => { exportLineRefs.current[index] = node; }}
                scene={scene as ReturnType<typeof generateBloomScene>}
                theme={theme}
                prunedIds={prunedLineIds}
                stillIds={stillIds}
                ghosts={EMPTY_GHOSTS}
                displayText={line}
                viewBox={viewBox}
                fit={fit}
                exportFit={fit}
                caretStill
                ambientPhase="idle"
                ambientCycle={0}
                perchIndex={0}
                butterflyPoses={EMPTY_POSES}
                styleMode={styleMode}
                styleParams={styleParams}
                hideCaret
                backdrop="band"
                backdropIndex={index}
                backgroundMode={backgroundMode}
                quality={quality}
              />
            )
          ))}
        </div>
        )}
      </section>
    </div>
  );
}
