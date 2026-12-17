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

export function loopExtension(mime: string): 'mp4' | 'webm' | null {
  if (mime.startsWith('video/mp4')) return 'mp4';
  if (mime.startsWith('video/webm')) return 'webm';
  // Never rename an unknown container to .webm and call it saved.
  return null;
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

/** True only when recording can actually start: recorder,
 * canvas capture and at least one candidate mime. Checking
 * MediaRecorder alone promised MP4 in browsers with no
 * captureStream or no supported mime at all. */
export function loopRecordingSupported(): boolean {
  if (typeof MediaRecorder === 'undefined') return false;
  if (typeof HTMLCanvasElement === 'undefined'
    || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  return LOOP_MIME_CANDIDATES.some((mime) => {
    try { return MediaRecorder.isTypeSupported(mime); } catch { return false; }
  });
}

/** Exact authored frame count for a loop: duration times fps,
 * never a wall-clock approximation with a duplicated tail. */
export function loopFrameCount(durationMs: number, fps = 30): number {
  return Math.max(1, Math.round((durationMs / 1000) * fps));
}

/** Progress of frame i: i/N, so frame N would be frame 0 of
 * the next loop and is never drawn as a frozen duplicate. */
export function loopFrameProgress(frameIndex: number, frameCount: number): number {
  return frameCount > 0 ? frameIndex / frameCount : 0;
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
  /** A candidate failed and the next family is being tried, so
   * the panel can say retrying instead of silently resetting. */
  onRetry?: (family: 'mp4' | 'webm') => void;
}

export interface RecordedLoop {
  blob: Blob;
  mime: string;
  isMp4: boolean;
}

/** Recording failures carry retry guidance: a lying encoder
 * that dies at start may succeed on the next candidate, one
 * that fails after a full take will fail the same way for its
 * whole family, and hidden-tab/cancel failures must never
 * retry at all (they used to re-record once per candidate). */
export class RecordError extends Error {
  retry: 'next' | 'family' | 'never';
  constructor(message: string, retry: 'next' | 'family' | 'never') {
    super(message);
    this.retry = retry;
  }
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
  let recorder: MediaRecorder | null = null;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: loopBitrate(canvas.width, canvas.height, fps),
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const startedAt = performance.now();
    const stopped = new Promise<void>((resolve, reject) => {
      recorder!.onstop = () => resolve();
      recorder!.onerror = () => reject(new RecordError(
        'Recorder failed',
        performance.now() - startedAt < 800 ? 'next' : 'family',
      ));
    });
    // The finally below may stop the recorder after an error
    // already rejected this promise; never leave it unhandled.
    stopped.catch(() => {});
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & {
      requestFrame?: () => void;
    };
    recorder.start(200);
    let ticking = true;
    let completedTake = false;
    const onVisibility = () => {
      if (document.hidden) {
        try { recorder?.stop(); } catch { /* already stopping */ }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const aborted = new Promise<never>((_resolve, reject) => {
      if (!signal) return;
      const onAbort = () => {
        try { recorder?.stop(); } catch { /* already stopping */ }
        reject(new RecordError('Recording cancelled', 'never'));
      };
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    });
    aborted.catch(() => {});
    const frameCount = loopFrameCount(durationMs, fps);
    const frameInterval = 1000 / fps;
    const tickingDone = new Promise<void>((resolve, reject) => {
      let lastPercent = -1;
      let frameIndex = 0;
      const tick = () => {
        if (!ticking) return;
        try {
          if (!isMounted() || signal?.aborted) { resolve(); return; }
          if (document.hidden) {
            reject(new RecordError(
              'Recording paused while the tab was hidden', 'never',
            ));
            return;
          }
          const elapsed = performance.now() - startedAt;
          if (elapsed > durationMs + Math.max(750, durationMs * 0.25)) {
            reject(new RecordError(
              'Recording paused while the tab was hidden', 'never',
            ));
            return;
          }
          // Frame-indexed drawing: frame i of N at i/N. The
          // last drawn frame is (N-1)/N, one step before the
          // seam, so looping back to frame 0 is the next
          // authored step, not a cut or a frozen duplicate.
          if (frameIndex >= frameCount) {
            completedTake = true;
            resolve();
            return;
          }
          draw(loopFrameProgress(frameIndex, frameCount));
          track.requestFrame?.();
          const percent = Math.min(100, Math.round(((frameIndex + 1) / frameCount) * 100));
          if (percent !== lastPercent && percent % 5 === 0) {
            lastPercent = percent;
            onProgress(percent);
          }
          frameIndex += 1;
          // Pace from the start clock. If a draw ran long, skip
          // to the frame the clock says is due instead of
          // stretching the loop past its authored duration.
          const dueIndex = Math.floor((performance.now() - startedAt) / frameInterval) + 1;
          if (dueIndex > frameIndex) frameIndex = Math.min(frameCount, dueIndex);
          const nextAt = startedAt + frameIndex * frameInterval;
          window.setTimeout(tick, Math.max(0, nextAt - performance.now()));
        } catch (error) {
          reject(error instanceof Error ? error : new Error('Recording failed'));
        }
      };
      tick();
    });
    try {
      // An encoder that dies at 100ms must not cost a full take
      // before its error surfaces, and Cancel must not wait for
      // an onstop that may never fire.
      const outcome = await Promise.race([
        tickingDone.then(() => 'ticked' as const),
        stopped.then(() => 'stopped' as const),
        aborted,
      ]);
      if (outcome === 'stopped' && !completedTake
        && performance.now() - startedAt < durationMs - 250) {
        throw new RecordError(
          document.hidden
            ? 'Recording paused while the tab was hidden'
            : 'Recorder stopped before the loop finished',
          document.hidden ? 'never' : 'family',
        );
      }
      if (outcome === 'ticked') {
        // The final frame was drawn at its own tick; the tick
        // schedule already held it for one frame interval.
        // No extra near-loop draw: that duplicated the tail.
      }
    } finally {
      ticking = false;
      document.removeEventListener('visibilitychange', onVisibility);
    }
    if (recorder.state !== 'inactive') recorder.stop();
    // Cancel stays live during the final stop wait. Racing only
    // the timeout made Cancel look dead for up to three seconds
    // when onstop never fired.
    await Promise.race([
      stopped,
      aborted,
      new Promise<never>((_resolve, reject) => {
        window.setTimeout(
          () => reject(new RecordError('Recorder did not stop', 'family')), 3000,
        );
      }),
    ]);
    if (!isMounted() || signal?.aborted) {
      throw new RecordError('Recording cancelled', 'never');
    }
    const realMime = recorder.mimeType || mime;
    const blob = new Blob(chunks, { type: realMime });
    // An empty or near-empty file is a failed recording, never a
    // successful save. It cost a full take, so the whole family
    // is skipped instead of re-recording per candidate.
    if (blob.size < 4096) {
      throw new RecordError('Recording produced no video', 'family');
    }
    const extension = loopExtension(realMime);
    if (!extension) {
      throw new RecordError('Recorder produced an unknown video format', 'family');
    }
    return { blob, mime: realMime, isMp4: extension === 'mp4' };
  } finally {
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch { /* already stopping */ }
    }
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
  const skippedFamilies = new Set<string>();
  for (const mime of candidates) {
    const family = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
    if (skippedFamilies.has(family)) continue;
    if (!options.isMounted() || options.signal?.aborted) throw new Error('Recording cancelled');
    try {
      return await recordWithMime(mime, options);
    } catch (error) {
      lastError = error;
      if (!options.isMounted() || options.signal?.aborted) throw error;
      if (error instanceof RecordError) {
        if (error.retry === 'never') throw error;
        if (error.retry === 'family') skippedFamilies.add(family);
      }
      options.onProgress(0);
      const next = candidates.slice(candidates.indexOf(mime) + 1)
        .find((candidate) => !skippedFamilies.has(
          candidate.startsWith('video/mp4') ? 'mp4' : 'webm',
        ));
      if (next) options.onRetry?.(next.startsWith('video/mp4') ? 'mp4' : 'webm');
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Recording failed');
}
