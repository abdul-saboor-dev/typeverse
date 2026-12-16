/** Shared loop-video recorder for Export and Poster.
 *
 * The old code tried one mime, captured with captureStream(0)
 * plus an optional requestFrame, and downloaded whatever came
 * out, even an empty file. On Android that meant silent MP4
 * failures: isTypeSupported can claim H.264 the hardware encoder
 * then rejects at start, and requestFrame does not exist in
 * every browser, so a manual stream captured no frames at all.
 * This helper tries each candidate in order, falls back to a
 * timed captureStream where requestFrame is missing, draws the
 * first frame before recording starts, and only reports success
 * for a non-empty blob in the recorder's real mime type. */

export const LOOP_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.640028',
  'video/mp4;codecs=avc1.42E028',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

export function loopBitrate(width: number, height: number, fps = 30): number {
  return Math.round(Math.min(8_000_000, Math.max(2_500_000, width * height * fps * 0.14)));
}

export function loopExtension(mime: string): 'mp4' | 'webm' {
  return mime.startsWith('video/mp4') ? 'mp4' : 'webm';
}

/** True when any MP4 candidate claims support. The label is a
 * promise the recorder still has to keep, so save paths fall
 * back to WebM and say so when MP4 recording actually fails. */
export function mp4Claimed(): boolean {
  return typeof MediaRecorder !== 'undefined'
    && LOOP_MIME_CANDIDATES
      .filter((mime) => mime.startsWith('video/mp4'))
      .some((mime) => {
        try { return MediaRecorder.isTypeSupported(mime); } catch { return false; }
      });
}

export interface RecordLoopOptions {
  canvas: HTMLCanvasElement;
  durationMs: number;
  fps?: number;
  /** Draw the frame at progress 0..1 onto the canvas. */
  draw: (at: number) => void;
  isMounted: () => boolean;
  signal?: AbortSignal;
  onProgress: (percent: number) => void;
}

export interface RecordedLoop {
  blob: Blob;
  mime: string;
  isMp4: boolean;
}

async function recordWithMime(
  mime: string,
  { canvas, durationMs, fps = 30, draw, isMounted, signal, onProgress }: RecordLoopOptions,
): Promise<RecordedLoop> {
  const capture = (canvas as HTMLCanvasElement & {
    captureStream?: (fps: number) => MediaStream;
  }).captureStream;
  if (!capture) throw new Error('captureStream unavailable');
  // Frame zero is on the canvas before the recorder starts, so
  // the file never opens on a blank frame.
  draw(0);
  const probe = capture.call(canvas, 0);
  const probeTrack = probe.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void;
  };
  const manual = typeof probeTrack?.requestFrame === 'function';
  const stream = manual ? probe : capture.call(canvas, fps);
  if (!manual) probe.getTracks().forEach((track) => track.stop());
  try {
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: loopBitrate(canvas.width, canvas.height, fps),
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('Recorder failed'));
    });
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & {
      requestFrame?: () => void;
    };
    recorder.start(200);
    const startedAt = performance.now();
    await new Promise<void>((resolve, reject) => {
      let lastPercent = -1;
      const tick = () => {
        if (!isMounted() || signal?.aborted) { resolve(); return; }
        if (document.hidden) {
          reject(new Error('Recording paused while the tab was hidden'));
          return;
        }
        const elapsed = performance.now() - startedAt;
        const at = Math.min(1, elapsed / durationMs);
        draw(at);
        track.requestFrame?.();
        const percent = Math.round(at * 100);
        if (percent !== lastPercent && percent % 5 === 0) {
          lastPercent = percent;
          onProgress(percent);
        }
        if (elapsed < durationMs) window.setTimeout(tick, 1000 / fps);
        else resolve();
      };
      tick();
    });
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    if (!isMounted() || signal?.aborted) throw new Error('Recording cancelled');
    const realMime = recorder.mimeType || mime;
    const blob = new Blob(chunks, { type: realMime });
    // An empty or near-empty file is a failed recording, never a
    // successful save.
    if (blob.size < 1024) throw new Error('Recording produced no video');
    return { blob, mime: realMime, isMp4: loopExtension(realMime) === 'mp4' };
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

/** Try MP4 candidates first, then WebM. Throws only when every
 * candidate fails or the panel closed mid-record. */
export async function recordLoop(options: RecordLoopOptions): Promise<RecordedLoop> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder unavailable');
  }
  const candidates = LOOP_MIME_CANDIDATES.filter((mime) => {
    try { return MediaRecorder.isTypeSupported(mime); } catch { return false; }
  });
  if (candidates.length === 0) throw new Error('No supported video format');
  let lastError: unknown = null;
  for (const mime of candidates) {
    if (!options.isMounted() || options.signal?.aborted) throw new Error('Recording cancelled');
    try {
      return await recordWithMime(mime, options);
    } catch (error) {
      lastError = error;
      if (!options.isMounted() || options.signal?.aborted) throw error;
      options.onProgress(0);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Recording failed');
}
