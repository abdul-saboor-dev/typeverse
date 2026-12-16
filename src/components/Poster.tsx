import { useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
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
import { BACKGROUND_ORDER, BACKGROUNDS, type BackgroundId } from '../themes/backgrounds';
import type { StyleMode, StyleParams } from '../engine/styleModes';

interface Props {
  text: string;
  seed: number;
  background: BackgroundId;
  reducedMotion: boolean;
  glyphVersion: number;
  styleMode?: StyleMode;
  styleParams?: StyleParams;
  onTextChange: (value: string) => void;
  onRegrow: () => void;
  onBackgroundChange: (background: BackgroundId) => void;
  announce: (message: string) => void;
  prunedIds?: string[];
}

const POSTER_SIZE = 1000;
const EXPORT_SIZE = 1080;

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
  scene: ReturnType<typeof generateBloomScene>;
  fit: SceneFit;
  bandHeight: number;
  bandTop: number;
}

/** Square posters wrap long phrases into large centred lines, so
 * roses and leaves scale with the words instead of shrinking. */
function posterLines(value: string, seed: number, size: number): PosterLine[] {
  const lines = wrapForFrame(value, '1:1');
  return lines.map((line, index) => {
    const glyphs = measureGlyphs(line);
    const natural = [...line].reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
    const bandHeight = size * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
    const bandTop = (size - bandHeight * lines.length) / 2 + index * bandHeight;
    const fitInfo: TypeFit = typeFit(line, natural, size, Math.max(bandHeight, size * 0.42));
    const scene = generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense));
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
  text, seed, background, reducedMotion, glyphVersion, styleMode, styleParams,
  onTextChange, onRegrow, onBackgroundChange, announce, prunedIds = [],
}: Props) {
  const [presetId, setPresetId] = useState<PosterPresetId>('breathe');
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState('');
  const [exportPercent, setExportPercent] = useState(0);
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
    let last = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      if (now - last >= 33) {
        last = now;
        setProgress(((now - startedAt) / 1000 / preset.durationSeconds) % 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [preset.durationSeconds, presetId, reducedMotion]);

  const frame = posterFrame(presetId, progress);
  const displayText = presetId === 'typed' && !reducedMotion
    ? revealedText(text, frame.reveal)
    : text;

  const previewLines = useMemo(
    () => posterLines(displayText, seed, POSTER_SIZE),
    // glyphVersion re-measures once the display font arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayText, seed, glyphVersion],
  );
  // Full-word lines for exports, so a Typed preview mid-reveal
  // never exports a partial word as the still.
  const exportLines = useMemo(
    () => posterLines(text, seed, EXPORT_SIZE),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, seed, glyphVersion],
  );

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
      clone.setAttribute('width', String(EXPORT_SIZE));
      clone.setAttribute('height', String(Math.round(bandHeight * 1.6)));
      clone.setAttribute('viewBox', `0 ${Math.round(-bandHeight * 0.3)} ${EXPORT_SIZE} ${Math.round(bandHeight * 1.6)}`);
      clone.removeAttribute('class');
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
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${EXPORT_SIZE} ${EXPORT_SIZE}" width="${EXPORT_SIZE}" height="${EXPORT_SIZE}">`
      + `<rect width="${EXPORT_SIZE}" height="${EXPORT_SIZE}" fill="${theme.page}"/>`
      + parts.join('')
      + '</svg>';
  };

  const loadExportImage = async (): Promise<HTMLImageElement> => {
    const markup = serialiseExportSvg();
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
      canvas.width = EXPORT_SIZE;
      canvas.height = EXPORT_SIZE;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = theme.page;
      context.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
      context.drawImage(image, 0, 0, EXPORT_SIZE, EXPORT_SIZE);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG export failed');
      downloadBlob(blob, 'typeverse-poster.png');
      announce('Poster PNG saved, 1080 by 1080');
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
    canvas.width = EXPORT_SIZE;
    canvas.height = EXPORT_SIZE;
    const context = canvas.getContext('2d');
    const capture = (canvas as HTMLCanvasElement & {
      captureStream?: (fps: number) => MediaStream;
    }).captureStream;
    if (!context || !capture || typeof MediaRecorder === 'undefined') {
      announce('Video export is not supported in this browser. PNG frames still work');
      return;
    }
    const mime = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm',
    ].find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mime) {
      announce('Video export is not supported in this browser. PNG frames still work');
      return;
    }
    const isMp4 = mime.startsWith('video/mp4');
    setExporting(isMp4 ? 'MP4 loop' : 'WebM loop');
    setExportPercent(0);
    let stream: MediaStream | null = null;
    try {
      const image = await loadExportImage();
      stream = capture.call(canvas, 0);
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const stopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => reject(new Error('Recorder failed'));
      });
      const durationMs = preset.durationSeconds * 1000;
      const startedAt = performance.now();
      recorder.start(200);
      const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
      await new Promise<void>((resolve) => {
        let lastPercent = -1;
        const tick = () => {
          const now = performance.now();
          if (!mountedRef.current) { resolve(); return; }
          const elapsed = now - startedAt;
          const at = Math.min(1, elapsed / durationMs);
          drawFrame(context, image, EXPORT_SIZE, at);
          track.requestFrame?.();
          const percent = Math.round(at * 100);
          if (percent !== lastPercent && percent % 5 === 0) {
            lastPercent = percent;
            setExportPercent(percent);
          }
          if (elapsed < durationMs) window.setTimeout(tick, 1000 / 30);
          else resolve();
        };
        tick();
      });
      if (!mountedRef.current) {
        if (recorder.state !== 'inactive') recorder.stop();
        await stopped.catch(() => undefined);
        return;
      }
      recorder.stop();
      await stopped;
      downloadBlob(
        new Blob(chunks, { type: mime }),
        isMp4 ? 'typeverse-poster.mp4' : 'typeverse-poster.webm',
      );
      announce(isMp4 ? 'Poster MP4 saved' : 'Poster WebM saved, MP4 is not supported here');
    } catch {
      if (mountedRef.current) announce('Video export failed. PNG frames still work');
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      if (mountedRef.current) { setExporting(''); setExportPercent(0); }
    }
  };

  const exportFrames = async () => {
    if (!hasWords || exporting) return;
    setExporting('PNG frames');
    setExportPercent(0);
    try {
      const image = await loadExportImage();
      const fps = 10;
      const size = EXPORT_SIZE;
      const frameCount = Math.round(preset.durationSeconds * fps);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      const entries = [];
      for (let i = 0; i < frameCount; i += 1) {
        drawFrame(context, image, size, i / frameCount);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Frame export failed');
        entries.push({
          name: `frame-${String(i + 1).padStart(3, '0')}.png`,
          data: new Uint8Array(await blob.arrayBuffer()),
        });
        setExportPercent(Math.round(((i + 1) / frameCount) * 100));
      }
      downloadBlob(zipStore(entries), 'typeverse-poster-frames.zip');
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
          1:1 square · {preset.durationSeconds}s loop · 30 fps video
        </p>

        <section className="poster-section" aria-labelledby="poster-words-heading">
          <h2 id="poster-words-heading">Words</h2>
          <label className="sr-only" htmlFor="poster-words">Poster words</label>
          <input
            id="poster-words"
            className="poster-words"
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            maxLength={MAX_TEXT_LENGTH}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Type a word"
          />
          <button type="button" className="pill poster-regrow" onClick={onRegrow}>
            Regrow garden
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
                onClick={() => setPresetId(item.id)}
              >
                <span className="poster-card-label">{item.label}</span>
                <span className="poster-card-meta">{item.durationSeconds}s · {item.description}</span>
              </button>
            ))}
          </div>
          {reducedMotion && (
            <p className="poster-note">Reduced motion is on, so the preview holds still. Exports still render the loop.</p>
          )}
        </section>

        <section className="poster-section" aria-labelledby="poster-palette-heading">
          <h2 id="poster-palette-heading">Palette</h2>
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
          <p className="poster-note">1080 by 1080. Video is MP4 where the browser supports it, WebM otherwise, labelled honestly.</p>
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
            {previewLines.map(({ line, scene, fit, bandHeight, bandTop }, index) => (
              <div
                key={`${index}-${line}`}
                className="poster-line"
                style={{
                  height: `${(bandHeight / POSTER_SIZE) * 100}%`,
                  top: `${(bandTop / POSTER_SIZE) * 100}%`,
                }}
              >
                <BloomScene
                  scene={scene}
                  theme={theme}
                  prunedIds={mapPrunedIdsForLine(prunedIds, text, previewLines.map((item) => item.line), index, seed)}
                  stillIds={new Set(growthIds(scene))}
                  ghosts={[]}
                  displayText={line}
                  viewBox={{ x: 0, y: 0, width: POSTER_SIZE, height: Math.round(bandHeight) }}
                  fit={fit}
                  exportFit={fit}
                  caretStill
                  ambientPhase="idle"
                  ambientCycle={0}
                  perchIndex={frame.perchStep}
                  styleMode={styleMode}
                  styleParams={styleParams}
                  hideCaret
                />
              </div>
            ))}
          </div>
        </div>
        {/* Full-word artwork kept offscreen for export serialisation. */}
        <div className="poster-export-source" aria-hidden="true">
          {exportLines.map(({ line, scene, fit, bandHeight }, index) => (
            <BloomScene
              key={`${index}-${line}`}
              ref={(node) => { exportLineRefs.current[index] = node; }}
              scene={scene}
              theme={theme}
              prunedIds={mapPrunedIdsForLine(prunedIds, text, exportLines.map((item) => item.line), index, seed)}
              stillIds={new Set(growthIds(scene))}
              ghosts={[]}
              displayText={line}
              viewBox={{ x: 0, y: 0, width: EXPORT_SIZE, height: Math.round(bandHeight) }}
              fit={fit}
              exportFit={fit}
              caretStill
              ambientPhase="idle"
              ambientCycle={0}
              perchIndex={0}
              styleMode={styleMode}
              styleParams={styleParams}
              hideCaret
            />
          ))}
        </div>
      </section>
    </div>
  );
}
