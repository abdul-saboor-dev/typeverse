import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
import { CosmicScene } from './CosmicScene';
import { EmberScene } from './EmberScene';
import { cosmicGrowthIds, generateCosmicScene } from '../engine/cosmic';
import { generateEmberScene, emberGrowthIds } from '../engine/ember';
import type { WorldId } from '../engine/world';
import { condenseWidths, generateBloomScene, growthIds, typeFit, type TypeFit } from '../engine/scene';
import { measureGlyphs } from '../engine/glyphs';
import {
  POSTER_PRESETS,
  posterFrame,
  SETTLED_POSTER_FRAME,
  crc32,
  zipStore,
  type PosterPresetId,
} from '../engine/poster';
import { exportFileStem, mapPrunedIdsForLine, wrapForFrame } from '../engine/exportPanel';
import { MAX_TEXT_LENGTH } from '../engine/urlState';
import { graphemeLength, graphemeUnits, isRtlRun, revealInset } from '../engine/textUnits';
import {
  BACKGROUND_MODE_LABELS, BACKGROUND_ORDER, BACKGROUNDS,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import {
  DEFAULT_STYLE_PARAMS, STYLE_LABELS, STYLE_ORDER, clampStyleParams,
  sliderForStyle, sliderInputValue, sliderParamValue,
  type StyleMode, type StyleParams,
} from '../engine/styleModes';
import { posterExportSummary } from '../engine/panel';
import { embedFontInSvg, fontEmbedCovers, loadFontEmbedCss } from '../engine/fontEmbed';
import { resizeSvgMarkup, stripDeadSvgStyles, withSvgMetadata } from '../engine/svgExport';
import { loopRecordingSupported, recordLoop } from '../engine/recordLoop';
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
  onStyleParamsChange?: (params: StyleParams) => void;
  onStyleParamsReset?: (params: StyleParams) => void;
  onStyleGestureEnd?: () => void;
  presetId?: PosterPresetId;
  onPresetChange?: (preset: PosterPresetId) => void;
  onShare?: (params?: StyleParams) => Promise<void> | void;
  shareBusy?: boolean;
  shareDone?: '' | 'copied' | 'shared';
  onUndo?: () => void;
  onClear?: () => void;
  canUndo?: boolean;
  onExportingChange?: (exporting: boolean) => void;
  announce: (message: string) => void;
  prunedIds?: string[];
  world?: WorldId;
  quality?: QualityProfile;
  fullQuality?: boolean;
  onFullQualityChange?: (fullQuality: boolean) => void;
  inert?: boolean;
}

const POSTER_SIZE = 1000;

/** canvas.toBlob with Cancel honoured during the encode, not
 * only after it finishes. */
function canvasPngBlob(
  canvas: HTMLCanvasElement,
  signal?: AbortSignal,
): Promise<Blob | null> {
  return Promise.race([
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')),
    new Promise<never>((_resolve, reject) => {
      if (!signal) return;
      if (signal.aborted) reject(new Error('Export cancelled'));
      else signal.addEventListener(
        'abort', () => reject(new Error('Export cancelled')), { once: true },
      );
    }),
  ]);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

interface PosterLine {
  line: string;
  scene: ReturnType<typeof generateBloomScene> | ReturnType<typeof generateCosmicScene> | ReturnType<typeof generateEmberScene>;
  fit: SceneFit;
  bandHeight: number;
  bandTop: number;
  backdropFrame: { top: number; height: number };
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
  const bandHeight = size * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
  const prepared = lines.map((line) => {
    const glyphs = measureGlyphs(line);
    const natural = graphemeUnits(line).reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
    return {
      line,
      glyphs,
      fitInfo: typeFit(line, natural, size, Math.max(bandHeight, size * 0.42)) as TypeFit,
    };
  });
  // One scale and condense for the whole block. Per-line fits
  // made a short last line jump far larger than the first.
  const commonCondense = Math.min(...prepared.map((item) => item.fitInfo.condense));
  const commonCapSquash = Math.min(...prepared.map((item) => item.fitInfo.capSquash));
  const entries = prepared.map(({ line, glyphs, fitInfo }, index) => {
    const scene = world === 'cosmic'
      ? generateCosmicScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY)
      : world === 'ember'
        ? generateEmberScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY)
        : generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY);
    const lineWidth = scene.contentWidth > 0 ? scene.contentWidth + 44 : 0;
    const scale = Math.min(
      lineWidth > 0 ? (size * 0.74) / lineWidth : fitInfo.scale,
      bandHeight * (lines.length <= 2 ? 0.0051 : 0.0036),
    );
    return { line, scene, lineWidth, scale, index };
  });
  const commonScale = Math.min(...entries.map((entry) => entry.scale));
  return entries.map(({ line, scene, lineWidth, index }) => ({
    line,
    scene,
    bandHeight,
    bandTop: (size - bandHeight * lines.length) / 2 + index * bandHeight,
    backdropFrame: { top: (size - bandHeight * lines.length) / 2 + index * bandHeight, height: size },
    fit: {
      scale: commonScale,
      tx: size / 2 - commonScale * (lineWidth / 2),
      ty: bandHeight * 0.58,
      condense: commonCondense,
      capSquash: commonCapSquash,
    },
  }));
}

