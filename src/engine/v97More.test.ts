import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POSTER_PRESETS, posterFrame } from './poster';
import { posterElementMotion, posterVisitorPose } from './posterMotion';
import { exportElementPreset, exportMotionFrame } from './exportPanel';
import { loopFrameCount, loopFrameProgress } from './recordLoop';
import type { WorldId } from './world';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const WORLDS: WorldId[] = ['bloom', 'cosmic'];

describe('v97 seamless visible loop video', () => {
  it('every poster preset and element motion is periodic at the seam', () => {
    for (const world of WORLDS) {
      for (const preset of POSTER_PRESETS) {
        const a = posterFrame(preset.id, 0, 0.35, world);
        const b = posterFrame(preset.id, 1, 0.35, world);
        const near = posterFrame(preset.id, 0.999, 0.35, world);
        for (const key of ['scale','scaleY','rotateDeg','skewXDeg','translateX','translateY','opacity','reveal'] as const) {
          expect(b[key], `${world} ${preset.id} ${key}`).toBeCloseTo(a[key], 6);
          expect(Math.abs(near[key] - a[key]), `${world} ${preset.id} near ${key}`)
            .toBeLessThan(key === 'translateX' || key === 'translateY' ? 1.5 : 0.05);
        }
        for (const ordinal of [0, 3, 8]) {
          const e0 = posterElementMotion(world, preset.id, 0, ordinal, 9);
          const e1 = posterElementMotion(world, preset.id, 1, ordinal, 9);
          const en = posterElementMotion(world, preset.id, 0.999, ordinal, 9);
          for (const key of ['translateX','translateY','rotateDeg','scale','scaleY','opacity'] as const) {
            expect(e1[key]).toBeCloseTo(e0[key], 6);
            expect(Math.abs(en[key] - e0[key])).toBeLessThan(1.5);
          }
        }
      }
      const v0 = posterVisitorPose(world, 0);
      const v1 = posterVisitorPose(world, 0.999);
      if (world === 'cosmic') {
        // Opaque crossing, fully out of frame at both seam ends.
        expect(v0.presence).toBe(1);
        expect(v0.x).toBeLessThan(-0.15);
        expect(v1.x).toBeGreaterThan(1.15);
      } else {
        expect(v0.presence).toBe(0);
        expect(v1.presence).toBeLessThan(0.01);
        expect(Math.abs(v0.y - v1.y)).toBeLessThan(0.01);
      }
    }
  });

  it('every export motion is periodic, reveal withers back', () => {
    for (const world of WORLDS) {
      for (const motion of ['sway', 'grow', 'typed'] as const) {
        const a = exportMotionFrame(motion, 0, 0.35, world);
        const b = exportMotionFrame(motion, 1, 0.35, world);
        const near = exportMotionFrame(motion, 0.999, 0.35, world);
        for (const key of ['scale','rotateDeg','translateX','translateY','opacity','reveal'] as const) {
          expect(b[key]).toBeCloseTo(a[key], 6);
          expect(Math.abs(near[key] - a[key])).toBeLessThan(1.5);
        }
        if (motion !== 'sway') {
          expect(a.reveal).toBe(0);
          expect(exportMotionFrame(motion, 0.7, 0.35, world).reveal).toBe(1);
        }
      }
    }
    expect(exportElementPreset('sway')).toBe('breathe');
    expect(exportElementPreset('grow')).toBe('grow-wither');
    expect(exportElementPreset('typed')).toBe('typed');
  });

  it('element motion is clearly visible, not a whole-frame nudge', () => {
    for (const world of WORLDS) {
      let maxTravel = 0;
      for (let i = 0; i <= 40; i += 1) {
        const m = posterElementMotion(world, 'breathe', i / 40, 3, 9);
        const start = posterElementMotion(world, 'breathe', 0, 3, 9);
        maxTravel = Math.max(maxTravel,
          Math.hypot(m.translateX - start.translateX, m.translateY - start.translateY)
          + Math.abs(m.rotateDeg - start.rotateDeg) * 3
          + Math.abs(m.scale - start.scale) * 120);
      }
      expect(maxTravel, world).toBeGreaterThan(18);
    }
  });

  it('recording is frame-indexed with no duplicated tail frame', () => {
    expect(loopFrameCount(3400, 30)).toBe(102);
    expect(loopFrameCount(6000, 24)).toBe(144);
    expect(loopFrameProgress(0, 102)).toBe(0);
    expect(loopFrameProgress(101, 102)).toBeCloseTo(101 / 102, 9);
    const recorder = read('./recordLoop.ts');
    expect(recorder).toContain('draw(loopFrameProgress(frameIndex, frameCount))');
    expect(recorder).not.toContain('draw(0.999)');
  });

  it('export and poster loops bake elements and crossfade keyframes', () => {
    const panel = read('../components/ExportPanel.tsx');
    expect(panel).toContain('posterElementMotion(');
    expect(panel).toContain('exportElementPreset(motion)');
    expect(panel).toContain("loadFrameImage(\n          'artwork', controller.signal, keyframeSize, i / keyframeCount,");
    expect(panel).toContain('keyframes[(index + 1) % keyframeCount]');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('keyframes[(index + 1) % keyframeCount]');
    expect(poster).toContain('blendImage');
  });

  it('bumps the service worker cache to v97', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v124'");
  });
});
