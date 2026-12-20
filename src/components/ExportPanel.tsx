import { useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
import { CosmicScene } from './CosmicScene';
import { AutumnScene } from './AutumnScene';
import { cosmicGrowthIds, generateCosmicScene } from '../engine/cosmic';
import { autumnGrowthIds, generateAutumnScene } from '../engine/autumn';
import type { WorldId } from '../engine/world';
import {
  condenseWidths,
  generateBloomScene,
  growthIds,
  typeFit,
} from '../engine/scene';
import { measureGlyphs } from '../engine/glyphs';
import { graphemeUnits, isRtlRun, paragraphDirection, revealInset } from '../engine/textUnits';
import {
  EXPORT_FRAMES,
  EXPORT_MOTIONS,
  exportDuration,
  exportElementPreset,
  exportFileStem,
  exportMotionFrame,
  exportMotionLabel,
  exportSaveButtonLabel,
  exportSaveLabel,
  exportSpecLine,
  frameSpec,
  mapPrunedIdsForLine,
  wrapForFrame,
  type ExportFrameId,
  type ExportMotionId,
  type ExportSaveMode,
} from '../engine/exportPanel';
import type { StyleMode, StyleParams } from '../engine/styleModes';
import { embedFontInSvg, fontEmbedCovers, loadFontEmbedCss } from '../engine/fontEmbed';
import { TYPEFACES, type TypefaceId } from '../engine/typefaces';
import {
  pruneCloneForLayer, resizeSvgMarkup, stripDeadSvgStyles, withSvgMetadata,
  type SvgExportLayer,
} from '../engine/svgExport';
import { loopRecordingSupported, mp4Claimed, recordLoop } from '../engine/recordLoop';
import {
  elementMotionTransform, growthOrdinal, posterElementMotion,
} from '../engine/posterMotion';
import { graphemeLength } from '../engine/textUnits';
import type { BackgroundMode, BackgroundTheme } from '../themes/backgrounds';
import { EXPORT_FORMAT_HELP, EXPORT_MOTION_HELP, exportStatusLine } from '../engine/panel';
import {
  QUALITY_PROFILES, loopCanvasSize, stillPngScale, type QualityProfile,
} from '../engine/quality';

const EMPTY_GHOSTS: never[] = [];
const EMPTY_POSES: never[] = [];

/** Centre of a growth group in scene coordinates. */
function growthCentre(el: SVGGraphicsElement): { x: number; y: number } {
  try {
    const box = el.getBBox();
    const match = /translate\(\s*([\-0-9.]+)[ ,]+([\-0-9.]+)\s*\)/
      .exec(el.getAttribute('transform') ?? '');
    return {
      x: box.x + box.width / 2 + (match ? Number(match[1]) : 0),
      y: box.y + box.height / 2 + (match ? Number(match[2]) : 0),
    };
  } catch {
    return { x: 0, y: 0 };
  }
}
// Frame, format and motion survive closing Export to change
// world or palette. Session only: a reload starts at defaults.
let savedFrameId: ExportFrameId = '4:5';
let savedMotion: ExportMotionId = 'sway';
let savedSaveMode: ExportSaveMode = 'loop';

interface Props {
  text: string;
  seed: number;
  theme: BackgroundTheme;
  backgroundMode?: BackgroundMode;
  styleMode: StyleMode;
  styleParams: StyleParams;
  typeface?: TypefaceId;
  reducedMotion: boolean;
  glyphVersion: number;
  announce: (message: string) => void;
  prunedIds?: string[];
  world?: WorldId;
  quality?: QualityProfile;
  fullQuality?: boolean;
  onFullQualityChange?: (fullQuality: boolean) => void;
  onExportingChange?: (exporting: boolean) => void;
  onClose: (intent?: 'type') => void;
}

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

/**
 * Export panel: the garden reflows into a centred frame with the
 * stage dimmed outside it. Save a looping video, a still PNG at
 * twice the frame spec, or a scalable vector SVG.
 */
export function ExportPanel({
  text, seed, theme, backgroundMode = 'themed', styleMode, styleParams, typeface = 'playfair', reducedMotion,
  glyphVersion, announce, prunedIds = [], world = 'bloom', quality: deviceQuality = QUALITY_PROFILES.high,
  fullQuality: controlledFullQuality, onFullQualityChange, onExportingChange, onClose,
}: Props) {
  const [frameId, setFrameId] = useState<ExportFrameId>(savedFrameId);
  const [motion, setMotion] = useState<ExportMotionId>(savedMotion);
  const [saveMode, setSaveMode] = useState<ExportSaveMode>(savedSaveMode);
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState('');
  const [exportPercent, setExportPercent] = useState(0);
  const [exportError, setExportError] = useState('');
  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [localFullQuality, setLocalFullQuality] = useState(false);
  const fullQuality = controlledFullQuality ?? localFullQuality;
  const setFullQuality = (next: boolean | ((full: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(fullQuality) : next;
    setLocalFullQuality(value);
    onFullQualityChange?.(value);
  };
  const quality = fullQuality ? QUALITY_PROFILES.high : deviceQuality;
  useEffect(() => { savedFrameId = frameId; }, [frameId]);
  useEffect(() => { savedMotion = motion; }, [motion]);
  useEffect(() => { savedSaveMode = saveMode; }, [saveMode]);
  const abortRef = useRef<AbortController | null>(null);
  const lineRefs = useRef<(SVGSVGElement | null)[]>([]);
  const backdropRef = useRef<SVGSVGElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const spec = frameSpec(frameId);
  const fileStem = exportFileStem(world, text, frameId);
  const duration = exportDuration(motion, text);
  const hasWords = text.trim().length > 0;
  // Reveal and Grow open the artwork over a still backdrop.
  // Other motions keep moving the whole frame as authored.
  const twoLayer = motion === 'typed' || motion === 'grow';
  const lines = useMemo(() => wrapForFrame(text, frameId), [text, frameId]);

  const mp4Supported = mp4Claimed();
  const recorderSupported = loopRecordingSupported();
  const loopUnsupported = saveMode === 'loop' && !recorderSupported;
  const exportingRef = useRef('');
  useEffect(() => { onExportingChange?.(Boolean(exporting)); }, [exporting, onExportingChange]);
  // Synchronous export guard: state alone lets a double tap
  // start two exports before React re-renders the buttons.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const saveRef = useRef<HTMLButtonElement | null>(null);

  // Focus the close button once on open. This used to share an
  // effect with the key handler keyed on the parent's inline
  // onClose, so any parent re-render yanked focus back mid-tab.
  useEffect(() => { closeRef.current?.focus(); }, []);

  // Export start disables the clicked save button and focus
  // would drop to body; park it on Cancel, then hand it back.
  useEffect(() => {
    if (exporting) cancelRef.current?.focus();
    else if (document.activeElement === document.body) saveRef.current?.focus();
  }, [exporting]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Help owns Esc while it is open; cancelling the export
        // underneath it as well would be a nasty surprise.
        if (document.querySelector('.help-overlay')) return;
        event.preventDefault();
        // Escape during any export cancels it. It used to close
        // the panel during Still/Vector while the file still
        // downloaded afterwards.
        if (exportingRef.current) abortRef.current?.abort();
        else onCloseRef.current();
      }
      if (event.key === 'Tab') {
        // Modal dialog: Tab cycles inside the panel instead of
        // escaping to the stage controls behind it.
        const focusable = [...(overlayRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled)',
        ) ?? [])];
        if (focusable.length === 0) { event.preventDefault(); return; }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        } else if (!overlayRef.current?.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Looping motion preview inside the frame. Still and Vector show
  // the settled garden. Elapsed lives in a ref so Pause then
  // Play resumes instead of restarting (Restart is separate),
  // and per-tick deltas clamp so hidden-tab time never jumps
  // the loop. Reduced motion holds a settled, fully revealed
  // frame instead of a blank clipped one.
  const previewElapsedRef = useRef(0);
  useEffect(() => {
    previewElapsedRef.current = 0;
    if (saveMode !== 'loop') setProgress(0.5);
    else if (reducedMotion) setProgress(0);
    else setProgress(0);
  }, [duration, motion, saveMode, previewNonce, reducedMotion]);
  useEffect(() => {
    if (saveMode !== 'loop' || reducedMotion || previewPaused || exporting) return;
    let raf = 0;
    let lastPaint = 0;
    let lastNow = performance.now();
    const interval = 1000 / deviceQuality.previewFps;
    const tick = (now: number) => {
      if (!document.hidden) {
        previewElapsedRef.current += Math.min(100, now - lastNow);
      }
      lastNow = now;
      if (!document.hidden && now - lastPaint >= interval) {
        lastPaint = now;
        setProgress((previewElapsedRef.current / 1000 / duration) % 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, reducedMotion, saveMode, deviceQuality.previewFps, previewPaused, exporting]);

  const frame = saveMode === 'loop' && !reducedMotion
    ? exportMotionFrame(motion, progress, 0.35, world)
    : { scale: 1, rotateDeg: 0, translateX: 0, translateY: 0, opacity: 1, reveal: 1 };

  const lineScenes = useMemo(() => {
    const bandHeight = spec.height * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
    const prepared = lines.map((line) => {
      const glyphs = measureGlyphs(line, typeface);
      const natural = graphemeUnits(line).reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
      return {
        line,
        glyphs,
        fitInfo: typeFit(line, natural, spec.width, Math.max(bandHeight, spec.height * 0.42), typeface, world),
      };
    });
    // One scale and condense for the whole block, so a short
    // last line never jumps larger than the lines above it.
    const commonCondense = Math.min(...prepared.map((item) => item.fitInfo.condense));
    const commonCapSquash = Math.min(...prepared.map((item) => item.fitInfo.capSquash));
    const baseDirection = paragraphDirection(text);
    const entries = prepared.map(({ line, glyphs, fitInfo }, index) => {
      const scene = world === 'cosmic'
        ? generateCosmicScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY, baseDirection)
        : world === 'autumn'
          ? generateAutumnScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY, baseDirection)
          : generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY, baseDirection);
      const lineWidth = scene.contentWidth > 0 ? scene.contentWidth + 44 : 0;
      const scale = Math.min(
        lineWidth > 0 ? (spec.width * 0.88) / lineWidth : fitInfo.scale,
        bandHeight * (lines.length <= 2 ? 0.0051 : 0.0036),
      );
      return { line, scene, lineWidth, scale, index };
    });
    const commonScale = Math.min(...entries.map((entry) => entry.scale));
    return entries.map(({ line, scene, lineWidth, index }) => {
      const fit: SceneFit = {
        scale: commonScale,
        tx: spec.width / 2 - commonScale * (lineWidth / 2),
        ty: bandHeight * 0.58,
        condense: commonCondense,
        capSquash: commonCapSquash,
      };
      return {
        line, scene, fit, bandHeight,
        bandTop: (spec.height - bandHeight * lines.length) / 2 + index * bandHeight,
        backdropFrame: { top: (spec.height - bandHeight * lines.length) / 2 + index * bandHeight, height: spec.height },
        viewBox: { x: 0, y: 0, width: spec.width, height: bandHeight },
        stillIds: new Set(world === 'cosmic'
          ? cosmicGrowthIds(scene as ReturnType<typeof generateCosmicScene>)
          : world === 'autumn'
            ? autumnGrowthIds(scene as ReturnType<typeof generateAutumnScene>)
            : growthIds(scene as ReturnType<typeof generateBloomScene>)),
        prunedLineIds: mapPrunedIdsForLine(prunedIds, text, lines, index, seed, new Set((scene as { tails?: { id: string }[] }).tails?.map((tail) => tail.id) ?? [])),
      };
    });
    // glyphVersion re-measures once the display font arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, seed, spec, glyphVersion, world, prunedIds, text, typeface]);

  // Preview element motion: same maths the saved loop bakes
  // into keyframes, applied to live growth groups.
  const previewGroupsRef = useRef<{
    el: SVGGraphicsElement; centre: { x: number; y: number };
    base: string | null; styleTransform: string; opacity: string;
  }[]>([]);
  useEffect(() => {
    const root = overlayRef.current;
    if (!root) return;
    const groups = [...root.querySelectorAll<SVGGraphicsElement>(
      '.export-frame-motion [data-growth-id]',
    )];
    previewGroupsRef.current = groups.map((el) => ({
      el, centre: growthCentre(el), base: el.getAttribute('transform'),
      styleTransform: el.style.transform, opacity: el.style.opacity,
    }));
    return () => {
      for (const item of previewGroupsRef.current) {
        item.el.style.transform = item.styleTransform;
        item.el.style.opacity = item.opacity;
      }
      previewGroupsRef.current = [];
    };
  }, [lineScenes, world, styleMode, saveMode]);
  useEffect(() => {
    const groups = previewGroupsRef.current;
    if (!groups.length) return;
    const total = Math.max(1, graphemeLength(text.trim()));
    const settled = saveMode !== 'loop' || reducedMotion;
    groups.forEach((item, index) => {
      if (settled) {
        item.el.style.transform = item.styleTransform;
        item.el.style.opacity = item.opacity;
        return;
      }
      const ordinal = growthOrdinal(item.el.getAttribute('data-growth-id') ?? '', index);
      const elementMotion = posterElementMotion(
        world, exportElementPreset(motion), progress, ordinal, total,
      );
      item.el.style.transformBox = 'view-box';
      item.el.style.transformOrigin = '0 0';
      item.el.style.transform = elementMotionTransform(elementMotion, item.centre, item.base);
      item.el.style.opacity = String(elementMotion.opacity);
    });
  }, [progress, motion, world, saveMode, reducedMotion, lineScenes, text]);

  /** Outer SVG at frame spec, one nested garden SVG per line.
   * Reveal and Grow can ask for the still backdrop or the
   * artwork alone; composite keeps both for stills and vector. */
  const serialiseFrameSvg = (layer: SvgExportLayer = 'composite', atProgress?: number): string | null => {
    const sources: { svg: SVGSVGElement | null; index: number; layer: SvgExportLayer }[] =
      layer === 'backdrop'
        ? [{ svg: backdropRef.current, index: 0, layer }]
        : layer === 'artwork'
          ? lineScenes.map((_, index) => ({ svg: lineRefs.current[index], index, layer }))
          : twoLayer
            ? [
              { svg: backdropRef.current, index: 0, layer: 'backdrop' as const },
              ...lineScenes.map((_, index) => ({ svg: lineRefs.current[index], index, layer: 'artwork' as const })),
            ]
            : lineScenes.map((_, index) => ({ svg: lineRefs.current[index], index, layer }));
    const parts: string[] = [];
    for (const source of sources) {
      const svg = source.svg;
      if (!svg || !lineScenes[source.index]) return null;
      const clone = svg.cloneNode(true) as SVGSVGElement;
      const { bandTop, fit } = lineScenes[source.index];
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      // Full frame height, offset by the band top: the preview
      // shows overflow up to the frame edge, so the file must
      // too. A 1.6-band window used to clip tall Cosmic
      // artwork the preview had shown whole.
      clone.setAttribute('x', '0');
      clone.setAttribute('y', '0');
      clone.setAttribute('width', String(spec.width));
      clone.setAttribute('height', String(spec.height));
      clone.setAttribute('viewBox', `0 ${-bandTop} ${spec.width} ${spec.height}`);
      clone.setAttribute('overflow', 'visible');
      clone.removeAttribute('class');
      // The outer frame rect is the ground. A per-line ground
      // rect would paint over the line above it, so it goes.
      // One continuous backdrop and aida field ride the first
      // line across the whole frame. Later lines carry artwork
      // only, so stacked lines have no repeated band seam.
      clone.querySelectorAll(':scope > rect').forEach((rect) => {
        if (!(rect.getAttribute('fill') ?? '').startsWith('url(')) {
          rect.remove();
        }
      });
      clone.querySelectorAll(':scope > line').forEach((line) => {
        if (line.getAttribute('x1') === line.getAttribute('x2')) {
          line.setAttribute('y1', String(-spec.height));
          line.setAttribute('y2', String(spec.height * 2));
        }
      });
      pruneCloneForLayer(clone, source.layer);
      if (atProgress !== undefined && source.layer !== 'backdrop') {
        // Per-element motion baked into this keyframe, the
        // same engine Poster uses: roses sway, systems revolve.
        const liveGroups = svg.querySelectorAll<SVGGraphicsElement>('[data-growth-id]');
        const cloneGroups = clone.querySelectorAll('[data-growth-id]');
        const total = Math.max(1, graphemeLength(text.trim()));
        cloneGroups.forEach((group, index) => {
          const ordinal = growthOrdinal(group.getAttribute('data-growth-id') ?? '', index);
          const elementMotion = posterElementMotion(
            world, exportElementPreset(motion), atProgress, ordinal, total,
          );
          const live = liveGroups[index];
          const centre = live ? growthCentre(live) : { x: 0, y: 0 };
          const transform = elementMotionTransform(
            elementMotion, centre, group.getAttribute('transform'),
          );
          group.setAttribute('transform', transform);
          const styled = group as unknown as HTMLElement;
          styled.style.transform = transform;
          styled.style.transformBox = 'view-box';
          styled.style.transformOrigin = '0 0';
          const baseOpacity = Number(group.getAttribute('opacity') ?? '1');
          group.setAttribute('opacity', String(Math.max(0, Math.min(1,
            (Number.isFinite(baseOpacity) ? baseOpacity : 1) * elementMotion.opacity))));
        });
      }
      const fitGroup = clone.querySelector('.scene-fit');
      if (fitGroup) {
        fitGroup.setAttribute(
          'transform',
          `translate(${fit.tx.toFixed(1)} ${fit.ty.toFixed(1)}) scale(${fit.scale})`,
        );
        fitGroup.removeAttribute('style');
        fitGroup.removeAttribute('data-export-transform');
      }
      clone.querySelectorAll('text').forEach((node) => node.setAttribute('font-family', TYPEFACES[typeface].stack));
      clone.querySelectorAll('[class]').forEach((node) => node.removeAttribute('class'));
      clone.querySelectorAll('[data-ambient]').forEach((node) => node.removeAttribute('style'));
      stripDeadSvgStyles(clone);
      parts.push(new XMLSerializer().serializeToString(clone));
    }
    // The artwork layer stays transparent where nothing has
    // revealed yet, so the still backdrop shows through.
    const ground = layer === 'artwork'
      ? ''
      : `<rect width="${spec.width}" height="${spec.height}" fill="${theme.page}"/>`;
    return withSvgMetadata(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${spec.width} ${spec.height}" width="${spec.width}" height="${spec.height}">`
      + `<defs><clipPath id="frame-clip"><rect width="${spec.width}" height="${spec.height}"/></clipPath></defs>`
      + ground
      + `<g clip-path="url(#frame-clip)">` + parts.join('') + '</g>'
      + '</svg>',
      `${text.trim() || 'Typeverse'} in Typeverse ${world}`,
      `Typeverse ${world} artwork spelling ${text.trim() || 'an empty stage'}.`,
    );
  };

  const fontFallbackRef = useRef(false);
  const loadFrameImage = async (
    layer: SvgExportLayer = 'composite',
    signal?: AbortSignal,
    target?: { width: number; height: number },
    atProgress?: number,
  ): Promise<HTMLImageElement> => {
    const raw = serialiseFrameSvg(layer, atProgress);
    // The backdrop carries no letters, so it skips the font embed.
    const fontCss = layer === 'backdrop' ? '' : await loadFontEmbedCss(text, signal, typeface);
    if (layer !== 'backdrop') fontFallbackRef.current = !fontEmbedCovers(text, fontCss);
    const embedded = raw ? embedFontInSvg(raw, fontCss) : null;
    // Rasterise at the size the file will use. Decoding a 2x
    // frame then downscaling wastes tens of MB on low phones.
    const markup = embedded ? resizeSvgMarkup(
      embedded, target?.width ?? spec.width * 2, target?.height ?? spec.height * 2,
    ) : null;
    if (!markup) throw new Error('Frame not ready');
    if (signal?.aborted) throw new Error('Export cancelled');
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        // Decode gets a deadline and honours Cancel; a hung
        // image used to hang the export forever.
        const timer = window.setTimeout(
          () => reject(new Error('Could not render frame')), 10000,
        );
        const done = (fn: () => void) => () => { window.clearTimeout(timer); fn(); };
        image.onload = done(resolve);
        image.onerror = done(() => reject(new Error('Could not render frame')));
        signal?.addEventListener(
          'abort', done(() => reject(new Error('Export cancelled'))), { once: true },
        );
        image.src = url;
      });
      return image;
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  };

  const saveSvg = async () => {
    if (!hasWords || exportingRef.current) return;
    exportingRef.current = 'busy';
    setExporting('Vector SVG');
    setExportPercent(40);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const raw = serialiseFrameSvg();
      if (!raw) throw new Error('Frame not ready');
      const fontCss = await loadFontEmbedCss(text, controller.signal, typeface);
      fontFallbackRef.current = !fontEmbedCovers(text, fontCss);
      const markup = embedFontInSvg(raw, fontCss);
      if (controller.signal.aborted) throw new Error('Export cancelled');
      setExportPercent(90);
      downloadBlob(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }), `${fileStem}.svg`);
      announce(`Vector SVG download started, ${spec.width} by ${spec.height} viewBox${fontFallbackRef.current ? ', some letters used a fallback serif' : ''}`);
    } catch {
      const message = controller.signal.aborted
        ? 'Vector SVG cancelled. No file was saved'
        : 'Vector SVG failed. Try Still PNG, or reopen Export and retry';
      if (!controller.signal.aborted) setExportError(message);
      announce(message);
    } finally {
      exportingRef.current = '';
      abortRef.current = null;
      setExporting('');
      setExportPercent(0);
    }
  };

  const savePng = async () => {
    if (!hasWords || exportingRef.current) return;
    exportingRef.current = 'busy';
    setExporting('Still PNG');
    setExportPercent(40);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const scale = stillPngScale(spec.width, spec.height, quality);
      const target = {
        width: Math.round(spec.width * scale),
        height: Math.round(spec.height * scale),
      };
      const image = await loadFrameImage('composite', controller.signal, target);
      if (controller.signal.aborted) throw new Error('Export cancelled');
      const canvas = document.createElement('canvas');
      canvas.width = target.width;
      canvas.height = target.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = theme.page;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvasPngBlob(canvas, controller.signal);
      if (!blob) throw new Error('PNG export failed');
      if (controller.signal.aborted) throw new Error('Export cancelled');
      downloadBlob(blob, `${fileStem}.png`);
      announce(`Still PNG download started, ${canvas.width} by ${canvas.height}${fontFallbackRef.current ? ', some letters used a fallback serif' : ''}`);
    } catch {
      const message = controller.signal.aborted
        ? 'Still PNG cancelled. No file was saved'
        : 'PNG export failed. Try Vector SVG instead';
      if (!controller.signal.aborted) setExportError(message);
      announce(message);
    } finally {
      exportingRef.current = '';
      abortRef.current = null;
      setExporting('');
      setExportPercent(0);
    }
  };

  const saveLoop = async () => {
    if (!hasWords || exportingRef.current) return;
    exportingRef.current = 'busy';
    const loopSize = loopCanvasSize(spec.width, spec.height, quality);
    const canvas = document.createElement('canvas');
    canvas.width = loopSize.width;
    canvas.height = loopSize.height;
    const context = canvas.getContext('2d');
    if (!context) {
      const message = 'Loop export is not supported in this browser. Still PNG and Vector SVG still work';
      setExportError(message);
      announce(message);
      exportingRef.current = '';
      return;
    }
    // Honest label until the recorder confirms its real mime:
    // a claimed MP4 can still land as WebM on Android.
    setExporting('Preparing loop');
    setExportPercent(5);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      // Still backdrop plus per-element keyframes for every
      // motion: the growth moves itself in the saved loop.
      // Keyframes crossfade into each other (wrapping last to
      // first) so element motion is smooth at any frame rate
      // and the seam has no step.
      const backdropImage = await loadFrameImage('backdrop', controller.signal, loopSize);
      const keyframeCount = Math.max(16, Math.min(48, Math.round(duration * 12)));
      const keyframeSize = {
        width: Math.min(loopSize.width, 960),
        height: Math.round(Math.min(loopSize.width, 960) * (loopSize.height / loopSize.width)),
      };
      const keyframes: HTMLImageElement[] = [];
      setExporting('Loop video, moving elements');
      for (let i = 0; i < keyframeCount; i += 1) {
        if (controller.signal.aborted) throw new Error('Export cancelled');
        keyframes.push(await loadFrameImage(
          'artwork', controller.signal, keyframeSize, i / keyframeCount,
        ));
        setExportPercent(Math.round(((i + 1) / keyframeCount) * 40));
        if (i % 4 === 3) await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      setExporting('Loop video');
      setExportPercent(40);
      const recorded = await recordLoop({
        canvas,
        durationMs: duration * 1000,
        fps: quality.loopFps,
        isMounted: () => mountedRef.current,
        signal: controller.signal,
        onProgress: (percent) => setExportPercent(40 + Math.round(percent * 0.6)),
        onRetry: (family) => setExporting(`Loop video, retrying as ${family === 'mp4' ? 'MP4' : 'WebM'}`),
        draw: (at) => {
          const motionFrame = exportMotionFrame(motion, at, 0.35, world);
          const scaled = at * keyframeCount;
          const index = Math.floor(scaled) % keyframeCount;
          const next = keyframes[(index + 1) % keyframeCount];
          const blend = scaled - Math.floor(scaled);
          context.save();
          context.fillStyle = theme.page;
          context.fillRect(0, 0, loopSize.width, loopSize.height);
          context.drawImage(backdropImage, 0, 0, loopSize.width, loopSize.height);
          context.translate(loopSize.width / 2 + motionFrame.translateX * (loopSize.width / spec.width), loopSize.height / 2 + motionFrame.translateY * (loopSize.height / spec.height));
          context.rotate((motionFrame.rotateDeg * Math.PI) / 180);
          context.scale(motionFrame.scale, motionFrame.scale);
          if (motion === 'typed' || motion === 'grow') {
            context.beginPath();
            context.rect(isRtlRun(text) ? loopSize.width / 2 - loopSize.width * motionFrame.reveal : -loopSize.width / 2, -loopSize.height / 2, loopSize.width * motionFrame.reveal, loopSize.height);
            context.clip();
          }
          context.globalAlpha = motionFrame.opacity;
          context.drawImage(keyframes[index], -loopSize.width / 2, -loopSize.height / 2, loopSize.width, loopSize.height);
          if (blend > 0.01) {
            context.globalAlpha = motionFrame.opacity * blend;
            context.drawImage(next, -loopSize.width / 2, -loopSize.height / 2, loopSize.width, loopSize.height);
          }
          context.restore();
        },
      });
      downloadBlob(recorded.blob, recorded.isMp4 ? `${fileStem}-${motion}.mp4` : `${fileStem}-${motion}.webm`);
      announce(recorded.isMp4
        ? `Loop MP4 download started, ${loopSize.width} by ${loopSize.height} at ${quality.loopFps} fps target`
        : `Loop WebM download started, ${loopSize.width} by ${loopSize.height} at ${quality.loopFps} fps target. MP4 recording is not supported here`);
    } catch (error) {
      if (mountedRef.current) {
        const message = controller.signal.aborted
          ? 'Loop export cancelled. No partial file was saved'
          : error instanceof Error && error.message.includes('hidden')
            ? 'Loop export stopped because the tab was hidden. Keep Typeverse in front and try again'
            : 'Loop export failed. Still PNG and Vector SVG still work';
        if (!controller.signal.aborted) setExportError(message);
        announce(message);
      }
    } finally {
      exportingRef.current = '';
      abortRef.current = null;
      if (mountedRef.current) { setExporting(''); setExportPercent(0); }
    }
  };

  const renderExportScene = (
    entry: (typeof lineScenes)[number],
    index: number,
    layer: 'composite' | 'backdrop' | 'artwork',
  ) => {
    const { line, scene, fit, backdropFrame, viewBox, stillIds, prunedLineIds } = entry;
    const common = {
      theme, styleMode, styleParams, typeface, stillIds, ghosts: EMPTY_GHOSTS,
      displayText: line, viewBox, fit, exportFit: fit, caretStill: true,
      hideCaret: true,
      backdrop: layer === 'artwork' ? 'none' as const
        : index === 0 ? 'frame' as const : 'none' as const,
      backdropFrame, backdropIndex: index, backgroundMode, quality,
      artwork: layer !== 'backdrop', decorative: true,
    };
    const ref = (node: SVGSVGElement | null) => {
      if (layer === 'backdrop') backdropRef.current = node;
      else lineRefs.current[index] = node;
    };
    if (world === 'cosmic') {
      return <CosmicScene ref={ref} scene={scene as ReturnType<typeof generateCosmicScene>} {...common} />;
    }
    if (world === 'autumn') {
      return <AutumnScene ref={ref} scene={scene as ReturnType<typeof generateAutumnScene>} ambient={false} {...common} />;
    }
    return (
      <BloomScene
        ref={ref}
        scene={scene as ReturnType<typeof generateBloomScene>}
        prunedIds={prunedLineIds}
        ambientPhase="idle"
        ambientCycle={0}
        perchIndex={0}
        butterflyPoses={EMPTY_POSES}
        {...common}
      />
    );
  };

  return (
    <div
      ref={overlayRef}
      className="export-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={world === 'cosmic' ? 'Export system' : world === 'autumn' ? 'Export autumn leaves' : 'Export garden'}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (exporting) announce('Cancel the export before closing Export');
        else onClose();
      }}
    >
      <div
        data-preview-paused={previewPaused || undefined}
        data-settled={saveMode !== 'loop' || reducedMotion || undefined}
        className="export-frame"
        role={hasWords ? 'img' : undefined}
        aria-label={hasWords ? `Export preview spelling ${text.trim()}` : undefined}
        style={{
          aspectRatio: `${spec.width} / ${spec.height}`,
          width: `min(38vw, calc(62dvh * ${spec.width / spec.height}))`,
          ['--frame-ratio' as string]: String(spec.width / spec.height),
          background: theme.page,
        }}
      >
        {!hasWords && <div className="export-empty"><strong>Add a word first</strong><button type="button" className="pill pill-primary" onClick={() => onClose('type')}>Type words</button></div>}
        {(twoLayer || saveMode === 'loop') && lineScenes[0] && (
          <div
            className="export-line export-backdrop-line"
            aria-hidden="true"
            style={{
              height: `${(lineScenes[0].bandHeight / spec.height) * 100}%`,
              top: `${(lineScenes[0].bandTop / spec.height) * 100}%`,
            }}
          >
            {renderExportScene(lineScenes[0], 0, 'backdrop')}
          </div>
        )}
        <div
          className="export-frame-motion"
          style={{
            // Translate is authored in frame-spec units; percent
            // keeps preview drift the same size as the saved loop
            // at any displayed frame width.
            transform: `translate(${(frame.translateX / spec.width) * 100}%, ${(frame.translateY / spec.height) * 100}%) rotate(${frame.rotateDeg}deg) scale(${frame.scale})`,
            opacity: frame.opacity,
            clipPath: saveMode === 'loop' && !reducedMotion && twoLayer ? revealInset(text, frame.reveal) : undefined,
          }}
        >
          {lineScenes.map((entry, index) => (
            <div
              key={`${index}-${entry.line}`}
              className="export-line"
              style={{
                height: `${(entry.bandHeight / spec.height) * 100}%`,
                top: `${(entry.bandTop / spec.height) * 100}%`,
              }}
            >
              {renderExportScene(entry, index, twoLayer || saveMode === 'loop' ? 'artwork' : 'composite')}
            </div>
          ))}
        </div>
      </div>

      <aside className="export-controls" aria-label="Export options">
        <div className="export-controls-head">
          <h2>Export</h2>
          <button
            ref={closeRef}
            type="button"
            className="pill"
            onClick={() => onClose()}
            disabled={Boolean(exporting)}
            title={exporting ? 'Cancel the export before closing' : 'Close Export (Esc)'}
            aria-label="Close export panel"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <p className="export-group-label" aria-hidden="true">format</p>
        <div className="export-chip-row" role="group" aria-label="Save as">
          {([
            ['loop', exportSaveLabel('loop', mp4Supported, recorderSupported)],
            ['still', exportSaveLabel('still')],
            ['vector', exportSaveLabel('vector')],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={saveMode === id ? 'pill selected-chip' : 'pill'}
              aria-pressed={saveMode === id}
              disabled={Boolean(exporting)}
              title={EXPORT_FORMAT_HELP[id]}
              onClick={() => { setSaveMode(id); setExportError(''); setPreviewPaused(false); }}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="export-group-label" aria-hidden="true">frame</p>
        <div className="export-chip-row export-frame-row" role="group" aria-label="Frame">
          {EXPORT_FRAMES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === frameId ? 'pill selected-chip' : 'pill'}
              aria-pressed={item.id === frameId}
              disabled={Boolean(exporting)}
              title={`${item.label} frame, ${item.width} by ${item.height}`}
              aria-label={`${item.label} frame, ${item.width} by ${item.height}`}
              onClick={() => { setFrameId(item.id); setExportError(''); }}
            >
              {item.label}
            </button>
          ))}
        </div>
        {saveMode !== 'loop' ? <p className="export-help">{exportSaveLabel(saveMode)} saves the settled artwork. Preview is still, exactly as saved.</p> : <p className="export-help">Preview matches the saved loop: elements move themselves over a still backdrop, and every loop returns seamlessly to its first frame.{reducedMotion ? ' Reduced motion holds this preview still; the saved loop still moves.' : ''}</p>}
        {saveMode === 'loop' && (
          <>
          <p className="export-group-label" aria-hidden="true">motion</p>
          <div className="export-chip-row" role="group" aria-label="Motion">
            {EXPORT_MOTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === motion ? 'pill selected-chip' : 'pill'}
                aria-pressed={item.id === motion}
                disabled={Boolean(exporting)}
                title={world === 'cosmic' ? { sway: 'Whole artwork drifts on an ellipse, best for a calm loop', grow: 'Artwork reveals and opens over a still backdrop, then settles', typed: 'Artwork reveals over a still backdrop in reading direction' }[item.id] : world === 'autumn' ? { sway: 'Leaves fall, sway and turn over a still forest, then return home', grow: 'Leaves open and settle over a still forest, then rest', typed: 'Leaves reveal over a still forest in reading direction' }[item.id] : EXPORT_MOTION_HELP[item.id]}
                onClick={() => { setMotion(item.id); setExportError(''); setPreviewPaused(false); setPreviewNonce((n) => n + 1); }}
              >
                {exportMotionLabel(item.id, world)}
              </button>
            ))}
          </div>
          <div className="export-preview-actions">
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion} aria-label={previewPaused ? 'Play preview' : 'Pause preview'} title={reducedMotion ? 'Reduced motion holds the preview still' : previewPaused ? 'Resume motion preview' : 'Pause motion preview'} onClick={() => setPreviewPaused((paused) => !paused)}>{previewPaused ? 'Play' : 'Pause'}</button>
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion} title={reducedMotion ? 'Reduced motion holds the preview still' : 'Restart motion preview from the beginning'} onClick={() => { setProgress(0); setPreviewPaused(false); setPreviewNonce((n) => n + 1); }}>Restart</button>
          </div>
          </>
        )}
        {deviceQuality.tier !== 'high' && (
          <button type="button" className={fullQuality ? 'pill selected-chip' : 'pill'} aria-pressed={fullQuality} disabled={Boolean(exporting)} title="Use full-size, full-detail exports. Larger and slower to save; the preview clock and stage stay adaptive" onClick={() => { setFullQuality((full) => !full); announce(fullQuality ? 'Adaptive export quality restored' : 'Full quality export on'); }}>Full quality export</button>
        )}
        {/* Not a live region: percent chatter plus the toast
              error announcement duplicated every update. */}
          <p className={exportError ? 'export-spec export-error' : 'export-spec'}>
          {exportStatusLine({
            hasWords,
            exporting,
            percent: exportPercent,
            error: exportError,
            summary: loopUnsupported
              ? 'Video recording is not supported in this browser. Still PNG and Vector SVG still work'
              : saveMode === 'loop'
              ? `${loopCanvasSize(spec.width, spec.height, quality).width} × ${loopCanvasSize(spec.width, spec.height, quality).height} · ${duration.toFixed(1)}s · ${quality.loopFps}fps target · ${fileStem}-${motion}.${mp4Supported ? 'mp4 or webm' : 'webm'}${quality.tier !== 'high' ? ` · ${quality.tier} quality on this device` : fullQuality ? ' · full quality export' : ''}`
              : saveMode === 'still'
                ? `${Math.round(spec.width * stillPngScale(spec.width, spec.height, quality))} × ${Math.round(spec.height * stillPngScale(spec.width, spec.height, quality))} · PNG · ${`${fileStem}.png`}${quality.tier !== 'high' ? ` · ${quality.tier} quality on this device` : fullQuality ? ' · full quality export' : ''}`
                : `${exportSpecLine(saveMode, frameId, motion, text)} · ${`${fileStem}.svg`}${quality.tier !== 'high' ? ` · ${quality.tier} quality on this device` : fullQuality ? ' · full quality export' : ''}`,
          })}
        </p>
        <button
          ref={saveRef}
          type="button"
          className="pill pill-primary export-save"
          disabled={!hasWords || Boolean(exporting) || loopUnsupported}
          title={!hasWords ? 'Add a word first' : loopUnsupported ? 'Video recording is not supported in this browser. Still PNG and Vector SVG still work' : exporting ? 'Export already running. Cancel it before starting another' : `Save ${exportSaveLabel(saveMode, mp4Supported, recorderSupported)}`}
          onClick={() => {
            if (saveMode === 'loop') void saveLoop();
            else if (saveMode === 'still') void savePng();
            else void saveSvg();
          }}
        >
          {exporting ? `${exporting} ${exportPercent}%` : !hasWords ? 'Add a word to save' : exportSaveButtonLabel(saveMode, mp4Supported, recorderSupported)}
        </button>
        {exporting && (
          <button ref={cancelRef} type="button" className="pill export-cancel" onClick={() => abortRef.current?.abort()} title="Stop this export and discard the partial file">Cancel export</button>
        )}
        {exporting && (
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
        )}
      </aside>
    </div>
  );
}
