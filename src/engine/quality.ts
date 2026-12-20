/** Adaptive rendering quality for low-end phones.
 *
 * The artwork is one large SVG, so the expensive parts are not
 * network bytes alone: full-screen blur/grain filters, hundreds
 * of independently animated nodes, React state at animation
 * rate, and multi-megapixel export canvases. Quality therefore
 * controls all four. It steps down fast when frames slip and
 * only climbs back after sustained headroom, never above the
 * tier the device signals earned at load, so a thermally
 * throttled phone becomes calmer without oscillating. */

export type QualityTier = 'high' | 'balanced' | 'low';

export interface QualityProfile {
  tier: QualityTier;
  /** Fraction of decorative particles/stars/pollen to render. */
  particleScale: number;
  /** Full-screen SVG blur and grain are the first things to go. */
  filters: boolean;
  /** Full-frame grain, the largest sky blur and text glow.
   * Balanced keeps gradients and medium blur, drops these. */
  heavyFilters: boolean;
  /** Crayon displacement is per-node. Balanced keeps it: the
   * rough edge is the style. Low drops the warp and keeps the
   * waxy stroke plus grain pattern, which costs no filter. */
  crayonWarp: boolean;
  /** Minimum milliseconds between React animation-state updates. */
  frameIntervalMs: number;
  /** Preview clocks in Poster/Export, in frames per second. */
  previewFps: number;
  /** Export loop frame rate and longest canvas edge. */
  loopFps: number;
  loopMaxEdge: number;
  /** Still PNG pixel budget; scale is derived from frame area. */
  stillMaxPixels: number;
  /** Poster video/zip edge. Preview remains 1000 units. */
  posterExportEdge: number;
  posterZipFps: number;
  maxPopDrops: number;
  maxFalling: number;
  /** Ghost un-grow layers kept at once; each is a whole scene. */
  maxGhosts: number;
  /** Canvas supersampling cap for stills on this tier. */
  canvasDprCap: number;
  /** Idle prefetch of inactive worlds/panels. Never on low. */
  prefetch: boolean;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  high: {
    tier: 'high', particleScale: 1, filters: true, heavyFilters: true, crayonWarp: true,
    frameIntervalMs: 16, previewFps: 30, loopFps: 30, loopMaxEdge: 1920,
    stillMaxPixels: 9_000_000, posterExportEdge: 1080, posterZipFps: 10,
    maxPopDrops: 48, maxFalling: 16, maxGhosts: 4, canvasDprCap: 2, prefetch: true,
  },
  balanced: {
    tier: 'balanced', particleScale: 0.62, filters: true, heavyFilters: false, crayonWarp: true,
    frameIntervalMs: 33, previewFps: 24, loopFps: 24, loopMaxEdge: 1440,
    stillMaxPixels: 5_200_000, posterExportEdge: 900, posterZipFps: 8,
    maxPopDrops: 28, maxFalling: 10, maxGhosts: 3, canvasDprCap: 1.5, prefetch: true,
  },
  low: {
    tier: 'low', particleScale: 0.34, filters: false, heavyFilters: false, crayonWarp: false,
    frameIntervalMs: 50, previewFps: 15, loopFps: 20, loopMaxEdge: 1080,
    stillMaxPixels: 2_600_000, posterExportEdge: 720, posterZipFps: 6,
    maxPopDrops: 16, maxFalling: 6, maxGhosts: 2, canvasDprCap: 1.25, prefetch: false,
  },
};

export interface QualitySignals {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  saveData?: boolean;
  /** 2g / slow-2g: prefetching unused chunks is not free. */
  slowConnection?: boolean;
  reducedMotion?: boolean;
  devicePixelRatio?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  coarsePointer?: boolean;
}

export function initialQualityTier(signals: QualitySignals): QualityTier {
  const memory = signals.deviceMemory;
  const cores = signals.hardwareConcurrency;
  const pixels = (signals.viewportWidth ?? 0) * (signals.viewportHeight ?? 0)
    * Math.min(3, signals.devicePixelRatio ?? 1) ** 2;
  if (
    signals.saveData
    || (memory !== undefined && memory <= 2)
    || (cores !== undefined && cores <= 2)
    || ((memory !== undefined && memory <= 3) && (cores !== undefined && cores <= 4))
    || (signals.coarsePointer && memory !== undefined && memory <= 3)
  ) return 'low';
  if (
    signals.slowConnection
    || (memory !== undefined && memory <= 4)
    || (cores !== undefined && cores <= 4)
    || (signals.coarsePointer && pixels > 2_600_000)
    || pixels > 5_200_000
  ) return 'balanced';
  return 'high';
}

export function browserQualitySignals(reducedMotion = false): QualitySignals {
  if (typeof window === 'undefined') return { reducedMotion };
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    saveData: nav.connection?.saveData,
    slowConnection: nav.connection?.effectiveType === '2g'
      || nav.connection?.effectiveType === 'slow-2g',
    reducedMotion,
    devicePixelRatio: window.devicePixelRatio,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches,
  };
}

