import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isVisitorWord } from './clickMotion';
import { livePrunedIds } from './typing';
import { hintForWorldStyle, shortHintForWorld } from './world';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

describe('v63 delight', () => {
  it('visitor words match exactly, with one trailing mark', () => {
    expect(isVisitorWord('bloom')).toBe(true);
    expect(isVisitorWord(' Fireflies! ')).toBe(true);
    expect(isVisitorWord('devjunex.')).toBe(true);
    expect(isVisitorWord('blooming')).toBe(false);
    expect(isVisitorWord('my bloom')).toBe(false);
    expect(isVisitorWord('')).toBe(false);
  });

  it('hint invites first, then shortens after the first word', () => {
    expect(hintForWorldStyle('bloom', 'original')).toContain('type a word to grow');
    expect(hintForWorldStyle('bloom', 'original')).toContain('drag to prune');
    expect(shortHintForWorld('cosmic')).toBe('type to orbit');
    expect(shortHintForWorld('ember', true)).toBe('tap, type to kindle');
    expect(app).toContain('hasTyped ? shortHintForWorld(state.world)');
  });

  it('poster visitor restarts by key and empty poster invites', () => {
    expect(poster).toContain('cometKey={previewNonce * 1000 + visitorLoop}');
    expect(poster).toContain('fireflyKey={previewNonce * 1000 + visitorLoop}');
    expect(poster).toContain('poster-empty-invite');
    expect(styles).toContain('.poster-empty-invite');
  });

  it('caret breathes and world switch settles', () => {
    expect(styles).toContain('caret-breathe');
    expect(styles).toContain('world-settle');
    expect(styles).toContain('.hint.chrome-pop { animation-delay: 210ms; }');
  });
});

describe('v63 bug sweep', () => {
  it('pruned ids die with their letter, survive appends', () => {
    const cut = ['plant-7-1-b', 'runner-7-0', 'tail-7-1-1'];
    // Append: plant and runner cuts live, the old edge tail is
    // internal now and its cut dies with that edge.
    expect(livePrunedIds(cut, 'ab', 'abc', 7)).toEqual(['plant-7-1-b', 'runner-7-0']);
    // Backspace: endpoint gone, runner cut dies too.
    expect(livePrunedIds(cut, 'ab', 'a', 7)).toEqual([]);
    expect(livePrunedIds(cut, 'ab', 'xy', 7)).toEqual([]);
    expect(livePrunedIds(cut, 'ab', 'abc', 8)).toEqual([]);
  });

  it('drag, ghost and poster history state reset on transitions', () => {
    expect(app).toContain('onLostPointerCapture');
    expect(app).toContain('previousSceneRef.current = null;');
    expect(app).toContain('posterEditHistoryRef.current = false;');
  });
});
