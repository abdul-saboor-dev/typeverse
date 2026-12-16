import { describe, expect, it } from 'vitest';
import {
  QUALITY_PROFILES,
  initialQualityTier,
  loopCanvasSize,
  qualityAfterFrames,
  stillPngScale,
  thinParticles,
} from './quality';

describe('adaptive quality', () => {
  it('starts low on data saver, tiny memory, or two cores', () => {
    expect(initialQualityTier({ saveData: true })).toBe('low');
    expect(initialQualityTier({ deviceMemory: 2, hardwareConcurrency: 8 })).toBe('low');
    expect(initialQualityTier({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe('low');
    expect(initialQualityTier({ deviceMemory: 3, hardwareConcurrency: 4 })).toBe('low');
  });

  it('starts balanced on modest phones and high on strong devices', () => {
    expect(initialQualityTier({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe('balanced');
    expect(initialQualityTier({
      coarsePointer: true, viewportWidth: 390, viewportHeight: 844, devicePixelRatio: 3,
    })).toBe('balanced');
    expect(initialQualityTier({
      deviceMemory: 8, hardwareConcurrency: 8,
      viewportWidth: 1440, viewportHeight: 900, devicePixelRatio: 1,
    })).toBe('high');
  });

  it('only downgrades from sustained frame times', () => {
    expect(qualityAfterFrames('high', Array(60).fill(16))).toBe('high');
    expect(qualityAfterFrames('high', Array(60).fill(33))).toBe('high')
    expect(qualityAfterFrames('high', Array(60).fill(44))).toBe('balanced');
    expect(qualityAfterFrames('balanced', Array(60).fill(60))).toBe('low');
    expect(qualityAfterFrames('low', Array(60).fill(8))).toBe('low');
    expect(qualityAfterFrames('high', Array(10).fill(90))).toBe('high');
  });

  it('thins particles evenly and deterministically', () => {
    expect(thinParticles([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0.34))
      .toEqual([2, 5, 8]);
    expect(thinParticles([1, 2], 1)).toEqual([1, 2]);
  });

  it('caps still pixels and loop edges with even video dimensions', () => {
    expect(stillPngScale(1080, 1920, QUALITY_PROFILES.high)).toBe(2);
    expect(stillPngScale(1080, 1920, QUALITY_PROFILES.balanced)).toBe(1.5);
    expect(stillPngScale(1080, 1920, QUALITY_PROFILES.low)).toBe(1);
    expect(loopCanvasSize(1080, 1920, QUALITY_PROFILES.low))
      .toEqual({ width: 608, height: 1080 });
    expect(loopCanvasSize(1920, 1080, QUALITY_PROFILES.balanced))
      .toEqual({ width: 1440, height: 810 });
  });
});
