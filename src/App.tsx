import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type PetalBurst, type SceneFit, type StageViewBox } from './components/BloomScene';
import { generateBloomScene, STAGE_HEIGHT, STAGE_WIDTH, type BloomScene as Scene, type PlantSystem, type Point } from './engine/scene';
import { decodeSharedState, encodeSharedState, MAX_TEXT_LENGTH, sanitiseText } from './engine/urlState';
import { BACKGROUND_ORDER, BACKGROUNDS, type BackgroundId } from './themes/backgrounds';

interface Snapshot {
  text: string;
  seed: number;
  background: BackgroundId;
  prunedIds: string[];
  isDemo: boolean;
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
  const reservedBottom = (stacked ? 252 : 122) * unitsPerPx;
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
    return { text: '', seed: DEFAULT_SEED, background: 'forest', prunedIds: [], isDemo: true };
  }
  const shared = decodeSharedState(window.location.search);
  return {
    text: shared.text ?? '',
    seed: shared.seed ?? DEFAULT_SEED,
    background: shared.background ?? 'forest',
    prunedIds: [],
    isDemo: shared.text === undefined,
  };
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
  const [demoLetters, setDemoLetters] = useState(0);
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

  const theme = BACKGROUNDS[state.background];
  const displayText = state.isDemo ? 'bloom'.slice(0, demoLetters) : state.text;
  const scene = useMemo(() => generateBloomScene(displayText, state.seed), [displayText, state.seed]);
  const prunedSet = useMemo(() => new Set(state.prunedIds), [state.prunedIds]);
  const viewBox = useMemo(() => stageViewBox(viewport.width, viewport.height), [viewport]);
  const fit = useMemo(() => fitScene(scene, viewBox, viewport.width), [scene, viewBox, viewport.width]);
  const exportFit = useMemo(
    () => fitScene(scene, { x: 0, y: 0, width: STAGE_WIDTH, height: STAGE_HEIGHT }, STAGE_WIDTH),
    [scene],
  );
  const fallingSet = useMemo(() => new Set(fallingIds), [fallingIds]);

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

  // First load: the demo word types itself in, letter by letter, so the
  // growth choreography is the onboarding. Typing interrupts it at once.
  useEffect(() => {
    if (!state.isDemo) return;
    if (reducedMotion) {
      setDemoLetters(5);
      return;
    }
    setDemoLetters(0);
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      setDemoLetters(count);
      if (count >= 5) window.clearInterval(timer);
    }, 420);
    const start = window.setTimeout(() => {}, 0);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(start);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.isDemo, reducedMotion]);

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
    setHistory((current) => current.slice(0, -1));
    setFallingIds([]);
    setWithering([]);
    setState(previous);
    announce('Undone');
  }, [announce, history]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
        return;
      }
      const target = event.target as HTMLElement | null;
      const isFormField = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (!isFormField && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.length === 1) {
        event.preventDefault();
        inputRef.current?.focus({ preventScroll: true });
        handleTextChange((state.isDemo ? '' : state.text) + event.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
    const nextText = sanitiseText(value);
    if (!state.isDemo && nextText === state.text) return;
    if (!state.isDemo && nextText.length < state.text.length && state.text.startsWith(nextText)) {
      captureWithering(scene.plants.filter((plant) => plant.characterIndex >= nextText.length));
    }
    updateWithHistory({ ...state, text: nextText, isDemo: false });
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (displayText) {
        captureWithering(scene.plants.filter((plant) => !prunedSet.has(plant.id)));
        updateWithHistory({ ...state, text: '', isDemo: false, prunedIds: [] });
        announce('Garden cleared. Undo can bring it back');
      }
    }
  };

  const regrow = () => {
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
  };

  const share = async () => {
    const url = encodeSharedState(
      { text: displayText, background: state.background, seed: state.seed },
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
        />

        <header className="brand">
          <p className="eyebrow">A DevJunex garden</p>
          <h1>Typeverse</h1>
          <p>Type. Watch worlds grow.</p>
        </header>

        <div className="utilities" aria-label="Garden actions">
          <button type="button" onClick={regrow} title="Grow the same words with a new seed">Regrow</button>
          <button type="button" onClick={undo} disabled={history.length === 0} title="Undo the last change">Undo</button>
          <button type="button" onClick={share} title="Copy a link to this exact garden">Share</button>
          <button type="button" onClick={downloadPng} title="Download a high-resolution PNG">PNG</button>
          <button type="button" onClick={downloadSvg} title="Download the vector artwork as SVG">SVG</button>
        </div>

        <div className="hint" aria-hidden="true">
          <span>{state.isDemo ? 'Your turn: type a word' : 'Type to grow'}</span>
          <span>Drag across stems to prune, tap a flower</span>
          <span>Enter clears, Undo brings it back</span>
        </div>

        {!displayText && (
          <p className="empty-prompt">Type a word and Bloom will grow around it.</p>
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

        <div className="type-box">
          <label htmlFor="typeverse-text">Your words</label>
          <input
            ref={inputRef}
            id="typeverse-text"
            value={state.isDemo ? '' : state.text}
            onChange={(event) => handleTextChange(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Type a word, watch it bloom"
            maxLength={MAX_TEXT_LENGTH}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby="typeverse-help"
          />
          <span id="typeverse-help" className="sr-only">
            Typing grows the Bloom world. Press Enter to clear. Use Undo to restore.
          </span>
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