/**
 * Poster studio: dark control panel beside a centred square
 * preview. Words, motion preset and palette are shared with Type
 * mode, so switching modes never loses the garden. Exports render
 * at 1080 square: still PNG, looping video, PNG frame zip.
 */
export function Poster({
  text, seed, background, backgroundMode = 'themed', onBackgroundModeChange, reducedMotion, glyphVersion, styleMode, styleParams,
  onTextChange, onRegrow, onBackgroundChange, onWorldChange, onStyleChange, onStyleParamsChange, onStyleParamsReset, onStyleGestureEnd, presetId = 'breathe', onPresetChange, onShare, shareBusy = false, shareDone = '', onUndo, onClear, canUndo = false, onExportingChange, announce, prunedIds = [], world = 'bloom', quality: deviceQuality = QUALITY_PROFILES.high, fullQuality: controlledFullQuality, onFullQualityChange, inert = false,
}: Props) {
  const [settledPreview, setSettledPreview] = useState(false);
  const [localFullQuality, setLocalFullQuality] = useState(false);
  const fullQuality = controlledFullQuality ?? localFullQuality;
  const setFullQuality = (next: boolean | ((full: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(fullQuality) : next;
    setLocalFullQuality(value);
    onFullQualityChange?.(value);
  };
  const quality = fullQuality ? QUALITY_PROFILES.high : deviceQuality;
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState('');
  const [exportPercent, setExportPercent] = useState(0);
  const [exportSourceReady, setExportSourceReady] = useState(false);
  const [exportError, setExportError] = useState('');
  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [visitorLoop, setVisitorLoop] = useState(0);
  const lastPosterSummonRef = useRef(0);
  const shareButtonRef = useRef<HTMLButtonElement | null>(null);
  const [sliderDraft, setSliderDraft] = useState<number | null>(null);
  const pendingStyleRef = useRef<StyleParams | null>(null);
  const styleCommitTimerRef = useRef(0);
  useEffect(() => {
    setSliderDraft(null);
    pendingStyleRef.current = null;
    window.clearTimeout(styleCommitTimerRef.current);
    styleCommitTimerRef.current = 0;
  }, [styleMode, styleParams]);
  useEffect(() => () => window.clearTimeout(styleCommitTimerRef.current), []);
  const focusPosterWords = () => {
    document.getElementById('poster-words')?.focus({ preventScroll: true });
  };
  const abortRef = useRef<AbortController | null>(null);
  const cancelFramesRef = useRef(false);
  const exportSize = quality.posterExportEdge;
  const exportLineRefs = useRef<(SVGSVGElement | null)[]>([]);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  useEffect(() => { onExportingChange?.(Boolean(exporting)); }, [exporting, onExportingChange]);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const lastExportButtonRef = useRef<HTMLButtonElement | null>(null);
  const exportingRef = useRef('');
  // Synchronous export guard: state alone lets a double tap
  // start two exports before React re-renders the buttons.
  // Export start disables the clicked button and focus would
  // drop to the body; park it on Cancel, then hand it back.
  useEffect(() => {
    if (exporting) cancelRef.current?.focus();
    else if (document.activeElement === document.body) {
      lastExportButtonRef.current?.focus();
    }
  }, [exporting]);
  // Help promises Esc cancels a running export. That held in
  // Export but not here, where Esc did nothing mid-export.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && exportingRef.current
        && !document.querySelector('.help-overlay')) {
        event.preventDefault();
        abortRef.current?.abort();
        cancelFramesRef.current = true;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const theme = BACKGROUNDS[background];
  const fileStem = `${exportFileStem(world, text)}-poster`;
  const motionLabels = world === 'cosmic'
    ? { breathe: 'Orbit drift', 'grow-wither': 'Open and settle', typed: 'Reveal', gust: 'Solar wind', reach: 'Orbit reach', scatter: 'Drift and fade', visitor: 'Visitor sway' }
    : world === 'ember'
      ? { breathe: 'Ember sway', 'grow-wither': 'Kindle', typed: 'Reveal', gust: 'Wind gust', reach: 'Flame stretch', scatter: 'Ash drift', visitor: 'Visitor sway' }
      : null;
  const motionDescriptions = world === 'cosmic'
    ? { breathe: 'Whole artwork drifts and swells gently', 'grow-wither': 'Whole artwork opens, then settles back', typed: 'Artwork reveals in reading direction', gust: 'Whole artwork leans like solar wind', reach: 'Whole artwork stretches upward', scatter: 'Whole artwork drifts and fades', visitor: 'Comet in preview, gentle sway in saved loop' }
    : world === 'ember'
      ? { breathe: 'Whole artwork sways like smoke', 'grow-wither': 'Whole artwork kindles, then settles back', typed: 'Artwork reveals in reading direction', gust: 'Whole artwork leans like a wind gust', reach: 'Whole artwork stretches upward', scatter: 'Whole artwork drifts and fades', visitor: 'Fireflies in preview, gentle sway in saved loop' }
      : null;
  const preset = POSTER_PRESETS.find((item) => item.id === presetId) ?? POSTER_PRESETS[0];
  const durationSeconds = preset.durationSeconds;
  const hasWords = text.trim().length > 0;

  // Looping preview clock. Reduced motion holds a settled
  // frame. Elapsed lives in a ref so Pause then Play resumes
  // instead of restarting, and deltas clamp so hidden-tab
  // time never jumps the loop.
  const previewElapsedRef = useRef(0);
  useEffect(() => {
    previewElapsedRef.current = 0;
    setProgress(0);
  }, [presetId, previewNonce, reducedMotion]);
  useEffect(() => {
    if (reducedMotion || previewPaused || settledPreview || exporting) return;
    let raf = 0;
    let lastPaint = 0;
    let lastNow = performance.now();
    const interval = 1000 / quality.previewFps;
    const tick = (now: number) => {
      if (!document.hidden) {
        previewElapsedRef.current += Math.min(100, now - lastNow);
      }
      lastNow = now;
      if (!document.hidden && now - lastPaint >= interval) {
        lastPaint = now;
        setProgress((previewElapsedRef.current / 1000 / durationSeconds) % 1);
        // One visitor crossing per preview loop, restarted by
        // key so it never sits in its invisible phase.
        if (presetId === 'visitor') {
          setVisitorLoop(Math.floor(previewElapsedRef.current / 1000 / durationSeconds));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [durationSeconds, presetId, reducedMotion, quality.previewFps, previewPaused, settledPreview, exporting]);

  const summonBlocker = reducedMotion
    ? 'Reduced motion is on, so visitors stay still'
    : !hasWords
      ? 'Add poster words first, then call the visitor'
      : null;
  const summonVisitor = () => {
    if (exporting) return;
    if (summonBlocker) { announce(summonBlocker); return; }
    if (Date.now() - lastPosterSummonRef.current < 4000) {
      announce('The visitor is already crossing the preview');
      return;
    }
    lastPosterSummonRef.current = Date.now();
    setSettledPreview(false);
    onPresetChange?.('visitor');
    setExportError('');
    setPreviewPaused(false);
    setProgress(0);
    setPreviewNonce((n) => n + 1);
    setVisitorLoop((n) => n + 1);
    announce(world === 'cosmic'
      ? 'Comet visitor called into the poster preview'
      : world === 'ember'
        ? 'Fireflies called into the poster preview'
        : 'Butterfly visitor called into the poster preview');
  };
  const effectiveSettled = settledPreview || reducedMotion;
  const frame = effectiveSettled
    ? SETTLED_POSTER_FRAME
    : posterFrame(presetId, progress, 1, world);
  // Reveal previews the full-word layout under a clip, exactly
  // like the saved file. Feeding partial text into the layout
  // used to reflow wrapping and seeds as letters appeared.
  const displayText = text;

  const decorateLines = (lines: PosterLine[], size: number) => lines.map((item, index) => ({
    ...item,
    viewBox: { x: 0, y: 0, width: size, height: item.bandHeight },
    stillIds: new Set(world === 'cosmic'
      ? cosmicGrowthIds(item.scene as ReturnType<typeof generateCosmicScene>)
      : world === 'ember'
        ? emberGrowthIds(item.scene as ReturnType<typeof generateEmberScene>)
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
  // Export source renders at preview size, so backdrop and
  // stitch composition match the preview exactly at every
  // quality tier. The raster scales to the export edge.
  const exportLines = useMemo(
    () => (exportSourceReady
      ? decorateLines(posterLines(text, seed, POSTER_SIZE, world), POSTER_SIZE)
      : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exportSourceReady, text, seed, glyphVersion, world, prunedIds],
  );
  // The duplicate export tree unmounts shortly after an export
  // settles instead of re-rendering on every keystroke forever.
  useEffect(() => {
    if (!exportSourceReady || exporting) return;
    const timer = window.setTimeout(() => setExportSourceReady(false), 2500);
    return () => window.clearTimeout(timer);
  }, [exportSourceReady, exporting]);
  const ensureExportSource = async () => {
    if (exportSourceReady) return;
    setExportSourceReady(true);
    // Double-rAF never fires in a hidden tab; race a timeout so
    // the export cannot hang before it even starts.
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      requestAnimationFrame(() => requestAnimationFrame(done));
      window.setTimeout(done, 350);
    });
  };

  const serialiseExportSvg = (
    lines: ReturnType<typeof decorateLines>,
  ): string | null => {
    const parts: string[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      const svg = exportLineRefs.current[i];
      if (!svg) return null;
      const clone = svg.cloneNode(true) as SVGSVGElement;
      const { bandHeight, bandTop, fit } = lines[i];
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      // Full square, offset by the band top, so artwork the
      // preview shows up to the edge is never clipped in file.
      clone.setAttribute('x', '0');
      clone.setAttribute('y', '0');
      clone.setAttribute('width', String(POSTER_SIZE));
      clone.setAttribute('height', String(POSTER_SIZE));
      clone.setAttribute('viewBox', `0 ${-bandTop} ${POSTER_SIZE} ${POSTER_SIZE}`);
      clone.setAttribute('overflow', 'visible');
      clone.removeAttribute('class');
      // The outer frame rect is the ground. One continuous
      // backdrop and aida field ride the first line across the
      // whole square; later lines carry artwork only, so the
      // stacked lines have no repeated band seam.
      clone.querySelectorAll(':scope > rect').forEach((rect) => {
        if (!(rect.getAttribute('fill') ?? '').startsWith('url(')) {
          rect.remove();
        }
      });
      clone.querySelectorAll(':scope > line').forEach((line) => {
        if (line.getAttribute('x1') === line.getAttribute('x2')) {
          line.setAttribute('y1', String(-POSTER_SIZE));
          line.setAttribute('y2', String(POSTER_SIZE * 2));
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
      stripDeadSvgStyles(clone);
      parts.push(new XMLSerializer().serializeToString(clone));
    }
    return withSvgMetadata(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${POSTER_SIZE} ${POSTER_SIZE}" width="${POSTER_SIZE}" height="${POSTER_SIZE}">`
      + `<defs><clipPath id="frame-clip"><rect width="${POSTER_SIZE}" height="${POSTER_SIZE}"/></clipPath></defs>`
      + `<rect width="${POSTER_SIZE}" height="${POSTER_SIZE}" fill="${theme.page}"/>`
      + `<g clip-path="url(#frame-clip)">` + parts.join('') + '</g>'
      + '</svg>',
      `${text.trim() || 'Typeverse'} poster in Typeverse ${world}`,
      `Typeverse ${world} poster artwork spelling ${text.trim() || 'an empty stage'}.`,
    );
  };

  const fontFallbackRef = useRef(false);
  const loadExportImage = async (signal?: AbortSignal): Promise<HTMLImageElement> => {
    await ensureExportSource();
    // Lines are computed fresh here: the render closure still
    // holds the pre-intent empty list.
    const raw = serialiseExportSvg(
      decorateLines(posterLines(text, seed, POSTER_SIZE, world), POSTER_SIZE),
    );
    const fontCss = await loadFontEmbedCss(text, signal);
    fontFallbackRef.current = !fontEmbedCovers(text, fontCss);
    const embedded = raw ? embedFontInSvg(raw, fontCss) : null;
    const markup = embedded ? resizeSvgMarkup(embedded, exportSize, exportSize) : null;
    if (!markup) throw new Error('Poster not ready');
    if (signal?.aborted) throw new Error('Export cancelled');
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () => reject(new Error('Could not render poster')), 10000,
        );
        const done = (fn: () => void) => () => { window.clearTimeout(timer); fn(); };
        image.onload = done(resolve);
        image.onerror = done(() => reject(new Error('Could not render poster')));
        signal?.addEventListener(
          'abort', done(() => reject(new Error('Export cancelled'))), { once: true },
        );
        image.src = url;
      });
      return image;
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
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
      context.rect(isRtlRun(text) ? size / 2 - size * motion.reveal : -size / 2, -size / 2, size * motion.reveal, size);
      context.clip();
    }
    context.drawImage(image, -size / 2, -size / 2, size, size);
    context.restore();
  };

  const exportPng = async () => {
    if (!hasWords || exportingRef.current) return;
    exportingRef.current = 'busy';
    setExporting('Settled PNG');
    setExportPercent(40);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const image = await loadExportImage(controller.signal);
      if (controller.signal.aborted) throw new Error('Export cancelled');
      const canvas = document.createElement('canvas');
      canvas.width = exportSize;
      canvas.height = exportSize;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = theme.page;
      context.fillRect(0, 0, exportSize, exportSize);
      context.drawImage(image, 0, 0, exportSize, exportSize);
      const blob = await canvasPngBlob(canvas, controller.signal);
      if (!blob) throw new Error('PNG export failed');
      if (controller.signal.aborted) throw new Error('Export cancelled');
      downloadBlob(blob, `${fileStem}.png`);
      announce(`Poster PNG download started, ${exportSize} by ${exportSize}${fontFallbackRef.current ? ', with fallback serif because Playfair could not load' : ''}`);
    } catch {
      const message = controller.signal.aborted
        ? 'Poster PNG cancelled. No file was saved'
        : 'Poster PNG export failed. Try PNG frames zip instead';
      if (!controller.signal.aborted) setExportError(message);
      announce(message);
    } finally {
      exportingRef.current = '';
      abortRef.current = null;
      setExporting('');
      setExportPercent(0);
    }
  };

  const exportVideo = async () => {
    if (!hasWords || exportingRef.current) return;
    exportingRef.current = 'busy';
    const canvas = document.createElement('canvas');
    canvas.width = exportSize;
    canvas.height = exportSize;
    const context = canvas.getContext('2d');
    if (!context) {
      const message = 'Video export is not supported in this browser. PNG frames still work';
      setExportError(message);
      announce(message);
      exportingRef.current = '';
      return;
    }
    setExporting('Preparing loop');
    setExportPercent(5);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const image = await loadExportImage(controller.signal);
      setExporting('Loop video');
      setExportPercent(0);
      const recorded = await recordLoop({
        canvas,
        durationMs: durationSeconds * 1000,
        fps: quality.loopFps,
        isMounted: () => mountedRef.current,
        signal: controller.signal,
        onProgress: setExportPercent,
        onRetry: (family) => setExporting(`Loop video, retrying as ${family === 'mp4' ? 'MP4' : 'WebM'}`),
        draw: (at) => drawFrame(context, image, exportSize, at),
      });
      downloadBlob(recorded.blob, recorded.isMp4 ? `${fileStem}-${presetId}.mp4` : `${fileStem}-${presetId}.webm`);
      announce(recorded.isMp4
        ? `Poster MP4 download started, ${exportSize} by ${exportSize}, ${durationSeconds}s at ${quality.loopFps} fps target`
        : `Poster WebM download started, ${exportSize} by ${exportSize}, ${durationSeconds}s at ${quality.loopFps} fps target. MP4 recording is not supported here`);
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
      exportingRef.current = '';
      abortRef.current = null;
      if (mountedRef.current) { setExporting(''); setExportPercent(0); }
    }
  };

  const exportFrames = async () => {
    if (!hasWords || exportingRef.current) return;
    exportingRef.current = 'busy';
    setExporting('PNG frames');
    setExportPercent(0);
    setExportError('');
    cancelFramesRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const image = await loadExportImage(controller.signal);
      const fps = quality.posterZipFps;
      const size = exportSize;
      const frameCount = Math.round(durationSeconds * fps);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      const entries = [];
      let totalBytes = 0;
      for (let i = 0; i < frameCount; i += 1) {
        if (!mountedRef.current || cancelFramesRef.current || controller.signal.aborted) throw new Error('Frames cancelled');
        drawFrame(context, image, size, i / frameCount);
        const blob = await canvasPngBlob(canvas, controller.signal);
        if (!blob) throw new Error('Frame export failed');
        const data = new Uint8Array(await blob.arrayBuffer());
        totalBytes += data.length;
        // Aggregate cap: quality tiers bound edge and fps, not
        // total memory. A detailed 70-frame set must fail with
        // words, not a frozen tab.
        if (totalBytes > 120_000_000) {
          throw new Error('Frames too large for this device. Try Loop video or Settled PNG');
        }
        entries.push({
          name: `frame-${String(i + 1).padStart(3, '0')}.png`,
          data,
          // CRC during capture, while the loop still yields.
          // Packing a large set must not freeze on one CRC pass.
          crc: crc32(data),
        });
        setExportPercent(Math.round(((i + 1) / frameCount) * 95));
        // Yield every few frames so Cancel and paint stay live.
        if (i % 4 === 3) await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      if (cancelFramesRef.current || controller.signal.aborted) throw new Error('Frames cancelled');
      setExporting('Packing frames');
      setExportPercent(98);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (cancelFramesRef.current || controller.signal.aborted) throw new Error('Frames cancelled');
      // Timing travels inside the archive too. A frames folder
      // imported at a default 24 or 30 fps would change duration.
      const readme = new TextEncoder().encode(
        `Typeverse poster frames\nPreset: ${presetId}\nFrames: ${frameCount}\nFrame rate: ${fps} fps\nDuration: ${durationSeconds} seconds\nSize: ${exportSize} by ${exportSize}\nImport frame-001.png onwards at ${fps} fps.\n`,
      );
      downloadBlob(
        zipStore([{ name: 'README.txt', data: readme, crc: crc32(readme) }, ...entries]),
        `${fileStem}-${presetId}-${fps}fps-frames.zip`,
      );
      announce(`Poster frames download started, ${frameCount} PNGs at ${fps} fps, ${size} by ${size}`);
    } catch (error) {
      const cancelled = cancelFramesRef.current || controller.signal.aborted
        || (error instanceof Error && error.message.includes('cancelled'));
      const message = cancelled
        ? 'Poster frames cancelled. No partial zip was saved'
        : error instanceof Error && error.message.startsWith('Frames too large')
          ? error.message
          : 'Frame export failed. Try Settled PNG instead';
      if (!message.includes('cancelled')) setExportError(message);
      announce(message);
    } finally {
      exportingRef.current = '';
      abortRef.current = null;
      setExporting('');
      setExportPercent(0);
    }
  };

  return (
    <div className="poster-layout" inert={inert || undefined}>
      <aside className="poster-panel" aria-label="Poster controls">
        <p className="poster-title">Poster</p>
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
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            disabled={Boolean(exporting)}
            autoComplete="off" dir="auto"
            autoCapitalize="off"
            inputMode="text"
            enterKeyHint="done"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Type a word"
            title="Caps are kept. Leading spaces and emoji are removed, 48 character limit"
          />
          <p className="poster-count" aria-hidden="true">{graphemeLength(text)} / {MAX_TEXT_LENGTH}</p>
          <div className="poster-action-row">
            <button type="button" className="pill" onClick={onRegrow} disabled={Boolean(exporting)} title={hasWords ? 'Same words, new arrangement' : 'Add a word first, then regrow it'}>
              Regrow
            </button>
            <button type="button" className="pill" onClick={() => { onClear?.(); window.requestAnimationFrame(focusPosterWords); }} disabled={Boolean(exporting) || !text} title={text ? 'Clear poster words. Undo restores them' : 'Nothing to clear yet'}>Clear</button>
            <button type="button" className="pill" onClick={(event) => { const button = event.currentTarget; onUndo?.(); window.requestAnimationFrame(() => { if (button.disabled || document.activeElement === document.body) focusPosterWords(); }); }} disabled={Boolean(exporting) || !canUndo} title={canUndo ? 'Undo the last change' : 'Nothing to undo yet'}>Undo</button>
            <button ref={shareButtonRef} type="button" className="pill" onClick={() => { const pending = pendingStyleRef.current; window.clearTimeout(styleCommitTimerRef.current); styleCommitTimerRef.current = 0; pendingStyleRef.current = null; setSliderDraft(null); if (pending) { onStyleParamsChange?.(pending); onStyleGestureEnd?.(); } void Promise.resolve(onShare?.(pending ?? undefined)).finally(() => { if (document.activeElement === document.body) shareButtonRef.current?.focus({ preventScroll: true }); }); }} disabled={Boolean(exporting) || shareBusy} aria-busy={shareBusy} aria-disabled={!hasWords} title={hasWords ? 'Share this exact poster and motion' : 'Add a word first, then share'}>{shareBusy ? 'Sharing' : shareDone === 'copied' ? 'Copied' : shareDone === 'shared' ? 'Shared' : 'Share link'}</button>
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
            <button type="button" aria-pressed={world === 'ember'} className={world === 'ember' ? 'selected' : undefined} disabled={Boolean(exporting)} title="Ember: smoke, flame wisps and sparks" onClick={() => onWorldChange?.('ember')}>Ember</button>
          </div>
          <div className="segmented poster-choice-row" role="group" aria-label="Style">
            {STYLE_ORDER.map((id) => (
              <button key={id} type="button" aria-pressed={styleMode === id} className={styleMode === id ? 'selected' : undefined} disabled={Boolean(exporting)} title={`${STYLE_LABELS[id]} style`} onClick={() => onStyleChange?.(id)}>{id === 'cross-stitch' ? 'Stitch' : STYLE_LABELS[id]}</button>
            ))}
          </div>
          {(() => {
            const slider = sliderForStyle(styleMode ?? 'original');
            if (!slider) {
              return <div className="style-slider-slot" aria-hidden="true" />;
            }
            const params = styleParams ?? DEFAULT_STYLE_PARAMS;
            const value = sliderDraft ?? params[slider.key];
            const inputValue = sliderInputValue(slider, value);
            const fill = ((inputValue - slider.min) / (slider.max - slider.min)) * 100;
            return (
              <div className="style-slider poster-style-slider">
                <span>{slider.label}</span>
                <input
                  type="range"
                  data-style-param={slider.key}
                  aria-label={slider.ariaLabel}
                  aria-valuetext={slider.format(value)}
                  title={slider.ariaLabel}
                  min={slider.min}
                  max={slider.max}
                  step={slider.step}
                  value={inputValue}
                  disabled={Boolean(exporting) || !onStyleParamsChange}
                  style={{ '--slider-fill': `${fill}%` } as CSSProperties}
                  onChange={(event) => {
                    const nextValue = sliderParamValue(
                      slider, Number.parseFloat(event.target.value),
                    );
                    setSliderDraft(nextValue);
                    pendingStyleRef.current = clampStyleParams({
                      ...(pendingStyleRef.current ?? params),
                      [slider.key]: nextValue,
                    });
                    if (!styleCommitTimerRef.current) {
                      styleCommitTimerRef.current = window.setTimeout(() => {
                        styleCommitTimerRef.current = 0;
                        if (pendingStyleRef.current) {
                          onStyleParamsChange?.(pendingStyleRef.current);
                        }
                        pendingStyleRef.current = null;
                      }, Math.max(16, quality.frameIntervalMs));
                    }
                  }}
                  onBlur={() => {
                    window.clearTimeout(styleCommitTimerRef.current);
                    styleCommitTimerRef.current = 0;
                    if (pendingStyleRef.current) {
                      onStyleParamsChange?.(pendingStyleRef.current);
                    }
                    pendingStyleRef.current = null;
                    setSliderDraft(null);
                    onStyleGestureEnd?.();
                  }}
                />
                <output aria-hidden="true">{slider.format(value)}</output>
                <button
                  type="button"
                  className="slider-reset"
                  disabled={Boolean(exporting) || !onStyleParamsChange}
                  title={`Reset ${slider.label.toLowerCase()} to its default`}
                  aria-label={`Reset ${slider.label.toLowerCase()} slider`}
                  onClick={(event) => {
                    event.preventDefault();
                    window.clearTimeout(styleCommitTimerRef.current);
                    styleCommitTimerRef.current = 0;
                    pendingStyleRef.current = null;
                    setSliderDraft(null);
                    (onStyleParamsReset ?? onStyleParamsChange)?.(clampStyleParams({
                      ...params, [slider.key]: DEFAULT_STYLE_PARAMS[slider.key],
                    }));
                    announce(`${slider.label} reset to ${slider.format(DEFAULT_STYLE_PARAMS[slider.key])}`);
                  }}
                >
                  <span aria-hidden="true">↺</span>
                </button>
              </div>
            );
          })()}
        </section>

        <section className="poster-section" aria-labelledby="poster-motion-heading">
          <div className="poster-section-head">
            <h2 id="poster-motion-heading">Motion</h2>
            <button
              type="button"
              className="pill poster-visitor-button"
              disabled={Boolean(exporting)}
              aria-disabled={Boolean(summonBlocker)}
              aria-label={world === 'cosmic' ? 'Call comet visitor' : world === 'ember' ? 'Call firefly visitor' : 'Call butterfly visitor'}
              title={summonBlocker ?? (world === 'cosmic'
                ? 'Call the comet into the Visitor sway preview. Saved loop carries gentle sway only'
                : world === 'ember'
                  ? 'Call the fireflies into the Visitor sway preview. Saved loop carries gentle sway only'
                  : 'Call the butterfly into the Visitor sway preview. Saved loop carries gentle sway only')}
              onClick={summonVisitor}
            >
              <span aria-hidden="true">{world === 'cosmic' ? '☄' : world === 'ember' ? '✦' : '✿'}</span> visitor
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
                onClick={() => { onPresetChange?.(item.id); setSettledPreview(false); setExportError(''); setPreviewPaused(false); setProgress(0); setPreviewNonce((n) => n + 1); }}
              >
                <span className="poster-card-label">{motionLabels ? motionLabels[item.id] : item.label}</span>
                <span className="poster-card-meta">{item.durationSeconds}s · {motionDescriptions ? motionDescriptions[item.id] : item.description}</span>
              </button>
              );
            })}
          </div>
          <div className="poster-action-row">
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion || settledPreview} aria-label={previewPaused ? 'Play preview' : 'Pause preview'} title={settledPreview ? 'Settled preview is already still' : reducedMotion ? 'Reduced motion holds the preview still' : previewPaused ? 'Resume motion preview' : 'Pause motion preview'} onClick={() => setPreviewPaused((paused) => !paused)}>{previewPaused ? 'Play' : 'Pause'}</button>
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion} title={reducedMotion ? 'Reduced motion holds the preview still' : 'Restart motion preview from the beginning'} onClick={() => { setSettledPreview(false); setProgress(0); setPreviewPaused(false); setPreviewNonce((n) => n + 1); }}>Restart</button>
            <button type="button" className={effectiveSettled ? 'pill selected-chip' : 'pill'} aria-pressed={effectiveSettled} disabled={Boolean(exporting) || reducedMotion} title={reducedMotion ? 'Reduced motion already holds the settled artwork' : 'Preview the exact Settled PNG artwork, with no motion or visitor'} onClick={() => { setSettledPreview((settled) => !settled); announce(settledPreview ? 'Motion preview restored' : 'Settled preview. This is the PNG artwork'); }}>Settled</button>
          </div>
          <p className="poster-note">Preview artwork lives inside. Saved loops move the whole artwork.</p>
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
            data-mode={backgroundMode}
            aria-label={`Background mode: ${BACKGROUND_MODE_LABELS[backgroundMode]}. Switch to ${backgroundMode === 'minimal' ? 'Themed' : 'Minimal'}`}
            title={backgroundMode === 'minimal'
              ? `Minimal: flat ${theme.label}. Switch to Themed`
              : `Themed: ${world === 'cosmic' ? 'Cosmic sky' : world === 'ember' ? 'Ember hearth' : 'Bloom garden'} in ${theme.label}. Switch to Minimal`}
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
                  data-palette-id={id}
                  tabIndex={!exporting && id === background ? 0 : -1}
                  onKeyDown={(event) => {
                    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const index = BACKGROUND_ORDER.indexOf(id);
                    const nextIndex = event.key === 'Home' ? 0
                      : event.key === 'End' ? BACKGROUND_ORDER.length - 1
                        : (index + (event.key === 'ArrowRight' ? 1 : -1) + BACKGROUND_ORDER.length) % BACKGROUND_ORDER.length;
                    const nextId = BACKGROUND_ORDER[nextIndex];
                    setExportError('');
                    onBackgroundChange(nextId);
                    event.currentTarget.parentElement
                      ?.querySelector<HTMLButtonElement>(`[data-palette-id="${nextId}"]`)
                      ?.focus({ preventScroll: true });
                  }}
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
          <p className="poster-note">{posterExportSummary(exportSize, durationSeconds, quality.loopFps, quality.posterZipFps)} PNG saves the settled artwork, with no motion. Video saves as {fileStem}-{presetId}.mp4 or .webm.{quality.tier !== 'high' ? ` ${quality.tier[0].toUpperCase()}${quality.tier.slice(1)} quality on this device.` : fullQuality ? ' Full quality export on. The stage stays adaptive.' : ''}</p>
          {deviceQuality.tier !== 'high' && (
            <button type="button" className={fullQuality ? 'pill selected-chip' : 'pill'} aria-pressed={fullQuality} disabled={Boolean(exporting)} title="Use full-size, full-detail Poster preview and exports. Larger and slower on this device; the stage stays adaptive" onClick={() => { setFullQuality((full) => !full); announce(fullQuality ? 'Adaptive Poster quality restored' : 'Full quality Poster export on'); }}>Full quality export</button>
          )}
          <div className="poster-export-row">
            <button type="button" className="pill pill-primary" onClick={(event) => { lastExportButtonRef.current = event.currentTarget; void exportPng(); }} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save the settled artwork as one ${exportSize} by ${exportSize} PNG, with no motion`}>
              Settled PNG
            </button>
            <button type="button" className="pill" onClick={(event) => { lastExportButtonRef.current = event.currentTarget; void exportVideo(); }} disabled={!hasWords || Boolean(exporting) || !loopRecordingSupported()} title={!loopRecordingSupported() ? 'Video recording is not supported in this browser. PNG frames still work' : !hasWords ? 'Add a word first' : `Save the ${motionLabels ? motionLabels[presetId] : preset.label} loop as video`}>
              Loop video
            </button>
            <button type="button" className="pill" onClick={(event) => { lastExportButtonRef.current = event.currentTarget; void exportFrames(); }} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save ${motionLabels ? motionLabels[presetId] : preset.label} as a zip of ${Math.round(durationSeconds * quality.posterZipFps)} PNG frames`}>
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
              <button ref={cancelRef} type="button" className="pill poster-cancel" onClick={() => { abortRef.current?.abort(); cancelFramesRef.current = true; }} title="Stop this export and discard the partial file">Cancel export</button>
            </div>
          )}
        </section>
      </aside>

      <section className="poster-preview" aria-label="Poster preview">
        <div
          data-preview-paused={previewPaused || undefined}
          data-settled={effectiveSettled || undefined}
          className="poster-square"
          style={{ background: theme.page }}
        >
          <div
            className="poster-motion"
            style={{
              transform: `translate(${frame.translateX / 10}%, ${frame.translateY / 10}%) rotate(${frame.rotateDeg}deg) skewX(${frame.skewXDeg}deg) scale(${frame.scale}, ${frame.scale * frame.scaleY})`,
              opacity: frame.opacity,
              clipPath: presetId === 'typed' && !effectiveSettled
                ? revealInset(text, frame.reveal)
                : undefined,
            }}
          >
            {previewLines.map(({ line, scene, fit, bandHeight, bandTop, backdropFrame, viewBox, stillIds, prunedLineIds }, index) => (
              <div
                key={`${index}-${line}`}
                className="poster-line"
                style={{
                  height: `${(bandHeight / POSTER_SIZE) * 100}%`,
                  top: `${(bandTop / POSTER_SIZE) * 100}%`,
                }}
              >
                {world === 'ember' ? (
                  <EmberScene
                    scene={scene as ReturnType<typeof generateEmberScene>}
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
                    backdrop={index === 0 ? 'frame' : 'none'}
                    backdropFrame={backdropFrame}
                    backdropIndex={index}
                    backgroundMode={backgroundMode}
                    quality={quality}
                    fireflies={presetId === 'visitor' && !effectiveSettled && hasWords}
                    fireflyKey={previewNonce * 1000 + visitorLoop}
                    fireflySummoned={presetId === 'visitor'}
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
                    backdrop={index === 0 ? 'frame' : 'none'}
                    backdropFrame={backdropFrame}
                    backdropIndex={index}
                    backgroundMode={backgroundMode}
                    quality={quality}
                    comet={presetId === 'visitor' && !effectiveSettled && hasWords}
                    cometKey={previewNonce * 1000 + visitorLoop}
                    cometSummoned={presetId === 'visitor'}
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
                    butterflyPoses={presetId === 'visitor' && !effectiveSettled && hasWords ? undefined : EMPTY_POSES}
                    styleMode={styleMode}
                    styleParams={styleParams}
                    hideCaret
                    backdrop={index === 0 ? 'frame' : 'none'}
                    backdropFrame={backdropFrame}
                    backdropIndex={index}
                    backgroundMode={backgroundMode}
                    quality={quality}
                  />
                )}
              </div>
            ))}
          </div>
          {!hasWords && (
            <p className="poster-empty-invite" aria-hidden="true" style={{ color: theme.uiText }}>
              type a word
            </p>
          )}
        </div>
        {/* Full-word artwork kept offscreen for export serialisation. */}
        {exportSourceReady && (
        <div className="poster-export-source" aria-hidden="true">
          {exportLines.map(({ line, scene, fit, bandTop, backdropFrame, viewBox, stillIds, prunedLineIds }, index) => (
            world === 'ember' ? (
              <EmberScene
                key={`${index}-${line}`}
                ref={(node) => { exportLineRefs.current[index] = node; }}
                scene={scene as ReturnType<typeof generateEmberScene>}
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
                backdrop={index === 0 ? 'frame' : 'none'}
                    backdropFrame={backdropFrame}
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
                backdrop={index === 0 ? 'frame' : 'none'}
                    backdropFrame={backdropFrame}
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
                backdrop={index === 0 ? 'frame' : 'none'}
                    backdropFrame={backdropFrame}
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
