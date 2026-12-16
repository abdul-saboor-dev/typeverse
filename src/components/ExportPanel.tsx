import { useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type SceneFit } from './BloomScene';
import {
  condenseWidths,
  generateBloomScene,
  growthIds,
  typeFit,
} from '../engine/scene';
import { measureGlyphs } from '../engine/glyphs';
import {
  EXPORT_FRAMES,
  EXPORT_FPS,
  EXPORT_MOTIONS,
  PNG_SCALE,
  exportDuration,
  exportMotionFrame,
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
import type { BackgroundTheme } from '../themes/backgrounds';

interface Props {
  text: string;
  seed: number;
  theme: BackgroundTheme;
  styleMode: StyleMode;
  styleParams: StyleParams;
  reducedMotion: boolean;
  glyphVersion: number;
  announce: (message: string) => void;
  prunedIds?: string[];
  onClose: () => void;
}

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

/**
 * Export panel: the garden reflows into a centred frame with the
 * stage dimmed outside it. Save a looping video, a still PNG at
 * twice the frame spec, or a scalable vector SVG.
 */
export function ExportPanel({
  text, seed, theme, styleMode, styleParams, reducedMotion,
  glyphVersion, announce, prunedIds = [], onClose,
}: Props) {
  const [frameId, setFrameId] = useState<ExportFrameId>('4:5');
  const [motion, setMotion] = useState<ExportMotionId>('sway');
  const [saveMode, setSaveMode] = useState<ExportSaveMode>('loop');
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState('');
  const [exportPercent, setExportPercent] = useState(0);
  const lineRefs = useRef<(SVGSVGElement | null)[]>([]);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const spec = frameSpec(frameId);
  const duration = exportDuration(motion, text);
  const hasWords = text.trim().length > 0;
  const lines = useMemo(() => wrapForFrame(text, frameId), [text, frameId]);

  const mp4Supported = typeof MediaRecorder !== 'undefined'
    && ['video/mp4;codecs=avc1.42E01E', 'video/mp4']
      .some((mime) => MediaRecorder.isTypeSupported(mime));

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        // Modal dialog: Tab cycles inside the panel instead of
        // escaping to the stage controls behind it.
        const focusable = [...(overlayRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled)',
        ) ?? [])];
        if (focusable.length === 0) return;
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
  }, [onClose]);

  // Looping motion preview inside the frame. Still and Vector show
  // the settled garden.
  useEffect(() => {
    if (saveMode !== 'loop') {
      setProgress(0.5);
      return;
    }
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
        setProgress(((now - startedAt) / 1000 / duration) % 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, motion, reducedMotion, saveMode]);

  const frame = saveMode === 'loop'
    ? exportMotionFrame(motion, progress)
    : { scale: 1, rotateDeg: 0, translateY: 0, opacity: 1, reveal: 1 };

  const lineScenes = useMemo(() => lines.map((line, index) => {
    const glyphs = measureGlyphs(line);
    const natural = [...line].reduce((sum, char) => sum + (glyphs.widths[char] ?? 0), 0);
    // Lines form one centred block. Two lines in a square frame
    // stay large, like a poster, instead of shrinking to slices.
    const bandHeight = spec.height * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.34 : Math.min(1 / lines.length, 0.3));
    const bandTop = (spec.height - bandHeight * lines.length) / 2 + index * bandHeight;
    const fitInfo = typeFit(line, natural, spec.width, Math.max(bandHeight, spec.height * 0.42));
    const scene = generateBloomScene(line, seed + index * 7919, condenseWidths(glyphs.widths, fitInfo.condense));
    const lineWidth = scene.contentWidth > 0 ? scene.contentWidth + 44 : 0;
    // Fill the frame width like a poster, capped by band height so
    // heads stay inside their line.
    const scale = Math.min(
      lineWidth > 0 ? (spec.width * 0.88) / lineWidth : fitInfo.scale,
      bandHeight * 0.0051,
    );
    const fit: SceneFit = {
      scale,
      tx: spec.width / 2 - scale * (lineWidth / 2),
      ty: bandHeight * 0.58,
      condense: fitInfo.condense,
      capSquash: fitInfo.capSquash,
    };
    return { line, scene, fit, bandHeight, bandTop };
    // glyphVersion re-measures once the display font arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lines, seed, spec, glyphVersion]);

  /** Outer SVG at frame spec, one nested garden SVG per line. */
  const serialiseFrameSvg = (): string | null => {
    const parts: string[] = [];
    for (let i = 0; i < lineScenes.length; i += 1) {
      const svg = lineRefs.current[i];
      if (!svg) return null;
      const clone = svg.cloneNode(true) as SVGSVGElement;
      const { bandHeight, bandTop, fit } = lineScenes[i];
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('x', '0');
      clone.setAttribute('y', String(Math.round(bandTop - bandHeight * 0.3)));
      clone.setAttribute('width', String(spec.width));
      clone.setAttribute('height', String(Math.round(bandHeight * 1.6)));
      clone.setAttribute('viewBox', `0 ${Math.round(-bandHeight * 0.3)} ${spec.width} ${Math.round(bandHeight * 1.6)}`);
      clone.removeAttribute('class');
      clone.querySelectorAll('[data-export-ignore]').forEach((node) => node.remove());
      const fitGroup = clone.querySelector('.scene-fit');
      if (fitGroup) {
        fitGroup.setAttribute(
          'transform',
          `translate(${fit.tx.toFixed(1)} ${fit.ty.toFixed(1)}) scale(${fit.scale})`,
        );
        fitGroup.removeAttribute('style');
        fitGroup.removeAttribute('data-export-transform');
      }
      clone.querySelectorAll('text').forEach((node) => node.setAttribute('font-family', "'Playfair Display', Didot, 'Bodoni MT', Georgia, serif"));
      clone.querySelectorAll('[class]').forEach((node) => node.removeAttribute('class'));
      clone.querySelectorAll('[data-ambient]').forEach((node) => node.removeAttribute('style'));
      parts.push(new XMLSerializer().serializeToString(clone));
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${spec.width} ${spec.height}" width="${spec.width}" height="${spec.height}">`
      + `<rect width="${spec.width}" height="${spec.height}" fill="${theme.page}"/>`
      + parts.join('')
      + '</svg>';
  };

  const loadFrameImage = async (): Promise<HTMLImageElement> => {
    const markup = serialiseFrameSvg();
    if (!markup) throw new Error('Frame not ready');
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Could not render frame'));
        image.src = url;
      });
      return image;
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  };

  const saveSvg = () => {
    const markup = serialiseFrameSvg();
    if (!markup) return;
    downloadBlob(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }), 'typeverse-garden.svg');
    announce(`Vector SVG saved, ${spec.width} by ${spec.height} viewBox`);
  };

  const savePng = async () => {
    if (!hasWords || exporting) return;
    setExporting('Still PNG');
    setExportPercent(40);
    try {
      const image = await loadFrameImage();
      const canvas = document.createElement('canvas');
      canvas.width = spec.width * PNG_SCALE;
      canvas.height = spec.height * PNG_SCALE;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = theme.page;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG export failed');
      downloadBlob(blob, 'typeverse-garden.png');
      announce(`Still PNG saved, ${canvas.width} by ${canvas.height}`);
    } catch {
      announce('PNG export failed. Try Vector SVG instead');
    } finally {
      setExporting('');
      setExportPercent(0);
    }
  };

  const saveLoop = async () => {
    if (!hasWords || exporting) return;
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const context = canvas.getContext('2d');
    const capture = (canvas as HTMLCanvasElement & {
      captureStream?: (fps: number) => MediaStream;
    }).captureStream;
    if (!context || !capture || typeof MediaRecorder === 'undefined') {
      announce('Loop export is not supported in this browser. Still PNG and Vector SVG still work');
      return;
    }
    const mime = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm',
    ].find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mime) {
      announce('Loop export is not supported in this browser. Still PNG and Vector SVG still work');
      return;
    }
    const isMp4 = mime.startsWith('video/mp4');
    setExporting(isMp4 ? 'Loop MP4' : 'Loop WebM');
    setExportPercent(0);
    let stream: MediaStream | null = null;
    try {
      const image = await loadFrameImage();
      stream = capture.call(canvas, 0);
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const stopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => reject(new Error('Recorder failed'));
      });
      const durationMs = duration * 1000;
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
          const motionFrame = exportMotionFrame(motion, at);
          context.save();
          context.fillStyle = theme.page;
          context.fillRect(0, 0, spec.width, spec.height);
          context.globalAlpha = motionFrame.opacity;
          context.translate(spec.width / 2, spec.height / 2 + motionFrame.translateY);
          context.rotate((motionFrame.rotateDeg * Math.PI) / 180);
          context.scale(motionFrame.scale, motionFrame.scale);
          if (motion === 'typed' || motion === 'grow') {
            context.beginPath();
            context.rect(-spec.width / 2, -spec.height / 2, spec.width * motionFrame.reveal, spec.height);
            context.clip();
          }
          context.drawImage(image, -spec.width / 2, -spec.height / 2, spec.width, spec.height);
          context.restore();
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
        isMp4 ? 'typeverse-garden.mp4' : 'typeverse-garden.webm',
      );
      announce(isMp4 ? 'Loop MP4 saved' : 'Loop WebM saved, MP4 is not supported here');
    } catch {
      if (mountedRef.current) announce('Loop export failed. Still PNG and Vector SVG still work');
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      if (mountedRef.current) { setExporting(''); setExportPercent(0); }
    }
  };

  return (
    <div
      ref={overlayRef}
      className="export-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Export garden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="export-frame"
        style={{
          aspectRatio: `${spec.width} / ${spec.height}`,
          width: `min(38vw, calc(62dvh * ${spec.width / spec.height}))`,
          ['--frame-ratio' as string]: String(spec.width / spec.height),
          background: theme.page,
        }}
      >
        <div
          className="export-frame-motion"
          style={{
            transform: `translateY(${frame.translateY}px) rotate(${frame.rotateDeg}deg) scale(${frame.scale})`,
            opacity: frame.opacity,
            clipPath: saveMode === 'loop' && (motion === 'typed' || motion === 'grow') ? `inset(0 ${(1 - frame.reveal) * 100}% 0 0)` : undefined,
          }}
        >
          {lineScenes.map(({ line, scene, fit, bandHeight, bandTop }, index) => (
            <div
              key={`${index}-${line}`}
              className="export-line"
              style={{
                height: `${(bandHeight / spec.height) * 100}%`,
                top: `${(bandTop / spec.height) * 100}%`,
              }}
            >
              <BloomScene
                ref={(node) => { lineRefs.current[index] = node; }}
                scene={scene}
                theme={theme}
                styleMode={styleMode}
                styleParams={styleParams}
                prunedIds={mapPrunedIdsForLine(prunedIds, text, lines, index, seed)}
                stillIds={new Set(growthIds(scene))}
                ghosts={[]}
                displayText={line}
                viewBox={{ x: 0, y: 0, width: spec.width, height: Math.round(bandHeight) }}
                fit={fit}
                exportFit={fit}
                caretStill
                ambientPhase="idle"
                ambientCycle={0}
                perchIndex={0}
                butterflyPoses={[]}
                hideCaret
              />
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
            onClick={onClose}
            aria-label="Close export panel"
          >
            close
          </button>
        </div>
        <div className="export-chip-row" role="group" aria-label="Save as">
          {([
            ['loop', exportSaveLabel('loop', mp4Supported)],
            ['still', exportSaveLabel('still')],
            ['vector', exportSaveLabel('vector')],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={saveMode === id ? 'pill selected-chip' : 'pill'}
              aria-pressed={saveMode === id}
              onClick={() => setSaveMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="export-chip-row export-frame-row" role="group" aria-label="Frame">
          {EXPORT_FRAMES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === frameId ? 'pill selected-chip' : 'pill'}
              aria-pressed={item.id === frameId}
              onClick={() => setFrameId(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {saveMode === 'loop' && (
          <div className="export-chip-row" role="group" aria-label="Motion">
            {EXPORT_MOTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === motion ? 'pill selected-chip' : 'pill'}
                aria-pressed={item.id === motion}
                onClick={() => setMotion(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
        <p className="export-spec">
          {!hasWords ? 'Add a word first' : exportSpecLine(saveMode, frameId, motion, text)}
        </p>
        <button
          type="button"
          className="pill pill-primary export-save"
          disabled={!hasWords || Boolean(exporting)}
          onClick={() => {
            if (saveMode === 'loop') void saveLoop();
            else if (saveMode === 'still') void savePng();
            else saveSvg();
          }}
        >
          {exporting ? `${exporting} ${exportPercent}%` : exportSaveButtonLabel(saveMode, mp4Supported)}
        </button>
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
