import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateCosmicScene, straightSpanPath } from './cosmic';
import { X_HEIGHT } from './scene';
import {
  SHOOTING_STAR_LIMITS, shootingStarPose, shootingStarQuality,
  shootingStarSchedule, shootingStarsAt,
} from './shootingStars';
import {
  BACKGROUNDS, WORLD_PALETTES, relativeLuminance,
} from '../themes/backgrounds';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const contrast = (a: string, b: string) => {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
    .sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('v104 shooting stars', () => {
  it('schedule is irregular with quiet stretches and rare pairs', () => {
    const events = shootingStarSchedule(104, 'high');
    expect(events.length).toBeGreaterThan(14);
    expect(events.length).toBeLessThan(42);
    const gaps: number[] = [];
    let pairs = 0;
    for (let i = 1; i < events.length; i += 1) {
      const gap = events[i].start - (events[i - 1].start + events[i - 1].duration);
      gaps.push(gap);
      if (gap < 0) pairs += 1;
    }
    // Sometimes nothing for a long stretch, sometimes a pair,
    // never a metronome: gap spread is wide.
    expect(Math.max(...gaps)).toBeGreaterThan(SHOOTING_STAR_LIMITS.quietMin);
    expect(pairs).toBeGreaterThanOrEqual(1);
    expect(pairs).toBeLessThan(events.length * 0.35);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(8);
    for (const event of events) {
      expect(event.duration).toBeGreaterThanOrEqual(SHOOTING_STAR_LIMITS.durationMin);
      expect(event.duration).toBeLessThanOrEqual(SHOOTING_STAR_LIMITS.durationMax);
      expect(event.angleDeg).toBeGreaterThanOrEqual(SHOOTING_STAR_LIMITS.angleMin);
      expect(event.angleDeg).toBeLessThanOrEqual(SHOOTING_STAR_LIMITS.angleMax);
      expect(event.trail).toBeLessThanOrEqual(SHOOTING_STAR_LIMITS.trailMax);
      expect(event.head).toBeLessThanOrEqual(SHOOTING_STAR_LIMITS.headMax);
    }
    expect(new Set(events.map((e) => e.direction)).size).toBe(2);
  });

  it('enters from an edge, flies straight, fades out', () => {
    const events = shootingStarSchedule(104, 'high');
    const event = events[2];
    const at = (t: number) => shootingStarPose(event, event.start + t, 1280, 800, 'high');
    const first = at(0.001);
    const mid = at(event.duration / 2);
    const last = at(event.duration - 0.001);
    expect(first).not.toBeNull();
    expect(mid).not.toBeNull();
    // Starts offscreen at one edge.
    expect(first!.x < 0 || first!.x > 1280).toBe(true);
    // Straight diagonal: y grows linearly with x travelled.
    const slope1 = (mid!.y - first!.y) / Math.abs(mid!.x - first!.x);
    const slope2 = (last!.y - mid!.y) / Math.abs(last!.x - mid!.x);
    expect(slope1).toBeCloseTo(slope2, 1);
    expect(mid!.y).toBeGreaterThan(first!.y);
    // Bright mid-flight, dissolved at both ends.
    expect(mid!.opacity).toBeGreaterThan(0.3);
    expect(first!.opacity).toBeLessThan(mid!.opacity);
    expect(last!.opacity).toBeLessThan(0.05);
    expect(shootingStarPose(event, event.start - 1, 1280, 800, 'high')).toBeNull();
  });

  it('caps concurrency and low quality is fewer and dimmer', () => {
    for (const tier of ['high', 'balanced', 'low'] as const) {
      const events = shootingStarSchedule(104, tier);
      for (let t = 0; t < 180; t += 0.11) {
        expect(shootingStarsAt(events, t, 1280, 800, tier).length)
          .toBeLessThanOrEqual(shootingStarQuality(tier).maxConcurrent);
      }
    }
    const high = shootingStarSchedule(104, 'high');
    const low = shootingStarSchedule(104, 'low');
    expect(low.length).toBeLessThan(high.length);
    expect(shootingStarQuality('low').brightnessScale)
      .toBeLessThan(shootingStarQuality('high').brightnessScale);
    expect(shootingStarQuality('low').pairChance).toBe(0);
  });

  it('stage only, reduced motion none, Poster and Export excluded', () => {
    const app = read('../App.tsx');
    expect(app).toContain('shootingStars={!preloader && !reducedMotion}');
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('data-shooting-stars="true"');
    expect(cosmic).toContain('data-export-ignore="true" data-shooting-stars');
    expect(cosmic).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
    expect(cosmic).toContain('visibilitychange');
    // Straight trail only: the shooting layer has no curve commands.
    const layer = cosmic.slice(cosmic.indexOf('data-shooting-stars'));
    expect(layer.slice(0, 1400)).not.toMatch(/[CQAS]\s/);
    expect(read('../components/Poster.tsx')).not.toContain('shootingStars');
    expect(read('../components/ExportPanel.tsx')).not.toContain('shootingStars');
    expect(read('../styles.css')).toContain('.cosmic-shooting-star { display: none !important; }');
  });
});

describe('v104 Cosmic rehaul', () => {
  it('bodies weave around glyphs, centres clear, not embedded', () => {
    const scene = generateCosmicScene('Typeverse', 7, undefined, 980);
    for (const system of scene.systems) {
      const relY = system.body.y - scene.anchors[system.characterIndex].y;
      // On the weave ellipse around the glyph: above, below
      // or out to the side, centre always clear of the disc.
      expect(Math.hypot(system.body.x - system.anchor.x,
        system.body.y - system.anchor.y)).toBeGreaterThan(62);
      // Companions cluster on the silhouette too: beside the
      // main body or on the opposite shelf, never in counters.
      for (const companion of system.companions) {
        const companionY = relY + companion.dy;
        expect(companionY < -X_HEIGHT * 0.6 || companionY > X_HEIGHT * 0.1).toBe(true);
      }
    }
    const above = scene.systems.filter((s) => s.body.y < 0).length;
    const below = scene.systems.length - above;
    expect(above).toBeGreaterThan(below);
    expect(below).toBeGreaterThanOrEqual(3); // v110 weave: below too
  });

  it('hierarchy is sparse heroes with small companions, sustained', () => {
    const short = generateCosmicScene('Typeverse', 7, undefined, 980);
    const bodies = (scene: ReturnType<typeof generateCosmicScene>) => scene.systems.length
      + scene.systems.reduce((n, s) => n + s.companions.length, 0);
    expect(bodies(short) / short.systems.length).toBeGreaterThanOrEqual(1.1);
    expect(bodies(short) / short.systems.length).toBeLessThan(1.8);
    const long = generateCosmicScene('x'.repeat(48), 7, undefined, 980);
    expect(bodies(long) / long.systems.length).toBeGreaterThanOrEqual(1.1);
    const front = short.systems.filter((s) => s.layer === 'front').length;
    expect(front).toBeGreaterThanOrEqual(2);
    const kinds = new Set(short.systems.flatMap((s) => [
      s.kind, ...s.companions.map((c) => c.kind),
    ]));
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  });

  it('gap spans stay straight segments', () => {
    const scene = generateCosmicScene('Typeverse', 7, undefined, 980);
    for (const tail of scene.tails) {
      expect(tail.path).not.toMatch(/[CQAS]/);
    }
    expect(straightSpanPath([{ x: 0, y: 0 }, { x: 10, y: 5 }])).toBe('M 0.0 0.0 L 10.0 5.0');
    const cosmic = read('../components/CosmicScene.tsx');
    expect(cosmic).toContain('data-companion={companion.kind}');
    expect(cosmic).toContain('system.hero ? 1.12 : 1.02');
  });

  it('every Cosmic palette keeps readable type and body contrast', () => {
    for (const id of WORLD_PALETTES.cosmic) {
      const theme = BACKGROUNDS[id];
      expect(contrast(theme.text, theme.page)).toBeGreaterThanOrEqual(4.5);
      // Planet and orbit roles must read against the page.
      expect(contrast(theme.flower, theme.page)).toBeGreaterThan(1.6);
      expect(contrast(theme.vine, theme.page)).toBeGreaterThan(1.6);
    }
  });

  it('bumps the service worker cache to v104', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v126'");
  });
});
