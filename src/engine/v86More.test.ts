import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POSTER_PRESETS } from './poster';
import {
  POSTER_MOTION_COPY, elementMotionTransform, posterElementMotion, posterVisitorPose,
} from './posterMotion';
import type { WorldId } from './world';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const WORLDS: WorldId[] = ['bloom', 'cosmic'];

describe('v86 poster element motion and compact panel', () => {
  it('every preset moves elements differently in both worlds', () => {
    for (const world of WORLDS) {
      for (const preset of POSTER_PRESETS) {
        const early = posterElementMotion(world, preset.id, 0.18, 2, 9);
        const late = posterElementMotion(world, preset.id, 0.55, 2, 9);
        const moved = Math.abs(early.translateX - late.translateX)
          + Math.abs(early.translateY - late.translateY)
          + Math.abs(early.rotateDeg - late.rotateDeg)
          + Math.abs(early.scale - late.scale) * 40
          + Math.abs(early.opacity - late.opacity) * 20;
        expect(moved, `${world} ${preset.id}`).toBeGreaterThan(0.8);
        // Neighbours never move as one stamp.
        const differs = [0.15, 0.3, 0.45, 0.6].some((at) => JSON.stringify(
          posterElementMotion(world, preset.id, at, 3, 9),
        ) !== JSON.stringify(posterElementMotion(world, preset.id, at, 2, 9)));
        expect(differs, `${world} ${preset.id} neighbours`).toBe(true);
      }
    }
  });

  it('labels name the visitor in the saved loop for each world', () => {
    expect(POSTER_MOTION_COPY.bloom.visitor.label).toBe('Butterfly visit');
    expect(POSTER_MOTION_COPY.cosmic.visitor.label).toBe('Spaceship visit');
    for (const world of WORLDS) {
      expect(POSTER_MOTION_COPY[world].visitor.description).toContain('saved loop');
      for (const preset of POSTER_PRESETS) {
        expect(POSTER_MOTION_COPY[world][preset.id].description)
          .not.toContain('Whole artwork');
        expect(POSTER_MOTION_COPY[world][preset.id].glyph.length).toBeGreaterThan(0);
      }
    }
  });

  it('visitor pose crosses edge to edge in the saved frame', () => {
    for (const world of WORLDS) {
      const start = posterVisitorPose(world, 0.02);
      const mid = posterVisitorPose(world, 0.5);
      const end = posterVisitorPose(world, 0.98);
      expect(mid.x).toBeGreaterThan(start.x + 0.4);
      expect(end.x).toBeGreaterThan(mid.x + 0.3);
      expect(mid.presence).toBeGreaterThan(0.9);
      // Cosmic visitor is opaque and fully out at the edges;
      // the butterfly still fades in from the garden edge.
      if (world === 'cosmic') {
        expect(start.presence).toBe(1);
        expect(start.x).toBeLessThan(-0.1);
        expect(end.x).toBeGreaterThan(1.1);
      } else {
        expect(start.presence).toBeLessThan(0.25);
      }
    }
  });

  it('element transform wraps the base transform around its centre', () => {
    const motion = posterElementMotion('bloom', 'gust', 0.3, 1, 5);
    const transform = elementMotionTransform(motion, { x: 100, y: 50 }, 'translate(10 20)');
    expect(transform).toContain('rotate(');
    expect(transform.endsWith('translate(10 20)')).toBe(true);
  });

  it('saved loop and zip bake element motion and draw the visitor', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('posterElementMotion(world, presetId, atProgress, ordinal, total)');
    expect(poster).toContain('drawVisitor(context, size, atProgress)');
    expect(poster).toContain('keyframes');
    expect(poster).toContain("i / frameCount,\n        );");
    expect(poster).not.toContain('gentle sway only');
    expect(poster).not.toContain('preview only');
  });

  it('mobile panel cannot clip and stays compact at large fonts', () => {
    const css = read('../styles.css');
    const block = css.slice(css.indexOf('/* v86 Poster panel'));
    expect(block).toContain('overflow-x: clip');
    expect(block).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(block).toContain('.poster-card {');
    expect(block).toContain('min-height: 58px');
    expect(block).toContain('font-size: 13px');
    expect(block).toContain('--poster-accent');
    expect(block).toContain('[data-world="cosmic"]');
    expect(block).toContain('@media (max-width: 360px)');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('data-world={world}');
    expect(poster).toContain('poster-card-glyph');
  });

  it('bumps the service worker cache past v86', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v115'");
  });
});
