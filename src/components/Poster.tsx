import { useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
import { CosmicScene } from './CosmicScene';
import { cosmicGrowthIds, generateCosmicScene } from '../engine/cosmic';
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
  BACKGROUND_MODES, BACKGROUND_MODE_LABELS, BACKGROUND_ORDER, BACKGROUNDS,
  type BackgroundId, type BackgroundMode,
} from '../themes/backgrounds';
import type { StyleMode, StyleParams } from '../engine/styleModes';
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
  scene: ReturnType<typeof generateBloomScene> | ReturnType<typeof generateCosmicScene>;
  fit: SceneFit;
  bandHeight: number;
  bandTop: number;
}

/** Square posters wrap long phrases into large centred lines, so
 * roses and leaves scale with the words instead of shrinking. */
function posterLines(value: string, seed: number, size: number, world: WorldId = 'bloom'): PosterLine[] {
  const lines = wrapForFrame(value, '1:1');
  return lines.map((line, index) => {
    const glyphs = measureGlyphs(line);
    const natural = [...line].reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
    const bandHeight = size * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
    const bandTop = (size - bandHeight * lines.length) / 2 + index * bandHeight;
    const fitInfo: TypeFit = typeFit(line, natural, size, Math.max(bandHeight, size * 0.42));
    const scene = world === 'cosmic'
      ? generateCosmicScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense))
      : generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense));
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
  onTextChange, onRegrow, onBackgroundChange, announce, prunedIds = [], world = 'bloom', quality = QUALITY_PROFILES.high,
}: Props) {
  const [presetId, setPresetId] = useState<PosterPresetId>('breathe');
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState('');
  const [exportPercent, setExportPercent] = useState(0);
  const [exportSourceReady, setExportSourceReady] = useState(false);
  const exportSize = quality.posterExportEdge;
  const exportLineRefs = useRef<(SVGSVGElement | null)[]>([]);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const theme = BACKGROUNDS[background];
  const preset = POSTER_PRESETS.find((item) => item.id === presetId) ?? POSTER_PRESETS[0];
  const hasWords = text.trim().length > 0;

  // Looping preview clock. Reduced motion holds a still frame.
  useEffect(() => {
    if (reducedMotion) {
      setProgress(0.5);
      return;
    }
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
        setProgress((elapsed / 1000 / preset.durationSeconds) % 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [preset.durationSeconds, presetId, reducedMotion, quality.previewFps]);

  const frame = posterFrame(presetId, progress);
  const displayText = presetId === 'typed' && !reducedMotion
    ? revealedText(text, frame.reveal)
    : text;

  const decorateLines = (lines: PosterLine[], size: number) => lines.map((item, index) => ({
    ...item,
    viewBox: { x: 0, y: 0, width: size, height: Math.round(item.bandHeight) },
    stillIds: new Set(world === 'cosmic'
      ? cosmicGrowthIds(item.scene as ReturnType<typeof generateCosmicScene>)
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
    const motion = posterFrame(presetId, atProgress);
    context.save();
    context.fillStyle = theme.page;
    context.fillRect(0, 0, size, size);
    context.globalAlpha = motion.opacity;
    context.translate(size / 2, size / 2 + (motion.translateY / POSTER_SIZE) * size);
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
    setExporting('PNG poster');
    setExportPercent(40);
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
      downloadBlob(blob, world === 'cosmic' ? 'typeverse-cosmic-poster.png' : 'typeverse-poster.png');
      announce(`Poster PNG saved, ${exportSize} by ${exportSize}`);
    } catch {
      announce('Poster PNG export failed');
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
    try {
      const image = await loadExportImage();
      const recorded = await recordLoop({
        canvas,
        durationMs: preset.durationSeconds * 1000,
        fps: quality.loopFps,
        isMounted: () => mountedRef.current,
        onProgress: setExportPercent,
        draw: (at) => drawFrame(context, image, exportSize, at),
      });
      downloadBlob(recorded.blob, recorded.isMp4 ? (world === 'cosmic' ? 'typeverse-cosmic-poster.mp4' : 'typeverse-poster.mp4') : (world === 'cosmic' ? 'typeverse-cosmic-poster.webm' : 'typeverse-poster.webm'));
      announce(recorded.isMp4
        ? 'Poster MP4 saved'
        : 'Poster WebM saved, MP4 recording is not supported here');
    } catch (error) {
      if (mountedRef.current) {
        announce(error instanceof Error && error.message.includes('hidden')
          ? 'Video export stopped because the tab was hidden. Keep Typeverse in front and try again'
          : 'Video export failed. PNG frames still work');
      }
    } finally {
      if (mountedRef.current) { setExporting(''); setExportPercent(0); }
    }
  };

  const exportFrames = async () => {
    if (!hasWords || exporting) return;
    setExporting('PNG frames');
    setExportPercent(0);
    try {
      const image = await loadExportImage();
      const fps = quality.posterZipFps;
      const size = exportSize;
      const frameCount = Math.round(preset.durationSeconds * fps);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      const entries = [];
      for (let i = 0; i < frameCount; i += 1) {
        if (!mountedRef.current) return;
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
      downloadBlob(zipStore(entries), world === 'cosmic' ? 'typeverse-cosmic-poster-frames.zip' : 'typeverse-poster-frames.zip');
      announce(`Poster frames saved, ${frameCount} PNGs at ${fps} fps, ${size} by ${size}`);
    } catch {
      announce('Frame export failed');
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
          1:1 square · {preset.durationSeconds}s loop · {quality.loopFps} fps video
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
          />
          <button type="button" className="pill poster-regrow" onClick={onRegrow} disabled={Boolean(exporting)}>
            {world === 'cosmic' ? 'Regrow system' : 'Regrow garden'}
          </button>
          {!hasWords && (
            <p className="poster-note">Add a word first. Exports stay off while the poster is empty.</p>
          )}
        </section>

        <section className="poster-section" aria-labelledby="poster-motion-heading">
          <h2 id="poster-motion-heading">Motion</h2>
          <div className="poster-cards">
            {POSTER_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === presetId ? 'poster-card selected' : 'poster-card'}
                aria-pressed={item.id === presetId}
                disabled={Boolean(exporting)}
                onClick={() => setPresetId(item.id)}
              >
                <span className="poster-card-label">{item.label}</span>
                <span className="poster-card-meta">{item.durationSeconds}s · {world === 'cosmic'
                      ? { breathe: 'Gentle drift and swell', 'grow-wither': 'Systems open, then settle back', typed: 'Letters orbit one by one', gust: 'Solar wind leans through the system', reach: 'Orbits stretch toward the light', scatter: 'Stardust drifts and fades', visitor: 'A comet crosses the system' }[item.id]
                      : item.description}</span>
              </button>
            ))}
          </div>
          {reducedMotion && (
            <p className="poster-note">Reduced motion is on, so the preview holds still. Exports still render the loop.</p>
          )}
        </section>

        <section className="poster-section" aria-labelledby="poster-palette-heading">
          <h2 id="poster-palette-heading">Palette</h2>
          <div className="segmented poster-background-mode" role="group" aria-label="Background mode">
            {BACKGROUND_MODES.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={backgroundMode === id}
                aria-label={`${BACKGROUND_MODE_LABELS[id]} background`}
                title={id === 'minimal'
                  ? `Minimal: flat ${theme.label} palette colour`
                  : `Themed: ${world === 'cosmic' ? 'Cosmic sky' : 'Bloom garden'} tinted by ${theme.label}`}
                className={backgroundMode === id ? 'selected' : undefined}
                disabled={Boolean(exporting) || !onBackgroundModeChange}
                onClick={() => onBackgroundModeChange?.(id)}
              >
                {id}
              </button>
            ))}
          </div>
          <p className="poster-note">
            {backgroundMode === 'minimal'
              ? `Minimal keeps the flat ${theme.label} colour.`
              : `Themed adds the ${world === 'cosmic' ? 'Cosmic sky' : 'Bloom garden'} in ${theme.label}.`}
          </p>
          <div className="poster-cards">
            {BACKGROUND_ORDER.map((id) => {
              const option = BACKGROUNDS[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={id === background ? 'poster-card selected' : 'poster-card'}
                  aria-pressed={id === background}
                  aria-label={`${option.label} palette: ${option.description}`}
                  disabled={Boolean(exporting)}
                  onClick={() => onBackgroundChange(id)}
                >
                  <span
                    className="poster-swatch"
                    style={{
                      background: `linear-gradient(90deg, ${option.dotFlower} 0 50%, ${option.dotVine} 50% 100%)`,
                      borderColor: 'rgba(0, 0, 0, 0.38)',
                    }}
                    aria-hidden="true"
                  />
                  <span className="poster-card-label">{option.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="poster-section" aria-labelledby="poster-export-heading">
          <h2 id="poster-export-heading">Export</h2>
          <p className="poster-note">{exportSize} by {exportSize}. Video is MP4 where the browser supports it, WebM otherwise, labelled honestly.</p>
          <div className="poster-export-row">
            <button type="button" className="pill pill-primary" onClick={exportPng} disabled={!hasWords || Boolean(exporting)}>
              PNG poster
            </button>
            <button type="button" className="pill" onClick={exportVideo} disabled={!hasWords || Boolean(exporting)}>
              Loop video
            </button>
            <button type="button" className="pill" onClick={exportFrames} disabled={!hasWords || Boolean(exporting)}>
              PNG frames zip
            </button>
          </div>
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
            </div>
          )}
        </section>
        <p className="poster-credit">typeverse by devjunex</p>
      </aside>

      <section className="poster-preview" aria-label="Poster preview">
        <div
          className="poster-square"
          style={{ background: theme.page }}
        >
          <div
            className="poster-motion"
            style={{
              transform: `translateY(${frame.translateY / 10}%) rotate(${frame.rotateDeg}deg) skewX(${frame.skewXDeg}deg) scale(${frame.scale}, ${frame.scale * frame.scaleY})`,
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
                {world === 'cosmic' ? (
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
                    butterflyPoses={EMPTY_POSES}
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
            world === 'cosmic' ? (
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
