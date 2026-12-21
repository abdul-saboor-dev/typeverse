import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ambientAstronautAt, astronautPlan, astronautPoseAt,
} from './astronaut';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v113 small organic astronaut, depth disappearance', () => {
  it('every appearance is a different journey', () => {
    const plans = Array.from({ length: 24 }, (_, i) => astronautPlan(`summon-${i * 2 + 1}`));
    const signatures = new Set(plans.map((plan) => [
      plan.direction, plan.exit, plan.entryY.toFixed(3), plan.bobCycles.toFixed(3),
      plan.tumbleDeg.toFixed(1), plan.startScale.toFixed(3), plan.durationSeconds.toFixed(2),
    ].join(':')));
    expect(signatures.size).toBe(plans.length);
    expect(new Set(plans.map((plan) => plan.direction)).size).toBe(2);
    expect(new Set(plans.map((plan) => plan.exit)).size).toBe(2);
    for (const plan of plans) {
      expect(plan.startScale).toBeLessThanOrEqual(0.58);
      expect(plan.durationSeconds).toBeGreaterThanOrEqual(11);
    }
  });

  it('recedes small into deep space and disappears', () => {
    const deep = Array.from({ length: 40 }, (_, i) => astronautPlan(`probe-${i}`))
      .filter((plan) => plan.exit === 'deep');
    expect(deep.length).toBeGreaterThan(10);
    for (const plan of deep) {
      const start = astronautPoseAt(plan, 0);
      const mid = astronautPoseAt(plan, 0.5);
      const late = astronautPoseAt(plan, 0.85);
      const end = astronautPoseAt(plan, 1);
      expect(start.scale).toBeLessThanOrEqual(0.58);
      expect(mid.scale).toBeLessThan(start.scale);
      expect(late.scale).toBeLessThan(mid.scale);
      expect(end.scale).toBeLessThanOrEqual(0.11);
      expect(end.opacity).toBe(0);
      expect(end.blurPx).toBeGreaterThan(1.5);
      expect(end.saturate).toBeLessThan(0.65);
      // Gone in the deep, not by crossing the far edge.
      expect(end.x).toBeGreaterThan(0.1);
      expect(end.x).toBeLessThan(0.9);
    }
  });

  it('organic wander is not a straight line, edge exits leave fully', () => {
    for (let i = 0; i < 16; i += 1) {
      const plan = astronautPlan(`wander-${i}`);
      const ys = [0.2, 0.4, 0.6, 0.8].map((t) => astronautPoseAt(plan, t).y);
      const straight = ys.map((_, k) => ys[0] + (ys[3] - ys[0]) * (k / 3));
      const deviation = Math.max(...ys.map((y, k) => Math.abs(y - straight[k])));
      expect(deviation, `seed ${i}`).toBeGreaterThan(0.004);
      const angles = [0, 0.5, 1].map((t) => astronautPoseAt(plan, t).angleDeg);
      expect(Math.abs(angles[2] - angles[0])).toBeGreaterThan(40);
      if (plan.exit === 'edge') {
        const end = astronautPoseAt(plan, 1);
        expect(end.opacity).toBe(1);
        expect(end.x < -0.05 || end.x > 1.05).toBe(true);
        expect(end.scale).toBeLessThan(astronautPoseAt(plan, 0).scale);
      }
    }
  });

  it('ambient schedule seeds a new journey each appearance', () => {
    const first = ambientAstronautAt(80);
    expect(first).not.toBeNull();
    const later = ambientAstronautAt(80 + 168);
    expect(later).not.toBeNull();
    expect(later?.appearance).toBe((first?.appearance ?? 0) + 1);
    const a = astronautPlan(`ambient-${first?.appearance}`);
    const b = astronautPlan(`ambient-${later?.appearance}`);
    expect(a.entryY).not.toBeCloseTo(b.entryY, 3);
    expect(ambientAstronautAt(20)).toBeNull();
  });

  it('stage and poster wire the seeded depth journey', () => {
    const scene = read('../components/CosmicScene.tsx');
    expect(scene).toContain('data-astronaut-drift="ambient"');
    expect(scene).toContain('data-astronaut-drift="summon"');
    expect(scene).toContain('saturate(');
    expect(scene).not.toContain('scale(-0.9 0.9)"><AstronautCraft');
    expect(scene).not.toContain('scale(1)"><AstronautCraft');
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('astronautPoseAt(plan, atProgress)');
    expect(poster).toContain('drift.opacity');
    expect(poster).toContain('receding and shrinking into deep');
    const css = read('../styles.css');
    expect(css).not.toContain('@keyframes cosmic-astronaut');
    expect(css).toContain('[data-astronaut-drift]');
  });

  it('service worker is v113 and no em dashes in new copy', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v129'");
    for (const path of ['./astronaut.ts', './v113More.test.ts']) {
      expect(read(path)).not.toContain('\u2014');
      expect(read(path)).not.toContain('\u2013');
    }
  });
});
