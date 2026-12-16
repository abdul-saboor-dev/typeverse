export interface ViewportFit {
  width: number;
  height: number;
  offsetTop: number;
  keyboardOpen: boolean;
}

/** Fit the app to what the typer can actually see. Mobile
 * keyboards shrink the visual viewport on some browsers and
 * overlay it on others; either way the dock and hint must sit
 * above the keys, not behind them. Pinch zoom is not a resize:
 * when the visual viewport is scaled, keep the layout size so
 * the word never refits under the fingers. */
export function viewportFit(input: {
  innerWidth: number;
  innerHeight: number;
  visualWidth?: number;
  visualHeight?: number;
  visualOffsetTop?: number;
  visualScale?: number;
  baselineWidth?: number;
  baselineHeight?: number;
}): ViewportFit {
  const zoomed = (input.visualScale ?? 1) > 1.01;
  const width = Math.max(1, Math.round(
    !zoomed && input.visualWidth ? input.visualWidth : input.innerWidth,
  ));
  const height = Math.max(1, Math.round(
    !zoomed && input.visualHeight ? input.visualHeight : input.innerHeight,
  ));
  const offsetTop = zoomed ? 0 : Math.max(0, Math.round(input.visualOffsetTop ?? 0));
  // A keyboard takes a large slice of a phone screen. Browser
  // chrome collapsing takes a small one and must not trigger
  // keyboard layout.
  const visualKeyboard = input.innerHeight - height
    > Math.max(120, input.innerHeight * 0.22);
  // Android resizes-content shrinks layout and visual heights
  // together, so compare with the tallest same-width viewport
  // seen this session instead of only their difference.
  const baselineKeyboard = Boolean(input.baselineHeight && input.baselineWidth
    && Math.abs(input.baselineWidth - width) <= 2
    && input.baselineHeight - height
      > Math.max(120, input.baselineHeight * 0.22));
  const keyboardOpen = !zoomed && (visualKeyboard || baselineKeyboard);
  return { width, height, offsetTop, keyboardOpen };
}

/** Fingers wobble more than mice. A touch tap may drift further
 * before it becomes a drag, and a touch prune stroke gets a
 * wider snip tolerance than the precise mouse scissors. */
export function tapSlopPx(pointerType: string): number {
  return pointerType === 'touch' || pointerType === 'pen' ? 14 : 9;
}

export function pruneTolerancePx(pointerType: string): number {
  return pointerType === 'touch' || pointerType === 'pen' ? 14 : 6;
}

/** Pruning samples arrive in scene space (baseline y=0), so
 * the stage-edge guard must compare against scene bounds, not
 * viewport pixels. Margin is in scene units. */
export function prunePointInBounds(
  point: { x: number; y: number },
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  margin: number,
): boolean {
  return point.x >= bounds.minX - margin && point.x <= bounds.maxX + margin
    && point.y >= bounds.minY - margin && point.y <= bounds.maxY + margin;
}
