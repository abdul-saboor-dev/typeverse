import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pruneTolerancePx, tapSlopPx, viewportFit } from './viewport';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');

describe('mobile viewport fit', () => {
  it('shrinks to the visual viewport when the keyboard opens', () => {
    expect(viewportFit({
      innerWidth: 390, innerHeight: 844,
      visualWidth: 390, visualHeight: 520, visualOffsetTop: 0, visualScale: 1,
    })).toEqual({ width: 390, height: 520, offsetTop: 0, keyboardOpen: true });
  });

  it('ignores pinch zoom and small browser-chrome changes', () => {
    expect(viewportFit({
      innerWidth: 390, innerHeight: 844,
      visualWidth: 195, visualHeight: 422, visualScale: 2,
    }).keyboardOpen).toBe(false);
    expect(viewportFit({
      innerWidth: 390, innerHeight: 844,
      visualWidth: 390, visualHeight: 790, visualScale: 1,
    }).keyboardOpen).toBe(false);
  });

  it('detects Android resizes-content keyboards from the baseline', () => {
    expect(viewportFit({
      innerWidth: 390, innerHeight: 520,
      visualWidth: 390, visualHeight: 520, visualScale: 1,
      baselineWidth: 390, baselineHeight: 844,
    }).keyboardOpen).toBe(true);
    expect(viewportFit({
      innerWidth: 844, innerHeight: 390,
      visualWidth: 844, visualHeight: 390, visualScale: 1,
      baselineWidth: 390, baselineHeight: 844,
    }).keyboardOpen).toBe(false);
  });

  it('keeps the visual offset so iOS keyboard scroll cannot hide the dock', () => {
    expect(viewportFit({
      innerWidth: 844, innerHeight: 390,
      visualWidth: 844, visualHeight: 240, visualOffsetTop: 150, visualScale: 1,
    }).offsetTop).toBe(150);
  });
});

describe('touch targets', () => {
  it('gives fingers more tap slop and prune tolerance than a mouse', () => {
    expect(tapSlopPx('touch')).toBeGreaterThan(tapSlopPx('mouse'));
    expect(pruneTolerancePx('touch')).toBeGreaterThan(pruneTolerancePx('mouse'));
    expect(app).toContain('!event.isPrimary || event.button !== 0 || dragRef.current');
    expect(app).toContain('onPointerCancel');
  });
});

describe('discoverability without hover', () => {
  it('names the selected style and visitor in visible text', () => {
    expect(app).toContain('className="style-selected-name"');
    expect(app).toContain('className="visitor-label"');
    expect(css).toContain('.theme-dot.selected .dot-face');
    expect(css).toContain('.background-mode-toggle[data-mode="themed"]::before');
  });

  it('help teaches touch and lists the real redo shortcut', () => {
    expect(app).toContain('On touch');
    expect(app).toContain('Tap the stage to open the keyboard');
    expect(app).toContain('<kbd>Ctrl</kbd> + <kbd>Y</kbd>');
    expect(app).toContain('cancel a running export');
  });

  it('keeps landscape and keyboard layout inside the safe area', () => {
    expect(css).toContain('@media (orientation: landscape) and (max-height: 500px)');
    expect(css).toContain('env(safe-area-inset-left)');
    expect(css).toContain('.app[data-keyboard-open="true"] .hint');
    expect(css).toContain('height: var(--app-height, 100dvh)');
  });

  it('poster words ask for a text keyboard with a done key', () => {
    expect(poster).toContain('inputMode="text"');
    expect(poster).toContain('enterKeyHint="done"');
    expect(poster).toContain('event.currentTarget.blur()');
    expect(css).toContain('.poster-panel .selected-chip');
    expect(css).toContain('touch-action: pinch-zoom');
  });
});