/** Downgrade from measured frame times. Averages hide jank, so
 * the 75th percentile decides: sustained p75 above 40ms steps
 * high to balanced, above 55ms steps straight to low. Thresholds
 * sit above a 30Hz frame so battery-saver displays are not punished. */
/** One bad sample window can be a share sheet, a GC pause or
 * a thermal blip. Balanced needs two consecutive bad windows;
 * a very slow p75 still drops straight to low at once. */
export function qualityDowngradeDecision(
  current: QualityTier,
  frameTimesMs: readonly number[],
  badWindows: number,
): { tier: QualityTier; badWindows: number } {
  const next = qualityAfterFrames(current, frameTimesMs);
  if (next === current) return { tier: current, badWindows: 0 };
  if (next === 'low') return { tier: 'low', badWindows: 0 };
  const count = badWindows + 1;
  return count >= 2
    ? { tier: next, badWindows: 0 }
    : { tier: current, badWindows: count };
}

export function qualityAfterFrames(
  current: QualityTier,
  frameTimesMs: readonly number[],
): QualityTier {
  if (current === 'low' || frameTimesMs.length < 45) return current;
  const sorted = [...frameTimesMs].sort((a, b) => a - b);
  const p75 = sorted[Math.floor(sorted.length * 0.75)];
  if (p75 > 55) return 'low';
  if (p75 > 40 && current === 'high') return 'balanced';
  return current;
}

/** Frame window summary for the fps harness and decisions. */
export function frameStats(frameTimesMs: readonly number[]): {
  fps: number; p75Ms: number; samples: number;
} {
  if (frameTimesMs.length === 0) return { fps: 0, p75Ms: 0, samples: 0 };
  const sorted = [...frameTimesMs].sort((a, b) => a - b);
  const p75Ms = sorted[Math.floor(sorted.length * 0.75)];
  const mean = frameTimesMs.reduce((sum, value) => sum + value, 0)
    / frameTimesMs.length;
  return { fps: mean > 0 ? 1000 / mean : 0, p75Ms, samples: frameTimesMs.length };
}

const TIER_ORDER: QualityTier[] = ['low', 'balanced', 'high'];

/** Upgrade hysteresis: four consecutive windows with real
 * headroom (p75 at or under 22ms, so a 60Hz phone holding
 * frame) climb one tier, never above the load-time ceiling.
 * Any mediocre window resets the streak, so borderline
 * devices stay put instead of flip-flopping the look. */
export function qualityUpgradeDecision(
  current: QualityTier,
  ceiling: QualityTier,
  frameTimesMs: readonly number[],
  goodWindows: number,
): { tier: QualityTier; goodWindows: number } {
  if (TIER_ORDER.indexOf(current) >= TIER_ORDER.indexOf(ceiling)
    || frameTimesMs.length < 45) {
    return { tier: current, goodWindows: 0 };
  }
  const { p75Ms } = frameStats(frameTimesMs);
  if (p75Ms > 22) return { tier: current, goodWindows: 0 };
  const count = goodWindows + 1;
  if (count < 4) return { tier: current, goodWindows: count };
  return {
    tier: TIER_ORDER[TIER_ORDER.indexOf(current) + 1],
    goodWindows: 0,
  };
}

/** Deterministic thinning: keep every nth decorative item in a
 * stable pattern instead of slicing, so the whole stage thins
 * evenly and exports match the stage composition. */
export function thinParticles<T>(items: readonly T[], scale: number): T[] {
  if (scale >= 1) return [...items];
  if (scale <= 0) return [];
  const kept: T[] = [];
  let credit = 0;
  for (const item of items) {
    credit += scale;
    if (credit >= 1) {
      kept.push(item);
      credit -= 1;
    }
  }
  // Per-system arrays are tiny: without a floor, low quality
  // deleted every spark and moon from most systems, quietly
  // undoing the authored density on exactly the phones that
  // need the thinning. One survivor per array keeps presence.
  if (kept.length === 0 && items.length > 0) kept.push(items[0]);
  return kept;
}

/** Still PNG scale from a pixel budget, never above the authored
 * 2x and never below 1x, rounded down to a tidy quarter step so
 * the announced dimensions are exact. */
export function stillPngScale(
  width: number,
  height: number,
  profile: QualityProfile,
): number {
  const budgetScale = Math.sqrt(profile.stillMaxPixels / Math.max(1, width * height));
  const capped = Math.min(profile.canvasDprCap, Math.max(1, budgetScale));
  return Math.max(1, Math.floor(capped * 4) / 4);
}

export function loopCanvasSize(
  width: number,
  height: number,
  profile: QualityProfile,
): { width: number; height: number } {
  const scale = Math.min(1, profile.loopMaxEdge / Math.max(width, height));
  // H.264 encoders prefer even dimensions; odd sizes are a known
  // Android MediaRecorder failure mode.
  const even = (value: number) => Math.max(2, Math.round(value * scale / 2) * 2);
  return { width: even(width), height: even(height) };
}
