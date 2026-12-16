import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BloomScene, type StageViewBox } from './components/BloomScene';
import { ParticleCanvas, type ParticleCanvasHandle } from './components/ParticleCanvas';
import { generateBloomScene, STAGE_HEIGHT, STAGE_WIDTH } from './engine/scene';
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
  const [reducedMotion, setReducedMotion] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? STAGE_WIDTH : window.innerWidth,
    height: typeof window === 'undefined' ? STAGE_HEIGHT : window.innerHeight,
  }));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const particlesRef = useRef<ParticleCanvasHandle | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; pruning: boolean; historyPushed: boolean } | null>(null);

  const theme = BACKGROUNDS[state.background];
  const displayText = state.isDemo ? 'bloom' : state.text;
  const scene = useMemo(() => generateBloomScene(displayText, state.seed), [displayText, state.seed]);
  const prunedSet = useMemo(() => new Set(state.prunedIds), [state.prunedIds]);
  const viewBox = useMemo(() => stageViewBox(viewport.width, viewport.height), [viewport]);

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

  const handleTextChange = (value: string) => {
    const nextText = sanitiseText(value);
    if (!state.isDemo && nextText === state.text) return;
    updateWithHistory({ ...state, text: nextText, isDemo: false, prunedIds: [] });
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (displayText) {
        updateWithHistory({ ...state, text: '', isDemo: false, prunedIds: [] });
        announce('Garden cleared — Undo can bring it back');
      }
    }
  };

  const regrow = () => {
    const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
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
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `
      .scene-text { font-family: Fraunces, Georgia, 'Times New Roman', serif; }
      .scene-entity, .vine path { transform-box: fill-box; transform-origin: center; }
    `;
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
      const particleCanvas = particlesRef.current?.getCanvas();
      if (particleCanvas) {
        // The live particle canvas shares the stage box; drawing it stretched to
        // the export frame preserves pollen/petals in approximately the same place.
        context.drawImage(particleCanvas, 0, 0, canvas.width, canvas.height);
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG export failed');
      downloadBlob(blob, 'typeverse-bloom.png');
      announce('PNG saved');
    } catch {
      announce('PNG export failed — try SVG instead');
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  };

  const toStagePoint = (event: React.PointerEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: viewBox.x + ((event.clientX - rect.left) / rect.width) * viewBox.width,
      y: viewBox.y + ((event.clientY - rect.top) / rect.height) * viewBox.height,
    };
  };

  const pruneAt = (x: number, y: number) => {
    const radius = Math.max(54, scene.fontSize * 0.42);
    const hits = scene.entities.filter((entity) => {
      if (prunedSet.has(entity.id) || entity.type === 'butterfly') return false;
      return Math.hypot(entity.x - x, entity.y - y) <= radius;
    });
    if (!hits.length) return;
    if (dragRef.current && !dragRef.current.historyPushed) {
      pushHistory(state);
      dragRef.current.historyPushed = true;
    }
    setState((current) => ({
      ...current,
      prunedIds: [...new Set([...current.prunedIds, ...hits.map((hit) => hit.id)])],
    }));
    hits.slice(0, 5).forEach((hit) => particlesRef.current?.burst(hit.x, hit.y, theme.flowers));
  };

  const onStagePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, input, a')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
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
    const point = toStagePoint(event);
    if (point) pruneAt(point.x, point.y);
  };

  const onStagePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.pruning) {
      announce('Pruned — Undo can restore it');
    } else {
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  const cssVars = {
    '--page-bg': theme.page,
    '--ui-surface': theme.uiSurface,
    '--ui-border': theme.uiBorder,
    '--ui-text': theme.uiText,
    '--ui-muted': theme.muted,
    '--accent': theme.accent,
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
      >
        <BloomScene ref={svgRef} scene={scene} theme={theme} prunedIds={prunedSet} displayText={displayText} viewBox={viewBox} />
        <ParticleCanvas ref={particlesRef} pollenColour={theme.pollen} reducedMotion={reducedMotion} />

        <header className="brand">
          <p className="eyebrow">DevJunex presents</p>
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
          <span>{state.isDemo ? 'Start typing to grow your own' : 'Type to grow'}</span>
          <span>Drag to prune</span>
          <span>Enter clears</span>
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
            <button type="button" disabled title="Cosmic is coming next">Cosmic <small>soon</small></button>
            <button type="button" disabled title="Neon Rain is coming next">Neon Rain <small>soon</small></button>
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
            placeholder="Type your word…"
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
                  aria-label={`${option.label} background — ${option.description}`}
                  title={`${option.label} — ${option.description}`}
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
