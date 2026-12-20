import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
import { CosmicScene } from './CosmicScene';
import { AutumnScene } from './AutumnScene';
import { cosmicGrowthIds, generateCosmicScene } from '../engine/cosmic';
import { autumnGrowthIds, generateAutumnScene } from '../engine/autumn';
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
import { MAX_TEXT_LENGTH, normaliseTextInput } from '../engine/urlState';
import { isComposingEvent, mapNormalisedSelection, shouldHoldCompositionDraft } from '../engine/typing';
import { graphemeLength, graphemeUnits, isRtlRun, paragraphDirection, revealInset } from '../engine/textUnits';
import {
  BACKGROUND_MODE_LABELS, BACKGROUNDS, WORLD_PALETTES,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import {
  DEFAULT_STYLE_PARAMS, clampStyleParams,
  sliderForStyle, sliderInputValue, sliderParamValue,
  type StyleMode, type StyleParams,
} from '../engine/styleModes';
import { posterExportSummary } from '../engine/panel';
import {
  POSTER_MOTION_COPY, elementMotionTransform, growthOrdinal, posterElementMotion, posterVisitorPose,
} from '../engine/posterMotion';
import { embedFontInSvg, fontEmbedCovers, loadFontEmbedCss } from '../engine/fontEmbed';
import { TYPEFACES, WORLD_TYPEFACES, type TypefaceId } from '../engine/typefaces';
import {
  pruneCloneForLayer, resizeSvgMarkup, stripDeadSvgStyles, withSvgMetadata,
  type SvgExportLayer,
} from '../engine/svgExport';
import { loopRecordingSupported, recordLoop } from '../engine/recordLoop';
import { QUALITY_PROFILES, type QualityProfile } from '../engine/quality';
import { astronautPlan, astronautPoseAt } from '../engine/astronaut';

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
  typeface?: TypefaceId;
  onTypefaceChange?: (typeface: TypefaceId) => void;
  onTextChange: (value: string) => void;
  onRegrow: () => void;
  onBackgroundChange: (background: BackgroundId) => void;
  onWorldChange?: (world: WorldId) => void;
  onStyleChange?: (style: StyleMode) => void;
  onStyleParamsChange?: (params: StyleParams) => void;
  onStyleParamsReset?: (params: StyleParams) => void;
  onStyleGestureEnd?: () => void;
  /** Shared with App so Share, Export, mode switch and Undo see
   * a slider value that has not committed yet. A Poster-local
   * pending value was bypassed by every keyboard route. */
  pendingStyleRef?: { current: StyleParams | null };
  onStyleGestureStart?: () => void;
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

/** Centre of a growth group in scene coordinates. getBBox is
 * local geometry, so the base translate rides on top. */
function growthCentre(el: SVGGraphicsElement): { x: number; y: number } {
  try {
    const box = el.getBBox();
    const base = el.getAttribute('transform') ?? '';
    const match = /translate\(\s*([\-0-9.]+)[ ,]+([\-0-9.]+)\s*\)/.exec(base);
    return {
      x: box.x + box.width / 2 + (match ? Number(match[1]) : 0),
      y: box.y + box.height / 2 + (match ? Number(match[2]) : 0),
    };
  } catch {
    return { x: 0, y: 0 };
  }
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

interface PosterLine {
  line: string;
  scene: ReturnType<typeof generateBloomScene> | ReturnType<typeof generateCosmicScene> | ReturnType<typeof generateAutumnScene>;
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
  typeface: TypefaceId = 'playfair',
): PosterLine[] {
  const lines = wrapForFrame(value, '1:1');
  const baseDirection = paragraphDirection(value);
  const bandHeight = size * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
  const prepared = lines.map((line) => {
    const glyphs = measureGlyphs(line, typeface);
    const natural = graphemeUnits(line).reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
    return {
      line,
      glyphs,
      fitInfo: typeFit(line, natural, size, Math.max(bandHeight, size * 0.42), typeface, world) as TypeFit,
    };
  });
  // One scale and condense for the whole block. Per-line fits
  // made a short last line jump far larger than the first.
  const commonCondense = Math.min(...prepared.map((item) => item.fitInfo.condense));
  const commonCapSquash = Math.min(...prepared.map((item) => item.fitInfo.capSquash));
  const entries = prepared.map(({ line, glyphs, fitInfo }, index) => {
    const scene = world === 'cosmic'
      ? generateCosmicScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY, baseDirection)
      : world === 'autumn'
        ? generateAutumnScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY, baseDirection)
        : generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, commonCondense), Number.POSITIVE_INFINITY, baseDirection);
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
  text, seed, background, backgroundMode = 'themed', onBackgroundModeChange, reducedMotion, glyphVersion, styleMode, styleParams, typeface = 'playfair', onTypefaceChange,
  onTextChange, onRegrow, onBackgroundChange, onWorldChange, onStyleChange, onStyleParamsChange, onStyleParamsReset, onStyleGestureEnd, pendingStyleRef: sharedPendingStyleRef, onStyleGestureStart, presetId = 'breathe', onPresetChange, onShare, shareBusy = false, shareDone = '', onUndo, onClear, canUndo = false, onExportingChange, announce, prunedIds = [], world = 'bloom', quality: deviceQuality = QUALITY_PROFILES.high, fullQuality: controlledFullQuality, onFullQualityChange, inert = false,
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
  // Words draft: IME composition stays local until it commits,
  // and normalisation keeps the cursor beside the edit instead
  // of teleporting it to the end of the field.
  const [wordsDraft, setWordsDraft] = useState<string | null>(null);
  const wordsComposingRef = useRef(false);
  const wordsCommitRef = useRef<{ value: string; at: number } | null>(null);
  const wordsInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSelectionRef = useRef<{
    expected: string; start: number; end: number; direction: string | null;
  } | null>(null);
  const commitWords = (value: string, input: HTMLInputElement) => {
    const expected = normaliseTextInput(value);
    const selection = mapNormalisedSelection(
      value, input.selectionStart, input.selectionEnd, normaliseTextInput,
    );
    pendingSelectionRef.current = {
      expected, ...selection, direction: input.selectionDirection,
    };
    setWordsDraft(expected);
    onTextChange(value);
  };
  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    if (!pending || wordsDraft !== pending.expected || text !== pending.expected) return;
    pendingSelectionRef.current = null;
    const input = wordsInputRef.current;
    if (input && document.activeElement === input) {
      try {
        input.setSelectionRange(
          pending.start, pending.end,
          (pending.direction as 'forward' | 'backward' | 'none' | null) ?? undefined,
        );
      } catch { /* selection unsupported mid-edit: value is right */ }
    }
    setWordsDraft(null);
  }, [text, wordsDraft]);
  // Leaving Poster by Back or Alt+P unmounts this panel.
  // Commit a held IME draft on the way out instead of losing it.
  const wordsDraftRef = useRef<string | null>(null);
  wordsDraftRef.current = wordsDraft;
  const onTextChangeRef = useRef(onTextChange);
  onTextChangeRef.current = onTextChange;
  useEffect(() => () => {
    if (wordsComposingRef.current && wordsDraftRef.current !== null) {
      wordsComposingRef.current = false;
      onTextChangeRef.current(wordsDraftRef.current);
    }
  }, []);
  const localPendingStyleRef = useRef<StyleParams | null>(null);
  const pendingStyleRef = sharedPendingStyleRef ?? localPendingStyleRef;
  const styleCommitTimerRef = useRef(0);
  useEffect(() => {
    setSliderDraft(null);
    // Clear only a pending value that has landed. Clearing on
    // every styleParams change also dropped a newer pending
    // value made between commit and effect, snapping the thumb.
    if (pendingStyleRef.current && styleParams
      && pendingStyleRef.current.crw === styleParams.crw) {
      pendingStyleRef.current = null;
      window.clearTimeout(styleCommitTimerRef.current);
      styleCommitTimerRef.current = 0;
    }
  }, [styleMode, styleParams, pendingStyleRef]);
  useEffect(() => () => window.clearTimeout(styleCommitTimerRef.current), []);
  const flushPendingStyle = async () => {
    const pending = pendingStyleRef.current;
    if (!pending) return undefined;
    window.clearTimeout(styleCommitTimerRef.current);
    styleCommitTimerRef.current = 0;
    pendingStyleRef.current = null;
    setSliderDraft(null);
    onStyleParamsChange?.(pending);
    onStyleGestureEnd?.();
    // Let the export source repaint with the committed slider
    // value before it is serialised.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return pending;
  };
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
  const motionCopy = POSTER_MOTION_COPY[world];
  const motionLabels = Object.fromEntries(
    Object.entries(motionCopy).map(([id, copy]) => [id, copy.label]),
  ) as Record<PosterPresetId, string>;
  const motionDescriptions = Object.fromEntries(
    Object.entries(motionCopy).map(([id, copy]) => [id, copy.description]),
  ) as Record<PosterPresetId, string>;
  const preset = POSTER_PRESETS.find((item) => item.id === presetId) ?? POSTER_PRESETS[0];
  const durationSeconds = preset.durationSeconds;
  const hasWords = text.trim().length > 0;
  // Reveal and Grow open the artwork over a still backdrop.
  const twoLayer = presetId === 'typed' || presetId === 'grow-wither';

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
    // Help over Poster pauses the clock too, not just CSS.
    if (reducedMotion || previewPaused || settledPreview || exporting || inert) return;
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
  }, [durationSeconds, presetId, reducedMotion, deviceQuality.previewFps, previewPaused, settledPreview, exporting, inert]);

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
      ? 'Spaceship visitor called. It crosses the preview and the saved loop'
      : world === 'autumn'
        ? 'Squirrel visitor called. It scampers across the preview and the saved loop'
        : 'Butterfly visitor called. It crosses the preview and the saved loop');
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
      : world === 'autumn'
        ? autumnGrowthIds(item.scene as ReturnType<typeof generateAutumnScene>)
        : growthIds(item.scene as ReturnType<typeof generateBloomScene>)),
    prunedLineIds: mapPrunedIdsForLine(
      prunedIds, text, lines.map((line) => line.line), index, seed,
      new Set((item.scene as { tails?: { id: string }[] }).tails?.map((tail) => tail.id) ?? []),
    ),
  }));
  const previewLines = useMemo(
    () => decorateLines(posterLines(displayText, seed, POSTER_SIZE, world, typeface), POSTER_SIZE),
    // glyphVersion re-measures once the display font arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayText, seed, glyphVersion, world, prunedIds, text, typeface],
  );
  // Full-word lines for exports, so a Typed preview mid-reveal
  // never exports a partial word as the still. The hidden source
  // SVG mounts only on first export intent, halving Poster nodes
  // during preview on low-end devices.
  // Export source renders at preview size, so backdrop and
  // crayon composition match the preview exactly at every
  // quality tier. The raster scales to the export edge.
  const exportLines = useMemo(
    () => (exportSourceReady
      ? decorateLines(posterLines(text, seed, POSTER_SIZE, world, typeface), POSTER_SIZE)
      : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exportSourceReady, text, seed, glyphVersion, world, prunedIds, typeface],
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
    layer: SvgExportLayer = 'composite',
    atProgress?: number,
  ): string | null => {
    const parts: string[] = [];
    const count = layer === 'backdrop' ? Math.min(1, lines.length) : lines.length;
    for (let i = 0; i < count; i += 1) {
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
      pruneCloneForLayer(clone, layer);
      if (atProgress !== undefined && layer !== 'backdrop') {
        // Per-element motion baked into this frame: plants,
        // systems and wisps move themselves in the saved file,
        // not just the whole artwork sliding around.
        const liveGroups = svg.querySelectorAll<SVGGraphicsElement>('[data-growth-id]');
        const cloneGroups = clone.querySelectorAll('[data-growth-id]');
        const total = Math.max(1, graphemeLength(text.trim()));
        cloneGroups.forEach((group, index) => {
          const ordinal = growthOrdinal(group.getAttribute('data-growth-id') ?? '', index);
          const motion = posterElementMotion(world, presetId, atProgress, ordinal, total);
          const live = liveGroups[index];
          const centre = live ? growthCentre(live) : { x: 0, y: 0 };
          const transform = elementMotionTransform(
            motion, centre, group.getAttribute('transform'),
          );
          group.setAttribute('transform', transform);
          const styled = group as unknown as HTMLElement;
          styled.style.transform = transform;
          styled.style.transformBox = 'view-box';
          styled.style.transformOrigin = '0 0';
          const baseOpacity = Number(group.getAttribute('opacity') ?? '1');
          group.setAttribute('opacity', String(
            Math.max(0, Math.min(1, (Number.isFinite(baseOpacity) ? baseOpacity : 1) * motion.opacity)),
          ));
        });
      }
      const fitGroup = clone.querySelector('.scene-fit');
      if (fitGroup) {
        fitGroup.setAttribute('transform', `translate(${fit.tx.toFixed(1)} ${fit.ty.toFixed(1)}) scale(${fit.scale})`);
        fitGroup.removeAttribute('style');
        fitGroup.removeAttribute('data-export-transform');
      }
      clone.querySelectorAll('text').forEach((node) => node.setAttribute('font-family', TYPEFACES[typeface].stack));
      clone.querySelectorAll('[class]').forEach((node) => node.removeAttribute('class'));
      clone.querySelectorAll('[data-ambient]').forEach((node) => node.removeAttribute('style'));
      stripDeadSvgStyles(clone);
      parts.push(new XMLSerializer().serializeToString(clone));
    }
    return withSvgMetadata(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${POSTER_SIZE} ${POSTER_SIZE}" width="${POSTER_SIZE}" height="${POSTER_SIZE}">`
      + `<defs><clipPath id="frame-clip"><rect width="${POSTER_SIZE}" height="${POSTER_SIZE}"/></clipPath></defs>`
      + (layer === 'artwork' ? '' : `<rect width="${POSTER_SIZE}" height="${POSTER_SIZE}" fill="${theme.page}"/>`)
      + `<g clip-path="url(#frame-clip)">` + parts.join('') + '</g>'
      + '</svg>',
      `${text.trim() || 'Typeverse'} poster in Typeverse ${world}`,
      `Typeverse ${world} poster artwork spelling ${text.trim() || 'an empty stage'}.`,
    );
  };

  const fontFallbackRef = useRef(false);
  const loadExportImage = async (
    layer: SvgExportLayer = 'composite',
    signal?: AbortSignal,
    atProgress?: number,
    sizeOverride?: number,
  ): Promise<HTMLImageElement> => {
    await ensureExportSource();
    // Preview lines already carry the full-word layout. Recomputing
    // them per layer repeated the wrap and scene generation.
    const raw = serialiseExportSvg(previewLines, layer, atProgress);
    const fontCss = layer === 'backdrop' ? '' : await loadFontEmbedCss(text, signal, typeface);
    if (layer !== 'backdrop') fontFallbackRef.current = !fontEmbedCovers(text, fontCss);
    const embedded = raw ? embedFontInSvg(raw, fontCss) : null;
    const rasterSize = sizeOverride ?? exportSize;
    const markup = embedded ? resizeSvgMarkup(embedded, rasterSize, rasterSize) : null;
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

  /** The visitor in the saved file, drawn on canvas at the
   * same deterministic pose the preview suggests: butterfly
   * or spaceship crossing edge to edge. */
  const drawVisitor = (
    context: CanvasRenderingContext2D,
    size: number,
    atProgress: number,
  ) => {
    if (presetId !== 'visitor') return;
    const pose = posterVisitorPose(world, atProgress);
    const unit = size / 1000;
    const x = pose.x * size;
    const y = pose.y * size;
    context.save();
    context.translate(x, y);
    context.rotate((pose.angleDeg * Math.PI) / 180);
    context.globalAlpha = Math.max(0, Math.min(1, pose.presence * 1.6));
    if (world === 'cosmic' && Math.abs(seed) % 2 === 1) {
      // Astronaut visitor in the saved loop: small, seeded
      // organic wander, receding and shrinking into deep
      // space until tiny and gone. The seam is seamless:
      // the loop starts off frame and ends invisible or out.
      const plan = astronautPlan(`poster-${seed}`);
      const drift = astronautPoseAt(plan, atProgress);
      context.translate((drift.x - pose.x) * size, (drift.y - pose.y) * size);
      context.rotate(((drift.angleDeg - pose.angleDeg) * Math.PI) / 180);
      context.scale(plan.direction * drift.scale * 1.05, drift.scale * 1.05);
      context.globalAlpha = drift.opacity;
      context.filter = `blur(${(drift.blurPx * unit * 2).toFixed(2)}px) saturate(${drift.saturate.toFixed(2)})`;
      const sway = Math.sin(atProgress * Math.PI * 2 * plan.limbCycles + plan.limbPhase) * 8 * unit;
      context.strokeStyle = '#c7d2dc';
      context.lineWidth = 5 * unit;
      context.setLineDash([12 * unit, 9 * unit]);
      context.beginPath();
      context.moveTo(-24 * unit, 10 * unit);
      context.bezierCurveTo(-80 * unit, 44 * unit + sway, -96 * unit, -18 * unit, -150 * unit, 6 * unit + sway);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = '#d5dee7';
      context.strokeStyle = '#8a97a5';
      context.lineWidth = 2.4 * unit;
      context.beginPath(); context.roundRect(-52 * unit, -58 * unit, 48 * unit, 88 * unit, 14 * unit); context.fill(); context.stroke();
      context.strokeStyle = '#eef2f6';
      context.lineWidth = 24 * unit;
      context.lineCap = 'round';
      context.beginPath(); context.moveTo(-10 * unit, 38 * unit); context.lineTo(-30 * unit, 82 * unit); context.lineTo(-18 * unit, 122 * unit); context.stroke();
      context.beginPath(); context.moveTo(16 * unit, 38 * unit); context.lineTo(40 * unit, 76 * unit); context.lineTo(64 * unit, 104 * unit); context.stroke();
      context.fillStyle = '#f4f7fa';
      context.beginPath(); context.roundRect(-34 * unit, -44 * unit, 72 * unit, 92 * unit, 26 * unit); context.fill();
      context.strokeStyle = '#8a97a5'; context.lineWidth = 2.4 * unit; context.stroke();
      context.fillStyle = '#d5dee7';
      context.beginPath(); context.roundRect(-20 * unit, -20 * unit, 44 * unit, 36 * unit, 8 * unit); context.fill(); context.stroke();
      context.fillStyle = '#7db8e8';
      context.beginPath(); context.arc(-6 * unit, -6 * unit, 6 * unit, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#ff7a6b';
      context.beginPath(); context.arc(10 * unit, -6 * unit, 6 * unit, 0, Math.PI * 2); context.fill();
      context.strokeStyle = '#eef2f6';
      context.lineWidth = 23 * unit;
      context.beginPath(); context.moveTo(-30 * unit, -26 * unit); context.lineTo(-70 * unit, -2 * unit + sway); context.lineTo(-88 * unit, 34 * unit + sway); context.stroke();
      context.beginPath(); context.moveTo(34 * unit, -26 * unit); context.lineTo(72 * unit, -44 * unit - sway); context.lineTo(98 * unit, -26 * unit - sway); context.stroke();
      context.fillStyle = '#f4f7fa';
      context.strokeStyle = '#8a97a5';
      context.beginPath(); context.arc(4 * unit, -78 * unit, 46 * unit, 0, Math.PI * 2); context.fill(); context.stroke();
      context.fillStyle = '#d99a2b';
      context.strokeStyle = '#8a5a12';
      context.beginPath(); context.ellipse(10 * unit, -76 * unit, 32 * unit, 34 * unit, 0, 0, Math.PI * 2); context.fill(); context.stroke();
      context.fillStyle = 'rgba(255,225,160,0.9)';
      context.beginPath(); context.ellipse(0, -90 * unit, 15 * unit, 9 * unit, -0.4, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#fff6dd';
      for (const [sx, sy] of [[22, -94], [28, -70], [8, -58], [-10, -74]] as const) {
        context.beginPath(); context.arc(sx * unit, sy * unit, 3 * unit, 0, Math.PI * 2); context.fill();
      }
    } else if (world === 'cosmic') {
      // Spaceship flyby in the saved loop: station truss, panel
      // grid, modules, dish, engine glow, blinking lights.
      const blink = 0.35 + 0.65 * Math.abs(pose.flap);
      context.strokeStyle = '#8a97a5';
      context.lineWidth = 7 * unit;
      context.lineCap = 'round';
      context.beginPath(); context.moveTo(-150 * unit, 0); context.lineTo(150 * unit, 0); context.stroke();
      for (const px of [-142, -104, 62, 102]) {
        context.fillStyle = '#2e4a73';
        context.strokeStyle = '#9fc2e8';
        context.lineWidth = 2 * unit;
        context.beginPath(); context.rect(px * unit, -44 * unit, 36 * unit, 88 * unit); context.fill(); context.stroke();
        context.strokeStyle = 'rgba(159,194,232,0.55)';
        context.lineWidth = 1.4 * unit;
        for (const gy of [-29, -15, 0, 15, 29]) {
          context.beginPath(); context.moveTo(px * unit, gy * unit); context.lineTo((px + 36) * unit, gy * unit); context.stroke();
        }
      }
      context.fillStyle = '#eef2f6';
      context.strokeStyle = '#8a97a5';
      context.lineWidth = 2.4 * unit;
      context.beginPath(); context.ellipse(-8 * unit, 0, 52 * unit, 20 * unit, 0, 0, Math.PI * 2); context.fill(); context.stroke();
      context.fillStyle = '#c7d2dc';
      context.beginPath(); context.ellipse(58 * unit, 0, 30 * unit, 15 * unit, 0, 0, Math.PI * 2); context.fill(); context.stroke();
      for (const px of [-34, -12, 10]) {
        context.fillStyle = '#7db8e8';
        context.beginPath(); context.arc(px * unit, 0, 6 * unit, 0, Math.PI * 2); context.fill();
      }
      context.strokeStyle = '#aab8c4';
      context.lineWidth = 6 * unit;
      context.beginPath(); context.moveTo(-8 * unit, 18 * unit); context.lineTo(26 * unit, 50 * unit); context.lineTo(60 * unit, 42 * unit); context.stroke();
      const glow = context.createRadialGradient(-168 * unit, 0, 0, -168 * unit, 0, 52 * unit);
      glow.addColorStop(0, `rgba(255,217,138,${0.75 * blink})`);
      glow.addColorStop(1, 'rgba(255,217,138,0)');
      context.fillStyle = glow;
      context.beginPath(); context.arc(-168 * unit, 0, 52 * unit, 0, Math.PI * 2); context.fill();
      for (const [px, colour] of [[150, '#ffd98a'], [-150, '#ff7a6b'], [88, '#8affc1']] as const) {
        context.globalAlpha = Math.max(0, Math.min(1, pose.presence * 1.6)) * blink;
        context.fillStyle = colour;
        context.beginPath(); context.arc(px * unit, 0, 7 * unit, 0, Math.PI * 2); context.fill();
      }
    } else if (world === 'autumn') {
      // Squirrel in the saved loop: curled tail, russet body,
      // cream belly, ear tufts, acorn held while seated.
      const sitting = pose.flap;
      context.scale(1.5 * unit, 1.5 * unit);
      context.fillStyle = '#a8542a';
      context.strokeStyle = '#6e3418';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-34, 18);
      context.bezierCurveTo(-78, 6, -92, -52, -58, -86);
      context.bezierCurveTo(-30, -112, 8, -96, 2, -62);
      context.bezierCurveTo(-2, -38, -30, -34, -38, -14);
      context.bezierCurveTo(-42, -2, -38, 10, -34, 18);
      context.fill(); context.stroke();
      context.fillStyle = '#8c4422';
      context.beginPath(); context.ellipse(-18, 26, 24, 15, 0, 0, Math.PI * 2); context.fill(); context.stroke();
      context.save();
      context.rotate(-26 * sitting * Math.PI / 180);
      context.fillStyle = '#c46a34';
      context.beginPath();
      context.moveTo(-30, 30);
      context.bezierCurveTo(-38, -6, -22, -38, 8, -46);
      context.bezierCurveTo(34, -52, 48, -30, 42, -2);
      context.bezierCurveTo(38, 22, 18, 36, -6, 36);
      context.bezierCurveTo(-18, 36, -27, 34, -30, 30);
      context.fill(); context.stroke();
      context.fillStyle = '#f2ddc0';
      context.beginPath(); context.ellipse(14, 2, 17, 27, 0, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#c46a34';
      context.beginPath(); context.arc(34, -52, 23, 0, Math.PI * 2); context.fill(); context.stroke();
      context.fillStyle = '#a8542a';
      for (const ear of [[20, -70, 14, -94, 30, -76], [42, -72, 44, -96, 54, -74]] as const) {
        context.beginPath();
        context.moveTo(ear[0], ear[1]); context.lineTo(ear[2], ear[3]); context.lineTo(ear[4], ear[5]);
        context.closePath(); context.fill(); context.stroke();
      }
      context.fillStyle = '#e8c9a0';
      context.beginPath(); context.ellipse(52, -44, 13, 10, 0, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#33200f';
      context.beginPath(); context.arc(63, -47, 3.4, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#241207';
      context.beginPath(); context.arc(40, -58, 4.6, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#fff6e8';
      context.beginPath(); context.arc(41.6, -59.6, 1.5, 0, Math.PI * 2); context.fill();
      context.globalAlpha = Math.max(0, Math.min(1, sitting));
      context.fillStyle = '#a86a35';
      context.beginPath();
      context.moveTo(37, 6); context.quadraticCurveTo(46, 24, 55, 6);
      context.quadraticCurveTo(46, 11, 37, 6); context.fill();
      context.fillStyle = '#5d3a1e';
      context.beginPath();
      context.moveTo(35, 5); context.quadraticCurveTo(46, -6, 57, 5);
      context.quadraticCurveTo(46, 9, 35, 5); context.fill();
      context.restore();
    } else {
      const flapScale = 0.35 + 0.65 * Math.abs(pose.flap);
      for (const side of [-1, 1]) {
        context.save();
        context.scale(side * flapScale, 1);
        context.fillStyle = theme.flower;
        context.beginPath();
        context.ellipse(34 * unit, -22 * unit, 36 * unit, 24 * unit, -0.55, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = theme.flowerDeep;
        context.beginPath();
        context.ellipse(28 * unit, 20 * unit, 28 * unit, 19 * unit, 0.6, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = theme.contour;
        context.beginPath(); context.arc(38 * unit, -24 * unit, 7 * unit, 0, Math.PI * 2); context.fill();
        context.restore();
      }
      context.strokeStyle = theme.text;
      context.lineWidth = 7 * unit;
      context.lineCap = 'round';
      context.beginPath(); context.moveTo(0, -34 * unit); context.lineTo(0, 34 * unit); context.stroke();
      context.lineWidth = 3.5 * unit;
      for (const side of [-1, 1]) {
        context.beginPath();
        context.moveTo(0, -32 * unit);
        context.quadraticCurveTo(side * 16 * unit, -52 * unit, side * 26 * unit, -58 * unit);
        context.stroke();
      }
    }
    context.restore();
  };

  /** Draw one motion frame of the poster onto a square canvas.
   * Element motion is baked into the image; the whole-frame
   * carrier stays gentle so type never swims. */
  const drawFrame = (
    context: CanvasRenderingContext2D,
    backdropImage: HTMLImageElement | null,
    image: HTMLImageElement,
    size: number,
    atProgress: number,
    blendImage?: HTMLImageElement,
    blend = 0,
  ) => {
    const motion = posterFrame(presetId, atProgress, 0.35, world);
    context.save();
    context.fillStyle = theme.page;
    context.fillRect(0, 0, size, size);
    if (backdropImage) context.drawImage(backdropImage, 0, 0, size, size);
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
    if (blendImage && blend > 0.01) {
      // Crossfade into the next keyframe (wrapping last to
      // first) so element motion glides instead of stepping
      // at keyframe rate, and the seam has no jump.
      context.globalAlpha = motion.opacity * blend;
      context.drawImage(blendImage, -size / 2, -size / 2, size, size);
    }
    context.restore();
    drawVisitor(context, size, atProgress);
  };

  const exportPng = async () => {
    if (!hasWords || exportingRef.current) return;
    // Claim busy before any await: a double-tap during the slider
    // flush used to start two exports sharing one Cancel.
    exportingRef.current = 'busy';
    setExporting('Settled PNG');
    setExportPercent(40);
    setExportError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await flushPendingStyle();
      if (controller.signal.aborted) throw new Error('Export cancelled');
      const image = await loadExportImage('composite', controller.signal);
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
      announce(`Poster PNG download started, ${exportSize} by ${exportSize}${fontFallbackRef.current ? ', some letters used a fallback serif' : ''}`);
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
    setExporting('Preparing loop');
    const controller = new AbortController();
    abortRef.current = controller;
    await flushPendingStyle();
    if (controller.signal.aborted) {
      exportingRef.current = '';
      abortRef.current = null;
      setExporting('');
      announce('Poster video cancelled. No partial file was saved');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = exportSize;
    canvas.height = exportSize;
    const context = canvas.getContext('2d');
    if (!context) {
      const message = 'Video export is not supported in this browser. PNG frames still work';
      setExportError(message);
      announce(message);
      exportingRef.current = '';
      abortRef.current = null;
      setExporting('');
      return;
    }
    setExportPercent(5);
    setExportError('');
    try {
      const backdropImage = await loadExportImage('backdrop', controller.signal);
      // Element motion is baked into pre-rendered keyframes:
      // plants, systems and wisps move themselves in the file.
      // Keyframes cap at 48 and 720px so a phone never holds
      // hundreds of full-size bitmaps; the carrier transform
      // and visitor still move at full frame rate on top.
      const keyframeCount = Math.max(12, Math.min(48, Math.round(durationSeconds * 12)));
      const keyframeSize = Math.min(exportSize, 720);
      const keyframes: HTMLImageElement[] = [];
      setExporting('Loop video, moving elements');
      for (let i = 0; i < keyframeCount; i += 1) {
        if (controller.signal.aborted) throw new Error('Export cancelled');
        keyframes.push(await loadExportImage(
          'artwork', controller.signal, i / keyframeCount, keyframeSize,
        ));
        setExportPercent(Math.round(((i + 1) / keyframeCount) * 45));
        if (i % 4 === 3) await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      setExporting('Loop video');
      const recorded = await recordLoop({
        canvas,
        durationMs: durationSeconds * 1000,
        fps: quality.loopFps,
        isMounted: () => mountedRef.current,
        signal: controller.signal,
        onProgress: (percent) => setExportPercent(45 + Math.round(percent * 0.55)),
        onRetry: (family) => setExporting(`Loop video, retrying as ${family === 'mp4' ? 'MP4' : 'WebM'}`),
        draw: (at) => {
          const scaled = at * keyframeCount;
          const index = Math.floor(scaled) % keyframeCount;
          drawFrame(
            context, backdropImage, keyframes[index], exportSize, at,
            keyframes[(index + 1) % keyframeCount], scaled - Math.floor(scaled),
          );
        },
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
      await flushPendingStyle();
      if (controller.signal.aborted || cancelFramesRef.current) throw new Error('Frames cancelled');
      const backdropImage = await loadExportImage('backdrop', controller.signal);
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
        // Each zip frame rasterises the scene at its own time,
        // so element motion is exact in every PNG.
        const image = await loadExportImage(
          'artwork', controller.signal, i / frameCount,
        );
        drawFrame(context, backdropImage, image, size, i / frameCount);
        const blob = await canvasPngBlob(canvas, controller.signal);
        if (!blob) throw new Error('Frame export failed');
        const data = new Uint8Array(await blob.arrayBuffer());
        totalBytes += data.length;
        // Aggregate cap: quality tiers bound edge and fps, not
        // total memory. A detailed 70-frame set must fail with
        // words, not a frozen tab.
        if (totalBytes > (deviceQuality.tier === 'low' ? 48_000_000 : deviceQuality.tier === 'balanced' ? 80_000_000 : 120_000_000)) {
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

  // Preview element motion: the same per-element maths the
  // saved loop bakes in, applied to the live growth groups so
  // preview and file move the same way. Originals restore when
  // settled, paused into stillness, or unmounted.
  const posterSquareRef = useRef<HTMLDivElement | null>(null);
  const previewGroupsRef = useRef<{
    el: SVGGraphicsElement; centre: { x: number; y: number };
    base: string | null; styleTransform: string; opacity: string;
  }[]>([]);
  useEffect(() => {
    const root = posterSquareRef.current;
    if (!root) return;
    const groups = [...root.querySelectorAll<SVGGraphicsElement>(
      '.poster-motion [data-growth-id]',
    )];
    previewGroupsRef.current = groups.map((el) => ({
      el,
      centre: growthCentre(el),
      base: el.getAttribute('transform'),
      styleTransform: el.style.transform,
      opacity: el.style.opacity,
    }));
    return () => {
      for (const item of previewGroupsRef.current) {
        item.el.style.transform = item.styleTransform;
        item.el.style.opacity = item.opacity;
      }
      previewGroupsRef.current = [];
    };
  }, [previewLines, world, styleMode]);
  useEffect(() => {
    const groups = previewGroupsRef.current;
    if (!groups.length) return;
    const total = Math.max(1, graphemeLength(text.trim()));
    groups.forEach((item, index) => {
      const ordinal = growthOrdinal(item.el.getAttribute('data-growth-id') ?? '', index);
      if (effectiveSettled) {
        item.el.style.transform = item.styleTransform;
        item.el.style.opacity = item.opacity;
        return;
      }
      const motion = posterElementMotion(world, presetId, progress, ordinal, total);
      item.el.style.transformBox = 'view-box';
      item.el.style.transformOrigin = '0 0';
      item.el.style.transform = elementMotionTransform(motion, item.centre, item.base);
      item.el.style.opacity = String(motion.opacity);
    });
  }, [progress, presetId, world, effectiveSettled, previewLines, text]);

  const renderPosterScene = (
    entry: ReturnType<typeof decorateLines>[number],
    index: number,
    layer: SvgExportLayer,
    options: { visitor?: boolean; exportSource?: boolean } = {},
  ) => {
    const { line, scene, fit, backdropFrame, viewBox, stillIds, prunedLineIds } = entry;
    const visitor = Boolean(options.visitor) && layer !== 'backdrop';
    const common = {
      theme, stillIds, ghosts: EMPTY_GHOSTS, displayText: line, viewBox,
      fit, exportFit: fit, caretStill: true, styleMode, styleParams, typeface,
      hideCaret: true,
      backdrop: layer === 'artwork' ? 'none' as const
        : index === 0 ? 'frame' as const : 'none' as const,
      backdropFrame, backdropIndex: index, backgroundMode,
      // Preview stays at device quality even when full quality
      // export is on: the hidden export source carries the
      // full detail, the visible preview stays smooth.
      quality: options.exportSource ? quality : deviceQuality,
      artwork: layer !== 'backdrop', decorative: true,
    };
    const ref = options.exportSource
      ? (node: SVGSVGElement | null) => { exportLineRefs.current[index] = node; }
      : undefined;
    if (world === 'cosmic') {
      return (
        <CosmicScene
          ref={ref}
          scene={scene as ReturnType<typeof generateCosmicScene>}
          craftVisitor={visitor && presetId === 'visitor' && !effectiveSettled && hasWords}
          craftKey={(previewNonce + visitorLoop) * 2 + (Math.abs(seed) % 2)}
          craftSummoned={presetId === 'visitor'}
          {...common}
        />
      );
    }
    if (world === 'autumn') {
      return (
        <AutumnScene
          ref={ref}
          scene={scene as ReturnType<typeof generateAutumnScene>}
          visitor={visitor && presetId === 'visitor' && !effectiveSettled && hasWords}
          visitorKey={previewNonce + visitorLoop}
          ambient={!options.exportSource && !effectiveSettled && hasWords}
          {...common}
        />
      );
    }
    return (
      <BloomScene
        ref={ref}
        scene={scene as ReturnType<typeof generateBloomScene>}
        prunedIds={prunedLineIds}
        ambientPhase="idle"
        ambientCycle={0}
        perchIndex={options.exportSource ? 0 : frame.perchStep}
        butterflyPoses={visitor && presetId === 'visitor' && !effectiveSettled && hasWords ? undefined : EMPTY_POSES}
        {...common}
      />
    );
  };

  return (
    <div className="poster-layout" data-world={world} inert={inert || undefined}>
      <aside className="poster-panel" aria-label="Poster controls">
        <p className="poster-title">Poster</p>
        <p className="poster-meta">
          1:1 · {durationSeconds}s loop
        </p>

        <section className="poster-section" aria-labelledby="poster-words-heading">
          <h2 id="poster-words-heading">Words</h2>
          <label className="sr-only" htmlFor="poster-words">Poster words</label>
          <input
            ref={wordsInputRef}
            id="poster-words"
            className="poster-words"
            value={wordsDraft ?? text}
            onCompositionStart={(event) => {
              wordsComposingRef.current = true;
              wordsCommitRef.current = null;
              pendingSelectionRef.current = null;
              setWordsDraft(event.currentTarget.value);
            }}
            onCompositionEnd={(event) => {
              wordsComposingRef.current = false;
              wordsCommitRef.current = { value: event.currentTarget.value, at: Date.now() };
              commitWords(event.currentTarget.value, event.currentTarget);
            }}
            onBlur={(event) => {
              // Blur mid-composition may never see compositionend.
              // Commit the draft instead of leaving a stale flag
              // that holds later typing as a draft.
              if (wordsDraft !== null
                && (wordsComposingRef.current || wordsDraft !== text)) {
                wordsComposingRef.current = false;
                wordsCommitRef.current = null;
                commitWords(wordsDraft, event.currentTarget);
              } else if (wordsDraft !== null && !pendingSelectionRef.current) {
                setWordsDraft(null);
              }
            }}
            onChange={(event) => {
              const value = event.target.value;
              if (wordsComposingRef.current
                || shouldHoldCompositionDraft(event.nativeEvent as InputEvent)) {
                wordsComposingRef.current = true;
                setWordsDraft(value);
                return;
              }
              if (wordsCommitRef.current?.value === value
                && Date.now() - wordsCommitRef.current.at < 120) {
                wordsCommitRef.current = null;
                return;
              }
              wordsCommitRef.current = null;
              commitWords(value, event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !isComposingEvent(event.nativeEvent)
                && !wordsComposingRef.current && wordsDraft === null) {
                event.preventDefault();
                // Done dismisses the phone keyboard. Desktop
                // keeps focus so typing never goes dead.
                if (window.matchMedia('(pointer: coarse)').matches) {
                  event.currentTarget.blur();
                }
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
            <button ref={shareButtonRef} type="button" className="pill" onClick={() => { void flushPendingStyle().then((pending) => onShare?.(pending ?? undefined)).finally(() => { if (document.activeElement === document.body) shareButtonRef.current?.focus({ preventScroll: true }); }); }} disabled={Boolean(exporting)} aria-busy={shareBusy} aria-disabled={!hasWords} title={hasWords ? 'Share this exact poster and motion' : 'Add a word first, then share'}>{shareBusy ? 'Sharing' : shareDone === 'copied' ? 'Copied' : shareDone === 'shared' ? 'Shared' : 'Share link'}</button>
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
            <button type="button" aria-pressed={world === 'autumn'} className={world === 'autumn' ? 'selected' : undefined} disabled={Boolean(exporting)} title="Autumn: falling leaves, branches and a squirrel" onClick={() => onWorldChange?.('autumn')}>Autumn</button>
          </div>
          <div className="poster-typeface-bar" role="group" aria-label="Typeface">
            {WORLD_TYPEFACES[world].map((id) => (
              <button key={id} type="button" aria-pressed={typeface === id} className={typeface === id ? 'selected' : undefined} disabled={Boolean(exporting)} title={`${TYPEFACES[id].label} typeface`} aria-label={`${TYPEFACES[id].label} typeface`} onClick={() => onTypefaceChange?.(id)}>
                <span aria-hidden="true" style={{ fontFamily: TYPEFACES[id].stack, fontWeight: TYPEFACES[id].weight }}>Aa</span>
                <span aria-hidden="true">{TYPEFACES[id].label}</span>
              </button>
            ))}
          </div>
          {(() => {
            const slider = sliderForStyle(styleMode ?? 'crayon');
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
                    if (!pendingStyleRef.current) onStyleGestureStart?.();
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
              aria-label={world === 'cosmic' ? 'Call spaceship visitor' : world === 'autumn' ? 'Call squirrel visitor' : 'Call butterfly visitor'}
              title={summonBlocker ?? (world === 'cosmic'
                ? 'Call the spaceship. It crosses the preview and the saved loop'
                : world === 'autumn'
                  ? 'Call the squirrel. It scampers across the preview and the saved loop'
                  : 'Call the butterfly. It crosses the preview and the saved loop')}
              onClick={summonVisitor}
            >
              <span aria-hidden="true">{world === 'cosmic' ? '✦' : world === 'autumn' ? '❧' : '✿'}</span> visitor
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
                title={`${motionLabels[item.id]}: ${motionDescriptions[item.id]}, ${item.durationSeconds} second loop`}
                onClick={() => { onPresetChange?.(item.id); setSettledPreview(false); setExportError(''); setPreviewPaused(false); setProgress(0); setPreviewNonce((n) => n + 1); }}
              >
                <span className="poster-card-label"><span className="poster-card-glyph" aria-hidden="true">{motionCopy[item.id].glyph}</span>{motionLabels[item.id]}</span>
                <span className="poster-card-meta">{item.durationSeconds}s · {motionDescriptions[item.id]}</span>
              </button>
              );
            })}
          </div>
          <div className="poster-action-row">
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion || settledPreview} aria-label={previewPaused ? 'Play preview' : 'Pause preview'} title={settledPreview ? 'Settled preview is already still' : reducedMotion ? 'Reduced motion holds the preview still' : previewPaused ? 'Resume motion preview' : 'Pause motion preview'} onClick={() => setPreviewPaused((paused) => !paused)}>{previewPaused ? 'Play' : 'Pause'}</button>
            <button type="button" className="pill" disabled={Boolean(exporting) || reducedMotion} title={reducedMotion ? 'Reduced motion holds the preview still' : 'Restart motion preview from the beginning'} onClick={() => { setSettledPreview(false); setProgress(0); setPreviewPaused(false); setPreviewNonce((n) => n + 1); }}>Restart</button>
            <button type="button" className={effectiveSettled ? 'pill selected-chip' : 'pill'} aria-pressed={effectiveSettled} disabled={Boolean(exporting) || reducedMotion} title={reducedMotion ? 'Reduced motion already holds the settled artwork' : fullQuality && deviceQuality.tier !== 'high' ? 'Preview the settled composition, with no motion or visitor. The saved PNG carries full-quality detail' : 'Preview the exact Settled PNG artwork, with no motion or visitor'} onClick={() => { setSettledPreview((settled) => !settled); announce(settledPreview ? 'Motion preview restored' : fullQuality && deviceQuality.tier !== 'high' ? 'Settled preview. The saved PNG carries full-quality detail' : 'Settled preview. This is the PNG artwork'); }}>Settled</button>
          </div>
          <p className="poster-note">Every motion moves the growth itself, in preview and in the saved loop. The visitor crosses the saved file too.</p>
          {reducedMotion && (
            <p className="poster-note">Reduced motion holds the preview still. The saved loop still moves; Settled PNG does not.</p>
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
              : `Themed: ${world === 'cosmic' ? 'Cosmic sky' : world === 'autumn' ? 'Autumn forest' : 'Bloom garden'} in ${theme.label}. Switch to Minimal`}
            disabled={Boolean(exporting) || !onBackgroundModeChange}
            onClick={() => onBackgroundModeChange?.(backgroundMode === 'minimal' ? 'themed' : 'minimal')}
          >
            {backgroundMode}
          </button>
          <div className="poster-palette-dots" role="group" aria-label="Background palette">
            {WORLD_PALETTES[world].map((id) => {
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
                    const palettes = WORLD_PALETTES[world];
                    const index = palettes.indexOf(id);
                    const nextIndex = event.key === 'Home' ? 0
                      : event.key === 'End' ? palettes.length - 1
                        : (index + (event.key === 'ArrowRight' ? 1 : -1) + palettes.length) % palettes.length;
                    const nextId = palettes[nextIndex];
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
                      background: `linear-gradient(135deg, ${option.page} 0 54%, ${option.dotFlower} 54% 80%, ${option.dotVine} 80% 100%)`,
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
          <p className="poster-note">{posterExportSummary(exportSize, durationSeconds, quality.loopFps, quality.posterZipFps)} PNG saves the settled artwork, with no motion. {loopRecordingSupported() ? `Video saves as ${fileStem}-${presetId}.mp4 or .webm.` : 'Video recording is not supported in this browser. PNG and frames still work.'}{quality.tier !== 'high' ? ` ${quality.tier[0].toUpperCase()}${quality.tier.slice(1)} quality on this device.` : fullQuality ? ' Full quality export on. The stage stays adaptive.' : ''}</p>
          {deviceQuality.tier !== 'high' && (
            <button type="button" className={fullQuality ? 'pill selected-chip' : 'pill'} aria-pressed={fullQuality} disabled={Boolean(exporting)} title="Use full-size, full-detail Poster exports. Larger and slower to save; the preview and stage stay adaptive" onClick={() => { setFullQuality((full) => !full); announce(fullQuality ? 'Adaptive Poster quality restored' : 'Full quality Poster export on'); }}>Full quality export</button>
          )}
          <div className="poster-export-row">
            <button type="button" className="pill pill-primary" onClick={(event) => { lastExportButtonRef.current = event.currentTarget; void exportPng(); }} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save the settled artwork as one ${exportSize} by ${exportSize} PNG, with no motion`}>
              Settled PNG
            </button>
            <button type="button" className="pill" onClick={(event) => { lastExportButtonRef.current = event.currentTarget; void exportVideo(); }} disabled={!hasWords || Boolean(exporting) || !loopRecordingSupported()} title={!loopRecordingSupported() ? 'Video recording is not supported in this browser. PNG frames still work' : !hasWords ? 'Add a word first' : `Save the ${motionLabels[presetId]} loop as video, elements and visitor included`}>
              Loop video
            </button>
            <button type="button" className="pill" onClick={(event) => { lastExportButtonRef.current = event.currentTarget; void exportFrames(); }} disabled={!hasWords || Boolean(exporting)} title={!hasWords ? 'Add a word first' : `Save ${motionLabels[presetId]} as a zip of ${Math.round(durationSeconds * quality.posterZipFps)} PNG frames, elements and visitor included`}>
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
          ref={posterSquareRef}
          data-preview-paused={previewPaused || Boolean(exporting) || undefined}
          data-settled={effectiveSettled || undefined}
          className="poster-square"
          role="img"
          aria-label={hasWords ? `Poster preview spelling ${text.trim()}` : 'Empty poster preview'}
          style={{ background: theme.page }}
        >
          {previewLines[0] && (
            <div
              className="poster-line poster-backdrop-line"
              aria-hidden="true"
              style={{
                height: `${(previewLines[0].bandHeight / POSTER_SIZE) * 100}%`,
                top: `${(previewLines[0].bandTop / POSTER_SIZE) * 100}%`,
              }}
            >
              {renderPosterScene(previewLines[0], 0, 'backdrop')}
            </div>
          )}
          <div
            className="poster-motion"
            style={{
              transform: `translate(${frame.translateX / 28}%, ${frame.translateY / 28}%) rotate(${frame.rotateDeg * 0.35}deg) skewX(${frame.skewXDeg * 0.35}deg) scale(${1 + (frame.scale - 1) * 0.35}, ${1 + (frame.scale * frame.scaleY - 1) * 0.35})`,
              opacity: 1 + (frame.opacity - 1) * 0.35,
              clipPath: presetId === 'typed' && !effectiveSettled
                ? revealInset(text, frame.reveal)
                : undefined,
            }}
          >
            {previewLines.map((entry, index) => (
              <div
                key={`${index}-${entry.line}`}
                className="poster-line"
                style={{
                  height: `${(entry.bandHeight / POSTER_SIZE) * 100}%`,
                  top: `${(entry.bandTop / POSTER_SIZE) * 100}%`,
                }}
              >
                {renderPosterScene(entry, index, 'artwork', { visitor: true })}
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
        <div className="poster-export-source" data-preview-paused={exporting ? true : undefined} aria-hidden="true">
          {exportLines.map((entry, index) => (
            <div key={`${index}-${entry.line}`}>
              {renderPosterScene(entry, index, 'composite', { exportSource: true })}
            </div>
          ))}
        </div>
        )}
      </section>
    </div>
  );
}
