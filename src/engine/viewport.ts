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
  const keyboardOpen = !zoomed
    && input.innerHeight - height > Math.max(120, input.innerHeight * 0.22);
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
