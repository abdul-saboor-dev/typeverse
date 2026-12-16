// Phone Back should close the top studio layer before it leaves
// Typeverse. Each layer the user opens gets one same-URL history
// sentinel; a Poster link opened directly gets none, so Back from
// a shared Poster still returns to wherever the link was tapped.

export type OverlayLayer = 'poster' | 'export' | 'help' | 'more';

export interface OverlayEntry {
  layer: OverlayLayer;
  /** True when this layer owns a history entry we pushed. */
  sentinel: boolean;
  /** History index of that entry, for Back versus Forward. */
  index: number;
}

export interface OverlayReconcile {
  stack: OverlayEntry[];
  /** Sentinels to push, in order. */
  push: OverlayEntry[];
  /** Top sentinel to relabel in place, if any. */
  replace: OverlayEntry | null;
  /** History entries to step back over after a UI close. */
  back: number;
}

export function overlayLayers(
  mode: 'type' | 'poster',
  exportOpen: boolean,
  helpOpen: boolean,
  exportOrigin: 'type' | 'poster' = 'type',
  moreOpen = false,
): OverlayLayer[] {
  // Export opened from Poster sits over it in the stack even
  // though the stage mode is Type while the panel is open, so
  // Back and closing Export both return to the studio.
  const layers: OverlayLayer[] = exportOpen
    ? (exportOrigin === 'poster' ? ['poster', 'export'] : ['export'])
    : mode === 'poster' ? ['poster'] : [];
  if (helpOpen) layers.push('help');
  // The More menu is a layer too: Android Back should close
  // it, not leave Typeverse, like every other open surface.
  else if (moreOpen) layers.push('more');
  return layers;
}

const sameLayers = (a: OverlayEntry[], b: OverlayLayer[]) => (
  a.length === b.length && a.every((entry, i) => entry.layer === b[i])
);

/** Diff the live layers against the sentinel stack. Opening pushes,
 * closing steps back over the sentinel it owned, and swapping one
 * layer for another (Poster straight into Export) relabels the
 * sentinel instead of stacking a dead entry underneath. */
export function reconcileOverlayStack(
  previous: OverlayEntry[],
  desired: OverlayLayer[],
  currentIndex: number,
): OverlayReconcile {
  if (sameLayers(previous, desired)) {
    return { stack: previous, push: [], replace: null, back: 0 };
  }
  const shared = Math.min(previous.length, desired.length);
  let prefix = 0;
  while (prefix < shared && previous[prefix].layer === desired[prefix]) prefix += 1;

  // Pure close: every desired layer is already in the stack.
  if (prefix === desired.length) {
    const removed = previous.slice(desired.length);
    return {
      stack: previous.slice(0, desired.length),
      push: [],
      replace: null,
      back: removed.filter((entry) => entry.sentinel).length,
    };
  }

  // Pure open: new layers sit on top of the existing stack.
  if (prefix === previous.length) {
    const push = desired.slice(previous.length).map((layer, i) => ({
      layer,
      sentinel: true,
      index: currentIndex + i + 1,
    }));
    return { stack: [...previous, ...push], push, replace: null, back: 0 };
  }

  // Swap the top layer. A sentinel we own is relabelled; a direct
  // Poster link owns none, so the new layer pushes its own.
  if (previous.length === desired.length && prefix === previous.length - 1) {
    const old = previous[previous.length - 1];
    const layer = desired[desired.length - 1];
    if (old.sentinel) {
      const replace = { layer, sentinel: true, index: old.index };
      return {
        stack: [...previous.slice(0, -1), replace],
        push: [],
        replace,
        back: 0,
      };
    }
    const push = [{ layer, sentinel: true, index: currentIndex + 1 }];
    return {
      stack: [...previous.slice(0, -1), ...push],
      push,
      replace: null,
      back: 0,
    };
  }

  // Rare compound change: step back over owned sentinels that
  // vanished, then push the new top layers fresh.
  const removed = previous.slice(prefix);
  const back = removed.filter((entry) => entry.sentinel).length;
  const baseIndex = currentIndex - back;
  const push = desired.slice(prefix).map((layer, i) => ({
    layer,
    sentinel: true,
    index: baseIndex + i + 1,
  }));
  return {
    stack: [...previous.slice(0, prefix), ...push],
    push,
    replace: null,
    back,
  };
}


