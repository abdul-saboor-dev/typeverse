/** Panel copy and availability rules shared by stage, Export and Poster.
 * Keeping these decisions pure makes every disabled state explainable
 * and testable instead of leaving a silent grey button. */

export interface PanelActionState {
  enabled: boolean;
  reason: string;
}

export function wordsActionState(text: string, action: string): PanelActionState {
  return text.trim()
    ? { enabled: true, reason: `${action} is ready` }
    : { enabled: false, reason: `Add a word first to ${action.toLowerCase()}` };
}

export function undoActionState(historyLength: number): PanelActionState {
  return historyLength > 0
    ? { enabled: true, reason: `Undo the last change (${historyLength} available)` }
    : { enabled: false, reason: 'Nothing to undo yet' };
}

export function exportStatusLine(input: {
  hasWords: boolean;
  exporting: string;
  percent: number;
  error: string;
  summary: string;
}): string {
  if (input.error) return input.error;
  if (input.exporting) return `${input.exporting}: ${input.percent}% complete. Cancel stops without saving a partial file.`;
  if (!input.hasWords) return 'Add a word first. Format and frame choices stay available to preview.';
  return input.summary;
}

export function posterExportSummary(
  size: number,
  durationSeconds: number,
  fps: number,
  zipFps?: number,
): string {
  // Video fps is a recording target, not a guarantee: realtime
  // capture clocks drift on low-end phones. The frames zip count
  // is exact, so it is stated exactly.
  const zip = zipFps
    ? ` and frames zip ${Math.round(durationSeconds * zipFps)} PNGs at ${zipFps} fps`
    : '';
  return `${size} by ${size} square, ${durationSeconds}s motion, video at ${fps} fps target${zip} where supported.`;
}

export const EXPORT_FORMAT_HELP = {
  loop: 'Moving video for social posts',
  still: 'One high resolution image',
  vector: 'Scalable artwork for print and editing',
} as const;

export const EXPORT_MOTION_HELP = {
  sway: 'Gentle drift, best for a calm loop',
  grow: 'Artwork reveals and opens over a still backdrop, then settles',
  typed: 'Artwork reveals over a still backdrop in reading direction',
} as const;
