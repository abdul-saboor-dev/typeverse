import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type PetalBurst, type SceneFit, type StageViewBox } from './components/BloomScene';
import { generateBloomScene, STAGE_HEIGHT, STAGE_WIDTH, type BloomScene as Scene, type PlantSystem, type Point } from './engine/scene';
import {
  INTRO_TIMING,
  PRELOADER_WORD,
  REPLAY_TIMING,
  preloaderDuration,
  preloaderFrame,
  type PreloaderTiming,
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
  kind: 'intro' | 'replay';
  timing: PreloaderTiming;
  letters: number;
  /** Increments per run so a fresh replay restarts the sequence. */
  run: number;
}

const DEFAULT_SEED = 20261216;

function stageViewBox(width: number, height: number): StageViewBox {
  const aspect = Math.max(0.32, width / Math.max(1, height));
  const viewWidth = aspect < 1.2 ? 980 : STAGE_WIDTH;
  const viewHeight = viewWidth / aspect;
  const centreY = aspect < 0.8 ? 500 : STAGE_HEIGHT / 2;
  return {
    x: (STAGE_WIDTH - viewWidth) / 2,
    y: centreY - viewHeight / 2,
    width: viewWidth,
    height: viewHeight,
  };
}

function fitScene(scene: Scene, viewBox: StageViewBox, viewportWidth: number): SceneFit {
  const boundsWidth = scene.bounds.maxX - scene.bounds.minX;
  const boundsHeight = scene.bounds.maxY - scene.bounds.minY;
  const unitsPerPx = viewBox.width / Math.max(1, viewportWidth);
  const stacked = viewportWidth <= 980;
  const reservedTop = (stacked ? 78 : 86) * unitsPerPx;
  const reservedBottom = (stacked ? 196 : 108) * unitsPerPx;
  const availableWidth = viewBox.width * (stacked ? 0.96 : 0.94);
  const availableHeight = Math.max(240, viewBox.height - reservedTop - reservedBottom);
  const scale = Math.min(1.34, availableWidth / boundsWidth, availableHeight / boundsHeight);
  const centreX = viewBox.x + viewBox.width / 2;
  const centreY = viewBox.y + reservedTop + availableHeight / 2;
  return {
    scale,
    tx: centreX - scale * (scene.bounds.minX + boundsWidth / 2),
    ty: centreY - scale * (scene.bounds.minY + boundsHeight / 2),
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
    return { text: '', seed: DEFAULT_SEED, background: 'forest', prunedIds: [] };
  }
  const shared = decodeSharedState(window.location.search);
  return {
    text: shared.text ?? '',
    seed: shared.seed ?? DEFAULT_SEED,
    background: shared.background ?? 'forest',
    prunedIds: [],
  };
}