export interface InitialOverlay {
  mode: 'type' | 'poster';
  exportOpen: boolean;
  exportOrigin: 'type' | 'poster';
  helpOpen: boolean;
  moreOpen: boolean;
  stack: OverlayEntry[];
  index: number;
}

const LAYERS: OverlayLayer[] = ['poster', 'export', 'help', 'more'];

/** Reload restores the overlay its history sentinel names.
 * Initialising Export, Help or More closed while their sentinel
 * survived made the first Back a dead press and Forward reopen
 * a layer nobody asked for. New entries carry the full stack;
 * legacy single markers reconstruct the only stack they can mean. */
export function initialOverlay(
  urlMode: 'type' | 'poster',
  marker: {
    typeverseLayer?: string;
    typeverseIndex?: number;
    typeverseStack?: unknown;
  } | null,
): InitialOverlay {
  const closed: InitialOverlay = {
    mode: urlMode, exportOpen: false, exportOrigin: 'type',
    helpOpen: false, moreOpen: false,
    stack: urlMode === 'poster'
      ? [{ layer: 'poster', sentinel: false, index: 0 }] : [],
    index: 0,
  };
  if (!marker || typeof marker.typeverseIndex !== 'number') return closed;
  const index = marker.typeverseIndex;
  if (Array.isArray(marker.typeverseStack)) {
    const stack = marker.typeverseStack.filter((entry): entry is OverlayEntry => (
      Boolean(entry) && typeof entry === 'object'
      && LAYERS.includes((entry as OverlayEntry).layer)
      && typeof (entry as OverlayEntry).sentinel === 'boolean'
      && typeof (entry as OverlayEntry).index === 'number'
    ));
    if (stack.length > 0) {
      const layers = stack.map((entry) => entry.layer);
      const exportOrigin = layers.includes('poster') && layers.includes('export')
        ? 'poster' : 'type';
      return {
        mode: layers.includes('export') ? 'type'
          : layers.includes('poster') ? 'poster' : 'type',
        exportOpen: layers.includes('export'),
        exportOrigin,
        helpOpen: layers.includes('help'),
        moreOpen: layers.includes('more'),
        stack,
        index,
      };
    }
  }
  const layer = marker.typeverseLayer as OverlayLayer | undefined;
  if (!layer || !LAYERS.includes(layer)) return { ...closed, index };
  if (layer === 'poster') {
    return {
      ...closed, mode: 'poster',
      stack: [{ layer, sentinel: true, index }], index,
    };
  }
  if (urlMode === 'poster' && (layer === 'export' || layer === 'help')) {
    // Index 1 can only be a direct Poster link plus one pushed
    // layer, so Poster owns no sentinel. Higher means Poster was
    // opened here first and owns the entry underneath.
    const poster: OverlayEntry = {
      layer: 'poster', sentinel: index > 1, index: Math.max(0, index - 1),
    };
    return {
      mode: layer === 'export' ? 'type' : 'poster',
      exportOpen: layer === 'export',
      exportOrigin: layer === 'export' ? 'poster' : 'type',
      helpOpen: layer === 'help',
      moreOpen: false,
      stack: [poster, { layer, sentinel: true, index }],
      index,
    };
  }
  return {
    mode: 'type',
    exportOpen: layer === 'export',
    exportOrigin: 'type',
    helpOpen: layer === 'help',
    moreOpen: layer === 'more',
    stack: [{ layer, sentinel: true, index }],
    index,
  };
}
