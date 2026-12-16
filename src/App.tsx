import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type GhostGrowth, type SceneFit, type StageViewBox } from './components/BloomScene';
import { generateBloomScene, STAGE_HEIGHT, STAGE_WIDTH, X_HEIGHT, type BloomScene as Scene, type Point } from './engine/scene';
import {
  INTRO_TIMING,
  PRELOADER_WORD,
  preloaderDuration,
  preloaderFrame,
  type PreloaderPhase,
} from './engine/preloader';
import { decodeSharedState, encodeSharedState, MAX_TEXT_LENGTH, sanitiseText } from './engine/urlState';
import { BACKGROUND_ORDER, BACKGROUNDS, type BackgroundId } from './themes/backgrounds';

interface Snapshot {
  text: string;
  seed: number;
  background: BackgroundId;
  prunedIds: string[];
}

interface PreloaderState {
  letters: number;
  phase: PreloaderPhase;
  /** False while TYPEVERSE types on the blank stage, true from the
   * moment the word is complete and the whole screen pops up. */
  chromeVisible: boolean;
}

const DEFAULT_SEED = 20261216;

function stageViewBox(width: number, height: number): StageViewBox {
  // The viewBox is the viewport itself, so scene fitting works in real
  // pixels and the stage proportions match the reference exactly.
  return { x: 0, y: 0, width: Math.max(1, width), height: Math.max(1, height) };
}

/**
 * Reference proportions: x-height about 17 percent of viewport height,
 * baseline about 61 percent down, optically centred. Type shrinks only
 * when the line would exceed about 88 percent of the width. The caret
 * counts as part of the line so it never leaves the stage.
 */
function fitScene(scene: Scene, viewBox: StageViewBox): SceneFit {
  const heightScale = (viewBox.height * 0.17) / X_HEIGHT;
  const lineWidth = scene.contentWidth > 0 ? scene.contentWidth + 44 : 0;
  const widthScale = (viewBox.width * 0.88) / (lineWidth + X_HEIGHT * 1.6);
  const scale = Math.min(heightScale, widthScale);
  const baseline = viewBox.width < 700 ? viewBox.height * 0.54 : viewBox.height * 0.61;
  return {
    scale,
    tx: viewBox.width / 2 - scale * (lineWidth / 2),
    ty: baseline,
  };
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function distanceToPolyline(point: Point, points: Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length - 1; i += 1) {
    best = Math.min(best, distanceToSegment(point, points[i], points[i + 1]));
  }
  return best;
}

function initialState(): Snapshot {
  if (typeof window === 'undefined') {
    return { text: '', seed: DEFAULT_SEED, background: 'noir', prunedIds: [] };
  }
  const shared = decodeSharedState(window.location.search);
  return {
    text: shared.text ?? '',
    seed: shared.seed ?? DEFAULT_SEED,
    background: shared.background ?? 'noir',
    prunedIds: [],
  };
}