function initialPreloader(): PreloaderState | null {
  if (typeof window === 'undefined') return null;
  // Shared links go straight to the shared garden. Reduced motion skips
  // the typing sequence entirely and lands on the stage.
  if (decodeSharedState(window.location.search).text !== undefined) return null;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return { kind: 'intro', timing: INTRO_TIMING, letters: 0, run: 0 };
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
  const [withering, setWithering] = useState<Array<{ key: string; plant: PlantSystem }>>([]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [lean, setLean] = useState({ x: 0, y: 0 });
  const [pulsedPlantId, setPulsedPlantId] = useState<string | null>(null);
  const [petalBursts, setPetalBursts] = useState<PetalBurst[]>([]);
  const [preloader, setPreloader] = useState<PreloaderState | null>(initialPreloader);
  const [inputFocused, setInputFocused] = useState(false);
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
  const fit = useMemo(() => fitScene(scene, viewBox, viewport.width), [scene, viewBox, viewport.width]);
  const exportFit = useMemo(
    () => fitScene(scene, { x: 0, y: 0, width: STAGE_WIDTH, height: STAGE_HEIGHT }, STAGE_WIDTH),
    [scene],
  );
  const fallingSet = useMemo(() => new Set(fallingIds), [fallingIds]);
  sceneRef.current = scene;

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
      if (current) preloaderLettersRef.current = 0;
      return null;
    });
    setWithering([]);
  }, []);

  // Preloader: TYPEVERSE types itself in the current theme, holds, then
  // backspaces away letter by letter. First load uses the deliberate
  // intro timing, theme changes replay it faster. The user's word,
  // seed and pruned state sit untouched underneath and return as-is.
  useEffect(() => {
    if (!preloader) return;
    if (reducedMotion) {
      cancelPreloader();
      return;
    }
    const { timing } = preloader;
    const startedAt = performance.now();
    preloaderLettersRef.current = 0;
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const frame = preloaderFrame(elapsed, timing);
      const previous = preloaderLettersRef.current;
      if (frame.letters < previous) {
        // Backspacing: the removed letter's plant withers as it goes.
        const removed = (sceneRef.current?.plants ?? [])
          .filter((plant) => plant.characterIndex >= frame.letters);
        if (removed.length > 0) {
          const stamp = Date.now();
          const entries = removed.map((plant, i) => ({ key: `pre-${plant.id}-${stamp}-${i}`, plant }));
          setWithering((current) => [...current, ...entries].slice(-24));
          entries.forEach((entry) => {
            const witherTimer = window.setTimeout(() => {
              setWithering((current) => current.filter((item) => item.key !== entry.key));
              witheringTimers.current.delete(entry.key);
            }, 900);
            witheringTimers.current.set(entry.key, witherTimer);
          });
        }
      }
      preloaderLettersRef.current = frame.letters;
      if (frame.phase === 'done' || elapsed >= preloaderDuration(timing)) {
        window.clearInterval(timer);
        setPreloader(null);
        preloaderLettersRef.current = 0;
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
          inputRef.current?.focus({ preventScroll: true });
        }
      } else {
        setPreloader((current) => (current ? { ...current, letters: frame.letters } : current));
      }
    }, 40);
    return () => window.clearInterval(timer);
    // Restart only when a new preloader run begins, not on every letter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preloader?.run, reducedMotion, cancelPreloader]);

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

  const captureWithering = (removed: PlantSystem[]) => {
    if (reducedMotion || removed.length === 0) return;
    const stamp = Date.now();
    const entries = removed.map((plant, i) => ({ key: `${plant.id}-${stamp}-${i}`, plant }));
    setWithering((current) => [...current, ...entries].slice(-24));
    entries.forEach((entry) => {
      const timer = window.setTimeout(() => {
        setWithering((current) => current.filter((item) => item.key !== entry.key));
        witheringTimers.current.delete(entry.key);
      }, 900);
      witheringTimers.current.set(entry.key, timer);
    });
  };

  const handleTextChange = (value: string) => {
    if (preloader) {
      cancelPreloader();
      return;
    }
    const nextText = sanitiseText(value);
    if (nextText === state.text) return;
    if (nextText.length < state.text.length && state.text.startsWith(nextText)) {
      captureWithering(scene.plants.filter((plant) => plant.characterIndex >= nextText.length));
    }
    updateWithHistory({ ...state, text: nextText });
  };

  const clearGarden = () => {
    if (!state.text) return;
    captureWithering(scene.plants.filter((plant) => !prunedSet.has(plant.id)));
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
    updateWithHistory({ ...state, background });
    announce(`${BACKGROUNDS[background].label} background`);
    // The preloader replays in the new theme, then the user's exact
    // word and composition return. Reduced motion just switches.
    if (!reducedMotion) {
      setWithering([]);
      setPreloader((current) => ({
        kind: 'replay',
        timing: REPLAY_TIMING,
        letters: 0,
        run: (current?.run ?? 0) + 1,
      }));
    }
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
    style.textContent = `.scene-text { font-family: Fraunces, Georgia, 'Times New Roman', serif; }`;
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
    return { x: (viewX - fit.tx) / fit.scale, y: (viewY - fit.ty) / fit.scale };
  };

  const pruneAt = (point: Point) => {
    if (preloader) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    // ~20 screen px of tolerance, converted into local scene units.
    const threshold = 20 / (fit.scale * (rect.width / viewBox.width));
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
      if (plant.companionBud) {
        const centre = { x: plant.base.x + plant.companionBud.x, y: plant.base.y + plant.companionBud.y };
        score = Math.min(score, Math.max(0, Math.hypot(point.x - centre.x, point.y - centre.y) - plant.companionBud.length * 0.5));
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
      }, 560);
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
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect && event.pointerType === 'mouse') {
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      setLean((current) => (Math.abs(current.x - nx) > 0.03 || Math.abs(current.y - ny) > 0.03 ? { x: nx, y: ny } : current));
    }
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
      // A tap on a flower makes it pulse and shed one petal. A tap
      // anywhere else focuses the input, ready for typing.
      const point = toScenePoint(event.clientX, event.clientY);
      const tapped = point
        ? scene.plants.find((plant) => {
            if (!plant.flower || prunedSet.has(plant.id)) return false;
            const cx = plant.base.x + plant.flower.x;
            const cy = plant.base.y + plant.flower.y;
            return Math.hypot(point.x - cx, point.y - cy) < plant.flower.diameter * 0.58;
          })
        : undefined;
      if (tapped?.flower && point) {
        inputRef.current?.focus({ preventScroll: true });
        setPulsedPlantId(tapped.id);
        window.setTimeout(() => setPulsedPlantId((current) => (current === tapped.id ? null : current)), 950);
        if (!reducedMotion) {
          const burst: PetalBurst = {
            id: `burst-${Date.now()}`,
            x: tapped.base.x + tapped.flower.x,
            y: tapped.base.y + tapped.flower.y + tapped.flower.diameter * 0.3,
            rotation: Math.floor(Math.random() * 90 - 45),
          };
          setPetalBursts((current) => [...current.slice(-5), burst]);
          window.setTimeout(() => setPetalBursts((current) => current.filter((item) => item.id !== burst.id)), 1600);
        }
      } else {
        inputRef.current?.focus({ preventScroll: true });
      }
    }
  };

  // Focus lands on click, not pointerup: the click that follows a tap
  // would otherwise reset focus to the body and close the keyboard.
  const onStageClick = (event: React.MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, input, a')) return;
    if (Date.now() - lastPruneAtRef.current < 350) return;
    inputRef.current?.focus({ preventScroll: true });
  };

  const cssVars = {
    '--page-bg': theme.page,
    '--ui-surface': theme.uiSurface,
    '--ui-border': theme.uiBorder,
    '--ui-text': theme.uiText,
    '--ui-muted': theme.muted,
    '--accent': theme.accent,
    '--selected-bg': theme.text,
    '--selected-fg': theme.gradient[2],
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
        onPointerLeave={() => setLean({ x: 0, y: 0 })}
      >
        <BloomScene
          ref={svgRef}
          scene={scene}
          theme={theme}
          prunedIds={prunedSet}
          fallingIds={fallingSet}
          withering={withering.map((entry) => entry.plant)}
          displayText={displayText}
          viewBox={viewBox}
          fit={fit}
          exportFit={exportFit}
          lean={reducedMotion ? { x: 0, y: 0 } : lean}
          pulsedPlantId={pulsedPlantId}
          petalBursts={petalBursts}
          caretFocused={inputFocused}
          caretStill={reducedMotion}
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
          onFocus={() => setInputFocused(true)}
          onBlur={() => setInputFocused(false)}
          maxLength={MAX_TEXT_LENGTH}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-describedby="typeverse-help"
        />
        <span id="typeverse-help" className="sr-only">
          Typing grows the Bloom world around your words. Press Enter to clear. Use Undo to restore.
        </span>

        <header className="brand">
          <p className="eyebrow">A DevJunex garden</p>
          <h1>Typeverse</h1>
          <p>Type. Watch worlds grow.</p>
        </header>

        <div className="utilities" aria-label="Garden actions">
          <button type="button" onClick={regrow} title="Grow the same words with a new seed">Regrow</button>
          <button type="button" onClick={undo} disabled={history.length === 0} title="Undo the last change">Undo</button>
          <button type="button" onClick={share} title="Copy a link to this exact garden">Share</button>
          <button type="button" onClick={downloadPng} disabled={Boolean(preloader)} title={preloader ? 'Wait for the intro to finish, or tap to skip it' : 'Download a high-resolution PNG'}>PNG</button>
          <button type="button" onClick={downloadSvg} disabled={Boolean(preloader)} title={preloader ? 'Wait for the intro to finish, or tap to skip it' : 'Download the vector artwork as SVG'}>SVG</button>
        </div>

        {preloader ? (
          <p className="skip-hint" aria-hidden="true">Tap or press any key to skip</p>
        ) : (
          <div className="hint" aria-hidden="true">
            <span>{state.text ? 'Type to grow' : 'Start typing, Bloom grows around your words'}</span>
            <span>Drag across stems to prune, tap a flower</span>
            <span>Enter clears, Undo brings it back</span>
          </div>
        )}

        {!preloader && !state.text && (
          <p className="empty-prompt" aria-hidden="true">Start typing</p>
        )}
      </section>

      <section className="dock" aria-label="Typeverse controls">
        <div className="control-group">
          <span className="control-label" id="world-label">World</span>
          <div className="segmented" role="group" aria-labelledby="world-label">
            <button type="button" aria-pressed="true" className="selected">Bloom</button>
            <button type="button" disabled title="Cosmic is coming next">Cosmic <small>coming soon</small></button>
            <button type="button" disabled title="Neon Rain is coming next">Neon Rain <small>coming soon</small></button>
          </div>
        </div>

        <div className="control-group">
          <span className="control-label" id="background-label">Background</span>
          <div className="backgrounds" role="group" aria-labelledby="background-label">
            {BACKGROUND_ORDER.map((id) => {
              const option = BACKGROUNDS[id];
              const selected = id === state.background;
              return (
                <button
                  key={id}
                  type="button"
                  className={selected ? 'background-option selected' : 'background-option'}
                  aria-pressed={selected}
                  aria-label={`${option.label} background: ${option.description}`}
                  title={`${option.label}: ${option.description}`}
                  onClick={() => changeBackground(id)}
                >
                  <span className="swatch" style={{ background: option.swatch }} aria-hidden="true" />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className={toast ? 'toast visible' : 'toast'} role="status" aria-live="polite">
        {toast}
      </div>
    </main>
  );
}