function initialPreloader(): PreloaderState | null {
  if (typeof window === 'undefined') return null;
  // Shared links go straight to the shared garden. Reduced motion skips
  // the typing sequence entirely and lands on the stage.
  if (decodeSharedState(window.location.search).text !== undefined) return null;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return { letters: 0, phase: 'typing', chromeVisible: false };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [state, setState] = useState<Snapshot>(initialState);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [toast, setToast] = useState('');
  const [fallingIds, setFallingIds] = useState<string[]>([]);
  const [withering, setWithering] = useState<GhostGrowth[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [preloader, setPreloader] = useState<PreloaderState | null>(initialPreloader);
  const [chromePop, setChromePop] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? STAGE_WIDTH : window.innerWidth,
    height: typeof window === 'undefined' ? STAGE_HEIGHT : window.innerHeight,
  }));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; lastX: number; lastY: number; pruning: boolean; historyPushed: boolean } | null>(null);
  const fallingTimers = useRef(new Map<string, number>());
  const witheringTimers = useRef(new Map<string, number>());
  const lastPruneAtRef = useRef(0);
  const sceneRef = useRef<Scene | null>(null);
  const preloaderLettersRef = useRef(0);

  const theme = BACKGROUNDS[state.background];
  // During the preloader the stage shows TYPEVERSE growing and withering
  // in the current theme, while the user's own word waits untouched.
  const displayText = preloader ? PRELOADER_WORD.slice(0, preloader.letters) : state.text;
  const scene = useMemo(() => generateBloomScene(displayText, state.seed), [displayText, state.seed]);
  const prunedSet = useMemo(() => new Set(state.prunedIds), [state.prunedIds]);
  const viewBox = useMemo(() => stageViewBox(viewport.width, viewport.height), [viewport]);
  const fit = useMemo(() => fitScene(scene, viewBox), [scene, viewBox]);
  const exportFit = useMemo(
    () => fitScene(scene, { x: 0, y: 0, width: STAGE_WIDTH, height: STAGE_HEIGHT }),
    [scene],
  );
  const fallingSet = useMemo(() => new Set(fallingIds), [fallingIds]);
  sceneRef.current = scene;
  // While cleared growth is still withering on an empty stage, keep
  // the fit it grew at. Otherwise the empty-stage fit would zoom the
  // ghosts up and shove them sideways as they fade.
  const lastWordFitRef = useRef<SceneFit | null>(null);
  if (displayText) lastWordFitRef.current = fit;
  const effectiveFit = !displayText && withering.length > 0 && lastWordFitRef.current
    ? lastWordFitRef.current
    : fit;

  const announce = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const update = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const cancelPreloader = useCallback(() => {
    setPreloader((current) => {
      if (current) {
        preloaderLettersRef.current = 0;
        if (!current.chromeVisible) setChromePop(true);
      }
      return null;
    });
    setWithering([]);
  }, []);

  // Preloader, once when the site loads: TYPEVERSE types on a blank
  // stage with no chrome at all. The moment the word is complete the
  // whole screen UI pops up, then the word backspaces away with its
  // plants withering, landing on the empty stage ready to type.
  useEffect(() => {
    if (!preloader) return;
    if (reducedMotion) {
      cancelPreloader();
      return;
    }
    const timing = INTRO_TIMING;
    const startedAt = performance.now();
    preloaderLettersRef.current = 0;
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const frame = preloaderFrame(elapsed, timing);
      const previous = preloaderLettersRef.current;
      if (frame.letters < previous) {
        // Backspacing: the removed letter's plant withers as it goes.
        const currentScene = sceneRef.current;
        const removed = (currentScene?.plants ?? [])
          .filter((plant) => plant.characterIndex >= frame.letters);
        const removedRunners = (currentScene?.runners ?? [])
          .filter((runner) => runner.toIndex >= frame.letters);
        const removedTails = frame.letters === 0 ? (currentScene?.tails ?? []) : [];
        if (removed.length > 0 || removedRunners.length > 0 || removedTails.length > 0) {
          const stamp = Date.now();
          const entries: GhostGrowth[] = [
            ...removed.map((plant, i) => ({ key: `pre-${plant.id}-${stamp}-${i}`, delay: 0, plant })),
            ...removedRunners.map((runner, i) => ({ key: `pre-${runner.id}-${stamp}-${i}`, delay: 0, runner })),
            ...removedTails.map((tail, i) => ({ key: `pre-${tail.id}-${stamp}-${i}`, delay: 0, tail })),
          ];
          setWithering((current) => [...current, ...entries].slice(-40));
          entries.forEach((entry) => {
            const witherTimer = window.setTimeout(() => {
              setWithering((current) => current.filter((item) => item.key !== entry.key));
              witheringTimers.current.delete(entry.key);
            }, 1750);
            witheringTimers.current.set(entry.key, witherTimer);
          });
        }
      }
      preloaderLettersRef.current = frame.letters;
      if (elapsed >= preloaderDuration(timing)) {
        window.clearInterval(timer);
        setPreloader(null);
        preloaderLettersRef.current = 0;
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
          inputRef.current?.focus({ preventScroll: true });
        }
      } else {
        setPreloader((current) => {
          if (current && !current.chromeVisible && frame.chromeVisible) setChromePop(true);
          return current
            ? { letters: frame.letters, phase: frame.phase, chromeVisible: frame.chromeVisible }
            : current;
        });
      }
    }, 40);
    return () => window.clearInterval(timer);
    // Run once on load; letters update through state inside the interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, cancelPreloader]);

  // The chrome pop plays once, when the whole screen appears.
  useEffect(() => {
    if (!chromePop) return;
    const timer = window.setTimeout(() => setChromePop(false), 700);
    return () => window.clearTimeout(timer);
  }, [chromePop]);

  const pushHistory = useCallback((snapshot: Snapshot) => {
    setHistory((current) => [...current.slice(-49), snapshot]);
  }, []);

  const updateWithHistory = useCallback((next: Snapshot) => {
    pushHistory(state);
    setState(next);
  }, [pushHistory, state]);

  const undo = useCallback(() => {
    const previous = history[history.length - 1];
    if (!previous) return;
    cancelPreloader();
    setHistory((current) => current.slice(0, -1));
    setFallingIds([]);
    setWithering([]);
    setState(previous);
    announce('Undone');
  }, [announce, cancelPreloader, history]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
        return;
      }
      // Any keypress skips the preloader and restores the stage as it was.
      if (preloader && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          cancelPreloader();
          inputRef.current?.focus({ preventScroll: true });
        }
        return;
      }
      const target = event.target as HTMLElement | null;
      const isFormField = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (isFormField || event.metaKey || event.ctrlKey || event.altKey) return;
      // Typing works anywhere on the stage, no box to click first. Space
      // and Enter still activate a focused button for keyboard users.
      const onButton = target?.tagName === 'BUTTON';
      if (event.key === 'Backspace') {
        event.preventDefault();
        inputRef.current?.focus({ preventScroll: true });
        handleTextChange(state.text.slice(0, -1));
      } else if (event.key === 'Enter' && !onButton) {
        event.preventDefault();
        inputRef.current?.focus({ preventScroll: true });
        clearGarden();
      } else if (event.key.length === 1 && !(onButton && event.key === ' ')) {
        event.preventDefault();
        inputRef.current?.focus({ preventScroll: true });
        handleTextChange(state.text + event.key);
      }
    };
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      const pasted = event.clipboardData?.getData('text');
      if (!pasted) return;
      event.preventDefault();
      if (preloader) {
        cancelPreloader();
        return;
      }
      inputRef.current?.focus({ preventScroll: true });
      handleTextChange(state.text + pasted);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  });

  /**
   * Removed growth lingers as an orphan, then withers, shrinks and
   * fades over about 1.6 seconds while the rest glides to recentre.
   * A stagger makes a whole cleared garden leave gradually.
   */
  const captureWithering = (ghosts: Array<Omit<GhostGrowth, 'key' | 'delay'>>, staggerMs = 0) => {
    if (reducedMotion || ghosts.length === 0) return;
    const stamp = Date.now();
    const entries: GhostGrowth[] = ghosts.map((ghost, i) => ({
      ...ghost,
      key: `ghost-${stamp}-${i}-${ghost.plant?.id ?? ghost.runner?.id ?? ghost.tail?.id ?? i}`,
      delay: Math.min(i * staggerMs, 700),
    }));
    setWithering((current) => [...current, ...entries].slice(-64));
    entries.forEach((entry) => {
      const timer = window.setTimeout(() => {
        setWithering((current) => current.filter((item) => item.key !== entry.key));
        witheringTimers.current.delete(entry.key);
      }, 1750 + entry.delay);
      witheringTimers.current.set(entry.key, timer);
    });
  };

  const ghostsFrom = (fromIndex: number) => [
    ...scene.plants
      .filter((plant) => plant.characterIndex >= fromIndex && !prunedSet.has(plant.id))
      .map((plant) => ({ plant })),
    ...scene.runners
      .filter((runner) => runner.toIndex >= fromIndex && !prunedSet.has(runner.id))
      .map((runner) => ({ runner })),
    ...(fromIndex === 0
      ? scene.tails.filter((tail) => !prunedSet.has(tail.id)).map((tail) => ({ tail }))
      : []),
  ];

  const handleTextChange = (value: string) => {
    if (preloader) {
      cancelPreloader();
      return;
    }
    const nextText = sanitiseText(value);
    if (nextText === state.text) return;
    if (nextText.length < state.text.length && state.text.startsWith(nextText)) {
      captureWithering(ghostsFrom(nextText.length));
    }
    updateWithHistory({ ...state, text: nextText });
  };

  const clearGarden = () => {
    if (!state.text) return;
    // Enter: the whole garden withers and falls away gradually,
    // staggered plant by plant, instead of vanishing instantly.
    captureWithering(ghostsFrom(0), 55);
    updateWithHistory({ ...state, text: '', prunedIds: [] });
    announce('Garden cleared. Undo can bring it back');
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (preloader) {
        cancelPreloader();
        return;
      }
      clearGarden();
    }
  };

  const regrow = () => {
    cancelPreloader();
    const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    setFallingIds([]);
    setWithering([]);
    updateWithHistory({ ...state, seed, prunedIds: [] });
    announce('Regrown with a new seed');
    inputRef.current?.focus({ preventScroll: true });
  };

  const changeBackground = (background: BackgroundId) => {
    if (background === state.background) return;
    // Palette switches instantly, garden preserved, like the
    // reference. The preloader only ever runs once, on load.
    updateWithHistory({ ...state, background });
    announce(`${BACKGROUNDS[background].label} background`);
  };

  const share = async () => {
    cancelPreloader();
    const url = encodeSharedState(
      { text: state.text, background: state.background, seed: state.seed },
      window.location.href,
    );
    window.history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      announce('Share link copied');
    } catch {
      announce('Share link is in the address bar');
    }
  };

  const serialiseSvg = () => {
    const svg = svgRef.current;
    if (!svg) return null;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('viewBox', `0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`);
    clone.setAttribute('width', String(STAGE_WIDTH));
    clone.setAttribute('height', String(STAGE_HEIGHT));
    clone.removeAttribute('class');
    clone.querySelectorAll('[data-export-ignore]').forEach((node) => node.remove());
    const fitGroup = clone.querySelector('.scene-fit');
    if (fitGroup) {
      fitGroup.setAttribute('transform', fitGroup.getAttribute('data-export-transform') ?? '');
      fitGroup.removeAttribute('style');
      fitGroup.removeAttribute('data-export-transform');
    }
    // Strip animation classes so the exported artwork is the final grown scene.
    clone.querySelectorAll('[class]').forEach((node) => node.removeAttribute('class'));
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `.scene-text { font-family: 'Playfair Display', Didot, 'Bodoni MT', Georgia, serif; }`;
    clone.insertBefore(style, clone.firstChild);
    return new XMLSerializer().serializeToString(clone);
  };

  const downloadSvg = () => {
    const markup = serialiseSvg();
    if (!markup) return;
    downloadBlob(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }), 'typeverse-bloom.svg');
    announce('SVG saved');
  };

  const downloadPng = async () => {
    const markup = serialiseSvg();
    if (!markup) return;
    const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Could not render SVG'));
        image.src = svgUrl;
      });
      const scale = 1.5;
      const canvas = document.createElement('canvas');
      canvas.width = STAGE_WIDTH * scale;
      canvas.height = STAGE_HEIGHT * scale;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG export failed');
      downloadBlob(blob, 'typeverse-bloom.png');
      announce('PNG saved');
    } catch {
      announce('PNG export failed. Try SVG instead');
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  };

  const toScenePoint = (clientX: number, clientY: number): Point | null => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const viewX = viewBox.x + ((clientX - rect.left) / rect.width) * viewBox.width;
    const viewY = viewBox.y + ((clientY - rect.top) / rect.height) * viewBox.height;
    return { x: (viewX - effectiveFit.tx) / effectiveFit.scale, y: (viewY - effectiveFit.ty) / effectiveFit.scale };
  };

  const pruneAt = (point: Point) => {
    if (preloader) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Stem hit-testing with a small tolerance, like scissors on a stem.
    const threshold = 14 / (effectiveFit.scale * (rect.width / viewBox.width));
    let bestId: string | null = null;
    let bestScore = threshold;

    for (const plant of scene.plants) {
      if (prunedSet.has(plant.id)) continue;
      let score = distanceToPolyline(point, plant.hitPoints);
      if (plant.flower) {
        const centre = { x: plant.base.x + plant.flower.x, y: plant.base.y + plant.flower.y };
        score = Math.min(score, Math.max(0, Math.hypot(point.x - centre.x, point.y - centre.y) - plant.flower.diameter * 0.42));
      }
      if (plant.bud) {
        const centre = { x: plant.base.x + plant.bud.x, y: plant.base.y + plant.bud.y };
        score = Math.min(score, Math.max(0, Math.hypot(point.x - centre.x, point.y - centre.y) - plant.bud.length * 0.5));
      }
      for (const leaf of plant.leaves) {
        const centre = { x: plant.base.x + leaf.x, y: plant.base.y + leaf.y };
        score = Math.min(score, Math.max(0, Math.hypot(point.x - centre.x, point.y - centre.y) - leaf.length * 0.45));
      }
      if (score < bestScore) {
        bestScore = score;
        bestId = plant.id;
      }
    }
    for (const runner of scene.runners) {
      if (prunedSet.has(runner.id)) continue;
      let score = distanceToPolyline(point, runner.hitPoints);
      for (const node of runner.nodes) {
        score = Math.min(
          score,
          Math.max(0, Math.hypot(point.x - node.x, point.y - node.y) - node.length * 0.45),
        );
      }
      if (score < bestScore) {
        bestScore = score;
        bestId = runner.id;
      }
    }
    for (const tail of scene.tails) {
      if (prunedSet.has(tail.id)) continue;
      const score = distanceToPolyline(point, tail.hitPoints);
      if (score < bestScore) {
        bestScore = score;
        bestId = tail.id;
      }
    }
    if (!bestId) return;
    const cutId = bestId;
    if (dragRef.current && !dragRef.current.historyPushed) {
      pushHistory(state);
      dragRef.current.historyPushed = true;
    }
    setState((current) => ({
      ...current,
      prunedIds: [...new Set([...current.prunedIds, cutId])],
    }));
    if (!reducedMotion) {
      setFallingIds((current) => [...new Set([...current, cutId])]);
      window.clearTimeout(fallingTimers.current.get(cutId));
      const timer = window.setTimeout(() => {
        setFallingIds((current) => current.filter((id) => id !== cutId));
        fallingTimers.current.delete(cutId);
      }, 860);
      fallingTimers.current.set(cutId, timer);
    }
  };

  const onStagePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, input, a')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      pruning: false,
      historyPushed: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onStagePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (distance > 9) drag.pruning = true;
    if (!drag.pruning) return;
    // Sample along the drag segment so fast strokes cannot skip stems.
    const segment = Math.hypot(event.clientX - drag.lastX, event.clientY - drag.lastY);
    const steps = Math.max(1, Math.ceil(segment / 10));
    for (let i = 1; i <= steps; i += 1) {
      const point = toScenePoint(
        drag.lastX + ((event.clientX - drag.lastX) * i) / steps,
        drag.lastY + ((event.clientY - drag.lastY) * i) / steps,
      );
      if (point) pruneAt(point);
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
  };

  const onStagePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.pruning) lastPruneAtRef.current = Date.now();
    if (preloader) {
      // A tap skips the preloader and lands ready to type.
      cancelPreloader();
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!drag.pruning) {
      // A tap focuses the hidden input, ready for typing.
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  // Focus lands on click, not pointerup: the click that follows a tap
  // would otherwise reset focus to the body and close the keyboard.
  const onStageClick = (event: React.MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, input, a')) return;
    if (Date.now() - lastPruneAtRef.current < 350) return;
    inputRef.current?.focus({ preventScroll: true });
  };

  const chromeVisible = !preloader || preloader.chromeVisible;
  const chromeClass = chromePop ? ' chrome-pop' : '';

  const cssVars = {
    '--page-bg': theme.page,
    '--ui-border': theme.uiBorder,
    '--ui-text': theme.uiText,
    '--ui-muted': theme.muted,
    '--selected-bg': theme.text,
    '--selected-fg': theme.page,
  } as React.CSSProperties;

  return (
    <main className="app" style={cssVars}>
      <section
        ref={stageRef}
        className="stage"
        aria-label="Typeverse Bloom stage. Type to grow flowers, drag to prune."
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onClick={onStageClick}
        onPointerCancel={() => { dragRef.current = null; }}
      >
        <BloomScene
          ref={svgRef}
          scene={scene}
          theme={theme}
          prunedIds={prunedSet}
          fallingIds={fallingSet}
          withering={withering}
          displayText={displayText}
          viewBox={viewBox}
          fit={effectiveFit}
          exportFit={exportFit}
          caretStill={reducedMotion}
          caretHidden={!displayText && withering.length > 0}
        />

        {/* Typing lives on the stage. This real input stays visually
            hidden so mobile keyboards open on tap, with its label and
            help text intact for screen readers. The blinking caret in
            the garden is its visible face. */}
        <label className="sr-only" htmlFor="typeverse-text">Your words</label>
        <input
          ref={inputRef}
          id="typeverse-text"
          className="stage-input"
          value={state.text}
          onChange={(event) => handleTextChange(event.target.value)}
          onKeyDown={handleInputKeyDown}
          maxLength={MAX_TEXT_LENGTH}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-describedby="typeverse-help"
        />
        <span id="typeverse-help" className="sr-only">
          Typing grows the Bloom world around your words. Press Enter to clear. Use Undo to restore.
        </span>

        {/* Minimal corner chrome. Hidden entirely while the preloader
            types on the blank stage; it pops up whole the moment
            TYPEVERSE is complete. */}
        {chromeVisible && (
        <>
        <div className={`chrome-top-left${chromeClass}`}>
          <div className="pill-row" aria-label="Garden actions">
            <button type="button" className="pill" onClick={share} title="Copy a link to this exact garden">share</button>
            <button type="button" className="pill" onClick={regrow} title="Grow the same words with a new seed">regrow</button>
            <button type="button" className="pill" onClick={undo} disabled={history.length === 0} title="Undo the last change">undo</button>
          </div>
          <p className="credit">typeverse by devjunex</p>
        </div>

        <div className={`chrome-top-right${chromeClass}`}>
          <div className="segmented" role="group" aria-label="World">
            <button type="button" aria-pressed="true" className="selected">bloom</button>
            <button type="button" disabled title="Cosmic is coming soon">cosmic</button>
            <button type="button" disabled title="Neon Rain is coming soon">neon rain</button>
          </div>
        </div>

        <p className={`hint${chromeClass}`} aria-hidden="true">
          type to grow, drag to prune, enter clears
        </p>

        <div className={`chrome-bottom-right${chromeClass}`}>
          <div className="theme-dots" role="group" aria-label="Background">
            {BACKGROUND_ORDER.map((id) => {
              const option = BACKGROUNDS[id];
              const selected = id === state.background;
              return (
                <button
                  key={id}
                  type="button"
                  className={selected ? 'theme-dot selected' : 'theme-dot'}
                  aria-pressed={selected}
                  aria-label={`${option.label} background: ${option.description}`}
                  title={`${option.label}: ${option.description}`}
                  onClick={() => changeBackground(id)}
                >
                  <span
                    className="dot-face"
                    style={{ background: `linear-gradient(90deg, ${option.dotFlower} 50%, ${option.dotVine} 50%)` }}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
          <button type="button" className="pill" onClick={downloadPng} disabled={Boolean(preloader)} title={preloader ? 'Wait for the intro to finish, or tap to skip it' : 'Download a high-resolution PNG'}>png</button>
          <button type="button" className="pill" onClick={downloadSvg} disabled={Boolean(preloader)} title={preloader ? 'Wait for the intro to finish, or tap to skip it' : 'Download the vector artwork as SVG'}>svg</button>
        </div>
        </>
        )}
      </section>

      <div className={toast ? 'toast visible' : 'toast'} role="status" aria-live="polite">
        {toast}
      </div>
    </main>
  );
}
